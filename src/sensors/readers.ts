import { L } from '../i18n';
import { lengthText } from '../settings/units';
import { Accelerometer, Barometer, DeviceMotion, Gyroscope, LightSensor, Magnetometer } from 'expo-sensors';

// 즉시형 측정: 센서를 잠깐 켜서 평균을 낸 뒤 바로 끈다. 결과는 사람이 읽을 수 있는 값으로 계산해서 돌려준다.
// 단위(expo-sensors 기준): 가속도 g, 자이로 rad/s, 지자기 µT, 기압 hPa, 조도 lux, DeviceMotion 회전 rad.

export type ReadableSensor = 'accelerometer' | 'gyroscope' | 'magnetometer' | 'barometer' | 'light' | 'rotation_vector';

export const READABLE_SENSORS: ReadableSensor[] = [
  'accelerometer',
  'gyroscope',
  'magnetometer',
  'barometer',
  'light',
  'rotation_vector',
];

interface Subscribable<T> {
  isAvailableAsync: () => Promise<boolean>;
  setUpdateInterval: (ms: number) => void;
  addListener: (cb: (v: T) => void) => { remove: () => void };
}

const SOURCES: Record<ReadableSensor, Subscribable<any>> = {
  accelerometer: Accelerometer,
  gyroscope: Gyroscope,
  magnetometer: Magnetometer,
  barometer: Barometer,
  light: LightSensor,
  rotation_vector: DeviceMotion,
};

export async function isReadable(key: ReadableSensor) {
  try {
    return await SOURCES[key].isAvailableAsync();
  } catch {
    return false;
  }
}

