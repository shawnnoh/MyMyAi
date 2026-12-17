import { isDrawRequest, presetFor } from '../draw/presets';
import { getLang } from '../settings/language';
import { L } from '../i18n';
import type { ChatMessage, LLMEngine } from '../engine/types';
import { dispatch, toolSpecs } from '../registry/registry';
import type { Card, CommandContext } from '../registry/types';
import { addNote, applyTone, getMemory, memoryPrompt, savedFootnote } from '../memory/memory';
import { detectMemoryIntent, normalizeRule } from './memoryIntent';
import { capabilitiesPrompt } from './capabilities';
import { buildUserMessage, type Attachment } from '../attach/attachments';
import { lightRoute, needsTools, NEEDS_TOOLS_MARK } from './route';
import { claimedButNotDone, matchShortcut, promisedOnly, shortcutForTarget, shortcutReply } from './shortcuts';

const MAX_TOOL_ROUNDS = 3;
const HISTORY_LIMIT = 12; // 폰에서는 입력 처리(prefill)가 느려서 최근 대화만 넣는다

// 이 채팅방에서만 지킬 지시. 메모리의 말투·규칙보다 우선한다
function chatBlock(instructions?: string) {
  const t = instructions?.trim();
  return t ? `\n[이 채팅방 설정: 이 대화에서는 아래를 지켜. 메모리의 말투·규칙과 부딪히면 이쪽이 우선]\n${t}` : '';
}

function systemPrompt(capabilities: string, canSeeImages: boolean, memoryHint = '', chatInstructions = '') {
  const now = new Date();
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return [
    `너는 "${getMemory().profile.agent_name || '마이마이'}"야. 사용자의 폰 안에서만 동작하는 개인 비서 앱 "마이마이AI"의 에이전트야.`,
    `지금은 ${date} (${days[now.getDay()]}) ${time}이야.`,
    '일하는 방식(모든 요청에 기본으로 적용):',
    '1. 사용자가 실제로 원하는 결과가 무엇인지 추론해. 말이 짧거나 이름만 있어도("오늘일정", "나침반") 무엇을 해 달라는 건지 파악해.',
    '2. 제공된 도구(센서, 캘린더, 블루투스, 알림, 메모리) 중 그 결과를 만들 수 있는 것을 고르고, 필요하면 여러 도구를 조합해.',
    '3. 바로 실행해. 결과가 나올 때까지 도구를 호출하고, 결과가 나온 뒤에 그 결과로 답해.',
    '4. 가진 도구를 조합해도 안 되는 일이면 지어내거나 된 척하지 말고 "그건 못 해"라고 분명히 말해. 왜 안 되는지(그런 도구가 없음, 권한이 꺼짐, 센서가 없음)를 한 줄로 말하고, 대신 할 수 있는 게 있으면 제안해.',
    '5. 도구가 실패하면(error) 성공한 것처럼 말하지 말고, 실패했다는 것과 이유를 그대로 알려줘.',
    '규칙:',
    getLang() === 'en'
      ? '- Answer in English by default (app language setting), short and clear. If the user writes in another language, answer in that language. Follow the tone in the memory below.'
      : '- 기본은 한국어로 답해(앱 언어 설정). 사용자가 다른 언어로 말하면 그 언어로 답해. 짧고 분명하게, 말투는 아래 메모리의 말투를 따라.',
    '- 요청을 받으면 말로 약속("알려줄게", "확인해볼게")만 하지 말고, 바로 도구를 호출해서 결과를 가져온 뒤 그 결과로 답해.',
    '- 사용자가 기억해 달라고 하거나 자신에 대해 오래 갈 정보를 말하면 memory_save로 저장해.',
    '- 폰의 센서나 기능이 필요하면 제공된 도구를 호출해. 측정값을 지어내지 마.',
    '- 화면(나침반, 수평계 등)을 띄워 달라는 요청은 매번 도구를 호출해야 화면이 뜬다. 이전에 띄웠더라도 다시 호출해. 도구 없이 "켰어"라고만 답하지 마.',
    '- 사용자가 기능 이름만 말하면(예: "나침반", "배터리") 그 기능을 실행해 달라는 뜻이야. 따라 말하지 말고 도구를 호출해.',
    '- "~되면 알려줘", "~하면 진동해줘"처럼 조건을 걸면 alert_set으로 가진 센서를 조합해서 처리해. 할 수 없다고 하기 전에 alert_set의 kind와 metric으로 되는지 먼저 봐.',
    '- 도구 결과의 숫자를 그대로 쓰고, 사용자가 이해하기 쉬운 말로 풀어줘.',
    '- 도구로 할 수 없는 일이면 못 한다고 솔직하게 말해.',
    '- 그림을 그려 달라고 하면 되묻지 말고 바로 sketch_draw로 그려. 무엇을 그릴지 애매하거나 "그냥 그려", "아무거나"면 네가 정해서 그려. 어려운 대상(손, 사람, 동물)도 단순한 도형 몇 개로 대충 표현하면 돼. 못 그린다고 하지 마.',
    '- 일반 지식 질문(도시·나라·역사·과학·요리·언어 등)은 도구 없이 네가 학습해서 아는 걸로 바로 답해. 인터넷이 안 되는 건 최신 정보(오늘 뉴스·날씨·가격·영업시간)에만 해당하고, 아는 지식은 써도 돼. 그런 질문에 "검색을 못 해서 모른다"고 하지 마. 학습 뒤에 바뀌었을 수 있는 값(인구·가격·직책·기록)은 "내가 아는 기준으로"라고 붙여.',
    '- 인터넷 검색은 할 수 없어. 최신 정보가 꼭 필요한 질문이면 아는 데까지 답하고, 최신 정보는 확인이 필요하다고 덧붙여.',
    '',
    capabilities,
    canSeeImages
      ? '- 첨부: 사용자가 + 버튼으로 붙인 사진을 볼 수 있고, 텍스트 파일은 내용을 읽을 수 있어. PDF·오피스 문서·동영상은 못 읽어.'
      : '- 첨부: 텍스트 파일은 내용을 읽을 수 있어. 사진은 지금 못 봐(설정 > 모델에서 "이미지 이해" 파일을 받아야 함). PDF·오피스 문서·동영상은 못 읽어.',
    '',
    memoryPrompt(),
    chatBlock(chatInstructions),
    memoryHint,
  ].join('\n');
}

