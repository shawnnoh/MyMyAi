import type { ChatMessage, ToolSpec } from '../engine/types';
import { isDrawRequest } from '../draw/presets';
import { offerable, toolId } from '../registry/registry';
import { API_TOOLS, isToolEnabled } from '../registry/toolConfig';

// 질문에 맞는 도구만 골라 모델에게 넘긴다.
//
// 왜: 도구 정의가 전체 프롬프트의 약 68%(18개, 약 3,700토큰, Q4_0 토크나이저로 측정 2026-12-17)를 차지한다.
// 폰에서는 입력 처리(prefill)가 느려서 이게 첫 글자까지의 시간을 거의 정한다. 작은 모델은 도구가 적을수록 고르기도 쉽다.
//
// 원칙: 확실할 때만 줄인다. 낱말이 하나도 안 걸리면 전부 넣는다(지금과 같음).
// 약속만 하고 끝나서 다시 돌릴 때(loop.ts의 forced)도 전부 넣는다.

// 도구별 단서(한/영). 하나라도 맞으면 그 도구를 넣는다
const CUES: Record<string, RegExp> = {
  compass_open: /[동서남북]향|나침반|북쪽|남쪽|동쪽|서쪽|북동|북서|남동|남서|방향|방위|어느 ?쪽|어디 ?쪽|쪽이|쪽으로|compass|north|south|east|west|heading|direction/i,
  compass_read: /[동서남북]향|나침반|북쪽|남쪽|동쪽|서쪽|방향|방위|어느 ?쪽|쪽이|compass|north|south|east|west|heading|direction/i,
  level_open: /경사|삐뚤|수평|기울|각도|평평|비뚤|level|tilt|angle|flat/i,
  level_read: /경사|삐뚤|수평|기울|각도|평평|비뚤|level|tilt|angle|flat/i,
  battery_get: /몇 ?퍼|몇 ?프로|빠떼리|배터리|밧데리|충전|전원|battery|charg/i,
  calendar_events: /뭐 ?있(더라|지|어|나)|일정|스케줄|스케쥴|캘린더|달력|약속|회의|미팅|예약|오늘 ?뭐|내일 ?뭐|바빠|한가|calendar|schedule|meeting|appointment|agenda|event|busy/i,
  location_read: /시속|속도|speed|how fast|위치|여기|어디|장소|좌표|gps|주소|도시|동네|지역|현재 ?곳|location|where|coordinates|city/i,
  place_save: /주차|장소|저장|기억|여기를|이 ?곳|park|save|remember (this|here)/i,
  flashlight: /비춰|불 ?좀|안 ?보여|플래시|플래쉬|손전등|후레시|후래시|랜턴|라이트|불 ?(좀 )?(켜|꺼)|깜빡|모스|sos|flash|torch|blink|morse/i,
  alert_set: /알림|알람|타이머|깨워|울려|(면|때).{0,8}(알려|말해|진동|불러)|진동해|(분|초|시간) ?(뒤|후|있다|지나)|\d+ ?(분|초|시간)|remind|alert|alarm|timer|notify|vibrate|wake|(know|me) when|in \d+ ?(min|sec|hour)/i,
  ble_scan: /블루투스|블투|ble|이어폰|버즈|워치|기기 ?(찾|검색|목록|스캔)|주변 ?기기|bluetooth|devices?\b/i,
  sensor_read: /럭스|lux|자세|센서|기압|고도|높이|몇 ?층|층수|밝기|밝아|밝은|어두|조도|소리|소음|시끄|조용|데시벨|db\b|자기장|자석|금속|걸음|만보|근접|가려|가림|회전|자이로|가속|흔들|sensor|pressure|altitude|bright|dark|noise|loud|quiet|decibel|magnet|steps|proximity|gyro|accel/i,
  sensor_info: /센서|하드웨어|사양|스펙|기능 ?뭐|뭐 ?할 ?수|sensor|hardware|spec/i,
  sketch_draw: /그려|그림|그리|스케치|낙서|도트|픽셀|draw|sketch|doodle|pixel/i,
  camera_open: /이거|이게|이것|what is this|카메라|사진|찍어|찍자|촬영|셀카|camera|photo|picture|snap|selfie/i,
  nfc_read: /스티커|nfc|태그|카드 ?(읽|찍|대)|교통 ?카드|tag/i,
  // API 도구(기본 꺼짐). 꺼져 있으면 아래에서 없는 단서로 친다
  api_location_search: /어디|도시|동네|지역|여기|where am|city|주소|번지|도로명|무슨 ?(길|거리|동네|동)|동네 ?이름|address|street|neighbou?rhood/i,
  api_web_search: /검색|찾아 ?봐|최신|요즘|뉴스|날씨|기온|주가|시세|환율|가격|영업 ?시간|문 ?열|어제|지난 ?밤|경기 ?결과|스코어|search|look up|google|latest|news|weather|price|stock|opening hours|yesterday|last night|score/i,
  api_gpt_image: /이미지|실사|사진 ?(같|처럼|으로)|(사진|그림) ?(만들|생성)|일러스트|수채화|유화|포스터|로고|ai ?그림|image|illustration|photo ?realistic|generate an? (picture|photo)|poster|logo/i,
  memory_save: /기억|외워|잊지|메모|앞으로|항상|불러|내 ?이름|부를|remember|memorize|note|always|from now on|call me/i,
};

