import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, renameSync, rmSync, statSync } from 'node:fs';
import * as os from 'node:os';
import { join } from 'node:path';
import { MODEL_CATALOG, fitFor, pickRecommended, type ModelEntry } from '../../../src/models/catalog';
import { assertAllowed, recordEgress } from '../../../src/privacy/egress';
import { getFreeDiskStorageAsync } from '../shims/expo-file-system';
import { modelsDir } from '../shims/paths';

// 모델 파일 받기(PC). 폰과 같은 카탈로그·같은 허용 주소(huggingface.co)를 쓰고, 받은 것은 송신 기록에 남긴다.
// PC에서는 받은 뒤 sha256도 확인한다.
const GB = 1024 ** 3;
export const modelFile = (m: ModelEntry) => join(modelsDir(), m.fileName);
export const visionFile = (m: ModelEntry) => (m.vision ? join(modelsDir(), m.vision.fileName) : '');
export const hasModel = (m: ModelEntry) => existsSync(modelFile(m));
export const hasVision = (m: ModelEntry) => !!m.vision && existsSync(visionFile(m));

export async function deviceSpec() {
  const free = await getFreeDiskStorageAsync();
  return { modelName: `${os.cpus()[0]?.model?.trim() ?? 'PC'}`, cores: os.cpus().length, totalRamGB: Math.ceil(os.totalmem() / GB), freeDiskGB: Math.floor((free / GB) * 10) / 10 };
}

export async function modelList() {
  const spec = await deviceSpec();
  const rec = pickRecommended(spec.totalRamGB, spec.freeDiskGB);
  return {
    spec,
    models: MODEL_CATALOG.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      sizeGB: m.approxSizeGB,
      license: m.license,
      fit: fitFor(m, spec.totalRamGB, spec.freeDiskGB),
      recommended: rec?.id === m.id,
      downloaded: hasModel(m),
      vision: m.vision ? { sizeMB: m.vision.approxSizeMB, downloaded: hasVision(m) } : null,
    })),
  };
}

const active = new Map<string, AbortController>();
export const cancelDownload = (key: string) => active.get(key)?.abort();

async function sha256Of(path: string): Promise<string> {
  const h = createHash('sha256');
  await new Promise<void>((resolve, reject) => createReadStream(path).on('data', (d) => h.update(d)).on('end', () => resolve()).on('error', reject));
  return h.digest('hex');
}

// 이어받기: 받던 파일(.part)이 있으면 그 뒤부터 받는다
async function download(key: string, url: string, dest: string, sha256: string | undefined, label: string, onProgress: (got: number, total: number) => void) {
  if (active.has(key)) throw new Error('already downloading');
  const host = assertAllowed(url, 'model_download');
  const part = `${dest}.part`;
  const have = existsSync(part) ? statSync(part).size : 0;
  const ac = new AbortController();
  active.set(key, ac);
  try {
    const res = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: ac.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const resumed = res.status === 206;
    const total = Number(res.headers.get('content-length') ?? 0) + (resumed ? have : 0);
    let got = resumed ? have : 0;
    const out = createWriteStream(part, { flags: resumed ? 'a' : 'w' });
    const reader = res.body.getReader();
    let last = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
      if (Date.now() - last > 250) {
        last = Date.now();
        onProgress(got, total);
      }
    }
    await new Promise<void>((r) => out.end(() => r()));
    onProgress(got, total);
    if (sha256) {
      const sum = await sha256Of(part);
      if (sum !== sha256) {
        rmSync(part, { force: true });
        throw new Error('The downloaded file did not match the expected checksum, so it was deleted. Please download again.');
      }
    }
    renameSync(part, dest);
    await recordEgress({ host, purpose: 'model_download', description: label, bytesOut: 0, containsPersonal: false });
  } finally {
    active.delete(key);
  }
}

export const findModel = (id: string) => MODEL_CATALOG.find((m) => m.id === id) ?? null;
export function downloadModelFile(m: ModelEntry, onProgress: (got: number, total: number) => void) {
  return download(m.id, m.url, modelFile(m), m.sha256, `model ${m.name}`, onProgress);
}
export function downloadVisionFile(m: ModelEntry, onProgress: (got: number, total: number) => void) {
  if (!m.vision) throw new Error('no vision file');
  return download(`${m.id}:vision`, m.vision.url, visionFile(m), m.vision.sha256, `image understanding file for ${m.name}`, onProgress);
}
export function deleteModelFiles(m: ModelEntry, visionOnly = false) {
  if (m.vision) rmSync(visionFile(m), { force: true });
  if (!visionOnly) rmSync(modelFile(m), { force: true });
}
