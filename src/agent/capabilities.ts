import { Accelerometer, Barometer, DeviceMotion, Gyroscope, LightSensor, Magnetometer, Pedometer } from 'expo-sensors';
import { PERMISSIONS, type PermissionKind, type PermStatus } from '../privacy/permissions';
import { nfcState } from '../sensors/nfc';
import { isTorchAvailable } from '../sensors/torch';
import { onUnitsChange, unitsPrompt } from '../settings/units';
import { isProximityAvailable } from '../sensors/proximity';
import { isSensorAllowed } from '../registry/sensorPolicy';
import { toolName, toolSensors } from '../registry/registry';
import { ANY_SENSOR, isToolEnabled } from '../registry/toolConfig';
import { keyValues, prompt } from '../config/config';

const pr = (key: string, vars: Record<string, string | number> = {}) => prompt(key, vars, toolName);

// 모델이 답하기 전에 "지금 이 폰에서 쓸 수 있는 자원"을 알게 한다.
// 센서가 실제로 있는지, OS 권한, 설정의 "AI 사용" 스위치를 확인해서 시스템 프롬프트에 짧게 넣는다.
// 그래야 모델이 요청을 보고 어떤 자원을 쓸지 고르고, 안 되는 건 이유와 함께 못 한다고 말할 수 있다.

interface Resource {
  key: string; // sensorPolicy 키
  cue?: RegExp; // 센서 선택이 Any인 도구에서, 요청 문장에 이 낱말이 있으면 이 센서 안내를 넣는다
  name: string;
  use: string; // 이걸로 할 수 있는 일
  sensor?: { isAvailableAsync: () => Promise<boolean> };
  available?: () => Promise<string | null>; // 센서 말고 다른 방법으로 있는지 확인(없으면 이유)
  permission?: PermissionKind;
}

const RESOURCES: Resource[] = [
  { key: 'accelerometer', name: '가속도계', use: '흔들림·움직임 감지, 기울기, 수평계', sensor: Accelerometer, cue: /흔들|움직|기울|수평|각도|떨어|들면|shake|move|tilt|angle/i },
  { key: 'gyroscope', name: '자이로스코프', use: '회전 속도', sensor: Gyroscope, cue: /회전|돌리|돌면|빙빙|자이로|rotat|spin|gyro/i },
  { key: 'magnetometer', name: '지자기 센서', use: '나침반·방향, 자기장(자석·금속)', sensor: Magnetometer, cue: /자기|자석|금속|나침|북|남쪽|동쪽|서쪽|방향|가리키|magnet|metal|compass|north|south|east|west|heading/i },
  { key: 'rotation_vector', name: '자세 센서', use: '폰 자세(요·피치·롤)', sensor: DeviceMotion, cue: /자세|요|피치|롤|뒤집|orientation|pitch|roll|yaw|flip/i },
  { key: 'barometer', name: '기압계', use: '기압, 높이 변화(층 이동)', sensor: Barometer, cue: /기압|고도|높이|올라가|내려가|층|pressure|altitude|floor|climb/i },
  { key: 'light', name: '조도 센서', use: '주변 밝기(어두워짐·밝아짐)', sensor: LightSensor, cue: /밝|어두|조도|불 ?꺼|불 ?켜|해 ?지|light|bright|dark|lux/i },
  { key: 'pedometer', name: '걸음 수 센서', use: '걸음 수 세기', sensor: Pedometer, permission: 'activity', cue: /걸음|만보|걸으|걷|step|walk/i },
  { key: 'battery', name: '배터리', use: '잔량, 충전 상태', cue: /배터리|밧데리|충전|battery|charg/i },
  { key: 'bluetooth_le', name: '블루투스', use: '주변 BLE 기기 검색', permission: 'bluetooth', cue: /블루투스|블투|ble|이어폰|bluetooth/i },
  { key: 'calendar', name: '캘린더', use: '일정 읽기(쓰기는 안 됨)', permission: 'calendar', cue: /일정|캘린더|약속|회의|calendar|schedule|meeting/i },
  { key: 'gnss', cue: /위치|도착|장소|집|회사|거리|속도|km|킬로|마일|멀어|가까|gps|arriv|speed|distance|location|near|home/i, name: 'GPS', use: '좌표·고도·속도, 장소 저장(주차 위치 등)과 그곳까지 거리·방향, 도착 알림. 도시·주소는 API 도구(주소 찾기)', permission: 'location' },
  { key: 'microphone', name: '마이크', use: '주변 소리 크기(dB) 측정, 소리 나면 알림. 음성 인식·녹음 저장은 안 됨', permission: 'microphone', cue: /소리|소음|시끄|조용|울면|울음|짖|데시벨|db\b|sound|noise|loud|quiet|cry|bark|decibel/i },
  { key: 'camera', name: '카메라', use: '앱 안 카메라를 띄워 사용자가 직접 찍게 하기(camera_open). 찍은 사진은 첨부되어 다음 질문 때 봄', permission: 'camera', cue: /카메라|사진|찍|camera|photo/i },
  {
    key: 'flashlight',
    cue: /플래시|손전등|후레시|라이트|flash|torch/i,
    name: '손전등',
    use: '플래시 켜기·끄기(flashlight)',
    available: async () => (isTorchAvailable() ? null : 'not available on this phone'),
  },
  {
    key: 'proximity',
    cue: /가려|가림|가리면|주머니|덮|꺼내|얼굴|pocket|cover|proximity/i,
    name: '근접 센서',
    use: '화면 위쪽이 가려졌는지(주머니·손·덮개), 가려지면/치워지면 알림',
    available: async () => (isProximityAvailable() ? null : 'not on this phone'),
  },
  {
    key: 'nfc',
    cue: /nfc|태그|tag/i,
    name: 'NFC',
    use: '태그·카드 ID와 글자·주소 읽기(쓰기·결제·교통카드 잔액은 안 됨)',
    available: async () => {
      const st = await nfcState();
      return st === 'on' ? null : st === 'off' ? 'NFC is off (turn it on in phone settings)' : 'not on this phone';
    },
  },
];

