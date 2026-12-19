import { L } from '../i18n';
import { distanceText, lengthText, speedText } from '../settings/units';
import * as Battery from 'expo-battery';
import { Accelerometer, Barometer, Gyroscope, LightSensor, Magnetometer, Pedometer } from 'expo-sensors';
import { register } from '../registry/registry';
import { headingName, meanAngle, normalizeAccel, watchOrientation } from '../sensors/orientation';
import { addWatch, cancelAllWatches, MAX_WATCHES } from '../watch/watches';
import { distanceM, ensureLocationPermission, findPlace, watchFix, type Place } from '../sensors/location';
import { isProximityAvailable, watchProximity } from '../sensors/proximity';
import { ensureMicPermission, startSoundMeter } from '../sensors/sound';

// "3초 뒤 알려줘", "어두워지면 알려줘" 같은 진동 알림.
// 명령은 알림을 걸어두기만 하고 바로 끝난다. 지켜보는 일은 watch/watches.ts가 하고, 대기 중인 알림은 채팅 화면 위 상태 바에 보인다.

export type AlertKind = 'timer' | 'dark' | 'bright' | 'moved' | 'battery_below' | 'battery_full' | 'heading' | 'sensor';
const KINDS: AlertKind[] = ['timer', 'dark', 'bright', 'moved', 'battery_below', 'battery_full', 'heading', 'sensor'];

// kind: 'sensor'로 지켜볼 수 있는 값. 있는 센서를 조합해서 "~되면 알려줘"를 처리한다.
export type Metric =
  | 'lux' | 'pressure_hpa' | 'altitude_change_m' | 'tilt_deg' | 'rotation_dps' | 'magnetic_ut' | 'steps'
  | 'sound_db' | 'proximity' | 'speed_kmh' | 'distance_m';
const METRICS: Metric[] = [
  'lux', 'pressure_hpa', 'altitude_change_m', 'tilt_deg', 'rotation_dps', 'magnetic_ut', 'steps',
  'sound_db', 'proximity', 'speed_kmh', 'distance_m',
];

const METRIC_SENSOR: Record<Metric, string> = {
  lux: 'light',
  pressure_hpa: 'barometer',
  altitude_change_m: 'barometer',
  tilt_deg: 'accelerometer',
  rotation_dps: 'gyroscope',
  magnetic_ut: 'magnetometer',
  steps: 'pedometer',
  sound_db: 'microphone',
  proximity: 'proximity',
  speed_kmh: 'gnss',
  distance_m: 'gnss',
};

// 있는지 미리 확인할 수 있는 하드웨어 센서
const HW_SENSOR: Record<string, { isAvailableAsync: () => Promise<boolean> }> = {
  light: LightSensor,
  barometer: Barometer,
  accelerometer: Accelerometer,
  gyroscope: Gyroscope,
  magnetometer: Magnetometer,
  pedometer: Pedometer,
};

const METRIC_PAIRS: Record<Metric, { name: [string, string]; unit: [string, string] }> = {
  lux: { name: ['밝기', 'Brightness'], unit: [' lux', ' lux'] },
  pressure_hpa: { name: ['기압', 'Pressure'], unit: ['hPa', 'hPa'] },
  altitude_change_m: { name: ['높이 변화', 'Elevation change'], unit: ['m', 'm'] },
  tilt_deg: { name: ['기울기', 'Tilt'], unit: ['°', '°'] },
  rotation_dps: { name: ['회전 속도', 'Rotation speed'], unit: ['°/s', '°/s'] },
  magnetic_ut: { name: ['자기장', 'Magnetic field'], unit: ['µT', 'µT'] },
  steps: { name: ['걸음 수', 'Steps'], unit: ['걸음', ' steps'] },
  sound_db: { name: ['소리', 'Sound'], unit: ['dB', 'dB'] },
  proximity: { name: ['가림', 'Covered'], unit: ['', ''] },
  speed_kmh: { name: ['속도', 'Speed'], unit: ['km/h', 'km/h'] },
  distance_m: { name: ['거리', 'Distance'], unit: ['m', 'm'] },
};
const metricText = (m: Metric) => ({ name: L(...METRIC_PAIRS[m].name), unit: L(...METRIC_PAIRS[m].unit) });

