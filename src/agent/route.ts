import { anyToolCue } from './toolSelect';
// 가벼운 대화 판별.
// "안녕", "고마워", "넌 누구야"처럼 폰 기능이 필요 없는 말은 도구 목록(수천 토큰)과 자원 안내를 빼고
// 메모리만 넣은 짧은 프롬프트로 답하게 한다. 폰에서는 입력 처리(prefill)가 느려서 이게 체감 속도를 크게 바꾼다.
//
// 원칙: 애매하면 전체 경로(도구 있음)로 보낸다. 가벼운 경로로 잘못 보내도
// 모델이 [TOOLS]라고 답하거나 약속만 하면 전체 경로로 다시 돌린다(loop.ts).

// 폰 기능·센서·앱 기능을 떠올리게 하는 낱말. 하나라도 있으면 가벼운 경로로 보내지 않는다
const TOOL_CUE = new RegExp(
  [
    // 센서·하드웨어
    '나침반|북쪽|남쪽|동쪽|서쪽|방향|방위|수평|기울|각도|자이로|가속|흔들|진동|자기장|자석|금속',
    '기압|고도|높이|몇 ?층|층수|밝기|밝아|어두|조도|걸음|만보|근접|가려|주머니',
    '배터리|충전|플래시|손전등|후레시|랜턴|깜빡|모스|sos|블루투스|ble|nfc|태그|와이파이|wi-?fi|신호',
    '카메라|사진|찍어|촬영|마이크|소리|소음|시끄|데시벨|db\\b|튜너|음정|음높이|조율',
    // 위치·거리
    '위치|여기|어디야|어디에|좌표|gps|주소|거리|얼마나 멀|km|마일|가까운 도시|장소|주차|집까지|까지',
    // 일정·알림·시간 조건
    '일정|스케줄|캘린더|약속|회의|미팅|알림|깨워|면 ?알려|면 ?진동|타이머|분 ?(뒤|후)|초 ?(뒤|후)|시간 ?(뒤|후)|되면|하면 알',
    // 화면·실행
    '켜|꺼|열어|띄워|보여 ?줘|재 ?줘|측정|확인해|찾아|스캔|검색',
    // 그림·기억
    '그려|그림|낙서|스케치|도트|픽셀|기억|저장|잊어|메모',
    // 이전 도구 결과에 이어지는 말
    '다시|또 ?해|한 ?번 ?더|계속|그만|멈춰|중지|취소|아까|방금|그거',
    // 영어
    '\\b(compass|north|level|tilt|battery|flash ?light|torch|blink|bluetooth|camera|photo|picture|mic|noise|sound|tuner|location|where|distance|how far|calendar|schedule|event|remind|alert|timer|alarm|draw|sketch|remember|save|scan|turn (on|off)|open|show|measure|again|stop|cancel)\\b',
  ].join('|'),
  'i',
);

// 생각(추론)이 도움이 될 만한 질문. 아니면 가벼운 경로에서는 생각 없이 바로 답한다
const NEEDS_THOUGHT = /(\d\s*(%|퍼센트|프로)|곱하기|나누기|더하기|빼기|\d\s*[-+*\/x×÷]\s*\d|몇 ?(cm|센티|미터|km|키로|킬로|파운드|리터|분|초|도|그램|kg|마일|인치|피트)|섭씨|화씨|나누면|\d+% of|왜|어떻게|원리|설명|이유|차이|비교|계산|풀어|증명|추천|장단점|분석|요약|번역|정리|코드|\bwhy\b|\bhow (do|does|to|can|is it)\b|explain|compare|calculate|solve|recommend|summar|translate)/i;

// 도구 없이 답할 때 생각을 켤지: 긴 말이거나 이유·계산·설명을 묻는 말
export const needsThought = (text: string) => text.trim().length > 40 || NEEDS_THOUGHT.test(text);

export interface LightRoute {
  thinking: boolean;
}

// 가벼운 경로로 보낼 수 있으면 생각을 켤지와 함께 돌려준다. 아니면 null
export function lightRoute(text: string, opts: { attachments: number; memoryIntent: boolean; drawRequest: boolean }): LightRoute | null {
  const t = text.trim();
  if (!t || opts.attachments > 0 || opts.memoryIntent || opts.drawRequest) return null;
  if (t.length > 200) return null; // 긴 요청은 무엇이 필요한지 모델이 판단하게 한다
  if (TOOL_CUE.test(t) || anyToolCue(t)) return null;
  return { thinking: needsThought(t) };
}

// 가벼운 경로에서 모델이 "도구가 필요하다"고 알리는 표시
export const NEEDS_TOOLS_MARK = '[TOOLS]';
export const needsTools = (reply: string) => /\[\s*TOOLS?\s*\]/i.test(reply);