// 모델에게 주는 영어 안내는 src/config/prompts.md의 sensors(2026-12-18 Shawn: 내부는 영어). name·use는 화면(메뉴 > 도구)용 한국어
const enLine = (r: Resource) => keyValues(prompt('sensors'))[r.key] ?? `${r.name}: ${r.use}`;

// 메뉴 > 도구에서 도구마다 고를 센서 목록(이름과 안내 한 줄)
export function sensorCatalog(): { key: string; name: string; use: string }[] {
  return RESOURCES.map((r) => ({ key: r.key, name: r.name, use: r.use }));
}

// 앱에 아직 없는 것. 요청이 오면 못 한다고 말해야 한다.
// 켜 둔 API 도구가 맡는 것은 빼고 말한다(메뉴 > API 도구)
const notSupported = () =>
  [
    isToolEnabled('api_web_search') ? '' : pr('not_in_app_search'),
    isToolEnabled('api_gpt_image') ? '' : pr('not_in_app_image'),
    isToolEnabled('api_location_search') ? '' : pr('not_in_app_address'),
    pr('not_in_app_always'),
  ]
    .filter(Boolean)
    .join(', ');

const STATUS_TEXT: Record<PermStatus, string> = {
  granted: '',
  not_needed: '',
  denied: 'permission needed (can be requested)',
  blocked: 'permission denied (allow it in Settings > Sensors & permissions)',
};

// 자원 확인 결과는 30초 동안 재사용한다(매 턴 확인하면 첫 응답이 늦어진다)
let cached: { at: number; rows: { r: Resource; why: string | null }[] } | null = null;
const TTL_MS = 30_000;

async function availability(r: Resource): Promise<string | null> {
  if (r.sensor) {
    try {
      if (!(await r.sensor.isAvailableAsync())) return 'not on this phone';
    } catch {
      return 'unknown';
    }
  }
  if (r.available) {
    try {
      const why = await r.available();
      if (why) return why;
    } catch {
      return 'unknown';
    }
  }
  if (!isSensorAllowed(r.key)) return 'user turned off AI use (Settings > Sensors & permissions)';
  if (r.permission) {
    try {
      const st = await PERMISSIONS[r.permission].check();
      if (STATUS_TEXT[st]) return STATUS_TEXT[st];
    } catch {
      // 권한 확인이 실패하면 쓸 수 있다고 보고 실행 때 다시 확인한다
    }
  }
  return null; // 쓸 수 있음
}

// 단위를 바꾸면 다음 턴부터 바로 반영되게 캐시를 비운다
onUnitsChange(() => {
  cached = null;
});

async function resourceRows(force: boolean) {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.rows;
  const rows = await Promise.all(RESOURCES.map(async (r) => ({ r, why: await availability(r) })));
  cached = { at: Date.now(), rows };
  return rows;
}

// 기능별 사용법(무엇을 할 수 있는지, 예시)은 각 도구 설명에 있으니 여기서는 되풀이하지 않는다(2026-12-17 Shawn).
// 도구마다 고른 센서(메뉴 > 도구, 기본은 코드의 sensors)의 안내 한 줄과 상태를, 그 도구가 들어갈 때만 넣는다.
// toolIds: 이번에 넘기는 도구(골라 넣었을 때). 없으면(전부 넣을 때) 못 쓰는 자원과 이유만 짧게 넣는다
// userText: 센서 선택이 Any인 도구는 요청 문장에 맞는 센서(cue)만 넣는다
// offTools: 요청에 맞았지만 사용자가 꺼 둔 도구(메뉴 > 도구)
export async function capabilitiesPrompt(toolIds?: string[], userText = '', offTools: string[] = [], force = false): Promise<string> {
  const rows = await resourceRows(force);
  const lines = [pr('features_header')];
  if (offTools.length) lines.push(pr('features_off', { names: offTools.join(', ') }));
  if (toolIds) {
    const keys = new Set<string>();
    for (const k of toolIds.flatMap(toolSensors)) {
      if (k !== ANY_SENSOR) keys.add(k);
      else for (const r of RESOURCES) if (r.cue?.test(userText)) keys.add(r.key);
    }
    const picked = rows.filter((x) => keys.has(x.r.key));
    if (picked.length) {
      lines.push(pr('related_sensors'));
      for (const x of picked) lines.push(`  - ${enLine(x.r)}${x.why ? ` [unavailable now: ${x.why}]` : ''}`);
    }
  } else {
    const no = rows.filter((x) => x.why);
    if (no.length) lines.push(pr('unavailable_now', { list: no.map((x) => `${enLine(x.r).split(':')[0]}: ${x.why}`).join(', ') }));
  }
  if ((!toolIds || toolIds.includes('memory_save')) && isToolEnabled('memory_save')) lines.push(pr('memory_line'));
  lines.push(unitsPrompt());
  lines.push(pr('not_in_app', { list: notSupported() }));
  return lines.join('\n');
}