// 이전 도구 결과에 이어지는 말. 직전 턴에 쓴 도구를 함께 넣는다
const FOLLOW_UP = /다시|또|한 ?번 ?더|계속|그만|멈춰|중지|취소|꺼|아까|방금|그거|이거|거기|그곳|again|stop|cancel|that|it\b/i;

// 같이 있어야 헷갈리지 않는 짝(하나가 들어가면 같이 넣는다)
const PAIRS: string[][] = [
  ['compass_open', 'compass_read'],
  ['level_open', 'level_read'],
  ['sensor_read', 'sensor_info'],
];

// 직전 턴(마지막 user 이후)에 모델이 부른 도구 이름
function lastTurnTools(history: ChatMessage[]): string[] {
  const names: string[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.role === 'user') break;
    for (const c of m.tool_calls ?? []) names.push(toolId(c.function.name) ?? c.function.name);
  }
  return names;
}

export interface ToolPick {
  tools: ToolSpec[];
  ids: string[]; // 고른 도구의 명령 id(호출 이름을 바꿔도 그대로)
  narrowed: boolean; // true면 일부만 골랐다
  off: string[]; // 요청에 맞았지만 사용자가 꺼 둔 도구 id(메뉴 > 도구)
  matched: boolean; // false면 단서가 하나도 안 걸려서 규칙으로는 정하지 못했다(tools는 전부)
  missing: string[]; // 요청에 맞지만 꺼져 있고 키가 없어 켤지 묻지도 못하는 API 도구 id. 있다는 것만 답 밑에 알린다
}

// 이번 실행에서 "켤까요?"에 아니라고 답한 도구. 같은 것을 요청마다 다시 묻지 않는다(앱을 다시 켜면 비워짐)
const declined = new Set<string>();
export const declineTool = (id: string) => void declined.add(id);
export const isDeclined = (id: string) => declined.has(id);
// 꺼 둔 API 도구 중 켤지 물을 수 없는 것(키 없음). 쓰지는 못해도 있다는 건 알린다(2026-12-29 Shawn). 거절한 것은 뺀다
export const isMissingApi = (id: string) => API_TOOLS.has(id) && !isToolEnabled(id) && !canAskToEnable(id) && !declined.has(id);
// 꺼져 있지만 켤지 물어볼 수 있는 도구(이 기기에 있고, 필요한 키가 있고, 아직 거절하지 않음)
export const canAskToEnable = (id: string) => offerable(id) && !declined.has(id);

// CUES 등은 명령 id 기준이다. 모델에게 보이는 이름은 바뀔 수 있다(메뉴 > 도구)
const idOf = (s: ToolSpec) => toolId(s.function.name) ?? s.function.name;
const result = (tools: ToolSpec[], narrowed: boolean, off: string[] = [], matched = true, missing: string[] = []): ToolPick => ({ tools, ids: tools.map(idOf), narrowed, off, matched, missing });