function sensorsOf(kind: AlertKind, metric?: Metric): string[] {
  switch (kind) {
    case 'timer':
      return [];
    case 'dark':
    case 'bright':
      return ['light'];
    case 'moved':
      return ['accelerometer'];
    case 'battery_below':
    case 'battery_full':
      return ['battery'];
    case 'heading':
      return ['accelerometer', 'magnetometer'];
    case 'sensor':
      return metric ? [METRIC_SENSOR[metric]] : [];
  }
}

// "북", "북동", "N", "NE", "45" → 각도
const DIR_DEG: Record<string, number> = {
  북: 0, 북동: 45, 동: 90, 남동: 135, 남: 180, 남서: 225, 서: 270, 북서: 315,
  n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315,
  north: 0, east: 90, south: 180, west: 270,
};
export function parseDirection(d: string | number | undefined): number | null {
  if (d === undefined || d === null) return null;
  if (typeof d === 'number') return ((d % 360) + 360) % 360;
  const t = d.trim().toLowerCase().replace(/(쪽|방향|정)/g, '').replace(/^(the )?(north|south|east|west)(\s*(ward|wards))$/, '$2');
  if (t in DIR_DEG) return DIR_DEG[t];
  const n = Number(t.replace('°', ''));
  return Number.isFinite(n) ? ((n % 360) + 360) % 360 : null;
}
const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

const HOLD_MS = 2000; // 밝기 조건은 2초 동안 계속 맞아야 알린다(손 그림자 같은 순간 변화 무시)

function durationText(sec: number) {
  if (sec < 60) return L(`${sec}초`, `${sec}s`);
  if (sec < 3600) return L(`${Math.round(sec / 60)}분`, `${Math.round(sec / 60)} min`);
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return m ? L(`${h}시간 ${m}분`, `${h}h ${m}min`) : L(`${h}시간`, `${h}h`);
}

// 밝기 감시: 조건이 HOLD_MS 동안 계속 맞으면 알린다
function watchLight(test: (lux: number) => boolean) {
  return (fire: () => void, setStatus: (s: string) => void) => {
    let since: number | null = null;
    LightSensor.setUpdateInterval(500);
    const sub = LightSensor.addListener(({ illuminance }) => {
      setStatus(L(`지금 ${Math.round(illuminance)} lux`, `Now ${Math.round(illuminance)} lux`));
      if (test(illuminance)) {
        since ??= Date.now();
        if (Date.now() - since >= HOLD_MS) fire();
      } else since = null;
    });
    return () => sub.remove();
  };
}

// 움직임 감시: 걸어두고 1초 뒤부터, 가만히 있을 때와 비교해 흔들림이 크면 알린다
function watchMoved(fire: () => void, setStatus: (s: string) => void) {
  const startAt = Date.now();
  Accelerometer.setUpdateInterval(100);
  setStatus(L('지켜보는 중', 'Watching'));
  const sub = Accelerometer.addListener(({ x, y, z }) => {
    if (Date.now() - startAt < 1000) return; // 명령을 보낸 손 움직임은 무시
    const g = Math.hypot(x, y, z);
    if (Math.abs(g - 1) > 0.12) fire();
  });
  return () => sub.remove();
}

