import { kvGet, kvSet } from '../store/db';

// 센서별 "AI 사용 허용" 설정. 사용자가 끈 센서를 쓰는 명령은 LLM 도구 목록에서 빠지고, 실행도 막힌다.
// OS 권한과는 별개다. OS가 허용해도 여기서 끄면 AI는 쓰지 못한다.

const KV_KEY = 'sensorPolicy.disabled';
let disabled = new Set<string>();

export async function loadSensorPolicy() {
  const v = await kvGet(KV_KEY);
  if (!v) return;
  try {
    disabled = new Set(JSON.parse(v));
  } catch {
    disabled = new Set();
  }
}

export function isSensorAllowed(key: string) {
  return !disabled.has(key);
}

export async function setSensorAllowed(key: string, allowed: boolean) {
  if (allowed) disabled.delete(key);
  else disabled.add(key);
  await kvSet(KV_KEY, JSON.stringify([...disabled]));
}
