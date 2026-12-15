// 공통 LLM 엔진 인터페이스.
// 채팅 UI와 에이전트 루프는 이 인터페이스만 알고, 실제 런타임(llama.rn, LiteRT-LM, 외부 API)은 어댑터가 숨긴다.

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export interface RawToolCall {
  id?: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: Role;
  content: string;
  tool_calls?: RawToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolSpec {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>; // JSON Schema
  };
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  raw: RawToolCall;
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  maxTokens?: number;
  temperature?: number;
  onToken?: (token: string) => void;
}

export interface ChatReply {
  text: string;
  toolCalls: ToolCall[];
  tokensPerSecond?: number;
}

export interface LLMEngine {
  readonly id: string;
  isLoaded(): boolean;
  load(modelPath: string): Promise<void>;
  chat(req: ChatRequest): Promise<ChatReply>;
  stop(): Promise<void>;
  unload(): Promise<void>;
}
