import type { ChatMessage, LLMEngine } from '../engine/types';
import { dispatch, toolSpecs } from '../registry/registry';
import type { Card, CommandContext } from '../registry/types';

const MAX_TOOL_ROUNDS = 3;
const HISTORY_LIMIT = 12; // 폰에서는 입력 처리(prefill)가 느려서 최근 대화만 넣는다

function systemPrompt() {
  const now = new Date();
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return [
    '너는 "나만의AI"야. 사용자의 폰 안에서만 동작하는 개인 비서야.',
    `지금은 ${date} (${days[now.getDay()]}) ${time}이야.`,
    '규칙:',
    '- 사용자가 쓰는 언어로, 짧고 분명하게 답해.',
    '- 폰의 센서나 기능이 필요하면 제공된 도구를 호출해. 측정값을 지어내지 마.',
    '- 도구 결과의 숫자를 그대로 쓰고, 사용자가 이해하기 쉬운 말로 풀어줘.',
    '- 도구로 할 수 없는 일이면 못 한다고 솔직하게 말해.',
    '- 인터넷 검색은 할 수 없어. 최신 정보가 필요한 질문이면 그렇다고 알려줘.',
  ].join('\n');
}

export interface TurnEvents {
  onToken: (token: string) => void;
  onResetStream: () => void; // 도구 호출 전까지 흘러나온 텍스트를 지운다
  onCard: (card: Card) => void;
  onToolStart: (name: string) => void;
}

export interface TurnResult {
  text: string;
  cards: Card[];
  tokensPerSecond?: number;
}

// 한 번의 사용자 요청 처리: LLM → (도구 호출 → 실행 → 결과 전달) 반복 → 최종 답변
export async function runTurn(
  engine: LLMEngine,
  history: ChatMessage[],
  userText: string,
  ctx: CommandContext,
  events: TurnEvents,
): Promise<TurnResult> {
  const tools = toolSpecs();
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt() },
    ...history.slice(-HISTORY_LIMIT),
    { role: 'user', content: userText },
  ];
  const cards: Card[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS;
    const reply = await engine.chat({
      messages,
      tools: lastRound ? undefined : tools, // 마지막 라운드는 도구 없이 답하게 해서 무한 반복을 막는다
      onToken: events.onToken,
    });

    if (!reply.toolCalls.length) {
      return { text: reply.text, cards, tokensPerSecond: reply.tokensPerSecond };
    }

    events.onResetStream();
    messages.push({ role: 'assistant', content: '', tool_calls: reply.toolCalls.map((c) => c.raw) });

    for (const call of reply.toolCalls) {
      events.onToolStart(call.name);
      const result = await dispatch(call.name, call.args, ctx);
      if (result.ok && result.card) {
        cards.push(result.card);
        events.onCard(result.card);
      }
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.name,
        content: JSON.stringify(result.ok ? result.data : { error: result.error }),
      });
    }
  }

  return { text: '요청을 끝까지 처리하지 못했어. 다시 말해줄래?', cards };
}
