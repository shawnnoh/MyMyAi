import { Platform } from 'react-native';
import { Accelerometer, Magnetometer } from 'expo-sensors';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// 가속도 부호 통일: 폰을 화면이 위로 가게 눕혔을 때 z가 +1이 되도록 맞춘다.
// 확인 필요: expo-sensors는 Android에서 +1, iOS에서 -1을 준다고 보고 작성했다.
// 실기기에서 나침반이 좌우로 뒤집혀 보이면 이 값을 바꿀 것.
const ACCEL_SIGN = Platform.OS === 'ios' ? -1 : 1;

export function normalizeAccel(a: Vec3): Vec3 {
  return { x: a.x * ACCEL_SIGN, y: a.y * ACCEL_SIGN, z: a.z * ACCEL_SIGN };
}

// 기울기 보정 나침반. Android SensorManager.getRotationMatrix와 같은 계산이다.
// 반환: 폰 윗부분이 가리키는 방위(자북 기준, 0=북, 90=동). 계산할 수 없으면 null.
export function computeHeading(aRaw: Vec3, m: Vec3): number | null {
  const a = normalizeAccel(aRaw);
  const hx = m.y * a.z - m.z * a.y;
  const hy = m.z * a.x - m.x * a.z;
  const hz = m.x * a.y - m.y * a.x;
  const hn = Math.hypot(hx, hy, hz);
  const an = Math.hypot(a.x, a.y, a.z);
  if (hn < 1e-6 || an < 1e-6) return null;
  const Hx = hx / hn;
  const Hy = hy / hn;
  const Hz = hz / hn;
  const Ax = a.x / an;
  const Az = a.z / an;
  const My = Az * Hx - Ax * Hz;
  const deg = (Math.atan2(Hy, My) * 180) / Math.PI;
  return (deg + 360) % 360;
}

// 평평한 면에 눕혔을 때의 기울기(도). roll: 좌우, pitch: 앞뒤.
export function computeTilt(aRaw: Vec3): { roll: number; pitch: number } {
  const a = normalizeAccel(aRaw);
  const toDeg = 180 / Math.PI;
  return {
    roll: Math.atan2(a.x, a.z) * toDeg,
    pitch: Math.atan2(a.y, a.z) * toDeg,
  };
}

const DIRS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
const DIRS_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function headingName(deg: number) {
  const i = Math.round(deg / 45) % 8;
  return { ko: DIRS[i], en: DIRS_EN[i] };
}

// 각도 평균(359°와 1°의 평균이 0°가 되도록 벡터로 평균)
export function meanAngle(degs: number[]) {
  let s = 0;
  let c = 0;
  for (const d of degs) {
    s += Math.sin((d * Math.PI) / 180);
    c += Math.cos((d * Math.PI) / 180);
  }
  return ((Math.atan2(s, c) * 180) / Math.PI + 360) % 360;
}

export interface OrientationSample {
  heading: number | null;
  roll: number;
  pitch: number;
  fieldStrength: number; // µT. 지구 자기장은 보통 25~65
}

// 가속도계와 지자기 센서를 함께 구독한다. 반환값을 호출하면 센서가 꺼진다.
export function watchOrientation(onSample: (s: OrientationSample) => void, intervalMs = 100) {
  let accel: Vec3 | null = null;
  let mag: Vec3 | null = null;
  Accelerometer.setUpdateInterval(intervalMs);
  Magnetometer.setUpdateInterval(intervalMs);

  const emit = () => {
    if (!accel) return;
    const tilt = computeTilt(accel);
    onSample({
      heading: mag ? computeHeading(accel, mag) : null,
      roll: tilt.roll,
      pitch: tilt.pitch,
      fieldStrength: mag ? Math.hypot(mag.x, mag.y, mag.z) : 0,
    });
  };

  const subA = Accelerometer.addListener((v) => {
    accel = v;
    emit();
  });
  const subM = Magnetometer.addListener((v) => {
    mag = v;
  });
  return () => {
    subA.remove();
    subM.remove();
  };
}

// 일정 시간 측정해서 평균을 돌려준다(즉시형 측정용).
export function sampleOrientation(durationMs = 1000): Promise<OrientationSample | null> {
  return new Promise((resolve) => {
    const samples: OrientationSample[] = [];
    const stop = watchOrientation((s) => samples.push(s), 50);
    setTimeout(() => {
      stop();
      if (!samples.length) return resolve(null);
      const headings = samples.map((s) => s.heading).filter((h): h is number => h !== null);
      const avg = (f: (s: OrientationSample) => number) => samples.reduce((t, s) => t + f(s), 0) / samples.length;
      resolve({
        heading: headings.length ? meanAngle(headings) : null,
        roll: avg((s) => s.roll),
        pitch: avg((s) => s.pitch),
        fieldStrength: avg((s) => s.fieldStrength),
      });
    }, durationMs);
  });
}
