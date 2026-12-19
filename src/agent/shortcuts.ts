import { L } from '../i18n';
import { settingOn } from '../config/config';

// 확실한 요청은 LLM을 거치지 않고 바로 명령을 실행한다.
//
// 왜: 작은 모델(E2B/E4B)은 "나침반 켜줘"에 도구를 부르지 않고 "나침반 켰어"라고 말로만 답하는 일이 잦다.
// 화면을 띄우는 요청은 오해의 여지가 거의 없어서, 패턴이 확실히 맞으면 바로 실행하는 편이 낫다.
// 여기서도 등록된 명령만 이름으로 호출한다(원칙 4 유지).
//
// 도구 호출 정확도 실험(CLAUDE.md)을 할 때는 SHORTCUTS_ENABLED를 false로 두고 모델만으로 측정한다.

export const SHORTCUTS_ENABLED = true;
const shortcutsOn = () => SHORTCUTS_ENABLED && settingOn('shortcuts', true); // src/config/settings.md

export interface Shortcut {
  command: string;
  target: RegExp; // 무엇을
  action: RegExp; // 어떻게(켜기/열기/보여주기)
  reply: string | ((data: any) => string); // 결과 데이터로 답을 만들 수도 있다
  args?: (text: string) => Record<string, unknown>;
}

export function shortcutReply(s: Shortcut, data: unknown) {
  return typeof s.reply === 'function' ? s.reply(data) : s.reply;
}

// 알림: "3초 뒤 알려줘", "어두워지면 알려줘", "충전 다 되면 알려줘", "알림 취소해"
const NOTIFY = /(알려|알림|깨워|울려|진동)/;
const ALERT_REPLY = (d: any) =>
  `${d?.set ? `${d.set} ` : ''}${L('진동으로 알려줄게. 위 상태 바에서 확인하거나 취소할 수 있어.', "I'll let you know with a vibration. You can check or cancel it in the status bar above.")}`;
const DIR = /(북동|북서|남동|남서|북|남|동|서)\s*(?:쪽|방향)?\s*(?:으로|을|를|이|가)?\s*(?:가리키|향하|향해|향|보면|보게|되면|맞추)/;
const num = (t: string, re: RegExp) => {
  const m = t.match(re);
  return m ? Number(m[1]) : undefined;
};