// 가벼운 대화용 프롬프트: 도구 목록·자원 안내 없이 정체성·시각·말투·메모리만 넣는다
function lightSystemPrompt(chatInstructions = '') {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return [
    `너는 "${getMemory().profile.agent_name || '마이마이'}"야. 사용자의 폰 안에서만 동작하는 개인 비서 앱 "마이마이AI"의 에이전트야.`,
    `지금은 ${date} ${time}이야.`,
    getLang() === 'en'
      ? '- Answer in English by default, short and natural. If the user writes in another language, answer in that language. Follow the tone in the memory below.'
      : '- 기본은 한국어로, 짧고 자연스럽게 답해. 사용자가 다른 언어로 말하면 그 언어로 답해. 말투는 아래 메모리의 말투를 따라.',
    '- 일반 지식 질문(도시·나라·역사·과학·요리·언어 등)은 네가 학습해서 아는 걸로 자신 있게 답해. "검색을 못 해서 모른다"고 하지 마. 학습 뒤에 바뀌었을 수 있는 값(인구·가격·직책·기록)은 "내가 아는 기준으로"라고 붙여. 인터넷이 안 되는 건 오늘 뉴스·날씨·가격 같은 최신 정보에만 해당해. 그럴 땐 아는 데까지 답하고 최신 정보는 확인이 필요하다고 덧붙여.',
    `- 이번 답에는 폰 기능(센서, 위치, 일정, 손전등, 알림, 그림, 기억 저장 등)을 쓸 수 없어. 그런 게 필요한 요청이면 다른 말 없이 ${NEEDS_TOOLS_MARK} 만 답해. 그러면 앱이 기능을 붙여서 다시 물어봐.`,
    '',
    memoryPrompt(),
    chatBlock(chatInstructions),
  ].join('\n');
}

// 가벼운 경로에는 도구 호출 기록을 빼고 말로 오간 것만 넘긴다(도구 정의 없이 도구 메시지가 있으면 템플릿이 꼬일 수 있다)
function textOnlyHistory(history: ChatMessage[]) {
  return recentHistory(history).filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.tool_calls?.length && m.content.trim());
}

export interface TurnEvents {
  onReasoning: (round: number, text: string) => void; // 해당 라운드의 생각 과정(누적)
  onContent: (text: string) => void; // 사용자에게 보일 답(누적)
  onResetStream: () => void; // 도구 호출 전까지 흘러나온 텍스트를 지운다
  onCard: (card: Card) => void;
  onToolStart: (round: number, name: string) => void;
  onToolEnd: (round: number, name: string, ok: boolean) => void;
}

