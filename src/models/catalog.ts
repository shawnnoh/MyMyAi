import { L } from '../i18n';

// 모델 카탈로그. 앱에 내장하고, 나중에 서명된 원격 JSON으로 갱신한다.
//
// 2026-12-16 Hugging Face API(ggml-org 저장소 파일 목록)로 파일 이름, 크기, sha256을 확인했다.
// ggml-org 저장소에는 Q4_K_M이 없고 Q4_0, Q8_0, BF16만 있다. Q4_0은 ARM CPU에서 빠르게 돌도록 재배치되는 형식이다.
// sha256은 아직 앱에서 검증하지 않는다(download.ts의 TODO).

export interface ModelEntry {
  id: string;
  name: string;
  description: string;
  url: string;
  fileName: string;
  approxSizeGB: number; // 안내용. 실제 크기는 다운로드 시 서버가 알려주는 값을 쓴다
  minTotalRamGB: number;
  sha256?: string;
  license: string;
  // 이미지 이해용 파일(mmproj). 있으면 첨부한 사진을 모델이 볼 수 있다. 2026-12-16 HF API로 크기·sha256 확인
  vision?: { url: string; fileName: string; approxSizeMB: number; sha256: string };
}

export const MODEL_CATALOG: ModelEntry[] = [
  {
    id: 'gemma-4-e2b-q4',
    name: 'Gemma 4 E2B',
    get description() {
      return L('가벼운 모델. RAM 8GB 기기에 권장', 'Lightweight model. Recommended for devices with 8GB RAM');
    },
    url: 'https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_0.gguf',
    fileName: 'gemma-4-E2B-it-Q4_0.gguf',
    approxSizeGB: 2.8, // 2,841,481,184 bytes
    sha256: '8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52',
    vision: {
      url: 'https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF/resolve/main/mmproj-gemma-4-E2B-it-Q8_0.gguf',
      fileName: 'mmproj-gemma-4-E2B-it-Q8_0.gguf',
      approxSizeMB: 557, // 557,368,096 bytes
      sha256: '042cc2561806cd3b5cb5efb25cab76911e3100c43cc09d854904f921924b1429',
    },
    minTotalRamGB: 6,
    license: 'Apache-2.0',
  },
  {
    id: 'gemma-4-e4b-q4',
    name: 'Gemma 4 E4B',
    get description() {
      return L('더 똑똑한 모델. RAM 12GB 이상 기기에 권장', 'Smarter model. Recommended for devices with 12GB+ RAM');
    },
    url: 'https://huggingface.co/ggml-org/gemma-4-E4B-it-GGUF/resolve/main/gemma-4-E4B-it-Q4_0.gguf',
    fileName: 'gemma-4-E4B-it-Q4_0.gguf',
    approxSizeGB: 4.6, // 4,590,807,392 bytes
    sha256: 'a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2',
    vision: {
      url: 'https://huggingface.co/ggml-org/gemma-4-E4B-it-GGUF/resolve/main/mmproj-gemma-4-E4B-it-Q8_0.gguf',
      fileName: 'mmproj-gemma-4-E4B-it-Q8_0.gguf',
      approxSizeMB: 560, // 559,874,848 bytes
      sha256: '9257f21a0f5358204b4a612cff83fad2e56412f4f607f0049331ce60c0cf9d34',
    },
    minTotalRamGB: 12,
    license: 'Apache-2.0',
  },
];

export type Fit = 'recommended' | 'ok' | 'tight' | 'no';

export function fitFor(model: ModelEntry, totalRamGB: number, freeDiskGB: number): Fit {
  if (freeDiskGB < model.approxSizeGB + 1) return 'no';
  if (totalRamGB < model.minTotalRamGB) return totalRamGB >= model.minTotalRamGB - 2 ? 'tight' : 'no';
  return 'ok';
}

// 사양에 맞는 모델 하나를 고른다: 무리 없이 돌아가는 것 중 가장 큰 모델.
export function pickRecommended(totalRamGB: number, freeDiskGB: number): ModelEntry | null {
  const ok = MODEL_CATALOG.filter((m) => fitFor(m, totalRamGB, freeDiskGB) === 'ok');
  if (ok.length) return ok[ok.length - 1];
  const tight = MODEL_CATALOG.filter((m) => fitFor(m, totalRamGB, freeDiskGB) === 'tight');
  return tight[0] ?? null;
}

export const FIT_LABEL: Record<Fit, string> = {
  get recommended() { return L('추천', 'Recommended'); },
  get ok() { return L('쾌적', 'Smooth'); },
  get tight() { return L('빠듯함', 'Tight'); },
  get no() { return L('이 기기에서는 어려움', 'Hard on this device'); },
};