function matchAlert(t: string): Shortcut | null {
  if (/(알림|알람).*(취소|꺼|끄|지워|없애)/.test(t)) {
    return { command: 'alert_cancel', target: /./, action: /./, reply: () => L('걸어둔 알림을 모두 취소했어.', 'I cancelled all your alerts.') };
  }
  if (!NOTIFY.test(t) || /(말고|하지 ?마)/.test(t)) return null;
  const mk = (args: Record<string, unknown>): Shortcut => ({
    command: 'alert_set',
    target: /./,
    action: /./,
    reply: ALERT_REPLY,
    args: () => args,
  });
  const time = t.match(/(\d+(?:\.\d+)?)\s*(초|분|시간)\s*(?:뒤|후|있다|지나)/);
  if (time) {
    const n = parseFloat(time[1]);
    const sec = Math.round(n * (time[2] === '시간' ? 3600 : time[2] === '분' ? 60 : 1));
    if (sec >= 1 && sec <= 86400) return mk({ kind: 'timer', seconds: sec });
  }
  const dir = t.match(DIR);
  if (dir) return mk({ kind: 'heading', direction: dir[1] });
  const deg = num(t, /(\d+)\s*(?:도|°)/);
  if (/(평평|수평)/.test(t)) return mk({ kind: 'sensor', metric: 'tilt_deg', op: 'below', threshold: 3 });
  if (/(기울|기울어)/.test(t)) return mk({ kind: 'sensor', metric: 'tilt_deg', op: 'above', threshold: deg ?? 30 });
  const steps = num(t, /(\d+)\s*(?:걸음|보)/);
  if (steps) return mk({ kind: 'sensor', metric: 'steps', op: 'above', threshold: steps });
  const meters = num(t, /(\d+(?:\.\d+)?)\s*(?:m|미터|층)/i);
  if (meters && /(올라|높아)/.test(t)) return mk({ kind: 'sensor', metric: 'altitude_change_m', op: 'above', threshold: /층/.test(t) ? meters * 3 : meters });
  if (meters && /(내려|낮아)/.test(t)) return mk({ kind: 'sensor', metric: 'altitude_change_m', op: 'below', threshold: -(/층/.test(t) ? meters * 3 : meters) });
  if (/(자석|자기장)/.test(t)) return mk({ kind: 'sensor', metric: 'magnetic_ut', op: 'above', threshold: 100 });
  if (/(돌리|회전|빙글)/.test(t)) return mk({ kind: 'sensor', metric: 'rotation_dps', op: 'above', threshold: deg ?? 90 });
  const hpa = num(t, /기압.*?(\d{3,4})/);
  if (hpa) return mk({ kind: 'sensor', metric: 'pressure_hpa', op: /(이상|넘|오르)/.test(t) ? 'above' : 'below', threshold: hpa });
  if (/(어두워지|깜깜해지|불 ?꺼지|해 ?지|밤이 ?되)/.test(t)) return mk({ kind: 'dark' });
  if (/(밝아지|불 ?켜지|해 ?뜨|아침이 ?되)/.test(t)) return mk({ kind: 'bright' });
  if (/충전.*(다 ?되|완료|끝나|꽉|100)/.test(t)) return mk({ kind: 'battery_full' });
  const bat = t.match(/배터리.*?(\d{1,3})\s*%?/);
  if (bat && /(이하|밑|아래|떨어지|되면|남으면)/.test(t)) return mk({ kind: 'battery_below', threshold: Number(bat[1]) });
  if (/(움직이|건드리|만지|들어 ?올리|흔들리|집어)/.test(t)) return mk({ kind: 'moved' });
  return null;
}

const OPEN = /(켜|켜줘|켜 줘|열어|열|띄워|띄|보여|실행|틀어|open|show|start|launch)/i;

// "북쪽이 어디야", "남쪽 찾아줘" → 목표 방향 나침반
const FIND_DIR = /^(정)?(북동|북서|남동|남서|북|남|동|서)\s*(?:쪽|방향|녘)?\s*(?:은|는|이|가|을|를)?\s*(?:어디|어느 ?쪽|어느 ?방향|찾아|가리켜|알려|보여)/;
function matchFindDirection(t: string): Shortcut | null {
  const m = t.match(FIND_DIR);
  if (!m || NOTIFY_WHEN.test(t)) return null;
  const dir = m[2];
  return {
    command: 'compass_open',
    target: /./,
    action: /./,
    reply: () => {
      const en = ({ 북: 'north', 남: 'south', 동: 'east', 서: 'west', 북동: 'northeast', 북서: 'northwest', 남동: 'southeast', 남서: 'southwest' } as Record<string, string>)[dir] ?? dir;
      return L(`🧭 ${dir}쪽을 찾을게. 화면 안내대로 폰을 돌려 봐.`, `🧭 Finding ${en}. Turn your phone as the screen guides you.`);
    },
    args: () => ({ target: dir }),
  };
}
// "북쪽 가리키면 알려줘"는 알림이라 여기서 제외
const NOTIFY_WHEN = /(되면|하면|면 ?알려|면 ?진동)/;

const SHORTCUTS: Shortcut[] = [
  { command: 'compass_open', target: /(나침반|컴퍼스|compass)/i, action: OPEN, reply: () => L('🧭 나침반을 켤게.', '🧭 Opening the compass.') },
  { command: 'level_open', target: /(수평계|수평기|레벨기|level)/i, action: OPEN, reply: () => L('📐 수평계를 켤게.', '📐 Opening the level.') },
  // 일정은 작은 모델이 "오늘 일정 없어"처럼 지어내기 쉬워서, 묻는 게 확실하면 바로 캘린더를 읽는다
  {
    command: 'calendar_events',
    target: /(일정|스케줄|약속|캘린더|schedule|calendar)/i,
    action: /(뭐|뭔|있|알려|보여|확인|어때|몇|오늘|내일|이번 ?주|\?|what)/i,
    reply: () => L('📅 캘린더에서 일정을 가져왔어.', '📅 Got your events from the calendar.'),
    args: (t) => ({ range: /내일|tomorrow/i.test(t) ? 'tomorrow' : /(이번 ?주|일주일|한 ?주|week)/i.test(t) ? 'week' : 'today' }),
  },
];

