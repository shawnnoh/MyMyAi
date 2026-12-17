// "기억해"라고 하지 않아도, 앞으로도 유지될 지시나 정의를 말했는지 본다.
// 여기서는 "그럴 가능성이 있다"만 판단하고, 저장할지는 모델이 정한다(memory_save).
// 예외로, 아주 분명한 지시(strong)인데 모델이 저장하지 않으면 loop.ts가 대신 저장한다.
//
// - 지시(rule): "앞으로 반말로 해", "이제부터 답은 세 줄로 해", "이모지 쓰지 마", "항상 출처를 붙여"
// - 정의(fact): "회사는 판교 사무실이야", "앞으로 '집'이라고 하면 분당 집이야", "내 차는 아이오닉5야"

export type MemoryIntent = { type: 'rule' | 'fact'; strong: boolean };

// 앞으로도 계속이라는 뜻의 말
const FROM_NOW = /(앞으로|이제부터|이제 ?부턴|지금부터|다음부터|담부터|항상|매번|언제나|늘 |평소에|기본으로|기본적으로)/;
// 지시·금지로 끝나는 말
const DIRECTIVE = /(해|해줘|해 ?줘|해라|하도록 ?해|하도록|하자|해야 ?돼|해야 ?해|하지 ?마|하지 ?말아|하지 ?말고|쓰지 ?마|말하지 ?마|불러|부르도록|라고 ?해|라고 ?불러|으로 ?해|로 ?해|하면 ?돼|하면 ?안 ?돼)[.!~ ]*$/;
// "앞으로/항상"과 함께 오면 지시로 보는 반말 명령형 어미
const IMPERATIVE_END = /(어|아|여|해|줘|라|자|마|게)[.!~ ]*$/;
// "앞으로" 없이도 오래 갈 가능성이 큰 지시: 금지, 호칭·말투 정하기
const LASTING = /(하지 ?마|하지 ?말아|쓰지 ?마|말하지 ?마|붙이지 ?마|넣지 ?마|라고 ?불러|라고 ?부르|이라고 ?불러|말투|반말|존댓말|존대)/;
// 한 번만 하는 요청(알림·측정·화면 열기)은 지시가 아니다
const ONE_SHOT = /(\d+\s*(초|분|시간)\s*(뒤|후)|되면 ?알려|하면 ?알려|켜줘|열어|보여줘|재줘|측정|찾아줘|검색|지금 ?몇|오늘|내일|이번 ?주)/;
// 정의: "A는 B야", "A라고 하면 B야"
const DEFINITION =
  /^(?:앞으로\s*)?['"‘“]?(.{1,24}?)['"’”]?\s*(?:은|는|이란|란|라는 ?건|이라는 ?건|라고 ?하면|이라고 ?하면)\s+(.{1,80}?)(?:이야|야|이다|다|임|이에요|예요|입니다|을 ?말해|를 ?말해|을 ?뜻해|를 ?뜻해|거야|거임)[.!~]*$/;
// 지금 대화에만 해당하는 주어(사진·방금 말한 것)는 정의로 보지 않는다
const DEICTIC = /^(이건|이거|이게|그건|그거|그게|저건|저거|저게|여기|거기|지금|오늘|내일|방금)/;
// 질문은 지시·정의가 아니다
const QUESTION = /(\?|까$|까요$|니$|나요$|냐$|어때|뭐야|뭔데|맞아\??$|있어\??$)/;

export function detectMemoryIntent(text: string): MemoryIntent | null {
  const t = text.trim();
  if (t.length < 4 || t.length > 160 || QUESTION.test(t)) return null;
  if (/기억/.test(t)) return null; // "기억해"는 shortcuts.ts에서 바로 저장한다

  const fromNow = FROM_NOW.test(t);
  if (!ONE_SHOT.test(t)) {
    // "앞으로/항상"이 붙은 지시는 분명하다("항상 출처를 붙여"처럼 어미가 달라도)
    if (fromNow && (DIRECTIVE.test(t) || IMPERATIVE_END.test(t))) return { type: 'rule', strong: true };
    // 없으면 대부분 이번 한 번 부탁("요약해줘")이라, 금지나 호칭 정하기처럼 오래 갈 가능성이 큰 것만 모델에게 묻는다
    if (LASTING.test(t) && !DEICTIC.test(t)) return { type: 'rule', strong: false };
  }
  const def = t.match(DEFINITION);
  if (def && !DEICTIC.test(def[1].trim()) && !ONE_SHOT.test(t)) {
    return { type: 'fact', strong: false }; // 정의는 대화 맥락에 따라 일회성일 수 있어서 모델에게 맡긴다
  }
  return null;
}

// 모델이 저장하지 않았을 때 대신 저장할 문장으로 정리한다(지시만). "앞으로 반말로 해" → "반말로 해"
export function normalizeRule(text: string) {
  return text
    .trim()
    .replace(/^(앞으로는?|이제부터는?|이제 ?부턴|지금부터는?|다음부터는?|담부터는?)\s*/, '')
    .replace(/[.!~\s]+$/, '');
}
