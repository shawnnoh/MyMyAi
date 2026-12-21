import * as fs from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dataDir } from './paths';

// expo-file-system/legacy 자리: 공유 코드가 쓰는 함수만 Node fs로 낸다
const asPath = (uri: string) => (uri.startsWith('file:') ? fileURLToPath(uri) : uri);
export const documentDirectory = `${pathToFileURL(dataDir()).href}/`;
export const cacheDirectory = `${pathToFileURL(dataDir()).href}/cache/`;
export const EncodingType = { UTF8: 'utf8', Base64: 'base64' } as const;

export async function getInfoAsync(uri: string) {
  try {
    const st = fs.statSync(asPath(uri));
    return { exists: true, isDirectory: st.isDirectory(), size: st.size, uri, modificationTime: st.mtimeMs / 1000 };
  } catch {
    return { exists: false, isDirectory: false, uri };
  }
}
export async function makeDirectoryAsync(uri: string, _o?: { intermediates?: boolean }) {
  fs.mkdirSync(asPath(uri), { recursive: true });
}
export async function writeAsStringAsync(uri: string, data: string, o?: { encoding?: string }) {
  const p = asPath(uri);
  fs.mkdirSync(dirname(p), { recursive: true });
  fs.writeFileSync(p, o?.encoding === 'base64' ? Buffer.from(data, 'base64') : data);
}
export async function readAsStringAsync(uri: string, o?: { encoding?: string; length?: number; position?: number }) {
  const buf = fs.readFileSync(asPath(uri));
  return o?.encoding === 'base64' ? buf.toString('base64') : buf.toString('utf8');
}
export async function deleteAsync(uri: string, _o?: { idempotent?: boolean }) {
  fs.rmSync(asPath(uri), { recursive: true, force: true });
}
export async function copyAsync({ from, to }: { from: string; to: string }) {
  fs.mkdirSync(dirname(asPath(to)), { recursive: true });
  fs.copyFileSync(asPath(from), asPath(to));
}
export async function moveAsync({ from, to }: { from: string; to: string }) {
  fs.mkdirSync(dirname(asPath(to)), { recursive: true });
  fs.renameSync(asPath(from), asPath(to));
}
export async function getFreeDiskStorageAsync() {
  const s = fs.statfsSync(dataDir());
  return Number(s.bavail) * Number(s.bsize);
}
// 폰의 폴더 고르기·이어받기는 PC에서 쓰지 않는다(PC는 저장 창과 자체 다운로더를 쓴다)
export const StorageAccessFramework = {};
export const createDownloadResumable = () => {
  throw new Error('not used on desktop');
};
