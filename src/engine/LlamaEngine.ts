import { initLlama, type LlamaContext } from 'llama.rn';
import type { ChatReply, ChatRequest, LLMEngine, RawToolCall, ToolCall } from './types';

// llama.rn(GGUF) 어댑터.
// 확인 필요: completion 옵션 이름(jinja, tool_choice)과 결과 필드(tool_calls)는
// 설치된 llama.rn 버전의 타입 정의와 대조해서 맞출 것.

const N_CTX = 4096;

export class LlamaEngine implements LLMEngine {
  readonly id = 'llama.rn';
  private ctx: LlamaContext | null = null;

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

  async chat(req: ChatRequest): Promise<ChatReply> {
    if (!this.ctx) throw new Error('모델이 아직 로드되지 않았어요.');

    const params: Record<string, unknown> = {
      messages: req.messages,
      n_predict: req.maxTokens ?? 512,
      temperature: req.temperature ?? 0.4,
      jinja: true, // GGUF에 내장된 chat template(도구 호출 포함) 사용
    };
    if (req.tools?.length) {
      params.tools = req.tools;
      params.tool_choice = 'auto';
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await this.ctx.completion(params as any, (data: any) => {
      if (data?.token && req.onToken) req.onToken(data.token);
    });

    const rawCalls: RawToolCall[] = Array.isArray(res?.tool_calls) ? res.tool_calls : [];
    let toolCalls = rawCalls.map(toToolCall).filter((c): c is ToolCall => c !== null);
    const text: string = (res?.content ?? res?.text ?? '').trim();

    // 템플릿이 도구 호출을 구조화하지 못하고 JSON 텍스트로 내보낸 경우의 보완
    if (!toolCalls.length && req.tools?.length) {
      const fallback = parseToolCallFromText(text, req.tools.map((t) => t.function.name));
      if (fallback) toolCalls = [fallback];
    }

    return {
      text: toolCalls.length ? '' : text,
      toolCalls,
      tokensPerSecond: res?.timings?.predicted_per_second,
    };
  }

  async stop() {
    await this.ctx?.stopCompletion();
  }

  async unload() {
    if (this.ctx) {
      await this.ctx.release();
      this.ctx = null;
    }
  }
}

function toToolCall(raw: RawToolCall, i: number): ToolCall | null {
  try {
    const a = raw.function.arguments;
    const args = typeof a === 'string' ? (a.trim() ? JSON.parse(a) : {}) : (a ?? {});
    return { id: raw.id ?? `call_${Date.now()}_${i}`, name: raw.function.name, args, raw };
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
