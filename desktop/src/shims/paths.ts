import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// 앱 데이터 폴더(DB, 모델, 만든 그림). 개발·시험 때는 MYMYAI_DATA로 정하고, 설치판은 사용자 데이터 폴더를 쓴다.
let dir: string | null = null;
export function dataDir(): string {
  if (dir) return dir;
  let d = process.env.MYMYAI_DATA;
  if (!d) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require('electron');
    d = app.getPath('userData') as string;
  }
  mkdirSync(d, { recursive: true });
  dir = d;
  return d;
}
export const modelsDir = () => {
  const d = process.env.MYMYAI_MODELS || join(dataDir(), 'models');
  mkdirSync(d, { recursive: true });
  return d;
};
