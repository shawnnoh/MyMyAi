import { L } from '../i18n';

// 명령의 사람용 이름. 생각 과정 표시와 설정 화면에서 쓴다. 읽을 때마다 현재 언어로 고른다.
const PAIRS: Record<string, [string, string]> = {
  compass_open: ['나침반 열기', 'Open compass'],
  compass_read: ['방위 측정', 'Measure heading'],
  level_open: ['수평계 열기', 'Open level'],
  level_read: ['기울기 측정', 'Measure tilt'],
  ble_scan: ['블루투스 기기 찾기', 'Scan Bluetooth devices'],
  battery_get: ['배터리 확인', 'Check battery'],
  sensor_info: ['센서 설명 찾기', 'Look up sensor info'],
  sensor_read: ['센서 측정', 'Read sensor'],
  calendar_events: ['일정 확인', 'Check calendar'],
  alert_set: ['알림 걸기', 'Set alert'],
  alert_cancel: ['알림 취소', 'Cancel alert'],
  memory_save: ['기억하기', 'Remember'],
  location_read: ['위치 확인', 'Check location'],
  place_save: ['장소 저장', 'Save place'],
  nfc_read: ['NFC 태그 읽기', 'Read NFC tag'],
  camera_open: ['카메라 열기', 'Open camera'],
  flashlight: ['손전등', 'Flashlight'],
  sketch_draw: ['그림 그리기', 'Drawing'],
  distance_to: ['도시까지 거리', 'Distance to a city'],
};

export const COMMAND_LABEL: Record<string, string> = new Proxy({} as Record<string, string>, {
  get: (_t, k) => {
    const p = typeof k === 'string' ? PAIRS[k] : undefined;
    return p ? L(p[0], p[1]) : undefined;
  },
  has: (_t, k) => typeof k === 'string' && k in PAIRS,
  ownKeys: () => Object.keys(PAIRS),
  getOwnPropertyDescriptor: (_t, k) =>
    typeof k === 'string' && k in PAIRS ? { enumerable: true, configurable: true, value: L(PAIRS[k][0], PAIRS[k][1]) } : undefined,
});

export const commandLabel = (name: string): string | undefined => COMMAND_LABEL[name];