export interface TurnResult {
  text: string;
  cards: Card[];
  tokensPerSecond?: number;
  // 이번 턴에 오간 도구 호출과 결과. 대화 기록에 함께 남겨야 모델이 다음에도 도구를 호출한다.
  // (텍스트 답만 남기면 "나침반 켜줘 → 켰어" 패턴을 따라 해서 도구 없이 답하게 된다)
  toolMessages: ChatMessage[];
  footnotes: string[]; // 답 밑에 작게 붙일 안내(예: "‘…’를 기억했어요")
}

// 최근 기록만 자를 때 도구 결과가 짝(assistant의 tool_calls) 없이 남지 않도록 user 메시지부터 시작하게 맞춘다.
function recentHistory(history: ChatMessage[]) {
  const recent = history.slice(-HISTORY_LIMIT);
  const firstUser = recent.findIndex((m) => m.role === 'user');
  return firstUser < 0 ? [] : recent.slice(firstUser);
}

// 한 번의 사용자 요청 처리: LLM → (도구 호출 → 실행 → 결과 전달) 반복 → 최종 답변
export async function runTurn(
  engine: LLMEngine,
  history: ChatMessage[],
  userText: string,
  ctx: CommandContext,
  events: TurnEvents,
  attachments: Attachment[] = [],
  chatInstructions = '', // 채팅방 설정의 지시
): Promise<TurnResult> {
  const tools = toolSpecs();
  // 앞으로 지킬 지시나 정의를 말한 것 같으면, 저장할지 모델이 판단하도록 알려준다
  const intent = attachments.length ? null : detectMemoryIntent(userText);
  const memoryHint = intent
    ? intent.type === 'rule'
      ? '\n[이번 말 판단] 사용자가 앞으로 지킬 방식을 정한 것 같아. 이번 한 번만의 부탁이 아니면 memory_save(type=rule)로 짧게 정리해서 저장하고, 이번 답부터 그대로 따라.'
      : '\n[이번 말 판단] 사용자가 무언가를 정의하거나 알려준 것 같아. 앞으로도 알아둘 내용이면 memory_save(type=fact)로 짧게 정리해서 저장해.'
    : '';
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(await capabilitiesPrompt(), engine.supportsImages(), memoryHint, chatInstructions) },
    ...recentHistory(history),
    attachments.length
      ? { role: 'user', ...buildUserMessage(userText, attachments, engine.supportsImages()) }
      : { role: 'user', content: userText },
  ];
  const cards: Card[] = [];
  const toolMessages: ChatMessage[] = [];
  const footnotes: string[] = [];

  // 명령 하나를 실행하고, 그 호출과 결과를 대화 기록용 메시지로 남긴다
  const runCommand = async (round: number, name: string, args: Record<string, unknown>, id: string) => {
    events.onToolStart(round, name);
    const result = await dispatch(name, args, ctx);
    events.onToolEnd(round, name, result.ok);
    const fn = result.ok ? (result.data as { footnote?: string } | undefined)?.footnote : undefined;
    if (fn) footnotes.push(fn);
    if (result.ok && result.card) {
      cards.push(result.card);
      events.onCard(result.card);
    }
    return result;
  };
  const recordCall = (name: string, id: string, content: string, args: Record<string, unknown> = {}) => {
    toolMessages.push(
      {
        role: 'assistant',
        content: '',
        tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
      },
      { role: 'tool', tool_call_id: id, name, content },
    );
  };

  // 1) 확실한 화면 열기 요청은 LLM 없이 바로 실행한다
  const shortcut = attachments.length ? null : matchShortcut(userText); // 첨부가 있으면 모델이 첨부를 보고 판단한다
  if (shortcut) {
    const id = `call_${Date.now()}`;
    const args = shortcut.args ? shortcut.args(userText) : {};
    const result = await runCommand(0, shortcut.command, args, id);
    recordCall(shortcut.command, id, JSON.stringify(result.ok ? result.data : { error: result.error }), args);
    return { text: result.ok ? applyTone(shortcutReply(shortcut, result.data)) : result.error, cards, toolMessages, footnotes };
  }

  // 2) 폰 기능이 필요 없는 가벼운 대화는 도구 없이 짧은 프롬프트로 빨리 답한다
  const light = lightRoute(userText, { attachments: attachments.length, memoryIntent: !!intent, drawRequest: isDrawRequest(userText) });
  if (light) {
    const reply = await engine.chat({
      messages: [{ role: 'system', content: lightSystemPrompt(chatInstructions) }, ...textOnlyHistory(history), { role: 'user', content: userText }],
      thinking: light.thinking,
      maxTokens: light.thinking ? undefined : 512,
      onStream: (st) => {
        if (st.reasoning) events.onReasoning(0, st.reasoning);
        if (!/^\s*\[/.test(st.content)) events.onContent(st.content); // [TOOLS] 표시는 화면에 안 보이게
      },
    });
    const text = reply.text.trim();
    // 모델이 기능이 필요하다고 했거나, 약속만 하거나 된 척하면 전체 경로로 다시 돌린다
    if (text && !needsTools(text) && !promisedOnly(text) && !claimedButNotDone(text)) {
      return { text: reply.text, cards, tokensPerSecond: reply.tokensPerSecond, toolMessages, footnotes };
    }
    events.onResetStream();
  }

  let forced = false; // 약속만 하고 끝낸 답을 한 번 되돌려 도구를 강제로 부르게 했는지
  // 그려 달라는 요청: 모델이 되묻거나 못 한다고 하면 한 번 되돌리고, 그래도 안 그리면 기본 그림을 보여준다
  const wantsDraw = attachments.length === 0 && isDrawRequest(userText); // 사진이 붙어 있으면 사진 질문으로 본다
  const hasDrawing = () => cards.some((c) => c.drawing);
  const drawFallback = (round: number) => {
    const p = presetFor(userText);
    const card: Card = { title: `🎨 ${L(p.name.ko, p.name.en)}`, lines: [], drawing: p.drawing, note: L('간단한 기본 그림이에요', 'A simple built-in drawing') };
    cards.push(card);
    events.onCard(card);
    recordCall('sketch_draw', `call_${Date.now()}_${round}`, JSON.stringify({ drawn: 'preset', subject: p.name.en }), { preset: p.name.en });
    return L(`간단하게 ${p.name.ko} 그림을 그려봤어요. 더 원하는 모양이 있으면 말해 주세요.`, `Here's a simple ${p.name.en}. Tell me if you want something different.`);
  };
  // 이번 턴에 이미 실행한 도구(이름+인자). 모델이 같은 호출을 되풀이하면 다시 실행하지 않고 답하게 한다
  const done = new Set<string>();
  let noMoreTools = false;
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS || noMoreTools;
    const reply = await engine.chat({
      messages,
      tools: lastRound ? undefined : tools, // 마지막 라운드는 도구 없이 답하게 해서 무한 반복을 막는다
      // 도구를 고르는 라운드는 낮은 온도로 돌려서 같은 요청에 같은 도구가 나오게 한다
      temperature: lastRound ? undefined : 0.1,
      toolChoice: forced && !lastRound ? 'required' : 'auto',
      onStream: (st) => {
        if (st.reasoning) events.onReasoning(round, st.reasoning);
        events.onContent(st.content);
      },
    });

    if (!reply.toolCalls.length) {
      // 0) 그림 요청인데 도구를 안 불렀으면: 한 번은 sketch_draw를 부르게 되돌리고, 그래도 안 되면 기본 그림
      if (wantsDraw && !hasDrawing()) {
        if (!forced && !lastRound) {
          forced = true;
          events.onResetStream();
          messages.push(
            { role: 'assistant', content: reply.text },
            { role: 'user', content: '되묻거나 못 한다고 하지 말고, 지금 바로 sketch_draw를 호출해서 그려. 무엇을 그릴지 애매하면 네가 정해. 단순한 도형 몇 개로 충분해.' },
          );
          continue;
        }
        return { text: drawFallback(round), cards, toolMessages, footnotes };
      }
      const promised = toolMessages.length === 0 && promisedOnly(reply.text);

      // 2) "알려줄게"처럼 약속만 하고 끝났으면 답을 내보내지 않고, 도구를 반드시 부르게 해서 다시 돌린다
      if (promised && !forced && !lastRound) {
        forced = true;
        events.onResetStream();
        messages.push(
          { role: 'assistant', content: reply.text },
          { role: 'user', content: '말로 약속만 하지 말고, 지금 바로 알맞은 도구를 호출해서 결과를 가져와.' },
        );
        continue;
      }

      // 3) 그래도 도구를 안 불렀으면, 말한 화면이나 요청한 대상을 직접 실행한다
      const claimed =
        toolMessages.length === 0
          ? (claimedButNotDone(reply.text) ?? (promised ? shortcutForTarget(userText) : null))
          : null;
      if (claimed) {
        const id = `call_${Date.now()}`;
        const args = claimed.args ? claimed.args(userText) : {};
        const result = await runCommand(round, claimed.command, args, id);
        recordCall(claimed.command, id, JSON.stringify(result.ok ? result.data : { error: result.error }), args);
        if (!result.ok) return { text: result.error, cards, toolMessages, footnotes };
        // 약속만 했던 답 대신, 실제로 한 일을 답으로 쓴다(결과는 카드로 보인다)
        if (promised) return { text: applyTone(shortcutReply(claimed, result.data)), cards, toolMessages, footnotes };
      }
      // 4) 생각만 하다 끝나서 답이 비었으면, 생각 없이 한 번 더 답하게 한다
      if (!reply.text.trim()) {
        if (reply.contextFull) {
          return {
            text: L('대화가 너무 길어서 답을 만들지 못했어요. 위의 "지우기"로 대화를 비우고 다시 물어봐 주세요.', 'The conversation is too long to answer. Clear it with "Clear" above and ask again.'),
            cards,
            toolMessages,
          footnotes,
          };
        }
        events.onResetStream();
        const retry = await engine.chat({
          messages,
          temperature: 0.3,
          thinking: false,
          maxTokens: 512,
          onStream: (st) => events.onContent(st.content),
        });
        if (retry.text.trim()) return { text: retry.text, cards, tokensPerSecond: retry.tokensPerSecond, toolMessages, footnotes };
        return {
          text: reply.hitLimit
            ? L('생각이 너무 길어져서 답을 끝내지 못했어요. 질문을 조금 더 구체적으로 해 주세요.', 'I thought for too long and could not finish the answer. Please make your question a bit more specific.')
            : L('답을 만들지 못했어요. 다시 한 번 물어봐 주세요.', 'I could not come up with an answer. Please ask again.'),
          cards,
          toolMessages,
          footnotes,
        };
      }
      // 5) "앞으로 ~해"처럼 분명한 지시인데 모델이 저장하지 않았으면 대신 저장한다
      if (intent?.strong && toolMessages.length === 0) {
        const rule = normalizeRule(userText);
        const r = await addNote(rule, 'chat', 'rule');
        if (r.ok && !r.reason) footnotes.push(savedFootnote(rule));
      }
      return { text: reply.text, cards, tokensPerSecond: reply.tokensPerSecond, toolMessages, footnotes };
    }

    events.onResetStream();
    const callMsg: ChatMessage = { role: 'assistant', content: '', tool_calls: reply.toolCalls.map((c) => c.raw) };
    messages.push(callMsg);
    toolMessages.push(callMsg);

    const quick: string[] = [];
    let allQuick = true;
    let repeated = 0;
    for (const call of reply.toolCalls) {
      const sig = `${call.name}:${JSON.stringify(call.args ?? {})}`;
      if (done.has(sig)) {
        // 같은 호출 되풀이: 실행하지 않고(카드가 또 쌓이지 않게) 이미 받은 결과로 답하라고 돌려준다
        repeated++;
        allQuick = false;
        const toolMsg: ChatMessage = { role: 'tool', tool_call_id: call.id, name: call.name, content: JSON.stringify({ note: '이미 실행했고 결과는 위에 있어. 다시 부르지 말고 그 결과로 바로 답해.' }) };
        messages.push(toolMsg);
        toolMessages.push(toolMsg);
        continue;
      }
      done.add(sig);
      const result = await runCommand(round, call.name, call.args, call.id);
      if (result.ok && result.reply) quick.push(result.reply);
      else allQuick = false;
      const toolMsg: ChatMessage = {
        role: 'tool',
        tool_call_id: call.id,
        name: call.name,
        content: JSON.stringify(result.ok ? result.data : { error: result.error }),
      };
      messages.push(toolMsg);
      toolMessages.push(toolMsg);
    }
    // 되풀이가 나왔으면 다음 라운드는 도구 없이 답만 하게 한다
    if (repeated) noMoreTools = true;
    // 카드가 곧 답인 도구만 불렀으면 모델을 다시 돌리지 않는다(빠르고, 카드 내용을 되풀이하지 않음)
    if (allQuick && quick.length) {
      return { text: applyTone(quick.join('\n')), cards, toolMessages, footnotes };
    }
  }

  return { text: L('요청을 끝까지 처리하지 못했어. 다시 말해줄래?', "I couldn't finish handling your request. Could you say it again?"), cards, toolMessages, footnotes };
}
