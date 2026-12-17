import { L, isEn } from '../i18n';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { ensureMicPermission } from './sound';

// 튜너(modules/pitch). 소리는 폰 안 메모리에서만 쓰고 주파수 숫자만 받는다.
type PitchEvent = { hz: number; clarity: number; dbfs: number };
interface PitchNative {
  start(): boolean;
  stop(): void;
  addListener(event: 'onPitch', cb: (e: PitchEvent) => void): { remove: () => void };
}

const native = requireOptionalNativeModule<PitchNative>('MyMyPitch');

export const isPitchAvailable = () => !!native;

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SOLFEGE_EN = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Ti'];
const SOLFEGE = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];

export interface Note {
  name: string; // A4
  solfege: string; // 라
  cents: number; // -50 ~ +50
  target: number; // 그 음의 정확한 Hz
}

export function noteOf(hz: number, a4 = 440): Note {
  const midi = 69 + 12 * Math.log2(hz / a4);
  const n = Math.round(midi);
  const idx = ((n % 12) + 12) % 12;
  return {
    name: `${NAMES[idx]}${Math.floor(n / 12) - 1}`,
    solfege: (isEn() ? SOLFEGE_EN : SOLFEGE)[idx],
    cents: Math.round((midi - n) * 100),
    target: a4 * Math.pow(2, (n - 69) / 12),
  };
}

// 음 높이를 지켜본다. 튀는 값은 최근 5개 중간값으로 누른다
export async function watchPitch(cb: (hz: number | null, dbfs: number) => void): Promise<() => void> {
  if (!native) throw new Error(L('이 기기에서는 튜너를 쓸 수 없어요.', "The tuner isn't available on this device."));
  if (!(await ensureMicPermission())) throw new Error(L('마이크 권한이 없어서 튜너를 켤 수 없어요. 목록의 "권한 요청"을 눌러 주세요.', 'The tuner needs microphone permission. Tap "Request permission" in the list.'));
  const recent: number[] = [];
  let silent = 0;
  const sub = native.addListener('onPitch', (e) => {
    if (e.hz > 0 && e.clarity > 0.8) {
      silent = 0;
      recent.push(e.hz);
      if (recent.length > 5) recent.shift();
      const sorted = [...recent].sort((a, b) => a - b);
      cb(sorted[Math.floor(sorted.length / 2)], e.dbfs);
    } else if (++silent > 6) {
      // 0.3초쯤 소리가 없으면 비운다
      recent.length = 0;
      cb(null, e.dbfs);
    }
  });
  native.start();
  return () => {
    sub.remove();
    native.stop();
  };
}
