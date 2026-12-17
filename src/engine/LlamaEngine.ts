import { initLlama, type LlamaContext } from 'llama.rn';
import type { ChatMessage, ChatReply, ChatRequest, LLMEngine, RawToolCall, StreamState, ToolCall } from './types';

// llama.rn(GGUF) 어댑터.
// 확인 필요: completion 옵션 이름(jinja, tool_choice)과 결과 필드(tool_calls)는
// 설치된 llama.rn 버전의 타입 정의와 대조해서 맞출 것.

// 시스템 프롬프트(규칙·자원 목록·메모리) + 도구 설명 + 사진(최대 256토큰)만으로 3천 토큰 가까이 된다.
// 4096이면 사진 질문에서 생각하다가 한도에 걸려 답이 비었다(실기기, 2026-12-16). 8192로 늘린다.
const N_CTX = 8192;
const ANSWER_TOKENS = 1024; // 생각 + 답을 합친 최대 생성 토큰
const THINKING_BUDGET = 400; // 생각이 이보다 길어지면 끊고 답하게 한다

export class LlamaEngine implements LLMEngine {
  readonly id = 'llama.rn';
  private ctx: LlamaContext | null = null;
  private vision = false;

  isLoaded() {
    return this.ctx !== null;
  }

  async load(modelPath: string) {
    await this.unload();
    this.ctx = await initLlama({
      model: modelPath.startsWith('file://') ? modelPath : `file://${modelPath}`,
      n_ctx: N_CTX,
      n_gpu_layers: 99, // Android: OpenCL(Adreno 700+), iOS: Metal. 미지원 기기는 CPU로 동작
      use_mlock: false,
    });
  }

  async loadVision(path: string) {
    if (!this.ctx) return false;
    try {
      this.vision = await this.ctx.initMultimodal({
        path: path.startsWith('file://') ? path : `file://${path}`,
        use_gpu: true,
        image_max_tokens: 256, // 폰에서는 이미지 토큰이 많으면 느리고 메모리를 많이 쓴다
      });
    } catch {
      this.vision = false;
    }
    return this.vision;
  }

  supportsImages() {
    return this.vision;
  }

  async chat(req: ChatRequest): Promise<ChatReply> {
    if (!this.ctx) throw new Error('모델이 아직 로드되지 않았어요.');

    const params: Record<string, unknown> = {
      messages: req.messages.map((m) => toLlamaMessage(m, this.vision)),
      n_predict: req.maxTokens ?? ANSWER_TOKENS,
      temperature: req.temperature ?? 0.4,
      jinja: true, // GGUF에 내장된 chat template(도구 호출 포함) 사용
      // 생각 과정을 답(content)과 분리해 reasoning_content로 받는다. 기본값 'none'이면 답에 섞여 나온다.
      reasoning_format: 'auto',
      enable_thinking: req.thinking ?? true,
      // 작은 모델은 사진을 보면 생각을 끝없이 늘어놓다가 한도에 걸려 답을 못 낸다. 생각 길이에 상한을 둔다.
      thinking_budget_tokens: THINKING_BUDGET,
      thinking_budget_message: '\n(생각은 여기까지. 이제 바로 답한다.)\n',
    };
    if (req.tools?.length) {
      params.tools = req.tools;
      params.tool_choice = req.toolChoice ?? 'auto';
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let acc = '';
    const res: any = await this.ctx.completion(params as any, (data: any) => {
      if (!req.onStream) return;
      if (typeof data?.content === 'string' || typeof data?.reasoning_content === 'string') {
        // 네이티브가 부분 파싱한 누적 값. 남아 있는 생각 태그는 한 번 더 걸러낸다.
        const extra = splitThinking(data.content ?? '');
        req.onStream({
          reasoning: joinText(data.reasoning_content ?? '', extra.reasoning),
          content: extra.content,
        });
      } else if (typeof data?.token === 'string') {
        acc += data.token;
        req.onStream(splitThinking(data.accumulated_text ?? acc));
      }
    });

    const rawCalls: RawToolCall[] = Array.isArray(res?.tool_calls) ? res.tool_calls : [];
    let toolCalls = rawCalls.map(toToolCall).filter((c): c is ToolCall => c !== null);
    const parsed = splitThinking(res?.content ?? res?.text ?? '');
    const text = parsed.content;
    const reasoning = joinText(res?.reasoning_content ?? '', parsed.reasoning);

    // 템플릿이 도구 호출을 구조화하지 못하고 JSON 텍스트로 내보낸 경우의 보완
    if (!toolCalls.length && req.tools?.length) {
      const fallback = parseToolCallFromText(text, req.tools.map((t) => t.function.name));
      if (fallback) toolCalls = [fallback];
    }

    return {
      text: toolCalls.length ? '' : text,
      reasoning,
      toolCalls,
      tokensPerSecond: res?.timings?.predicted_per_second,
      hitLimit: Boolean(res?.stopped_limit),
      contextFull: Boolean(res?.context_full || res?.truncated),
    };
  }

  async stop() {
    await this.ctx?.stopCompletion();
  }

  async unload() {
    this.vision = false;
    if (this.ctx) {
      await this.ctx.release();
      this.ctx = null;
    }
  }
}

// 사진이 붙은 메시지는 llama.rn 형식(content 조각 배열)으로 바꾼다
function toLlamaMessage(m: ChatMessage, vision: boolean) {
  const { images, ...m0 } = m;
  const rest: any = { ...m0, content: m0.content ?? '' };
  // 템플릿은 null 필드를 못 받는다: 빈 값은 빼고, 도구 호출은 형식을 맞춘다
  if (rest.tool_calls?.length) {
    rest.tool_calls = rest.tool_calls.map((c: any, i: number) => ({
      id: typeof c?.id === 'string' && c.id ? c.id : `call_${i}`,
      type: 'function',
      function: {
        name: String(c?.function?.name ?? ''),
        arguments: typeof c?.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c?.function?.arguments ?? {}),
      },
    }));
  } else delete rest.tool_calls;
  if (rest.tool_call_id == null) delete rest.tool_call_id;
  if (rest.name == null) delete rest.name;
  if (!images?.length || !vision) return rest;
  return {
    ...rest,
    content: [
      ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
      { type: 'text', text: m.content },
    ],
  };
}

