// 센서 설명 카드 데이터(한글/영어). 앱에 내장하는 정적 데이터다.
// LLM이 센서를 설명할 때도 이 내용을 근거로 답하게 해서 지어내는 걸 막는다.

export interface SensorInfo {
  key: string;
  nameKo: string;
  nameEn: string;
  summary: string;
  unit: string;
  analogy: string;
  uses: string[];
  confusedWith?: string;
  derived?: boolean; // 실제 부품이 아니라 여러 센서 값을 합쳐 계산한 값
  en?: { summary: string; unit: string; analogy: string; uses: string[]; confusedWith?: string }; // 영어 화면용
}

export const SENSOR_INFO: SensorInfo[] = [
  {
    key: 'accelerometer',
    nameKo: '가속도계',
    nameEn: 'Accelerometer',
    summary: '폰의 움직임, 기울기, 충격을 재는 센서',
    unit: 'm/s² 또는 g',
    analogy: '가만히 두면 중력만 느껴서 약 1g(9.8m/s²)가 나와.',
    uses: ['수평계', '운동 횟수 세기', '세탁 완료 감지'],
    confusedWith: '자이로스코프는 "돌고 있는 속도"를, 가속도계는 "기울어진 정도와 움직임"을 재.',
    en: { summary: "Measures the phone's movement, tilt and shocks", unit: "m/s² or g", analogy: "At rest it feels only gravity, about 1g (9.8m/s²).", uses: ["Level", "Counting reps", "Washer-done detection"], confusedWith: "The gyroscope measures how fast it spins; the accelerometer measures tilt and movement." },
  },
  {
    key: 'gyroscope',
    nameKo: '자이로스코프',
    nameEn: 'Gyroscope',
    summary: '폰이 얼마나 빠르게 도는지 재는 센서',
    unit: '°/s',
    analogy: '팽이가 도는 속도를 느끼는 감각. 가만히 두면 0에 가까워.',
    uses: ['기울여서 조종하기', '회전 속도 측정'],
    confusedWith: '가속도계는 기울어진 정도를, 자이로는 회전 속도를 재.',
    en: { summary: "Measures how fast the phone rotates", unit: "°/s", analogy: "Like sensing how fast a top spins. Near 0 at rest.", uses: ["Tilt to steer", "Rotation speed"], confusedWith: "The accelerometer measures tilt; the gyroscope measures rotation speed." },
  },
  {
    key: 'magnetometer',
    nameKo: '지자기 센서',
    nameEn: 'Magnetometer',
    summary: '자기장의 세기와 방향을 재는 센서. 나침반의 원리',
    unit: 'µT',
    analogy: '지구 자기장은 보통 25~65µT야. 자석이나 철 가까이에서는 값이 크게 튀어.',
    uses: ['나침반', '금속·자석 탐지'],
    en: { summary: "Measures magnetic field strength and direction. How a compass works", unit: "µT", analogy: "Earth's field is usually 25–65µT. Near magnets or iron the value jumps.", uses: ["Compass", "Metal/magnet detection"] },
  },
  {
    key: 'barometer',
    nameKo: '기압계',
    nameEn: 'Barometer',
    summary: '공기의 압력을 재는 센서. 높이 변화를 알 수 있음',
    unit: 'hPa',
    analogy: '해수면 평균이 1013hPa야. 한 층 올라가면 약 0.4hPa 낮아져.',
    uses: ['층수·고도', '기압 추세'],
    en: { summary: "Measures air pressure. Shows changes in height", unit: "hPa", analogy: "Sea-level average is 1013hPa. One floor up is about 0.4hPa lower.", uses: ["Floor/altitude", "Pressure trend"] },
  },
  {
    key: 'light',
    nameKo: '조도 센서',
    nameEn: 'Ambient Light Sensor',
    summary: '주변 밝기를 재는 센서',
    unit: 'lux',
    analogy: '책 읽기 좋은 밝기는 300~500lux, 한낮 햇빛은 수만 lux야.',
    uses: ['조명 진단'],
    en: { summary: "Measures how bright it is around the phone", unit: "lux", analogy: "Good reading light is 300–500 lux; midday sun is tens of thousands.", uses: ["Lighting check"] },
  },
  {
    key: 'proximity',
    nameKo: '근접 센서',
    nameEn: 'Proximity Sensor',
    summary: '화면 앞에 물체가 가까이 있는지 감지하는 센서',
    unit: '가까움/멂',
    analogy: '통화할 때 귀를 대면 화면이 꺼지는 게 이 센서 덕분이야.',
    uses: ['손 흔들어 멈추기', '주머니 감지'],
    en: { summary: "Detects whether something is close to the screen", unit: "near/far", analogy: "It's why the screen turns off when you hold the phone to your ear.", uses: ["Wave to stop", "Pocket detection"] },
  },
  {
    key: 'rotation_vector',
    nameKo: '회전 벡터',
    nameEn: 'Rotation Vector',
    summary: '폰이 향한 3차원 자세',
    unit: '방위·피치·롤',
    analogy: '가속도계, 자이로, 지자기 값을 합쳐서 계산한 값이야.',
    uses: ['나침반', '자세 표시'],
    derived: true,
    en: { summary: "The phone's 3D orientation", unit: "heading·pitch·roll", analogy: "Calculated by combining the accelerometer, gyroscope and magnetometer.", uses: ["Compass", "Orientation display"] },
  },
  {
    key: 'gnss',
    nameKo: '위성 위치',
    nameEn: 'GPS / GNSS',
    summary: '위성 신호로 위치, 속도, 고도를 구하는 수신기',
    unit: '위도·경도',
    analogy: '실내나 지하에서는 신호가 약해서 정확도가 크게 떨어져.',
    uses: ['주차 위치', '여기 오면 알려줘', '속도계'],
    en: { summary: "Receiver that gets position, speed and altitude from satellites", unit: "lat·lon", analogy: "Indoors or underground the signal is weak and accuracy drops a lot.", uses: ["Parking spot", "Tell me when I get here", "Speedometer"] },
  },
  {
    key: 'microphone',
    nameKo: '마이크',
    nameEn: 'Microphone',
    summary: '소리의 크기와 높낮이를 재는 센서',
    unit: 'dB, Hz',
    analogy: '조용한 방이 약 30dB, 대화가 약 60dB야.',
    uses: ['소음 측정', '튜너', '소리 감지'],
    en: { summary: "Measures loudness and pitch of sound", unit: "dB, Hz", analogy: "A quiet room is about 30dB; conversation about 60dB.", uses: ["Noise meter", "Tuner", "Sound detection"] },
  },
  {
    key: 'bluetooth_le',
    nameKo: '블루투스 저전력',
    nameEn: 'Bluetooth LE',
    summary: '가까운 기기와 통신하고 신호 세기를 재는 무선 기능',
    unit: 'dBm',
    analogy: '신호 세기는 음수로 나와. -50이면 아주 가깝고 -90이면 멀어.',
    uses: ['주변 기기 찾기', 'ESP32 제어', '분실 경고'],
    en: { summary: "Wireless link to nearby devices; also measures signal strength", unit: "dBm", analogy: "Signal strength is negative: -50 is very close, -90 is far.", uses: ["Find nearby devices", "ESP32 control", "Left-behind alert"] },
  },
  {
    key: 'nfc',
    nameKo: '근거리 무선 통신',
    nameEn: 'NFC',
    summary: '태그를 몇 cm 거리에서 읽고 쓰는 기능',
    unit: '없음',
    analogy: '교통카드를 찍는 것과 같은 원리야.',
    uses: ['태그 자동화'],
    en: { summary: "Reads and writes tags from a few cm away", unit: "none", analogy: "Same idea as tapping a transit card.", uses: ["Tag automation"] },
  },
];

export function findSensorInfo(query: string): SensorInfo | undefined {
  const q = query.toLowerCase().replace(/\s/g, '');
  return SENSOR_INFO.find(
    (s) =>
      s.key === q ||
      s.nameEn.toLowerCase().replace(/\s/g, '').includes(q) ||
      s.nameKo.replace(/\s/g, '').includes(q) ||
      q.includes(s.nameKo.replace(/\s/g, '')),
  );
}

// 화면 언어에 맞는 설명. 영어 문구가 없으면 한국어 그대로
export function localInfo(info: SensorInfo, en: boolean) {
  const e = en ? info.en : undefined;
  return {
    name: en ? info.nameEn : info.nameKo,
    summary: e?.summary ?? info.summary,
    unit: e?.unit ?? info.unit,
    analogy: e?.analogy ?? info.analogy,
    uses: e?.uses ?? info.uses,
    confusedWith: e ? e.confusedWith : info.confusedWith,
  };
}