function watchBattery(test: (level: number, state: Battery.BatteryState) => boolean) {
  return (fire: () => void, setStatus: (s: string) => void) => {
    let stopped = false;
    const check = async () => {
      const level = await Battery.getBatteryLevelAsync();
      const state = await Battery.getBatteryStateAsync();
      if (stopped) return;
      setStatus(L(`지금 ${Math.round(level * 100)}%`, `Now ${Math.round(level * 100)}%`));
      if (test(level * 100, state)) fire();
    };
    void check();
    const a = Battery.addBatteryLevelListener(() => void check());
    const b = Battery.addBatteryStateListener(() => void check());
    const t = setInterval(() => void check(), 60_000);
    return () => {
      stopped = true;
      a.remove();
      b.remove();
      clearInterval(t);
    };
  };
}

// 방향 감시: 폰 위쪽이 목표 방향 ±tolerance 안에 1초 동안 머물면 알린다
function watchHeading(target: number, tolerance: number) {
  return (fire: () => void, setStatus: (s: string) => void) => {
    const recent: number[] = [];
    let since: number | null = null;
    let lastStatus = 0;
    const stop = watchOrientation((o) => {
      if (o.heading === null) return;
      recent.push(o.heading);
      if (recent.length > 5) recent.shift(); // 흔들림을 줄이려고 최근 5개 평균
      const h = meanAngle(recent);
      if (Date.now() - lastStatus > 300) {
        lastStatus = Date.now();
        setStatus(L(`지금 ${headingName(h).ko} ${Math.round(h)}°`, `Now ${headingName(h).en} ${Math.round(h)}°`));
      }
      if (angleDiff(h, target) <= tolerance) {
        since ??= Date.now();
        if (Date.now() - since >= 1000) fire();
      } else since = null;
    }, 100);
    return stop;
  };
}

// 범용 센서 감시: 값이 기준을 넘거나(above) 밑돌면(below) 알린다. 걸음 수 말고는 1초 동안 유지돼야 한다.
function watchMetric(metric: Metric, op: 'above' | 'below', value: number, place?: Place) {
  return (fire: () => void, setStatus: (s: string) => void) => {
    const { unit } = metricText(metric);
    let since: number | null = null;
    let lastStatus = 0;
    const check = (v: number, hold = 1000) => {
      if (Date.now() - lastStatus > 300) {
        lastStatus = Date.now();
        setStatus(L(`지금 ${Math.round(v * 10) / 10}${unit}`, `Now ${Math.round(v * 10) / 10}${unit}`));
      }
      const hit = op === 'above' ? v >= value : v <= value;
      if (!hit) {
        since = null;
        return;
      }
      since ??= Date.now();
      if (Date.now() - since >= hold) fire();
    };

    switch (metric) {
      case 'lux': {
        LightSensor.setUpdateInterval(300);
        const sub = LightSensor.addListener(({ illuminance }) => check(illuminance));
        return () => sub.remove();
      }
      case 'pressure_hpa':
      case 'altitude_change_m': {
        let base: number | null = null;
        const alt = (p: number) => 44330 * (1 - Math.pow(p / 1013.25, 1 / 5.255));
        Barometer.setUpdateInterval(500);
        const sub = Barometer.addListener(({ pressure }) => {
          if (metric === 'pressure_hpa') return check(pressure);
          base ??= alt(pressure); // 알림을 건 순간의 높이를 기준으로 본다
          check(alt(pressure) - base);
        });
        return () => sub.remove();
      }
      case 'tilt_deg': {
        Accelerometer.setUpdateInterval(100);
        const sub = Accelerometer.addListener((v) => {
          const a = normalizeAccel(v);
          const g = Math.hypot(a.x, a.y, a.z) || 1;
          check((Math.acos(Math.min(1, Math.abs(a.z) / g)) * 180) / Math.PI); // 바닥에 눕힌 상태에서 얼마나 기울었나
        });
        return () => sub.remove();
      }
      case 'rotation_dps': {
        Gyroscope.setUpdateInterval(100);
        const sub = Gyroscope.addListener(({ x, y, z }) => check((Math.hypot(x, y, z) * 180) / Math.PI, 300));
        return () => sub.remove();
      }
      case 'magnetic_ut': {
        Magnetometer.setUpdateInterval(200);
        const sub = Magnetometer.addListener(({ x, y, z }) => check(Math.hypot(x, y, z), 500));
        return () => sub.remove();
      }
      case 'steps': {
        // 알림을 건 뒤부터 센 걸음 수
        const sub = Pedometer.watchStepCount(({ steps }) => check(steps, 0));
        setStatus(L('지금 0걸음', 'Now 0 steps'));
        return () => sub.remove();
      }
      case 'sound_db': {
        // 순간 소리(문 닫힘)는 무시하고, 0.8초 이상 이어지면 알린다(울음·알람·말소리)
        let stop: (() => void) | null = null;
        let canceled = false;
        void startSoundMeter((db) => check(db, 800)).then((s) => (canceled ? s() : (stop = s)), () => setStatus(L('마이크를 켜지 못했어요', "Couldn't start the microphone")));
        return () => {
          canceled = true;
          stop?.();
        };
      }
      case 'proximity': {
        // 가려지면 1, 아니면 0
        const sub = watchProximity(({ near }) => check(near ? 1 : 0, 700));
        return sub;
      }
      case 'speed_kmh':
      case 'distance_m': {
        let stop: (() => void) | null = null;
        let canceled = false;
        void watchFix((f) => {
          if (metric === 'speed_kmh') return f.speedKmh !== null && check(f.speedKmh, 3000);
          if (!place) return;
          // GPS 오차만큼은 봐준다(정확도 30m면 30m 안쪽까지 도착으로 친다)
          const d = distanceM(f, place);
          const slack = op === 'below' ? Math.min(50, f.accuracyM ?? 0) : -Math.min(50, f.accuracyM ?? 0);
          check(Math.max(0, d - slack), 0);
        }).then((s) => (canceled ? s() : (stop = s)), () => setStatus(L('위치를 켜지 못했어요', "Couldn't start location")));
        return () => {
          canceled = true;
          stop?.();
        };
      }
    }
  };
}

