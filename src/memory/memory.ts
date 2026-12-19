import * as Device from 'expo-device';
import { kvGet, kvSet } from '../store/db';
import { L, isEn } from '../i18n';
import { profileDefaults, profileFallback, prompt } from '../config/config';

// 메모리: 대화할 때마다 시스템 프롬프트에 깔리는 "기억".
// - 프로필(profile): 에이전트 이름, 내 이름, 말투. 기본값이 있고 수정만 된다(삭제 안 됨).
// - 메모(note): 대화 중에 모델이 memory_save로 넣거나, 설정 > 메모리에서 사용자가 직접 넣는다.
// 전부 폰 안 SQLite(kv)에만 저장되고, 설정 > 메모리에서 보고·고치고·지울 수 있다(원칙 5).

export type ProfileKey = 'agent_name' | 'user_name' | 'tone';

export interface MemoryNote {
  id: string;
  text: string;
  type?: 'rule' | 'fact'; // rule: 앞으로 지킬 지시, fact: 알고 있을 사실. 없으면 fact
  source: 'user' | 'chat'; // 직접 입력 / 대화 중 저장
  createdAt: number;
}

export interface MemoryState {
  profile: Record<ProfileKey, string>;
  notes: MemoryNote[];
}

export const PROFILE_FIELDS: { key: ProfileKey; label: string; hint: string }[] = [
  { key: 'agent_name', get label() { return L('에이전트 이름', 'Agent name'); }, get hint() { return L('예: 마이마이', 'e.g. MyMy'); } },
  { key: 'user_name', get label() { return L('내 이름', 'My name'); }, get hint() { return L('예: 숀', 'e.g. Shawn'); } },
  { key: 'tone', get label() { return L('말투', 'Tone'); }, get hint() { return L('예: 친절한 존댓말, 편한 반말', 'e.g. Friendly and polite, casual'); } },
];

export const MAX_NOTES = 50;
const PROMPT_NOTES = 30; // 프롬프트에 넣는 메모 수. 폰에서는 입력이 길면 첫 응답이 느려진다
const NOTE_MAX_CHARS = 200;
const KV_KEY = 'memory.v1';

