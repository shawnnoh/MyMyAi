import { requireOptionalNativeModule } from 'expo-modules-core';

// 근접 센서(modules/proximity의 네이티브 모듈). 화면 위쪽이 손·주머니·귀로 가려졌는지 알려준다.
// 대부분의 폰은 거리값이 아니라 "가까움/멀어짐" 두 가지만 준다.

type ProximityEvent = { distance: number; near: boolean };
interface ProximityNative {
  isAvailable(): boolean;
  maxRange(): number;
  addListener(event: 'onChange', cb: (e: ProximityEvent) => void): { remove: () => void };
}

const native = requireOptionalNativeModule<ProximityNative>('MyMyProximity');

export function isProximityAvailable(): boolean {
  try {
    return !!native?.isAvailable();
  } catch {
    return false;
  }
}

export function watchProximity(cb: (e: ProximityEvent) => void): () => void {
  if (!native || !isProximityAvailable()) return () => {};
  const sub = native.addListener('onChange', cb);
  return () => sub.remove();
}

// 한 번 읽기: 센서는 값이 바뀔 때만 이벤트를 주지만, 구독을 시작하면 현재 값을 바로 한 번 준다
export function readProximity(timeoutMs = 1500): Promise<ProximityEvent | null> {
  return new Promise((resolve) => {
    if (!isProximityAvailable()) return resolve(null);
    let done = false;
    const stop = watchProximity((e) => {
      if (done) return;
      done = true;
      stop();
      resolve(e);
    });
    setTimeout(() => {
      if (done) return;
      done = true;
      stop();
      resolve(null);
    }, timeoutMs);
  });
}