interface AlertArgs {
  kind: AlertKind;
  seconds?: number;
  threshold?: number;
  direction?: string;
  metric?: Metric;
  op?: 'above' | 'below';
  place?: string;
  message?: string;
}

register<AlertArgs>({
  name: 'alert_set',
  description:
    'Vibrates to alert the user after a time passes or when a sensor value meets a condition (reliable only while the app is on screen). Use this for every "tell me when ..." request. ' +
    'kind: timer (after seconds), dark (gets dark), bright (gets bright), moved (phone is moved), battery_below (battery at or below threshold %), battery_full (charging complete), ' +
    'heading (top of the phone points to direction; direction is N/NE/E/SE/S/SW/W/NW or degrees), ' +
    'sensor (metric crosses threshold in the op direction; metric: lux brightness, pressure_hpa air pressure, altitude_change_m height change from now (m, negative when going down), tilt_deg tilt from flat, rotation_dps rotation speed, magnetic_ut magnetic field (100+ near a magnet), steps steps from now, ' +
    'sound_db loudness (quiet room 30-40, talking 60, baby crying or alarm 70+), proximity top of screen covered (put in pocket or covered = above 0.5, taken out = below 0.5), ' +
    'speed_kmh GPS speed, distance_m distance to a saved place (arrive = below 100, leave = above)). ' +
    'If the exact threshold is unclear, use the reference values above. ' +
    'Examples: "tell me when the baby cries" -> sensor sound_db above 70, "when I take it out of my pocket" -> sensor proximity below 0.5, "when I get near home" -> sensor distance_m below 200 place 집, "alert me in 3 seconds" -> timer, "when it points north" -> heading N, "if it tilts more than 30 degrees" -> sensor tilt_deg above 30, "after 100 steps" -> sensor steps above 100, "when I go up 10 m" -> sensor altitude_change_m above 10',
  parameters: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: KINDS, description: 'Alert type' },
      seconds: { type: 'number', minimum: 1, maximum: 86400, description: 'For timer: delay converted to seconds (3 min -> 180, 1 hour -> 3600)' },
      threshold: { type: 'number', minimum: -100000, maximum: 100000, description: 'lux for dark/bright, % for battery_below, the limit for sensor, allowed error in degrees for heading (default 10)' },
      direction: { type: 'string', description: 'For heading: N/NE/E/SE/S/SW/W/NW or 0-359 degrees' },
      metric: { type: 'string', enum: METRICS, description: 'For sensor: the value to watch' },
      op: { type: 'string', enum: ['above', 'below'], description: 'For sensor: above or below the threshold. Default above' },
      place: { type: 'string', description: 'For distance_m: a place name saved with place_save' },
      message: { type: 'string', description: 'Short text to show when alerting (optional)' },
    },
    required: ['kind'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['light', 'accelerometer', 'battery', 'magnetometer', 'barometer', 'gyroscope', 'pedometer', 'microphone', 'proximity', 'gnss'],
  sensorsFor: ({ kind, metric }) => sensorsOf(kind, metric) ?? [],
  run: async ({ kind, seconds, threshold, message, direction, metric, op, place }) => {
    let spec: Parameters<typeof addWatch>[0];
    // 이 폰에 없는 센서면 바로 알린다(예: iPhone은 앱이 조도 센서를 읽을 수 없다)
    for (const key of sensorsOf(kind, metric)) {
      const hw = HW_SENSOR[key];
      if (hw && !(await hw.isAvailableAsync().catch(() => false))) {
        return { ok: false, error: L('이 폰에서는 그 센서를 쓸 수 없어서 알림을 걸 수 없어요.', "That sensor isn't available on this phone, so I can't set the alert.") };
      }
    }
    let start: Parameters<typeof addWatch>[1];

    switch (kind) {
      case 'timer': {
        if (!seconds) return { ok: false, error: L('몇 초 뒤에 알려줄지 알려주세요.', 'Tell me how many seconds from now.') };
        const sec = Math.round(seconds);
        const dueAt = Date.now() + sec * 1000;
        spec = { icon: '⏰', label: L(`${durationText(sec)} 뒤`, `In ${durationText(sec)}`), message: message || L(`${durationText(sec)} 지났어요`, `${durationText(sec)} have passed`), dueAt };
        start = (fire) => {
          const t = setTimeout(fire, sec * 1000);
          return () => clearTimeout(t);
        };
        break;
      }
      case 'dark': {
        const th = threshold ?? 20;
        spec = { icon: '🌙', label: L(`어두워지면(${th} lux 미만)`, `When it gets dark (under ${th} lux)`), message: message || L('어두워졌어요', "It's gotten dark") };
        start = watchLight((lux) => lux < th);
        break;
      }
      case 'bright': {
        const th = threshold ?? 300;
        spec = { icon: '☀️', label: L(`밝아지면(${th} lux 이상)`, `When it gets bright (${th} lux or more)`), message: message || L('밝아졌어요', "It's gotten bright") };
        start = watchLight((lux) => lux >= th);
        break;
      }
      case 'moved':
        spec = { icon: '📳', label: L('폰이 움직이면', 'When the phone moves'), message: message || L('폰이 움직였어요', 'The phone moved') };
        start = watchMoved;
        break;
      case 'battery_below': {
        const th = threshold ?? 20;
        spec = { icon: '🪫', label: L(`배터리 ${th}% 이하가 되면`, `When battery drops to ${th}% or below`), message: message || L(`배터리가 ${th}% 이하예요`, `Battery is at ${th}% or below`) };
        start = watchBattery((lv) => lv <= th);
        break;
      }
      case 'battery_full':
        spec = { icon: '🔋', label: L('충전이 다 되면', 'When charging is done'), message: message || L('충전이 다 됐어요', 'Charging is complete') };
        start = watchBattery((lv, st) => st === Battery.BatteryState.FULL || lv >= 100);
        break;
      case 'heading': {
        const target = parseDirection(direction ?? threshold);
        if (target === null) return { ok: false, error: L('어느 방향을 가리키면 알려줄지 알려주세요. 예: 북쪽', 'Tell me which direction. Example: north') };
        const tol = direction !== undefined && threshold !== undefined ? Math.min(45, Math.max(3, threshold)) : 10;
        const name = target % 45 === 0 ? L(`${headingName(target).ko}쪽`, headingName(target).en) : `${Math.round(target)}°`;
        spec = { icon: '🧭', label: L(`${name}을 가리키면`, `When pointing ${name}`), message: message || L(`지금 ${name}을 가리키고 있어요`, `Now pointing ${name}`) };
        start = watchHeading(target, tol);
        break;
      }
      case 'sensor': {
        if (!metric || !METRICS.includes(metric)) return { ok: false, error: L('어떤 센서 값을 지켜볼지 알려주세요.', 'Tell me which sensor value to watch.') };
        if (threshold === undefined) return { ok: false, error: L('기준값을 알려주세요.', 'Tell me the threshold value.') };
        let o = op ?? 'above';
        let v = threshold;
        // "10m 내려가면"을 below 10으로 넘겨도 맞게 동작하도록
        if (metric === 'altitude_change_m' && o === 'below' && v > 0) v = -v;
        if (metric === 'altitude_change_m' && v < 0) o = 'below';
        if (metric === 'steps') {
          const perm = await Pedometer.requestPermissionsAsync();
          if (!perm.granted) return { ok: false, error: L('걸음 수를 세려면 신체 활동 권한이 필요해요. 설정 > 센서·권한에서 허용해 주세요.', 'Physical activity permission is needed to count steps. Allow it in Settings > Sensors & permissions.') };
        }
        if (metric === 'sound_db' && !(await ensureMicPermission()))
          return { ok: false, error: L('소리를 들으려면 마이크 권한이 필요해요. 설정 > 센서·권한에서 허용해 주세요.', 'Microphone permission is needed to listen for sound. Allow it in Settings > Sensors & permissions.') };
        if (metric === 'proximity' && !isProximityAvailable()) return { ok: false, error: L('이 폰에서 근접 센서를 쓸 수 없어요.', "The proximity sensor isn't available on this phone.") };
        let target: Place | undefined;
        if (metric === 'speed_kmh' || metric === 'distance_m') {
          if (!(await ensureLocationPermission())) return { ok: false, error: L('위치 권한이 필요해요. 설정 > 센서·권한에서 허용해 주세요.', 'Location permission is needed. Allow it in Settings > Sensors & permissions.') };
        }
        if (metric === 'distance_m') {
          if (!place) return { ok: false, error: L('어느 장소까지의 거리로 알려줄지 알려주세요. 장소는 먼저 "여기 집으로 저장해"처럼 저장해야 해요.', 'Tell me which place to measure the distance to. Save the place first, e.g. "save this as home".') };
          target = (await findPlace(place)) ?? undefined;
          if (!target) return { ok: false, error: L(`"${place}"(으)로 저장한 장소가 없어요. 그 장소에서 "여기 ${place}(으)로 저장해"라고 해 주세요.`, `No place saved as "${place}". Go there and say "save this as ${place}".`) };
        }
        const { name, unit } = metricText(metric);
        const short =
          metric === 'proximity'
            ? o === 'above' ? L('화면이 가려짐', 'Screen covered') : L('가린 게 치워짐', 'Cover removed')
            : metric === 'distance_m'
              ? L(`${target!.name}에서 ${distanceText(v)} ${o === 'below' ? '안쪽' : '바깥'}`, `${o === 'below' ? 'Within' : 'Beyond'} ${distanceText(v)} of ${target!.name}`)
              : metric === 'altitude_change_m'
            ? L(`${lengthText(Math.abs(v))} ${v < 0 ? '내려감' : '올라감'}`, `${v < 0 ? 'Down' : 'Up'} ${lengthText(Math.abs(v))}`)
            : metric === 'steps'
              ? L(`${v}걸음`, `${v} steps`)
              : L(`${name} ${metric === 'speed_kmh' ? speedText(v) : `${v}${unit}`} ${o === 'above' ? '이상' : '이하'}`, `${name} ${o === 'above' ? 'at or above' : 'at or below'} ${metric === 'speed_kmh' ? speedText(v) : `${v}${unit}`}`);
        const cond =
          metric === 'proximity'
            ? o === 'above' ? L('화면 위쪽이 가려지면', 'When the top of the screen is covered') : L('가린 게 치워지면', 'When the cover is removed')
            : metric === 'distance_m'
              ? o === 'below' ? L(`${target!.name} ${distanceText(v)} 안에 들어오면`, `When within ${distanceText(v)} of ${target!.name}`) : L(`${target!.name}에서 ${distanceText(v)} 넘게 멀어지면`, `When more than ${distanceText(v)} from ${target!.name}`)
              : metric === 'altitude_change_m'
            ? L(`${lengthText(Math.abs(v))} ${v < 0 ? '내려가면' : '올라가면'}`, `When you go ${v < 0 ? 'down' : 'up'} ${lengthText(Math.abs(v))}`)
            : metric === 'steps'
              ? L(`${v}걸음 걸으면`, `When you walk ${v} steps`)
              : L(`${short}이 되면`, `When ${short}`);
        const icon = {
          lux: '💡', pressure_hpa: '🌡️', altitude_change_m: '⛰️', tilt_deg: '📐', rotation_dps: '🔄', magnetic_ut: '🧲', steps: '👣',
          sound_db: '🎤', proximity: '✋', speed_kmh: '🚗', distance_m: '📍',
        }[metric];
        spec = { icon, label: cond, message: message || L(`조건에 맞았어요: ${short}`, `Condition met: ${short}`) };
        start = watchMetric(metric, o, v, target);
        break;
      }
      default:
        return { ok: false, error: L(`모르는 알림 종류예요: ${kind}`, `Unknown alert type: ${kind}`) };
    }

    const w = addWatch(spec, start);
    if (!w) return { ok: false, error: L(`알림은 한 번에 ${MAX_WATCHES}개까지 걸 수 있어요. 위 상태 바에서 하나를 취소해 주세요.`, `You can set up to ${MAX_WATCHES} alerts at a time. Cancel one in the status bar above.`) };
    return {
      ok: true,
      reply: L(`${w.label} 되면 진동으로 알려줄게.`, `I'll vibrate when: ${w.label}.`),
      data: {
        set: w.label,
        caveat: '앱이 화면에 떠 있는 동안 동작함. 앱을 내리면 늦거나 안 울릴 수 있음',
      },
      card: {
        title: L(`${w.icon} 알림 대기: ${w.label}`, `${w.icon} Alert waiting: ${w.label}`),
        lines: [L(`알릴 때: ${w.message}`, `When it fires: ${w.message}`), L('진동으로 알려요. 위 상태 바에서 취소할 수 있어요', "You'll get a vibration. You can cancel it in the status bar above")],
        note: L('앱이 화면에 떠 있는 동안 동작해요', 'Works only while the app is on screen'),
      },
    };
  },
});

// 모델에게는 보여주지 않는다(도구 수를 줄이려고). "알림 취소해" 같은 확실한 요청을 바로 실행할 때만 쓴다.
register({
  name: 'alert_cancel',
  description: 'Cancels all pending alerts.',
  parameters: { type: 'object', properties: {}, required: [] },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: [],
  hidden: true,
  run: async () => {
    const n = cancelAllWatches();
    return { ok: true, data: { canceled: n } };
  },
});
