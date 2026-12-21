import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import * as os from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChatMessage, ChatReply, ChatRequest, LLMEngine, RawToolCall, ToolCall } from '../../../src/engine/types';

// PC용 엔진: 앱에 같이 넣은 llama.cpp의 llama-server를 내부에서 띄우고 이 PC 안(127.0.0.1)에서만 통신한다.
// - 밖으로 나가는 연결이 아니라서 Egress Gateway를 거치지 않는다(주소는 127.0.0.1로 고정).
// - 실행할 때마다 새 키(--api-key)를 만들어서 같은 PC의 다른 프로그램이 이 서버를 쓰지 못하게 한다.
// - --offline: llama-server가 스스로 모델을 받으러 나가지 못하게 한다.
// 폰(LlamaEngine.ts)과 같은 값: 문맥 8192, 답 1024토큰, 생각 400토큰.
const N_CTX = 8192;
const ANSWER_TOKENS = 1024;
const THINKING_BUDGET = 400;

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp' };

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

export class ServerEngine implements LLMEngine {
  readonly id = 'llama.cpp';
  private proc: ChildProcess | null = null;
  private port = 0;
  private key = '';
  private vision = false;
  private modelPath = '';
  private abort: AbortController | null = null;
  private log: string[] = [];

  // binDir: llama-server 실행 파일이 있는 폴더
  constructor(private binDir: string) {}

  isLoaded() {
    return this.proc !== null;
  }
  supportsImages() {
    return this.vision;
  }
  lastLog() {
    return this.log.slice(-40).join('');
  }

  async load(modelPath: string) {
    await this.start(modelPath, null);
  }

  // 이미지 이해 파일(mmproj)은 서버를 띄울 때 같이 줘야 해서, 모델을 그 파일과 함께 다시 올린다
  async loadVision(path: string) {
    if (!this.modelPath || !existsSync(path)) return false;
    try {
      await this.start(this.modelPath, path);
    } catch {
      await this.start(this.modelPath, null);
    }
    return this.vision;
  }