// 템플릿 파서가 생각 블록을 분리하지 못했을 때의 보완. 끝나지 않은 블록(스트리밍 중)도 생각으로 본다.
// 확인 필요: Gemma 4의 실제 생각 태그를 실기기 출력으로 확인해서 목록을 맞출 것.
const THINK_PATTERNS: RegExp[] = [
  /<think>([\s\S]*?)(?:<\/think>|$)/g,
  /<\|channel>thought([\s\S]*?)(?:<channel\|>|$)/g,
  /<\|think\|>([\s\S]*?)(?:<\|\/think\|>|$)/g,
];

export function splitThinking(text: string): StreamState {
  let content = text;
  const parts: string[] = [];
  for (const re of THINK_PATTERNS) {
    content = content.replace(re, (_m, inner: string) => {
      parts.push(inner.trim());
      return '';
    });
  }
  return { reasoning: parts.filter(Boolean).join('\n'), content: content.trim() };
}

function joinText(a: string, b: string) {
  return [a.trim(), b.trim()].filter(Boolean).join('\n');
}

function toToolCall(raw: RawToolCall, i: number): ToolCall | null {
  try {
    const a = raw.function.arguments;
    const args = typeof a === 'string' ? (a.trim() ? JSON.parse(a) : {}) : (a ?? {});
    const name = raw?.function?.name;
    if (typeof name !== 'string' || !name) return null;
    const id = typeof raw.id === 'string' && raw.id ? raw.id : `call_${Date.now()}_${i}`;
    // 네이티브 결과에는 type·id가 null로 올 수 있다. 그대로 다음 턴에 넘기면 템플릿이
    // "type must be string, but is null"로 실패하므로 깨끗한 형태로 다시 만든다(실기기, 2026-12-16).
    const clean: RawToolCall = { id, type: 'function', function: { name, arguments: JSON.stringify(args ?? {}) } };
    return { id, name, args: args ?? {}, raw: clean };
  } catch {
    return null;
  }
}

function parseToolCallFromText(text: string, names: string[]): ToolCall | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[0]);
    const name = obj.name ?? obj.tool ?? obj.function;
    if (typeof name !== 'string' || !names.includes(name)) return null;
    const args = obj.arguments ?? obj.args ?? obj.parameters ?? {};
    const raw: RawToolCall = {
      id: `call_${Date.now()}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    };
    return { id: raw.id!, name, args, raw };
  } catch {
    return null;
  }
}