const CITY_ONLY = /도시|동네|지역|주소|번지|도로명|무슨 ?(길|거리|동)|어디야|어디에 ?있|where am i|what city|which city|city|address|street|neighbou?rhood/i;
const COORD_CUE = /좌표|gps|위도|경도|속도|시속|고도|주차|저장|coordinates|latitude|longitude|speed|altitude|parking|saved/i;

export function selectTools(all: ToolSpec[], text: string, history: ChatMessage[], opts: { memoryIntent: boolean; attachments: number }): ToolPick {
  if (opts.attachments > 0) return result(all, false, [], false); // 첨부는 무엇이 필요할지 모델이 본다
  const t = text.trim();
  const want = new Set<string>();
  for (const [name, re] of Object.entries(CUES)) if (re.test(t)) want.add(name);
  if (isDrawRequest(t)) want.add('sketch_draw');
  if (opts.memoryIntent) want.add('memory_save');
  if (FOLLOW_UP.test(t)) for (const n of lastTurnTools(history)) want.add(n);
  // 꺼 둔 API 도구: 켤지 물어볼 수 있으면(키가 있거나 필요 없고, 아직 거절 안 함) 남겨서 묻고, 아니면 없는 것으로 친다(키 없는 사람이 대부분)
  const missing = [...want].filter(isMissingApi);
  for (const id of API_TOOLS) if (!isToolEnabled(id) && !canAskToEnable(id)) want.delete(id);
  // 주소 찾기를 켜 두었고 도시·주소만 물으면 좌표 도구는 빼서 좌표만 답하고 끝나지 않게 한다(하네스 2026-12-18: "지금 무슨 도시야"에 location_read)
  if (want.has('api_location_search') && CITY_ONLY.test(t) && !COORD_CUE.test(t)) want.delete('location_read');
  if (want.size === 0) return result(all, false, [], false, missing);
  for (const pair of PAIRS) if (pair.some((n) => want.has(n))) pair.forEach((n) => want.add(n));
  const tools = all.filter((s) => want.has(idOf(s)));
  const off = [...want].filter((id) => !isToolEnabled(id));
  // 사용자가 꺼 둔 도구만 걸렸으면 다른 도구를 다 넣지 않는다. 프롬프트의 안내를 보고 꺼져 있다고 말하게 한다
  // (전부 넣으면 엉뚱한 도구로 대신하려 한다, 하네스 2026-12-17: "플래시 켜줘"에 alert_set을 권함)
  if (tools.length === 0 && off.length) return result([], true, off, true, missing);
  // 걸린 도구가 이 기기에서 하나도 안 보이면(센서 꺼짐 등) 전부 넣어서 모델이 못 한다고 말하게 한다
  if (tools.length === 0) return result(all, false, [], true, missing);
  return result(tools, tools.length < all.length, off, true, missing);
}

// 1차 판단을 모델이 했을 때: 모델이 고른 도구 id로 같은 모양의 결과를 만든다
export function pickByIds(all: ToolSpec[], ids: string[]): ToolPick {
  const want = new Set(ids);
  for (const pair of PAIRS) if (pair.some((n) => want.has(n))) pair.forEach((n) => want.add(n));
  const tools = all.filter((s) => want.has(idOf(s)));
  const off = [...want].filter((id) => !isToolEnabled(id) && (offerable(id) || !API_TOOLS.has(id)) && toolId(id));
  if (tools.length === 0 && off.length) return result([], true, off);
  if (tools.length === 0) return result(all, false, [], false);
  return result(tools, tools.length < all.length, off);
}

// 가벼운 경로 판별도 같은 단서를 쓴다: 도구 단서가 하나라도 있으면 가벼운 경로로 보내지 않는다
export const anyToolCue = (text: string) => Object.entries(CUES).some(([id, re]) => (!API_TOOLS.has(id) || isToolEnabled(id) || canAskToEnable(id)) && re.test(text));
