import * as FileSystem from 'expo-file-system/legacy';
import { assertAllowed, recordEgress } from '../privacy/egress';
import type { ModelEntry } from './catalog';

const MODEL_DIR = `${FileSystem.documentDirectory}models/`;

export function modelPath(m: ModelEntry) {
  return `${MODEL_DIR}${m.fileName}`;
}

export async function isDownloaded(m: ModelEntry) {
  const info = await FileSystem.getInfoAsync(modelPath(m));
  return info.exists && (info.size ?? 0) > 100 * 1024 * 1024;
}

export interface DownloadHandle {
  promise: Promise<string>;
  pause: () => Promise<void>;
}

// 이어받기: 일시정지하면 재개 정보를 파일로 저장해 두고, 다음 호출 때 이어서 받는다.
export function downloadModel(
  m: ModelEntry,
  onProgress: (receivedBytes: number, totalBytes: number) => void,
): DownloadHandle {
  const host = assertAllowed(m.url, 'model_download');
  const target = modelPath(m);
  const resumeFile = `${target}.resume`;
  let task: FileSystem.DownloadResumable | null = null;

  const cb = (p: FileSystem.DownloadProgressData) =>
    onProgress(p.totalBytesWritten, p.totalBytesExpectedToWrite);

  const promise = (async () => {
    await FileSystem.makeDirectoryAsync(MODEL_DIR, { intermediates: true });

    const saved = await FileSystem.getInfoAsync(resumeFile);
    let result: FileSystem.FileSystemDownloadResult | undefined;
    if (saved.exists) {
      const snapshot = JSON.parse(await FileSystem.readAsStringAsync(resumeFile));
      task = new FileSystem.DownloadResumable(snapshot.url, snapshot.fileUri, snapshot.options, cb, snapshot.resumeData);
      result = await task.resumeAsync();
    } else {
      task = FileSystem.createDownloadResumable(m.url, target, {}, cb);
      result = await task.downloadAsync();
    }

    if (!result) throw new Error('다운로드가 일시정지됐어요.');
    if (result.status < 200 || result.status >= 300) {
      await FileSystem.deleteAsync(target, { idempotent: true });
      throw new Error(`다운로드 실패 (HTTP ${result.status})`);
    }
    await FileSystem.deleteAsync(resumeFile, { idempotent: true });
    // TODO: m.sha256이 있으면 해시 검증. 수 GB 파일이라 네이티브 쪽에서 스트리밍으로 계산해야 한다.

    await recordEgress({
      host,
      purpose: 'model_download',
      description: `모델 다운로드: ${m.name}`,
      bytesOut: 0,
      containsPersonal: false,
    });
    return target;
  })();

  return {
    promise,
    pause: async () => {
      if (!task) return;
      const snapshot = await task.pauseAsync();
      await FileSystem.writeAsStringAsync(resumeFile, JSON.stringify(snapshot));
    },
  };
}

export async function deleteModel(m: ModelEntry) {
  await FileSystem.deleteAsync(modelPath(m), { idempotent: true });
  await FileSystem.deleteAsync(`${modelPath(m)}.resume`, { idempotent: true });
}
