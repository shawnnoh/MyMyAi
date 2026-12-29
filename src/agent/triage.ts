import type { LLMEngine } from '../engine/types';
import { prompt, settingOn } from '../config/config';
import { toolCatalog, toolId, toolName } from '../registry/registry';
import { isToolEnabled } from '../registry/toolConfig';
import { canAskToEnable, isMissingApi } from './toolSelect';

// 도구 판단(2026-12-28 Shawn: "1차로 내장된 도구들이 필요한지 여부만 판단").
// 낱말 규칙(toolSelect.ts)이 정하지 못한 요청만 여기로 온다. 모델에게 도구 이름과 설명 앞부분만 보여주고
// "어떤 도구가 필요한지"만 묻는다. 답하지도 실행하지도 않는다. 결과에 따라 2차가
// 그 도구만 넣은 프롬프트(도구 경로)나 도구 없는 프롬프트(순수 LLM 경로)로 간다.
//
// 돌려주는 값: 필요한 도구 id 목록([]이면 도구 필요 없음). 알아볼 수 없는 답이면 null(호출한 쪽이 예전처럼 전부 넣는다)
// 1차: 요청의 의도를 한 문장으로 풀어 쓴다(2026-12-28 Shawn: "의도를 먼저 파악해서 풀어놓은 다음 도구를 판단").
// 판단은 하지 않고 "here·this·it"이 무엇인지, 무엇을 알고 싶거나 하고 싶은지만 드러낸다. 실패하면 빈 문자열
export async function explainIntent(engine: LLMEngine, text: string): Promise<string> {
  try {
    const r = await engine.chat({
      messages: [
        { role: 'system', content: prompt('intent') },
        { role: 'user', content: text },
      ],
      thinking: false,
      temperature: 0,
      maxTokens: 80,
    });
    return r.text.trim().replace(/\s+/g, ' ').slice(0, 400);
  } catch {
    return '';
  }
}

// 2차: 도구 판단. intent가 켜져 있으면 풀어 쓴 의도를 원문과 같이 보여준다
export async function triageByModel(engine: LLMEngine, text: string): Promise<string[] | null> {
  // 꺼져 있는 도구는 켤지 물어볼 수 있는 것만 보여준다(이미 거절한 것은 뺀다)
  // 키가 없어 못 쓰는 API 도구도 보여준다: 고르면 쓰지는 않고 "이런 도구가 있다"고 알린다
  const catalog = toolCatalog().filter((t) => isToolEnabled(t.id) || canAskToEnable(t.id) || isMissingApi(t.id));
  if (!catalog.length) return [];
  const intent = settingOn('intent', true) ? await explainIntent(engine, text) : '';
  trace('intent', intent);
  try {
    const r = await engine.chat({
      messages: [
        { role: 'system', content: prompt('triage', { catalog: catalog.map((t) => `- ${t.name}: ${t.summary}`).join('\n') }, toolName) },
        { role: 'user', content: intent ? `Request: ${text}\nIntent: ${intent}` : text },
      ],
      thinking: false,
      temperature: 0,
      maxTokens: 40,
    });
    return parseTriage(r.text, new Set(catalog.map((t) => t.id)));
  } catch {
    return null;
  }
}

// "battery_get, alert_set" / "NONE" / "- battery_get" 같은 답을 도구 id로 바꾼다. 목록에 없는 이름은 버린다
export function parseTriage(reply: string, known: Set<string>): string[] | null {
  const words = reply.replace(/[`*"'\[\]()]/g, ' ').split(/[\s,;:]+/).filter(Boolean);
  const ids: string[] = [];
  for (const w of words) {
    const id = toolId(w.replace(/[.-]+$/, '').replace(/^-+/, ''));
    if (id && known.has(id) && !ids.includes(id)) ids.push(id);
  }
  if (ids.length) return ids.slice(0, 3);
  return /\bnone\b/i.test(reply) ? [] : null;
}

// 시험용 추적(loop.ts와 같음)
const trace = (step: string, info: unknown) => (globalThis as { __mymyTrace?: (s: string, i: unknown) => void }).__mymyTrace?.(step, info);
