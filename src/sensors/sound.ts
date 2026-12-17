import { L } from '../i18n';
import * as FileSystem from 'expo-file-system/legacy';
import {
  AudioModule,
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';

// 소리 크기 측정. 마이크로 녹음을 켜고 음량(metering)만 읽는다. 녹음 파일은 쓰고 바로 지운다.
// 음성 인식은 하지 않고, 소리 내용도 저장하지 않는다.
// 값은 dBFS(0이 최대, 작을수록 조용함)라서 보정된 소음계 값이 아니다. 대략적인 dB로 바꿔 보여준다.

const RESTART_MS = 5 * 60 * 1000; // 오래 지켜볼 때 녹음 파일이 커지지 않게 5분마다 새로 시작한다

export async function ensureMicPermission(): Promise<boolean> {
  const cur = await getRecordingPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await requestRecordingPermissionsAsync()).granted;
}

// dBFS → 대략적인 소리 크기(dB). 폰마다 마이크 감도가 달라 ±10dB 정도 틀릴 수 있다
export const approxDb = (dbfs: number) => Math.max(0, Math.round(dbfs + 90));

export function soundLabel(db: number) {
  if (db < 35) return L('아주 조용함(도서관)', 'Very quiet (library)');
  if (db < 50) return L('조용함(조용한 사무실)', 'Quiet (quiet office)');
  if (db < 65) return L('보통(대화)', 'Moderate (conversation)');
  if (db < 80) return L('시끄러움(번화가·청소기)', 'Loud (busy street, vacuum cleaner)');
  return L('매우 시끄러움(지하철·공사장)', 'Very loud (subway, construction site)');
}

async function deleteQuietly(uri: string | null | undefined) {
  if (!uri) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // 지우지 못해도 캐시 폴더라 OS가 정리한다
  }
}

// 음량을 주기적으로 넘겨준다. 돌려받은 함수를 부르면 녹음을 멈추고 파일을 지운다.
export async function startSoundMeter(onLevel: (db: number) => void, intervalMs = 200): Promise<() => void> {
  try {
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
  } catch {
    // Android에서는 필요 없을 수 있다
  }
  let stopped = false;
  let rec: InstanceType<typeof AudioModule.AudioRecorder> | null = null;
  let startedAt = 0;

  const begin = async () => {
    const r = new AudioModule.AudioRecorder({ ...RecordingPresets.LOW_QUALITY, isMeteringEnabled: true });
    await r.prepareToRecordAsync();
    r.record();
    rec = r;
    startedAt = Date.now();
  };
  const end = async (r: typeof rec) => {
    if (!r) return;
    try {
      await r.stop();
    } catch {}
    await deleteQuietly(r.uri);
    try {
      r.release();
    } catch {}
  };

  await begin();
  const timer = setInterval(() => {
    if (stopped || !rec) return;
    const m = rec.getStatus().metering;
    if (typeof m === 'number' && Number.isFinite(m)) onLevel(approxDb(m));
    if (Date.now() - startedAt > RESTART_MS) {
      const old = rec;
      rec = null;
      void end(old).then(() => (stopped ? undefined : begin()));
    }
  }, intervalMs);

  return () => {
    stopped = true;
    clearInterval(timer);
    const r = rec;
    rec = null;
    void end(r);
  };
}

// 몇 초 동안 재서 평균·최대를 돌려준다
export async function measureSound(seconds = 3): Promise<{ avg: number; max: number; min: number } | null> {
  const values: number[] = [];
  const stop = await startSoundMeter((db) => values.push(db), 100);
  await new Promise((r) => setTimeout(r, Math.min(10, Math.max(1, seconds)) * 1000));
  stop();
  if (!values.length) return null;
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  return { avg, max: Math.max(...values), min: Math.min(...values) };
}
