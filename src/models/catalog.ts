// 모델 카탈로그. 앱에 내장하고, 나중에 서명된 원격 JSON으로 갱신한다.
//
// 확인 필요: 아래 저장소·파일 이름과 용량은 2026-12 기준 검색 결과에서 가져온 값이다.
// E4B는 검색으로 확인했고, E2B는 같은 명명 규칙을 따른다고 가정했다. 빌드 전에 실제 URL을 열어 확인할 것.
// sha256은 비어 있으면 검증을 건너뛴다. 배포 전에 반드시 채울 것.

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
}

export const MODEL_CATALOG: ModelEntry[] = [
  {
    id: 'gemma-4-e2b-q4',
    name: 'Gemma 4 E2B',
    description: '가벼운 모델. RAM 8GB 기기에 권장',
    url: 'https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf',
    fileName: 'gemma-4-E2B-it-Q4_K_M.gguf',
    approxSizeGB: 3.1,
    minTotalRamGB: 6,
    license: 'Apache-2.0',
  },
  {
    id: 'gemma-4-e4b-q4',
    name: 'Gemma 4 E4B',
    description: '더 똑똑한 모델. RAM 12GB 이상 기기에 권장',
    url: 'https://huggingface.co/ggml-org/gemma-4-E4B-it-GGUF/resolve/main/gemma-4-E4B-it-Q4_K_M.gguf',
    fileName: 'gemma-4-E4B-it-Q4_K_M.gguf',
    approxSizeGB: 5.4,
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
  recommended: '추천',
  ok: '쾌적',
  tight: '빠듯함',
  no: '이 기기에서는 어려움',
};
