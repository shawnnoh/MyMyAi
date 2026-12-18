import { Platform } from 'react-native';
import { L } from '../i18n';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { kvGet, kvSet } from '../store/db';

// 대화에 붙이는 첨부(카메라 사진, 앨범 사진, 파일). 전부 폰 안에서만 읽고 밖으로 보내지 않는다.
// - 사진: 이미지 이해 파일(mmproj)이 있으면 모델이 직접 본다.
// - 텍스트 파일(txt, md, csv, json, 코드 등): 내용 앞부분을 메시지에 넣는다.
// - 그 밖의 파일(PDF, 오피스 문서, 동영상 등): 이름만 넘기고, 모델은 내용을 못 읽는다고 말해야 한다.

export interface Attachment {
  id: string;
  kind: 'image' | 'file';
  uri: string;
  name: string;
  mime?: string;
  size?: number;
  text?: string | null; // 읽은 텍스트. null이면 읽을 수 없는 형식
  truncated?: boolean;
}

export const MAX_ATTACHMENTS = 4;
// 모델은 사진을 정해진 해상도로 줄여서 보고(image_max_tokens 256), 원본을 넘겨도 답은 같다.
// 원본(1200만 화소)을 넘기면 네이티브에서 풀 때 메모리를 많이 쓰고 느려서, 미리 긴 변 1024px로 줄인다.
// 글씨 읽기가 중요해지면 1536px 정도로 올리고 LlamaEngine의 image_max_tokens도 함께 올릴 것.
const IMAGE_MAX_EDGE = 1024;
const IMAGE_QUALITY = 0.8;
const TEXT_LIMIT = 3000; // 글자. 컨텍스트가 4096 토큰이라 길게 넣을 수 없다
const TEXT_FILE_MAX_BYTES = 512 * 1024;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|log|ya?ml|ini|conf|srt|vtt|html?|css|js|jsx|ts|tsx|py|java|kt|swift|c|cc|cpp|h|hpp|go|rs|rb|php|sh|sql)$/i;

const newId = () => `a${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

function isTextLike(name: string, mime?: string) {
  if (mime?.startsWith('text/')) return true;
  if (mime && /(json|xml|csv|yaml|javascript|x-sh|sql)/.test(mime)) return true;
  return TEXT_EXT.test(name);
}

async function readText(uri: string, size?: number): Promise<{ text: string | null; truncated: boolean }> {
  if (size && size > TEXT_FILE_MAX_BYTES * 4) return { text: null, truncated: false };
  try {
    const all = await FileSystem.readAsStringAsync(uri);
    return { text: all.slice(0, TEXT_LIMIT), truncated: all.length > TEXT_LIMIT };
  } catch {
    return { text: null, truncated: false };
  }
}

// 긴 변을 IMAGE_MAX_EDGE 이하로 줄여 JPEG로 저장한다. 이미 작으면 다시 저장만 한다(HEIC·PNG도 JPEG로 맞춤).
// 실패하면 원본을 그대로 쓴다.
async function shrinkImage(uri: string): Promise<{ uri: string; size?: number }> {
  try {
    const first = await ImageManipulator.manipulate(uri).renderAsync();
    const long = Math.max(first.width, first.height);
    const img =
      long > IMAGE_MAX_EDGE
        ? await ImageManipulator.manipulate(uri)
            .resize(first.width >= first.height ? { width: IMAGE_MAX_EDGE } : { height: IMAGE_MAX_EDGE })
            .renderAsync()
        : first;
    const saved = await img.saveAsync({ compress: IMAGE_QUALITY, format: SaveFormat.JPEG });
    const info = await FileSystem.getInfoAsync(saved.uri);
    return { uri: saved.uri, size: info.exists ? info.size : undefined };
  } catch {
    return { uri };
  }
}

async function toImageAttachment(uri: string, name: string | null | undefined, size?: number): Promise<Attachment> {
  const small = await shrinkImage(uri);
  return {
    id: newId(),
    kind: 'image',
    uri: small.uri,
    name: name ?? `${L('사진', 'Photo')}_${new Date().toLocaleTimeString()}.jpg`,
    mime: 'image/jpeg',
    size: small.size ?? size,
  };
}

const fromImageAsset = (a: ImagePicker.ImagePickerAsset) => toImageAttachment(a.uri, a.fileName, a.fileSize);

// 앱 안 카메라(CameraModal)로 찍은 사진
export async function fromCameraShot(uri: string): Promise<Attachment> {
  return toImageAttachment(uri, `${L('사진', 'Photo')}_${new Date().toLocaleTimeString()}.jpg`);
}

// 사진·파일 선택기로 넘어가 있는 동안 Android가 앱을 꺼 버릴 수 있다(모델이 메모리를 많이 써서).
// 넘어가기 전에 표시해 두고, 다시 켜졌을 때 선택 결과를 되찾는다.
const PENDING_KEY = 'attach.pending';
export interface PendingPick {
  kind: 'photos' | 'files';
  draft: string; // 입력창에 쓰던 글
  at: number;
}

export async function markPending(kind: PendingPick['kind'], draft: string) {
  await kvSet(PENDING_KEY, JSON.stringify({ kind, draft, at: Date.now() } satisfies PendingPick));
}

export async function clearPending() {
  await kvSet(PENDING_KEY, '');
}

// 앱이 다시 켜졌을 때 부른다. 사진은 선택 결과를 되찾을 수 있고, 파일은 되찾을 수 없다(다시 골라야 함).
export async function recoverPending(): Promise<{ pick: PendingPick; attachments: Attachment[] } | null> {
  const v = await kvGet(PENDING_KEY);
  if (!v) return null;
  await clearPending();
  let pick: PendingPick;
  try {
    pick = JSON.parse(v);
  } catch {
    return null;
  }
  if (Date.now() - pick.at > 30 * 60_000) return null; // 오래된 표시는 무시
  let attachments: Attachment[] = [];
  // 선택기로 넘어가며 앱이 꺼지는 문제와 결과 되찾기는 Android에만 있다
  if (pick.kind === 'photos' && Platform.OS === 'android') {
    const r = await ImagePicker.getPendingResultAsync();
    if (r && 'assets' in r && !r.canceled && r.assets) {
      attachments = await Promise.all(r.assets.slice(0, MAX_ATTACHMENTS).map(fromImageAsset));
    }
  }
  return { pick, attachments };
}

export async function pickPhotos(limit: number): Promise<Attachment[] | string> {
  // Android 13+는 시스템 사진 선택기를 써서 저장소 권한이 필요 없다
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 1,
  });
  if (r.canceled) return [];
  return Promise.all(r.assets.slice(0, limit).map(fromImageAsset));
}

export async function pickFiles(limit: number): Promise<Attachment[] | string> {
  const r = await DocumentPicker.getDocumentAsync({ multiple: limit > 1, copyToCacheDirectory: true, type: '*/*' });
  if (r.canceled) return [];
  const out: Attachment[] = [];
  for (const a of r.assets.slice(0, limit)) {
    if (a.mimeType?.startsWith('image/')) {
      out.push(await toImageAttachment(a.uri, a.name, a.size));
      continue;
    }
    const base: Attachment = { id: newId(), kind: 'file', uri: a.uri, name: a.name, mime: a.mimeType, size: a.size, text: null };
    if (isTextLike(a.name, a.mimeType)) Object.assign(base, await readText(a.uri, a.size));
    out.push(base);
  }
  return out;
}

export function sizeText(bytes?: number) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)}MB`;
}