// 부정·질문 표현이 있으면 바로 실행하지 않고 LLM에게 맡긴다. 예: "나침반 켜지 마", "나침반 어떻게 켜?"
// "켜줄래?"처럼 물음표가 붙은 부탁은 실행 대상이라 물음표 자체로는 거르지 않는다.
const SKIP = /(말고|하지 ?마|켜지 ?마|열지 ?마|끄|꺼|닫|어떻게|왜|원리|방법|만들|추가|등록|잡아|지워|삭제|바꿔|옮겨)/;
// 화면 열기는 "뭐야/무엇"이 들어가면 설명 요청이라 거른다(예: "나침반이 뭐야")
const ASK_WHAT = /(뭐야|무엇)/;

// 기능 이름만 말하면("나침반", "배터리?", "일정") 그 기능을 실행해 달라는 뜻으로 본다.
// 작은 모델은 이름만 받으면 "나침반 켜줘"처럼 따라 말하기 쉬워서 여기서 바로 처리한다.
const BARE: { name: RegExp; shortcut: Shortcut }[] = [
  { name: /^(나침반|컴퍼스|compass)$/i, shortcut: SHORTCUTS[0] },
  { name: /^(수평계|수평기|레벨기|level)$/i, shortcut: SHORTCUTS[1] },
  { name: /^(오늘 ?)?(일정|스케줄|캘린더|약속)$/, shortcut: SHORTCUTS[2] },
  { name: /^(내일 ?)(일정|스케줄|약속)$/, shortcut: SHORTCUTS[2] },
  { name: /^(배터리|전원|충전 ?상태)$/, shortcut: { command: 'battery_get', target: /./, action: /./, reply: () => L('🔋 배터리 상태를 확인했어.', '🔋 Checked the battery status.') } },
  { name: /^((내 ?)?(위치|좌표|gps)|현재 ?위치)$/i, shortcut: { command: 'location_read', target: /./, action: /./, reply: () => L('📍 지금 위치를 쟀어.', '📍 Got your current location.') } }, // "여기 어디야·무슨 도시"는 모델이 고른다(주소 찾기 API 도구가 켜져 있으면 그쪽)
  { name: /^(nfc|엔에프씨)( ?태그| ?읽기)?$/i, shortcut: { command: 'nfc_read', target: /./, action: /./, reply: () => L('📶 NFC 태그를 읽었어.', '📶 Read the NFC tag.') } },
  { name: /^(카메라|사진 ?찍기)$/, shortcut: { command: 'camera_open', target: /./, action: /./, reply: () => L('📷 카메라를 열게. 찍으면 사진이 첨부돼.', "📷 Opening the camera. The photo you take will be attached.") } },
  { name: /^(블루투스|주변 ?기기|bluetooth|ble)$/i, shortcut: { command: 'ble_scan', target: /./, action: /./, reply: () => L('📶 주변 블루투스 기기를 찾았어.', '📶 Scanned for nearby Bluetooth devices.') } },
  ...(
    [
      [/^(기압|고도|기압계)$/, 'barometer', '🌡️ 기압을 쟀어.', '🌡️ Measured the air pressure.'],
      [/^(밝기|조도|조도 ?센서)$/, 'light', '💡 밝기를 쟀어.', '💡 Measured the brightness.'],
      [/^(자기장|지자기)$/, 'magnetometer', '🧲 자기장을 쟀어.', '🧲 Measured the magnetic field.'],
      [/^(가속도|가속도계|흔들림)$/, 'accelerometer', '📳 가속도를 쟀어.', '📳 Measured the acceleration.'],
      [/^(자이로|자이로스코프|회전)$/, 'gyroscope', '🔄 회전 속도를 쟀어.', '🔄 Measured the rotation rate.'],
      [/^(자세|기울기)$/, 'rotation_vector', '📐 자세를 쟀어.', '📐 Measured the orientation.'],
      [/^(소음|소리 ?크기|데시벨|소음 ?측정|db)$/i, 'sound', '🎤 소리 크기를 쟀어.', '🎤 Measured the sound level.'],
      [/^(근접|근접 ?센서)$/, 'proximity', '✋ 근접 센서를 읽었어.', '✋ Read the proximity sensor.'],
    ] as const
  ).map(([name, sensor, ko, en]) => ({
    name,
    shortcut: { command: 'sensor_read', target: /./, action: /./, reply: () => L(ko, en), args: () => ({ sensor }) },
  })),
];

