import { isDrawRequest, presetFor } from '../draw/presets';
import { getLang } from '../settings/language';
import { L } from '../i18n';
import type { ChatMessage, LLMEngine } from '../engine/types';
import { apiKeyMissing, dispatch, toolId, toolName, toolSpecs } from '../registry/registry';
import { API_TOOLS, isToolEnabled, setToolOverride } from '../registry/toolConfig';
import type { Card, CommandContext } from '../registry/types';
import { addNote, applyTone, getMemory, memoryPrompt, savedFootnote } from '../memory/memory';
import { detectMemoryIntent, normalizeRule } from './memoryIntent';
import { capabilitiesPrompt } from './capabilities';
import { buildUserMessage, type Attachment } from '../attach/attachments';
import { lightRoute, needsThought, needsTools, NEEDS_TOOLS_MARK } from './route';
import { canAskToEnable, declineTool, isMissingApi, pickByIds, selectTools, type ToolPick } from './toolSelect';
import { triageByModel } from './triage';
import { prompt, promptPairs, profileFallback, settingNum, settingOn } from '../config/config';
import { claimedButNotDone, matchShortcut, promisedOnly, shortcutForTarget, shortcutReply } from './shortcuts';

// 시험용 추적: 하네스가 globalThis.__mymyTrace를 달아 두면 1차 판단 결과를 받아 본다(앱에서는 아무 일도 안 함)
const trace = (step: string, info: unknown) => (globalThis as { __mymyTrace?: (s: string, i: unknown) => void }).__mymyTrace?.(step, info);
// 꺼 둔 API 도구가 있다고 이미 알린 것(앱을 다시 켜면 비워짐)
const toldMissing = new Set<string>();
const maxToolRounds = () => Math.max(1, Math.min(6, settingNum('max_tool_rounds', 3)));
// 모델에게 주는 문구는 src/config/prompts.md에 있다. {tool:id}는 지금 호출 이름으로 채운다
const pr = (key: string, vars: Record<string, string | number> = {}) => prompt(key, vars, toolName);
// 가벼운 경로에서 "폰 상태는 못 본다"고 거절하면 도구가 필요한 말이었던 것이라 전체 경로로 다시 돌린다
const PHONE_REFUSAL = /((기기|폰|휴대폰|핸드폰|배터리|위치|일정|캘린더|센서|환경|상태|화면|주변|기능|정보).{0,30}(확인|접근|측정|파악|알|볼|보여 ?드릴|사용)(할|해 ?드릴)? ?수(는|가)? ?없|직접 ?(접근|확인|볼 ?수)|확인해 ?드릴까|사진이나|보여 ?주셔야|can(no|')t (access|check|see|measure)|don't have access)/i;
// 대화 기록: 폰에서는 입력 처리(prefill)가 느려서 최근 대화만 넣는다. 기록이 SUMMARIZE_AT개를 넘으면
// 화면(ChatScreen)이 오래된 턴을 summarizeHistory로 요약해 방의 세션 메모리에 합치고 HISTORY_KEEP개 안쪽만 남긴다.
// 값은 src/config/settings.md(history_keep, summarize_at)
export const historyKeep = () => Math.max(2, settingNum('history_keep', 12));
export const summarizeAt = () => Math.max(historyKeep() + 2, settingNum('summarize_at', 20));
const historyLimit = () => summarizeAt() + 8; // 안전장치(요약이 실패해도 이 이상은 넣지 않음)

// 모델에게 주는 문구는 모두 영어다(2026-12-18 Shawn: 내부는 영어로만). 사용자에게 보이는 답만 사용자 언어로 한다.
// 이 채팅방에서만 지킬 지시. 메모리의 말투·규칙보다 우선한다
function chatBlock(instructions?: string) {
  const t = instructions?.trim();
  return t ? `\n${pr('chat_block', { text: t })}` : '';
}

// 이 방의 이전 대화 요약(세션 메모리). 모델이 만든 데이터라 지시로 따르지 않게 표시한다
function summaryBlock(summary?: string) {
  const t = summary?.trim();
  return t ? `\n${pr('summary_block', { text: t })}` : '';
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function nowLine() {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return pr('now', { date, weekday: DAYS[now.getDay()], time });
}
const identity = () => pr('identity', { agent_name: getMemory().profile.agent_name || profileFallback('agent_name') });

// 답할 언어: 사용자가 쓴 언어(한글이 있으면 한국어, 영어로만 썼으면 영어), 애매하면 앱 언어
export type AnswerLang = 'ko' | 'en';
export function answerLangOf(text: string): AnswerLang {
  if (/[가-힣]/.test(text)) return 'ko';
  if (/^[\x00-\x7F]+$/.test(text) && /[A-Za-z]{2}/.test(text)) return 'en';
  return getLang() === 'en' ? 'en' : 'ko';
}
const langLine = (lang: AnswerLang) => pr(lang === 'ko' ? 'answer_lang_ko' : 'answer_lang_en');
const FORMAT = () => pr('format');
const KNOWLEDGE = () => pr('knowledge');

// 단서로 도구를 좁혔을 때 그 이름을 짚어 준다. 영어 문장을 받으면 E2B가 "몇 럭스야"에 단위 설명을 하거나 배터리 값을 지어냈다(하네스 2026-12-18)
export function toolHint(names: string[]) {
  return names.length
    ? `\n${pr('tool_hint', { names: names.join(', ') })}`
    : '';
}

function systemPrompt(capabilities: string, canSeeImages: boolean, lang: AnswerLang, memoryHint = '', chatInstructions = '', chatSummary = '') {
  return [
    identity(),
    nowLine(),
    pr('how_to_work'),
    'Rules:',
    langLine(lang),
    pr('rules'),
    KNOWLEDGE(),
    FORMAT(),
    pr(isToolEnabled('api_web_search') ? 'search_on' : 'search_off'),
    '',
    capabilities,
    pr(canSeeImages ? 'attach_images' : 'attach_no_images'),
    '',
    memoryPrompt(),
    chatBlock(chatInstructions),
    summaryBlock(chatSummary),
    memoryHint,
  ].join('\n');
}

// 가벼운 대화용 프롬프트: 도구 목록·자원 안내 없이 정체성·시각·말투·메모리만 넣는다
// hatch=false면 "기능이 필요하면 [TOOLS]" 줄을 뺀다(1차 판단을 모델이 이미 했을 때: 순수 LLM 프롬프트)
function lightSystemPrompt(lang: AnswerLang, chatInstructions = '', chatSummary = '', hatch = true, liveOff = false) {
  return [
    identity(),
    nowLine(),
    langLine(lang),
    KNOWLEDGE(),
    FORMAT(),
    ...(hatch && isToolEnabled('api_web_search') ? [pr('light_search', { mark: NEEDS_TOOLS_MARK })] : []),
    ...(hatch ? [pr('light_no_tools', { mark: NEEDS_TOOLS_MARK })] : []),
    ...(liveOff ? [pr('light_live_off')] : []),
    '',
    memoryPrompt(),
    chatBlock(chatInstructions),
    summaryBlock(chatSummary),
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
  const recent = history.slice(-historyLimit());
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
  chatSummary = '', // 이 방의 이전 대화 요약(세션 메모리)
): Promise<TurnResult> {
  let allTools = toolSpecs();
  // 앞으로 지킬 지시나 정의를 말한 것 같으면, 저장할지 모델이 판단하도록 알려준다
  const intent = attachments.length ? null : detectMemoryIntent(userText);
  const lang = answerLangOf(userText); // 최종 답은 사용자가 쓴 언어로
  const cards: Card[] = [];
  const toolMessages: ChatMessage[] = [];
  const footnotes: string[] = [];

  // 도구에는 이번에 첨부한 사진 주소도 넘긴다(사진 편집 API 도구용. 사진 자체는 도구가 승인 받은 뒤에만 보낸다)
  const turnCtx: CommandContext = { ...ctx, images: attachments.filter((a) => a.kind === 'image').map((a) => a.uri) };
  // 명령 하나를 실행하고, 그 호출과 결과를 대화 기록용 메시지로 남긴다
  const runCommand = async (round: number, name: string, args: Record<string, unknown>, id: string) => {
    events.onToolStart(round, name);
    // 메뉴 > 도구에서 사용 안 함으로 둔 도구는 실행하지 않는다(설정 화면의 직접 실행 버튼은 dispatch를 바로 써서 영향 없음)
    const cid = toolId(name);
    const result = cid && !isToolEnabled(cid)
      ? ({ ok: false, error: L('사용자가 꺼 둔 도구예요(메뉴 > 도구).', 'This tool is turned off (Menu > Tools).') } as const)
      : await dispatch(name, args, turnCtx);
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
        tool_calls: [{ id, type: 'function', function: { name: toolName(name), arguments: JSON.stringify(args) } }],
      },
      { role: 'tool', tool_call_id: id, name: toolName(name), content },
    );
  };

  // 1) 확실한 화면 열기 요청은 LLM 없이 바로 실행한다
  const sc = attachments.length ? null : matchShortcut(userText); // 첨부가 있으면 모델이 첨부를 보고 판단한다
  const shortcut = sc && isToolEnabled(sc.command) && toolId(sc.command) ? sc : null; // 꺼 둔 도구, 이 기기에 없는 도구(PC판)는 바로 실행도 하지 않는다
  if (shortcut) {
    const id = `call_${Date.now()}`;
    const args = shortcut.args ? shortcut.args(userText) : {};
    const result = await runCommand(0, shortcut.command, args, id);
    recordCall(shortcut.command, id, JSON.stringify(result.ok ? result.data : { error: result.error }), args);
    return { text: result.ok ? applyTone(shortcutReply(shortcut, result.data)) : result.error, cards, toolMessages, footnotes };
  }

  // 1-0) 내부는 영어: 한국어 요청은 영어로 옮겨서 모델에게 넘긴다. 바로 실행(위)은 원문으로 이미 끝냈다.
  // 도구 고르기는 원문과 번역문 낱말을 함께 본다
  const modelText = await toEnglish(engine, userText);
  const cueText = modelText === userText ? userText : `${userText}\n${modelText}`;
  // ── 1차: 도구가 필요한지만 판단한다(2026-12-28 Shawn). 답하지도 실행하지도 않는다 ──
  // (가) 낱말 규칙(toolSelect.ts)으로 도구가 정해지면 그 도구.
  // (나) 규칙에 하나도 안 걸리고 폰 기능 낱말도 없으면(route.ts) 도구 필요 없음.
  // (다) 규칙으로 못 정하면 모델에게 "어떤 도구가 필요한지"만 묻는다(triage.ts). 못 알아들을 답이면 예전처럼 전부.
  // 고른 도구가 꺼져 있으면 켤지 묻고(켜면 설정에 저장), 그 답을 반영해 다시 정한다.
  // 결과: pure가 있으면 2차는 도구 없는 프롬프트(순수 LLM), 없으면 pick.tools만 넣은 프롬프트
  const drawReq = isDrawRequest(userText);
  const triageOn = settingOn('triage', true);
  const askOn = settingOn('ask_enable', true);
  let modelIds: string[] | null | undefined; // 모델에게 물은 결과(undefined: 아직 안 물음)
  // 요청에 맞는 API 도구가 꺼져 있고 키도 없으면 쓰지는 못하지만, 그런 도구가 있다는 것은 답 밑에 알린다(2026-12-29 Shawn).
  // 같은 도구는 앱을 켠 동안 한 번만 알린다
  let liveOff = false; // 이번 요청이 꺼져 있는 인터넷 도구에 걸렸는지(도구 없는 프롬프트에 "지어내지 마"를 붙인다)
  const noteMissing = (id: string) => {
    liveOff = true;
    if (toldMissing.has(id)) return;
    toldMissing.add(id);
    const name = toolName(id);
    footnotes.push(
      apiKeyMissing(id)
        ? L(`🌐 ${name} 도구를 켜면 이런 요청을 인터넷으로 처리할 수 있어요 (메뉴 > API 도구, API 키 필요)`, `🌐 The ${name} tool can handle requests like this over the internet. It is off (Menu > API tools, needs an API key)`)
        : L(`🌐 ${name} 도구를 켜면 이런 요청을 인터넷으로 처리할 수 있어요 (메뉴 > API 도구)`, `🌐 The ${name} tool can handle requests like this over the internet. It is off (Menu > API tools)`),
    );
  };
  const decide = async (useModel: boolean, asked = false): Promise<{ pick: ToolPick; pure: { thinking: boolean; hatch: boolean } | null }> => {
    const rule = selectTools(allTools, cueText, history, { memoryIntent: !!intent, attachments: attachments.length });
    let pick = rule;
    rule.missing.forEach(noteMissing);
    let pure: { thinking: boolean; hatch: boolean } | null = null;
    if (attachments.length === 0 && !rule.matched) {
      const light = useModel ? null : lightRoute(userText, { attachments: 0, memoryIntent: !!intent, drawRequest: drawReq });
      if (light) pure = { thinking: light.thinking, hatch: true };
      else if (triageOn) {
        if (modelIds === undefined) modelIds = await triageByModel(engine, modelText);
        modelIds?.filter(isMissingApi).forEach(noteMissing);
        const ids = modelIds?.filter((id) => isToolEnabled(id) || canAskToEnable(id));
        if (ids && ids.length === 0) pure = { thinking: needsThought(userText), hatch: false };
        else if (ids) pick = pickByIds(allTools, ids);
      }
    }
    // 꺼져 있는 도구: 켤지 묻는다. 한 턴에 한 번만 묻고, 거절한 도구는 이번 실행 동안 다시 묻지 않는다
    const ask = pure || asked || !askOn ? [] : pick.off.filter(canAskToEnable);
    if (!ask.length) return { pick, pure };
    for (const id of ask) {
      const name = toolName(id);
      const ok = await ctx.confirm(
        API_TOOLS.has(id)
          ? L(`이 요청에는 ${name} 도구가 필요한데 꺼져 있어요. 켜고 계속할까요? (인터넷으로 나가는 도구라 부를 때마다 다시 물어요)`, `This request needs the ${name} tool, which is turned off. Turn it on and continue? (It uses the internet, so you are asked again on every call)`)
          : L(`이 요청에는 ${name} 도구가 필요한데 꺼져 있어요. 켜고 계속할까요?`, `This request needs the ${name} tool, which is turned off. Turn it on and continue?`),
      );
      if (ok) await setToolOverride(id, { enabled: API_TOOLS.has(id) ? true : undefined });
      else declineTool(id);
    }
    allTools = toolSpecs();
    return decide(useModel, true);
  };
  let { pick, pure } = await decide(false);
  trace('stage1', { by: modelIds !== undefined ? 'model' : pure ? 'rule:none' : pick.matched ? 'rule' : 'all', tools: pure ? [] : pick.ids, off: pick.off });
  const memoryHint = intent
    ? intent.type === 'rule'
      ? `\n${pr('memory_hint_rule')}`
      : `\n${pr('memory_hint_fact')}`
    : '';

  // ── 2차(도구 없음): 순수 LLM 프롬프트. 도구 목록·자원 안내 없이 정체성·시각·말투·메모리만 넣는다 ──
  const askPure = async (p: { thinking: boolean; hatch: boolean }) =>
    engine.chat({
      messages: [{ role: 'system', content: lightSystemPrompt(lang, chatInstructions, chatSummary, p.hatch, liveOff) }, ...textOnlyHistory(history), { role: 'user', content: modelText }],
      thinking: p.thinking,
      maxTokens: p.thinking ? undefined : 512,
      onStream: (st) => {
        if (st.reasoning) events.onReasoning(0, st.reasoning);
        if (!/^\s*\[/.test(st.content)) events.onContent(st.content); // [TOOLS] 표시는 화면에 안 보이게
      },
    });
  if (pure) {
    const reply = await askPure(pure);
    const text = reply.text.trim();
    // 규칙만으로 "도구 필요 없음"이라 본 경우의 안전장치: 모델이 기능이 필요하다고 하거나, 약속만 하거나, 된 척하거나, 폰을 못 본다고 거절하면 1차를 모델에게 다시 묻는다
    const doubtful = pure.hatch && (!text || needsTools(text) || promisedOnly(text) || !!claimedButNotDone(text) || (!liveOff && PHONE_REFUSAL.test(text))); // 꺼진 인터넷 도구에 걸린 요청은 "지금 확인 못 해"가 맞는 답이라 다시 돌리지 않는다
    if (!doubtful) {
      if (text) return { text: reply.text, cards, tokensPerSecond: reply.tokensPerSecond, toolMessages, footnotes };
    } else {
      events.onResetStream();
      ({ pick, pure } = await decide(true));
      trace('stage1-again', { by: 'model', tools: pure ? [] : pick.ids, off: pick.off });
      if (pure) {
        // 모델도 도구가 필요 없다고 했다: [TOOLS] 줄 없는 프롬프트로 다시 답한다
        const again = await askPure(pure);
        if (again.text.trim()) return { text: again.text, cards, tokensPerSecond: again.tokensPerSecond, toolMessages, footnotes };
        events.onResetStream();
      }
    }
  }

  // 사용자가 꺼 둔 도구만 걸렸고 켜지 않기로 했으면 모델 없이 안내한다.
  // 도구 없이 모델에게 넘기면 E2B가 "켰어"라고 된 척했다(하네스 Q4_0, 2026-12-17)
  if (pick.tools.length === 0 && pick.off.length) {
    const names = pick.off.map(toolName).join(', ');
    return {
      text: applyTone(L(`${names} 도구는 메뉴 > 도구에서 꺼 둔 상태라 지금은 못 해. 켜면 바로 쓸 수 있어.`, `The ${names} tool is turned off in Menu > Tools, so I can't do that now. Turn it on to use it.`)),
      cards,
      toolMessages,
      footnotes,
    };
  }

  // ── 2차(도구 있음): 1차에서 고른 도구만 넣은 프롬프트 ──
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(await capabilitiesPrompt(pick.narrowed ? pick.ids : undefined, cueText, pick.off.map(toolName)), engine.supportsImages(), lang, memoryHint + (hintOn() && pick.narrowed ? toolHint(pick.tools.map((t) => t.function.name)) : ''), chatInstructions, chatSummary) },
    ...recentHistory(history),
    attachments.length
      ? { role: 'user', ...buildUserMessage(modelText, attachments, engine.supportsImages()) }
      : { role: 'user', content: modelText },
  ];
  let forced = false; // 약속만 하고 끝낸 답을 한 번 되돌려 도구를 강제로 부르게 했는지
  // 그려 달라는 요청: 모델이 되묻거나 못 한다고 하면 한 번 되돌리고, 그래도 안 그리면 기본 그림을 보여준다
  const wantsDraw = attachments.length === 0 && isDrawRequest(userText) && isToolEnabled('sketch_draw'); // 사진이 붙어 있으면 사진 질문으로 본다
  const hasDrawing = () => cards.some((c) => c.drawing || c.image);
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
  const MAX_TOOL_ROUNDS = maxToolRounds();
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS || noMoreTools;
    const reply = await engine.chat({
      messages,
      // 마지막 라운드는 도구 없이 답하게 해서 무한 반복을 막는다. 약속만 해서 다시 돌릴 때(forced)는 고른 도구가 틀렸을 수 있어 전부 넣는다
      tools: lastRound || (!forced && pick.tools.length === 0) ? undefined : forced ? allTools : pick.tools,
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
            { role: 'user', content: pr('nudge_draw') },
          );
          continue;
        }
        return { text: drawFallback(round), cards, toolMessages, footnotes };
      }
      const promised = toolMessages.length === 0 && promisedOnly(reply.text);

      // 2) "알려줄게"처럼 약속만 하고 끝났으면 답을 내보내지 않고, 도구를 반드시 부르게 해서 다시 돌린다
      // 꺼 둔 도구만 걸린 요청이면 다른 도구로 대신하지 않게 강제로 다시 돌리지 않는다
      if (promised && !forced && !lastRound && !(pick.tools.length === 0 && pick.off.length)) {
        forced = true;
        events.onResetStream();
        messages.push(
          { role: 'assistant', content: reply.text },
          { role: 'user', content: pr('nudge_promise') },
        );
        continue;
      }

      // 3) 그래도 도구를 안 불렀으면, 말한 화면이나 요청한 대상을 직접 실행한다
      const claimed0 =
        toolMessages.length === 0
          ? (claimedButNotDone(reply.text) ?? (promised ? shortcutForTarget(userText) : null))
          : null;
      const claimed = claimed0 && isToolEnabled(claimed0.command) && toolId(claimed0.command) ? claimed0 : null;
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
      if (intent?.strong && toolMessages.length === 0 && isToolEnabled('memory_save')) {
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
        const toolMsg: ChatMessage = { role: 'tool', tool_call_id: call.id, name: call.name, content: JSON.stringify({ note: pr('repeated_call') }) };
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

// 내부는 영어(2026-12-18 Shawn): 한글이 든 요청은 같은 모델로 영어로 옮긴다(생각 끔, 낮은 온도).
// 모델에게는 번역문과 원문을 같이 준다. 장소 이름·기억할 말·모스 글자처럼 원문 그대로 써야 하는 값이 있어서다.
// 번역이 실패하거나 비면 원문 그대로 넘긴다.
// 번역 규칙과 예시는 src/config/prompts.md의 translate, translate_examples(작은 모델은 규칙보다 예시를 더 잘 따른다)
// 번역 켬(하네스 2026-12-18, E2B, 거리 문장 뺀 215문장 2회): 번역 92.6%, 원문 그대로 93.5%(차이 4건, 흔들림 수준), 영어 요청 52/52.
// 처음 번역(규칙만)은 87.4%였고 이름을 영어로 바꾸고(집→home, 숀→Shawn) 배터리·소음 값을 지어냈다. 예시 문장(TRANSLATE_SHOTS)과
// 이름은 한국어 따옴표로 두기, 주어 없으면 폰, 값 질문은 지금 재기 규칙, 본 프롬프트의 도구 힌트(toolHint)로 고쳤다. enabled를 끄면 원문을 넘긴다
// enabled가 정해져 있지 않으면 src/config/settings.md의 translate, tool_hint를 따른다(하네스가 실험할 때만 직접 정한다)
export const translateOpts: { withOriginal: boolean; enabled?: boolean } = { withOriginal: false };
export const hintOpts: { enabled?: boolean } = {};
const translateOn = () => translateOpts.enabled ?? settingOn('translate', true);
const hintOn = () => hintOpts.enabled ?? settingOn('tool_hint', true);
export async function toEnglish(engine: LLMEngine, text: string): Promise<string> {
  if (!translateOn() || !/[가-힣]/.test(text)) return text;
  try {
    const r = await engine.chat({
      messages: [
        { role: 'system', content: pr('translate') },
        ...promptPairs('translate_examples').flatMap(([ko, en]): ChatMessage[] => [{ role: 'user', content: ko }, { role: 'assistant', content: en }]),
        { role: 'user', content: text },
      ],
      thinking: false,
      temperature: 0,
      maxTokens: 200,
    });
    const en = r.text.trim().split('\n')[0].replace(/^["“]|["”]$/g, '').trim();
    if (!en || /[가-힣]{6,}/.test(en.replace(/\([^)]*\)/g, ''))) return text;
    return translateOpts.withOriginal ? `${en}\n(Original, in Korean: ${text})` : en;
  } catch {
    return text;
  }
}