// 폰에 설정된 기기 이름에서 사용자 이름을 추정한다. 예: "숀의 Galaxy S22 Ultra", "Shawn's S22" → 숀 / Shawn
// 이름이 없는 기본값("Galaxy S22 Ultra")이면 빈 값으로 둔다. 연락처·계정은 읽지 않는다.
export function nameFromDevice(deviceName: string | null | undefined): string {
  if (!deviceName) return '';
  const m = deviceName.trim().match(/^(.{1,20}?)\s*(?:의|'s|’s)\s+\S/);
  return m ? m[1].trim() : '';
}

function defaults(): MemoryState {
  return {
    profile: {
      // 기본값은 src/config/profile.md(user_name이 비면 기기 이름에서 추정)
      agent_name: L(profileDefaults('ko').agent_name ?? '', profileDefaults('en').agent_name ?? ''),
      user_name: L(profileDefaults('ko').user_name ?? '', profileDefaults('en').user_name ?? '') || nameFromDevice(Device.deviceName),
      tone: L(profileDefaults('ko').tone ?? '', profileDefaults('en').tone ?? ''),
    },
    notes: [],
  };
}

let state: MemoryState = defaults();
const listeners = new Set<(s: MemoryState) => void>();

async function persist() {
  await kvSet(KV_KEY, JSON.stringify(state));
  for (const l of listeners) l(state);
}

export async function loadMemory() {
  const v = await kvGet(KV_KEY);
  if (!v) {
    state = defaults(); // 저장된 것이 없으면 profile.md(가져온 것 포함) 기본값으로
    return;
  }
  try {
    const saved = JSON.parse(v) as Partial<MemoryState>;
    const d = defaults();
    state = { profile: { ...d.profile, ...saved.profile }, notes: saved.notes ?? [] };
  } catch {
    // 깨진 값이면 기본값으로 둔다
  }
}

export function getMemory() {
  return state;
}

export function onMemoryChange(cb: (s: MemoryState) => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export async function setProfile(key: ProfileKey, value: string) {
  state = { ...state, profile: { ...state.profile, [key]: value.trim().slice(0, 60) } };
  await persist();
}

export async function addNote(
  text: string,
  source: MemoryNote['source'],
  type: NonNullable<MemoryNote['type']> = 'fact',
): Promise<{ ok: boolean; reason?: string }> {
  const t = text.trim().replace(/\s+/g, ' ').slice(0, NOTE_MAX_CHARS);
  if (!t) return { ok: false, reason: L('빈 내용은 저장하지 않아요.', "Empty notes aren't saved.") };
  if (state.notes.some((n) => n.text === t)) return { ok: true, reason: L('이미 기억하고 있어요.', 'Already remembered.') };
  if (state.notes.length >= MAX_NOTES) return { ok: false, reason: L(`메모리는 ${MAX_NOTES}개까지예요. 설정 > 메모리에서 정리해 주세요.`, `Memory holds up to ${MAX_NOTES} notes. Please clean up in Settings > Memory.`) };
  const note: MemoryNote = { id: `m${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: t, type, source, createdAt: Date.now() };
  state = { ...state, notes: [...state.notes, note] };
  await persist();
  return { ok: true };
}

export async function updateNote(id: string, text: string) {
  const t = text.trim().slice(0, NOTE_MAX_CHARS);
  if (!t) return deleteNote(id);
  state = { ...state, notes: state.notes.map((n) => (n.id === id ? { ...n, text: t } : n)) };
  await persist();
}

export async function setNoteType(id: string, type: NonNullable<MemoryNote['type']>) {
  state = { ...state, notes: state.notes.map((n) => (n.id === id ? { ...n, type } : n)) };
  await persist();
}

export async function deleteNote(id: string) {
  state = { ...state, notes: state.notes.filter((n) => n.id !== id) };
  await persist();
}

export async function resetMemory(keepNotes: boolean) {
  state = { profile: defaults().profile, notes: keepNotes ? state.notes : [] };
  await persist();
}

// 말투가 반말인지. 바로 실행 답("나침반을 켤게")을 말투에 맞출 때 쓴다.
export function isCasualTone() {
  return /(반말|편하게|친구)/.test(state.profile.tone);
}

// 반말로 쓴 짧은 답을 존댓말로 바꾼다. 바로 실행 답 정도의 단순한 문장만 대상이다.
export function applyTone(text: string) {
  if (isEn()) return text;
  if (isCasualTone()) return text;
  return text
    .replace(/알려줄게/g, '알려드릴게')
    .replace(/(어|게|해|야)([.!?])(?=\s|$)/g, (_, e: string, p: string) => `${e === '야' ? '예' : e}요${p}`);
}

// 시스템 프롬프트에 넣을 메모리 블록
export function memoryPrompt() {
  const p = state.profile;
  // 문구는 src/config/prompts.md의 memory_*
  const lines = [prompt('memory_header')];
  lines.push(prompt('memory_agent_name', { name: p.agent_name || profileFallback('agent_name') }));
  lines.push(prompt('memory_user_name', { name: p.user_name || '(unknown)' }));
  lines.push(prompt('memory_tone', { tone: p.tone || profileFallback('tone') }));
  const notes = state.notes.slice(-PROMPT_NOTES);
  const rules = notes.filter((n) => n.type === 'rule');
  const facts = notes.filter((n) => n.type !== 'rule');
  if (rules.length) {
    lines.push(prompt('memory_rules'));
    for (const n of rules) lines.push(`  · ${n.text}`);
  }
  if (facts.length) {
    lines.push(prompt('memory_facts'));
    for (const n of facts) lines.push(`  · ${n.text}`);
  }
  return lines.join('\n');
}

// 받침에 맞는 조사. 예: withJosa('반말', '을', '를') → '반말을'
export function withJosa(word: string, withBatchim: string, without: string) {
  const ch = word.trim().replace(/["'’”)\]]+$/, '').slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return `${word}${withBatchim}(${without})`; // 한글이 아니면 둘 다 보여준다
  return `${word}${code % 28 ? withBatchim : without}`;
}

// 답 밑에 작게 붙일 안내 문구
export function savedFootnote(text: string) {
  const short = text.length > 40 ? `${text.slice(0, 40)}…` : text;
  if (isEn()) return `🧠 Remembered ‘${short}’`;
  return `🧠 ${withJosa(`‘${short}’`, '을', '를')} 기억했어요`;
}