// 손전등: "플래시 켜", "손전등 꺼", "후레시". 끄기 말("꺼")이 SKIP에 걸리므로 먼저 본다.
const TORCH = /(플래시|플래쉬|후레시|후레쉬|손전등|flash ?light|torch)/i;
const BLINK_REPLY = (d: any) => (d?.blinking ? L(`🔦 ${d.blinking} 시작했어. "손전등 꺼"라고 하면 멈춰.`, `🔦 Started: ${d.blinking}. Say "turn off the flashlight" to stop.`) : L('🔦 손전등을 껐어.', '🔦 Turned the flashlight off.'));
function matchTorch(t: string): Shortcut | null {
  // "SOS", "SOS 보내줘", "구조 신호" → SOS (플래시라는 말이 없어도)
  if (/^(sos|에스오에스)(\s*(신호|보내|켜|해|줘|좀)+.*)?$/i.test(t) || (/(sos|구조 ?신호)/i.test(t) && (TORCH.test(t) || /(보내|켜|깜빡)/.test(t)))) {
    return { command: 'flashlight', target: /./, action: /./, reply: BLINK_REPLY, args: () => ({ state: 'sos' }) };
  }
  const morse = t.match(/모스 ?부호로?\s*([A-Za-z0-9 ]+?)\s*(?:보내|깜빡|쳐|해)?(?:줘|봐)?[.!]*$/);
  if (morse) return { command: 'flashlight', target: /./, action: /./, reply: BLINK_REPLY, args: () => ({ state: 'morse', text: morse[1].trim() }) };
  if (TORCH.test(t) && /(깜빡|깜박|번쩍)/.test(t) && !/(알려|되면|뭐야|왜|원리)/.test(t)) {
    const n = t.match(/(\d+)\s*(?:번|회)/);
    const sec = t.match(/(\d+(?:\.\d+)?)\s*초\s*(?:마다|간격|에 ?한 ?번)/);
    const args: Record<string, unknown> = { state: 'blink' };
    if (n) args.count = Number(n[1]);
    if (sec) args.interval_ms = Math.round(parseFloat(sec[1]) * 1000);
    return { command: 'flashlight', target: /./, action: /./, reply: BLINK_REPLY, args: () => args };
  }
  if (!TORCH.test(t) || /(알려|되면|하면|뭐야|무엇|어떻게|왜|원리|사진|찍)/.test(t)) return null;
  const off = /(꺼|끄|끈|off)/i.test(t);
  const on = /(켜|켠|키|on|밝혀)/i.test(t);
  const state = off && !on ? 'off' : on && !off ? 'on' : 'toggle';
  return {
    command: 'flashlight',
    target: TORCH,
    action: /./,
    reply: (d: any) => (d?.flashlight === 'on' ? L('🔦 손전등을 켰어.', '🔦 Turned the flashlight on.') : L('🔦 손전등을 껐어.', '🔦 Turned the flashlight off.')),
    args: () => ({ state }),
  };
}