function collect<T>(src: Subscribable<T>, durationMs: number, intervalMs: number): Promise<T[]> {
  return new Promise((resolve) => {
    const out: T[] = [];
    src.setUpdateInterval(intervalMs);
    const sub = src.addListener((v) => out.push(v));
    setTimeout(() => {
      sub.remove();
      resolve(out);
    }, durationMs);
  });
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const std = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const DEG = 180 / Math.PI;

export interface Reading {
  data: Record<string, unknown>; // 모델에게 넘길 값
  lines: string[]; // 결과 카드
  note?: string;
}

export async function readSensor(key: ReadableSensor, durationMs = 1000): Promise<Reading | null> {
  if (!(await isReadable(key))) return null;
  // 기압·조도는 느리게 바뀌어서 샘플 간격을 길게 둔다
  const interval = key === 'barometer' || key === 'light' ? 200 : 50;
  const samples = await collect<any>(SOURCES[key], durationMs, interval);
  if (!samples.length) return null;

  switch (key) {
    case 'accelerometer': {
      const mags = samples.map((v) => Math.hypot(v.x, v.y, v.z));
      const shake = std(mags);
      const state = shake < 0.02 ? L('가만히 있음', 'Still') : shake < 0.15 ? L('조금 움직임', 'Slight movement') : L('많이 흔들림', 'Shaking a lot');
      return {
        data: {
          xG: r2(mean(samples.map((v) => v.x))),
          yG: r2(mean(samples.map((v) => v.y))),
          zG: r2(mean(samples.map((v) => v.z))),
          totalG: r2(mean(mags)),
          shakeG: r2(shake),
          state,
        },
        lines: [L(`전체 ${r2(mean(mags))}g · ${state}`, `Total ${r2(mean(mags))}g · ${state}`), L(`흔들림 ${r2(shake)}g`, `Shake ${r2(shake)}g`)],
        note: L('가만히 두면 중력 때문에 약 1g가 나와요', 'At rest it reads about 1g because of gravity'),
      };
    }
    case 'gyroscope': {
      const speeds = samples.map((v) => Math.hypot(v.x, v.y, v.z) * DEG);
      const avg = mean(speeds);
      const state = avg < 3 ? L('회전 없음', 'Not rotating') : avg < 60 ? L('천천히 도는 중', 'Rotating slowly') : L('빠르게 도는 중', 'Rotating fast');
      return {
        data: {
          xDegPerSec: r1(mean(samples.map((v) => v.x)) * DEG),
          yDegPerSec: r1(mean(samples.map((v) => v.y)) * DEG),
          zDegPerSec: r1(mean(samples.map((v) => v.z)) * DEG),
          totalDegPerSec: r1(avg),
          state,
        },
        lines: [L(`회전 속도 ${r1(avg)}°/s · ${state}`, `Rotation rate ${r1(avg)}°/s · ${state}`)],
      };
    }
    case 'magnetometer': {
      const f = mean(samples.map((v) => Math.hypot(v.x, v.y, v.z)));
      const normal = f > 20 && f < 70;
      return {
        data: { fieldMicroTesla: r1(f), normalEarthField: normal },
        lines: [L(`자기장 ${r1(f)}µT`, `Magnetic field ${r1(f)}µT`), normal ? L('지구 자기장 범위예요', "Within Earth's field range") : L('주변 금속·자석 영향이 있어요', 'Nearby metal or magnets are affecting it')],
        note: L('지구 자기장은 보통 25~65µT', "Earth's magnetic field is usually 25-65µT"),
      };
    }
    case 'barometer': {
      const p = mean(samples.map((v) => v.pressure));
      // 표준 대기 기준 추정. 날씨에 따라 수십 m 틀릴 수 있다
      const alt = 44330 * (1 - Math.pow(p / 1013.25, 1 / 5.255));
      return {
        data: { pressureHpa: r1(p), estimatedAltitudeM: Math.round(alt), estimatedAltitude: lengthText(alt), altitudeCaveat: '표준 대기 기준 추정. 날씨에 따라 오차 큼' },
        lines: [L(`기압 ${r1(p)}hPa`, `Pressure ${r1(p)}hPa`), L(`추정 해발고도 약 ${lengthText(alt)}`, `Estimated elevation about ${lengthText(alt)}`)],
        note: L('고도는 날씨에 따라 수십 m 틀릴 수 있어요. 높이 "변화"를 볼 때 더 정확해요', 'Elevation can be off by tens of meters depending on the weather. It is more accurate for height "changes".'),
      };
    }
    case 'light': {
      const lux = mean(samples.map((v) => v.illuminance));
      const level =
        lux < 10
          ? L('아주 어두움', 'Very dark')
          : lux < 100
            ? L('어두운 실내', 'Dim indoors')
            : lux < 500
              ? L('보통 실내', 'Normal indoors')
              : lux < 5000
                ? L('밝은 실내·흐린 야외', 'Bright indoors / overcast outdoors')
                : L('햇빛', 'Sunlight');
      return {
        data: { lux: Math.round(lux), level },
        lines: [L(`밝기 ${Math.round(lux)} lux · ${level}`, `Brightness ${Math.round(lux)} lux · ${level}`)],
        note: L('책 읽기 좋은 밝기는 300~500 lux', 'Good brightness for reading is 300-500 lux'),
      };
    }
    case 'rotation_vector': {
      const rot = samples.map((v) => v.rotation).filter(Boolean);
      if (!rot.length) return null;
      const yaw = mean(rot.map((r: any) => r.alpha)) * DEG;
      const pitch = mean(rot.map((r: any) => r.beta)) * DEG;
      const roll = mean(rot.map((r: any) => r.gamma)) * DEG;
      return {
        data: { yawDeg: r1(yaw), pitchDeg: r1(pitch), rollDeg: r1(roll) },
        lines: [L(`요 ${r1(yaw)}° · 피치 ${r1(pitch)}° · 롤 ${r1(roll)}°`, `Yaw ${r1(yaw)}° · Pitch ${r1(pitch)}° · Roll ${r1(roll)}°`)],
        note: L('가속도계·자이로·지자기를 합쳐 계산한 자세예요', 'Orientation computed by combining the accelerometer, gyroscope and magnetometer'),
      };
    }
  }
}