  private async start(modelPath: string, mmproj: string | null) {
    await this.unload();
    const exe = join(this.binDir, process.platform === 'win32' ? 'llama-server.exe' : 'llama-server');
    if (!existsSync(exe)) throw new Error(`llama-server not found: ${exe}`);
    this.port = await freePort();
    this.key = randomBytes(24).toString('hex');
    // 물리 코어 수를 알 수 없어서 논리 코어의 절반(최소 2, 최대 8)을 쓴다
    const threads = Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2)));
    const args = [
      '-m', modelPath,
      '--host', '127.0.0.1',
      '--port', String(this.port),
      '--api-key', this.key,
      '-c', String(N_CTX),
      '-np', '1',
      '-t', String(threads),
      '--jinja',
      '--reasoning-format', 'auto',
      '--reasoning-budget', String(THINKING_BUDGET),
      '--offline',
      '--no-webui',
    ];
    if (mmproj) args.push('--mmproj', mmproj);
    else args.push('--no-mmproj');
    this.log = [];
    const proc = spawn(exe, args, { cwd: this.binDir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = (d: Buffer) => {
      this.log.push(d.toString());
      if (this.log.length > 200) this.log.splice(0, 100);
    };
    proc.stdout?.on('data', keep);
    proc.stderr?.on('data', keep);
    let exited = false;
    proc.once('exit', () => {
      exited = true;
      if (this.proc === proc) {
        this.proc = null;
        this.vision = false;
      }
    });
    this.proc = proc;
    // 모델을 다 올릴 때까지 기다린다(큰 모델은 수십 초)
    const deadline = Date.now() + 180_000;
    for (;;) {
      if (exited) throw new Error(`llama-server exited while loading.\n${this.lastLog().slice(-800)}`);
      try {
        const r = await fetch(`http://127.0.0.1:${this.port}/health`, { headers: this.headers() });
        if (r.ok) break;
      } catch {
        // 아직 포트를 열기 전
      }
      if (Date.now() > deadline) {
        await this.unload();
        throw new Error('llama-server did not become ready in time.');
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    this.modelPath = modelPath;
    this.vision = !!mmproj;
  }

  private headers() {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` };
  }

  async chat(req: ChatRequest): Promise<ChatReply> {
    if (!this.proc) throw new Error('The model is not loaded yet.');
    const body: Record<string, unknown> = {
      messages: req.messages.map((m) => toServerMessage(m, this.vision)),
      max_tokens: req.maxTokens ?? ANSWER_TOKENS,
      temperature: req.temperature ?? 0.4,
      stream: true,
      cache_prompt: true,
      chat_template_kwargs: { enable_thinking: req.thinking ?? true },
    };
    if (req.thinking === false) body.reasoning_budget = 0;
    if (req.tools?.length) {
      body.tools = req.tools;
      body.tool_choice = req.toolChoice ?? 'auto';
    }
    this.abort = new AbortController();
    let res: Response;
    try {
      res = await fetch(`http://127.0.0.1:${this.port}/v1/chat/completions`, { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: this.abort.signal });
    } catch (e) {
      if (this.abort.signal.aborted) return { text: '', reasoning: '', toolCalls: [] };
      throw e;
    }
    if (!res.ok || !res.body) {
      const msg = await res.text().catch(() => '');
      // 입력이 문맥보다 길면 서버가 400으로 거절한다
      if (/context|exceed|too (long|large)/i.test(msg)) return { text: '', reasoning: '', toolCalls: [], contextFull: true };
      throw new Error(`llama-server ${res.status}: ${msg.slice(0, 300)}`);
    }

    let content = '';
    let reasoning = '';
    let finish = '';
    let tps: number | undefined;
    const calls: { id?: string; name: string; args: string }[] = [];
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') continue;
          let j: any;
          try {
            j = JSON.parse(data);
          } catch {
            continue;
          }
          if (j.timings?.predicted_per_second) tps = j.timings.predicted_per_second;
          const ch = j.choices?.[0];
          if (!ch) continue;
          if (ch.finish_reason) finish = ch.finish_reason;
          const d = ch.delta ?? {};
          if (typeof d.reasoning_content === 'string') reasoning += d.reasoning_content;
          if (typeof d.content === 'string') content += d.content;
          for (const tc of d.tool_calls ?? []) {
            const i = typeof tc.index === 'number' ? tc.index : calls.length;
            calls[i] ??= { name: '', args: '' };
            if (tc.id) calls[i].id = tc.id;
            if (tc.function?.name) calls[i].name += tc.function.name;
            if (typeof tc.function?.arguments === 'string') calls[i].args += tc.function.arguments;
          }
          if (req.onStream && (d.reasoning_content || d.content)) req.onStream({ reasoning: reasoning.trim(), content: content.trim() });
        }
      }
    } catch (e) {
      if (!this.abort.signal.aborted) throw e;
    } finally {
      this.abort = null;
    }

    let toolCalls = calls.filter((c) => c?.name).map(toToolCall).filter((c): c is ToolCall => c !== null);
    const text = content.trim();
    // 템플릿이 도구 호출을 구조화하지 못하고 JSON 글로 내보낸 경우의 보완(폰과 같음)
    if (!toolCalls.length && req.tools?.length) {
      const fb = parseToolCallFromText(text, req.tools.map((t) => t.function.name));
      if (fb) toolCalls = [fb];
    }
    return { text: toolCalls.length ? '' : text, reasoning: reasoning.trim(), toolCalls, tokensPerSecond: tps, hitLimit: finish === 'length' };
  }

  async stop() {
    this.abort?.abort();
  }

  async unload() {
    this.abort?.abort();
    const p = this.proc;
    this.proc = null;
    this.vision = false;
    if (p && p.exitCode === null) {
      await new Promise<void>((resolve) => {
        p.once('exit', () => resolve());
        p.kill();
        setTimeout(resolve, 3000);
      });
    }
  }
}

function imageDataUrl(uri: string): string | null {
  try {
    const p = uri.startsWith('file:') ? fileURLToPath(uri) : uri;
    const mime = MIME[extname(p).toLowerCase()] ?? 'image/jpeg';
    return `data:${mime};base64,${readFileSync(p).toString('base64')}`;
  } catch {
    return null;
  }
}

// 템플릿은 null 필드를 못 받는다: 빈 값은 빼고, 도구 호출은 형식을 맞춘다. 사진은 파일을 읽어 넘긴다(이 PC 안의 서버로만 간다)
function toServerMessage(m: ChatMessage, vision: boolean) {
  const { images, ...m0 } = m;
  const rest: any = { ...m0, content: m0.content ?? '' };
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
  const urls = images.map(imageDataUrl).filter((u): u is string => !!u);
  if (!urls.length) return rest;
  return { ...rest, content: [...urls.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: m.content }] };
}

function toToolCall(c: { id?: string; name: string; args: string }, i: number): ToolCall | null {
  try {
    const args = c.args.trim() ? JSON.parse(c.args) : {};
    const id = c.id || `call_${Date.now()}_${i}`;
    const raw: RawToolCall = { id, type: 'function', function: { name: c.name, arguments: JSON.stringify(args ?? {}) } };
    return { id, name: c.name, args: args ?? {}, raw };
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
    const raw: RawToolCall = { id: `call_${Date.now()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } };
    return { id: raw.id!, name, args, raw };
  } catch {
    return null;
  }
}