export function matchShortcut(text: string): Shortcut | null {
  if (!shortcutsOn()) return null;
  const t = text.trim();
  // "~ 기억해줘"는 내용이 길 수 있어서 길이 제한보다 먼저 본다
  const mem = t.match(/^(?:기억해[:：,]?\s*)(.+)$/) ?? t.match(/^(.+?)\s*(?:라고|이라고|라는 ?거|란 ?거|는 ?거|을|를)?\s*기억해\s*(?:줘|둬|놔|주세요|두세요)?[.!~]*$/);
  if (mem && mem[1].trim().length >= 2 && !/(뭐|무엇|언제|어디|누구|왜|있어|했어|나요)/.test(mem[1]) && !/^(이 ?)?(위치|여기|이 ?곳|장소|자리)$/.test(mem[1].trim())) {
    const content = mem[1].trim().replace(/다고$/, '다').replace(/(이)?라고$/, '').trim();
    return { command: 'memory_save', target: /./, action: /./, reply: () => L('알겠어, 기억해 둘게.', "Got it, I'll remember that."), args: () => ({ content }) };
  }
  if (t.length > 40) return null; // 긴 문장은 다른 요청이 섞여 있을 수 있다
  const torch = matchTorch(t);
  if (torch) return torch;
  const findDir = matchFindDirection(t);
  if (findDir) return findDir;
  const alert = matchAlert(t); // 알림은 "꺼지면", "끝나면" 같은 말이 들어가서 SKIP보다 먼저 본다
  if (alert) return alert;
  // "나침반!", "나침반 좀", "배터리?" 같은 꼬리는 떼고 이름만 본다
  const bare = t.replace(/[\s.!?~,]+$/g, '').replace(/\s*(좀|요|please)$/i, '').trim();
  const b = BARE.find((x) => x.name.test(bare));
  if (b) return b.shortcut;
  if (SKIP.test(t)) return null;
  return (
    SHORTCUTS.find(
      (s) => s.target.test(t) && s.action.test(t) && !(s.command !== 'calendar_events' && ASK_WHAT.test(t)),
    ) ?? null
  );
}

// 모델이 도구를 부르지 않고 말로만 "켰어/열었어"라고 답했는지 본다.
// 맞으면 그 화면을 실제로 띄워서 말과 화면이 어긋나지 않게 한다.
const CLAIMED = /(켰|켜 ?놨|켜 ?뒀|열었|열어 ?놨|열어 ?뒀|띄웠|띄워 ?놨|보여 ?줄게|보여 ?드릴게|켜 ?드렸|열어 ?드렸)/;

// 모델이 결과 없이 "알려줄게", "확인해볼게"처럼 약속만 하고 끝냈는지 본다.
// 이럴 때는 답을 끝내지 않고 도구를 부르게 다시 시킨다(결과가 나올 때까지 일한다).
const PROMISE =
  /(알려 ?(줄|드릴)게|확인해 ?(볼|줄|드릴)게|찾아 ?(볼|줄|드릴)게|보여 ?(줄|드릴)게|가져 ?(올|와 ?줄|와 ?드릴)게|켜 ?(줄|드릴)게|열어 ?(줄|드릴)게|재 ?(볼|줄|드릴)게|측정해 ?(볼|줄|드릴)게|걸어 ?(둘|줄|드릴)게|기억할게|하겠습니다|드리겠습니다|잠시만|기다려)/;

export function promisedOnly(answer: string) {
  const t = answer.trim();
  return t.length > 0 && t.length <= 160 && PROMISE.test(t);
}

// 사용자 요청에서 무엇을 원하는지(나침반, 수평계, 일정 …)만 본다. 약속만 하고 끝났을 때 마지막 수단으로 쓴다.
export function shortcutForTarget(userText: string): Shortcut | null {
  if (!shortcutsOn() || SKIP.test(userText)) return null;
  return SHORTCUTS.find((s) => s.target.test(userText)) ?? null;
}

export function claimedButNotDone(answer: string): Shortcut | null {
  if (!shortcutsOn() || !CLAIMED.test(answer)) return null;
  // 일정은 "켰어/열었어"로 말하지 않으니 화면 열기만 본다
  return SHORTCUTS.find((s) => s.command !== 'calendar_events' && s.target.test(answer)) ?? null;
}
