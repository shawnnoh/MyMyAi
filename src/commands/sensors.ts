import { L, isEn } from '../i18n';
import { register } from '../registry/registry';
import { isSensorAllowed } from '../registry/sensorPolicy';
import { readProximity } from '../sensors/proximity';
import { READABLE_SENSORS, readSensor, type ReadableSensor } from '../sensors/readers';
import { ensureMicPermission, measureSound, soundLabel } from '../sensors/sound';

// expo-sensors 말고 따로 읽는 센서
type ExtraSensor = 'sound' | 'proximity';
const ALL: (ReadableSensor | ExtraSensor)[] = [...READABLE_SENSORS, 'sound', 'proximity'];

// 여러 센서를 명령 하나로 읽는다. 센서마다 명령을 따로 만들면 도구 개수가 늘어 작은 모델의 선택 정확도가 떨어진다.
const NAME_PAIRS: Record<ReadableSensor | ExtraSensor, [string, string]> = {
  sound: ['소리 크기', 'Sound level'],
  proximity: ['근접 센서', 'Proximity sensor'],
  accelerometer: ['가속도계', 'Accelerometer'],
  gyroscope: ['자이로스코프', 'Gyroscope'],
  magnetometer: ['지자기', 'Magnetometer'],
  barometer: ['기압계', 'Barometer'],
  light: ['조도', 'Light sensor'],
  rotation_vector: ['자세(회전 벡터)', 'Orientation (rotation vector)'],
};
const NAMES = new Proxy({} as Record<ReadableSensor | ExtraSensor, string>, {
  get: (_t, k) => { const p = NAME_PAIRS[k as ReadableSensor]; return p ? L(p[0], p[1]) : undefined; },
});

register<{ sensor: ReadableSensor | ExtraSensor; seconds?: number }>({
  name: 'sensor_read',
  description:
    'Measures a sensor value once. accelerometer = shaking and movement, gyroscope = rotation speed, magnetometer = magnetic field strength, barometer = air pressure and altitude, light = ambient brightness, rotation_vector = phone orientation, sound = ambient loudness (microphone for seconds; nothing is recorded), proximity = whether the top of the screen is covered (pocket, hand). Examples: "how bright is it here?", "what\'s the air pressure?", "measure the magnetic field", "is it noisy here?" -> sound',
  parameters: {
    type: 'object',
    properties: {
      sensor: { type: 'string', enum: ALL, description: 'Sensor to measure' },
      seconds: { type: 'number', minimum: 1, maximum: 10, description: 'For sound: seconds to measure (default 3)' },
    },
    required: ['sensor'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: [...READABLE_SENSORS, 'microphone', 'proximity'],
  sensorsFor: ({ sensor }) => [sensor === 'sound' ? 'microphone' : sensor],
  run: async ({ sensor, seconds }) => {
    const policyKey = sensor === 'sound' ? 'microphone' : sensor;
    if (!isSensorAllowed(policyKey)) return { ok: false, error: L(`설정에서 ${NAMES[sensor] ?? sensor} 사용을 꺼뒀어요.`, `${NAMES[sensor] ?? sensor} is turned off in Settings.`) };
    if (sensor === 'sound') {
      if (!(await ensureMicPermission())) return { ok: false, error: L('소리를 재려면 마이크 권한이 필요해요. 설정 > 센서·권한에서 허용해 주세요.', 'Microphone permission is needed to measure sound. Allow it in Settings > Sensors & permissions.') };
      const sec = Math.round(seconds ?? 3);
      const r = await measureSound(sec);
      if (!r) return { ok: false, error: L('소리 크기를 재지 못했어요.', "Couldn't measure the sound level.") };
      return {
        ok: true,
        data: { sensor, avgDb: r.avg, maxDb: r.max, minDb: r.min, level: soundLabel(r.avg), seconds: sec, note: 'uncalibrated rough value (±10dB)' },
        card: { title: L('🎤 소리 크기', '🎤 Sound level'), lines: [L(`평균 약 ${r.avg}dB · ${soundLabel(r.avg)}`, `Average about ${r.avg} dB · ${soundLabel(r.avg)}`), L(`최대 ${r.max}dB · 최소 ${r.min}dB (${sec}초)`, `Max ${r.max} dB · Min ${r.min} dB (${sec}s)`)], note: L('대략값이에요. 녹음은 저장하지 않아요', 'Approximate. Nothing is recorded or saved') },
      };
    }
    if (sensor === 'proximity') {
      const r = await readProximity();
      if (!r) return { ok: false, error: L('근접 센서를 읽지 못했어요. 이 폰에 없거나 앱이 지원하지 않는 방식일 수 있어요.', "Couldn't read the proximity sensor. This phone may not have one, or it may work in a way the app doesn't support.") };
      return {
        ok: true,
        data: { sensor, near: r.near, distanceCm: r.distance, note: 'most phones report only near/far' },
        card: { title: L('✋ 근접 센서', '✋ Proximity sensor'), lines: [r.near ? L('가려져 있어요(가까움)', 'Covered (near)') : L('가려지지 않았어요(멀어짐)', 'Not covered (far)'), `${L('값', 'Value')} ${r.distance}cm`] },
      };
    }
    const r = await readSensor(sensor);
    if (!r) return { ok: false, error: L(`이 기기에서 ${NAMES[sensor]} 값을 읽지 못했어요. 센서가 없을 수 있어요.`, `Couldn't read ${NAMES[sensor]} on this device. The sensor may be missing.`) };
    return {
      ok: true,
      data: { sensor, ...r.data },
      card: { title: L(`📊 ${NAMES[sensor]} 측정`, `📊 ${NAMES[sensor]} reading`), lines: r.lines, note: r.note },
    };
  },
});