// 모델에게 넘길 사용자 메시지를 만든다. canSeeImages가 false면 사진은 넘기지 않고, 못 본다고 말하게 한다.
export function buildUserMessage(userText: string, attachments: Attachment[], canSeeImages: boolean) {
  const images = attachments.filter((a) => a.kind === 'image');
  const files = attachments.filter((a) => a.kind === 'file');
  const parts: string[] = [userText.trim() || '(글 없이 첨부만 보냄. 첨부한 것에 대해 알맞게 답해)'];

  if (images.length) {
    parts.push(
      canSeeImages
        ? `[사진 ${images.length}장 첨부됨. 사진을 직접 보고 답해]`
        : `[사진 ${images.length}장 첨부됨. 하지만 지금은 이미지 이해 파일이 없어서 사진을 볼 수 없어. 사진 내용을 지어내지 말고 볼 수 없다고 말한 뒤, 설정 > 모델에서 "이미지 이해" 파일을 받으면 볼 수 있다고 안내해]`,
    );
  }
  for (const f of files) {
    if (f.text) {
      parts.push(`--- 첨부 파일: ${f.name}${f.truncated ? ` (앞 ${TEXT_LIMIT}자만)` : ''} ---\n${f.text}\n--- 끝 ---`);
    } else {
      parts.push(`[첨부 파일: ${f.name} (${f.mime ?? '형식 모름'}). 이 앱은 이 형식의 내용을 읽을 수 없어. 내용을 지어내지 말고 못 읽는다고 말해. 텍스트 파일(txt, csv, json 등)이나 사진은 읽을 수 있어]`);
    }
  }
  return {
    content: parts.join('\n\n'),
    images: canSeeImages ? images.map((a) => a.uri) : [],
  };
}

// 대화 기록과 DB에 남길 짧은 표시(파일 내용은 넣지 않는다)
export function attachmentSummary(attachments: Attachment[]) {
  if (!attachments.length) return '';
  return `[${L('첨부', 'Attached')}: ${attachments.map((a) => (a.kind === 'image' ? `🖼️ ${a.name}` : `📎 ${a.name}`)).join(', ')}]`;
}