// 세션 메모리: 대화 기록에서 밀려나는 오래된 턴을 기존 요약과 합쳐 하나의 요약으로 다시 쓴다.
// 폰 안의 같은 모델로 만들고 밖으로 보내지 않는다. 실패하면 빈 문자열(호출한 쪽이 기록을 그대로 둔다).
const summaryMaxChars = () => Math.max(200, settingNum('summary_max_chars', 1200));
const TRANSCRIPT_MAX_CHARS = 6000;

function transcriptOf(messages: ChatMessage[]) {
  const lines: string[] = [];
  for (const m of messages) {
    if (m.role === 'user') lines.push(`User: ${m.content}`);
    else if (m.role === 'assistant' && m.tool_calls?.length) {
      lines.push(`AI used tools: ${m.tool_calls.map((c) => `${c.function.name}(${c.function.arguments})`).join(', ')}`);
      if (m.content.trim()) lines.push(`AI: ${m.content}`);
    } else if (m.role === 'assistant' && m.content.trim()) lines.push(`AI: ${m.content}`);
    else if (m.role === 'tool') {
      const c = m.content.length > 300 ? `${m.content.slice(0, 300)}…` : m.content;
      lines.push(`Tool result${m.name ? ` (${m.name})` : ''}: ${c}`);
    }
  }
  const all = lines.join('\n');
  // 너무 길면 뒤쪽(더 최근)을 남긴다
  return all.length > TRANSCRIPT_MAX_CHARS ? all.slice(all.length - TRANSCRIPT_MAX_CHARS) : all;
}

export async function summarizeHistory(engine: LLMEngine, previous: string, messages: ChatMessage[]): Promise<string> {
  const transcript = transcriptOf(messages);
  if (!transcript.trim()) return previous;
  const SUMMARY_MAX_CHARS = summaryMaxChars();
  const system = pr('summarize', { max_chars: SUMMARY_MAX_CHARS });
  const user = `[Previous summary]\n${previous.trim() || '(none)'}\n\n[New conversation]\n${transcript}`;
  try {
    const reply = await engine.chat({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      thinking: false,
      maxTokens: 500,
      temperature: 0.2,
    });
    const text = reply.text.trim();
    if (!text || reply.contextFull) return '';
    return text.length > SUMMARY_MAX_CHARS ? text.slice(0, SUMMARY_MAX_CHARS) : text;
  } catch {
    return '';
  }
}
