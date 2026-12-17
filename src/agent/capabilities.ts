import { Accelerometer, Barometer, DeviceMotion, Gyroscope, LightSensor, Magnetometer, Pedometer } from 'expo-sensors';
import { PERMISSIONS, type PermissionKind, type PermStatus } from '../privacy/permissions';
import { nfcState } from '../sensors/nfc';
import { isTorchAvailable } from '../sensors/torch';
import { onUnitsChange, unitsPrompt } from '../settings/units';
import { isProximityAvailable } from '../sensors/proximity';
import { isSensorAllowed } from '../registry/sensorPolicy';

// 모델이 답하기 전에 "지금 이 폰에서 쓸 수 있는 자원"을 알게 한다.
// 센서가 실제로 있는지, OS 권한, 설정의 "AI 사용" 스위치를 확인해서 시스템 프롬프트에 짧게 넣는다.
// 그래야 모델이 요청을 보고 어떤 자원을 쓸지 고르고, 안 되는 건 이유와 함께 못 한다고 말할 수 있다.

interface Resource {
  key: string; // sensorPolicy 키
  name: string;
  use: string; // 이걸로 할 수 있는 일
  sensor?: { isAvailableAsync: () => Promise<boolean> };
  available?: () => Promise<string | null>; // 센서 말고 다른 방법으로 있는지 확인(없으면 이유)
  permission?: PermissionKind;
}

const RESOURCES: Resource[] = [
  { key: 'accelerometer', name: '가속도계', use: '흔들림·움직임 감지, 기울기, 수평계', sensor: Accelerometer },
  { key: 'gyroscope', name: '자이로스코프', use: '회전 속도', sensor: Gyroscope },
  { key: 'magnetometer', name: '지자기 센서', use: '나침반·방향, 자기장(자석·금속)', sensor: Magnetometer },
  { key: 'rotation_vector', name: '자세 센서', use: '폰 자세(요·피치·롤)', sensor: DeviceMotion },
  { key: 'barometer', name: '기압계', use: '기압, 높이 변화(층 이동)', sensor: Barometer },
  { key: 'light', name: '조도 센서', use: '주변 밝기(어두워짐·밝아짐)', sensor: LightSensor },
  { key: 'pedometer', name: '걸음 수 센서', use: '걸음 수 세기', sensor: Pedometer, permission: 'activity' },
  { key: 'battery', name: '배터리', use: '잔량, 충전 상태' },
  { key: 'bluetooth_le', name: '블루투스', use: '주변 BLE 기기 검색', permission: 'bluetooth' },
  { key: 'calendar', name: '캘린더', use: '일정 읽기(쓰기는 안 됨)', permission: 'calendar' },
  { key: 'gnss', name: 'GPS', use: '좌표·고도·속도, 가장 가까운 도시 이름(미국은 카운티·주까지, 앱 안 지명 표), 장소 저장(주차 위치 등)과 그곳까지 거리·방향, 도착 알림. 거리 주소·동네·지도·길찾기는 안 됨', permission: 'location' },
  { key: 'microphone', name: '마이크', use: '주변 소리 크기(dB) 측정, 소리 나면 알림. 음성 인식·녹음 저장은 안 됨', permission: 'microphone' },
  { key: 'camera', name: '카메라', use: '앱 안 카메라를 띄워 사용자가 직접 찍게 하기(camera_open). 찍은 사진은 첨부되어 다음 질문 때 봄', permission: 'camera' },
  {
    key: 'flashlight',
    name: '손전등',
    use: '플래시 켜기·끄기(flashlight)',
    available: async () => (isTorchAvailable() ? null : '이 폰에서 못 씀'),
  },
  {
    key: 'proximity',
    name: '근접 센서',
    use: '화면 위쪽이 가려졌는지(주머니·손·덮개), 가려지면/치워지면 알림',
    available: async () => (isProximityAvailable() ? null : '이 폰에 없음'),
  },
  {
    key: 'nfc',
    name: 'NFC',
    use: '태그·카드 ID와 글자·주소 읽기(쓰기·결제·교통카드 잔액은 안 됨)',
    available: async () => {
      const st = await nfcState();
      return st === 'on' ? null : st === 'off' ? 'NFC가 꺼져 있음(폰 설정에서 켜야 함)' : '이 폰에 없음';
    },
  },
];

// 앱에 아직 없는 것. 요청이 오면 못 한다고 말해야 한다.
const NOT_SUPPORTED =
  '인터넷 검색·웹, 거리 주소·동네 이름·다른 곳의 좌표 찾기·지도·길찾기, 사진을 몰래 찍기(사용자가 직접 찍거나 첨부한 사진만 봄), 음성 인식·녹음, NFC 쓰기, 전화·문자·메일 보내기, 연락처, 일정 추가·수정, 다른 앱 조작, 백그라운드 알림(앱을 내리면 알림이 늦거나 안 울림)';

const STATUS_TEXT: Record<PermStatus, string> = {
  granted: '',
  not_needed: '',
  denied: '권한 필요(요청하면 사용 가능)',
  blocked: '권한 거부됨(설정 > 센서·권한에서 허용해야 함)',
};

let cached: { at: number; text: string } | null = null;
const TTL_MS = 30_000; // 매 턴 확인하면 첫 응답이 늦어져서 30초 동안은 이전 결과를 쓴다

async function availability(r: Resource): Promise<string | null> {
  if (r.sensor) {
    try {
      if (!(await r.sensor.isAvailableAsync())) return '이 폰에 없음';
    } catch {
      return '확인 안 됨';
    }
  }
  if (r.available) {
    try {
      const why = await r.available();
      if (why) return why;
    } catch {
      return '확인 안 됨';
    }
  }
  if (!isSensorAllowed(r.key)) return '사용자가 AI 사용을 꺼 둠(설정 > 센서·권한)';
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

export async function capabilitiesPrompt(force = false): Promise<string> {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.text;
  const rows = await Promise.all(RESOURCES.map(async (r) => ({ r, why: await availability(r) })));
  const ok = rows.filter((x) => !x.why);
  const no = rows.filter((x) => x.why);
  const lines = ['[지금 이 폰에서 쓸 수 있는 자원: 답하기 전에 여기서 고르고, 도구로 실행해]'];
  lines.push('- 쓸 수 있음: ' + ok.map((x) => `${x.r.name}(${x.r.use})`).join(', '));
  if (no.length) lines.push('- 지금은 못 씀: ' + no.map((x) => `${x.r.name}: ${x.why}`).join(', '));
  lines.push('- 진동 알림: 시간(타이머), 위 센서 값 조건(alert_set: 밝기·기압·높이·기울기·회전·자기장·걸음·소리·가림·속도·장소 거리). 앱이 화면에 떠 있을 때만 확실함');
  lines.push('- 그림: 간단한 벡터 그림이나 도트(픽셀) 그림을 도형 목록으로 그려 대화창에 보여줌(sketch_draw). 사진·실사 이미지 생성은 안 됨');
  lines.push('- 여러 자원을 조합해도 됨. 예: 저장한 장소 쪽 찾기=compass_open(target=장소), 눈앞 물건 보기=camera_open');
  lines.push('- 메모리: 아래 [메모리] 내용을 기억으로 쓰고, 새로 기억할 건 memory_save');
  lines.push(unitsPrompt());
  lines.push(`- 앱에 없는 기능(요청하면 못 한다고 말해): ${NOT_SUPPORTED}`);
  const text = lines.join('\n');
  cached = { at: Date.now(), text };
  return text;
}
