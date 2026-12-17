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
  images?: string[]; // 이 메시지에 붙인 사진(file:// 경로). 이미지 이해 파일이 있을 때만 모델에 넘긴다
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

// 스트리밍 중간 상태. 둘 다 지금까지 누적된 전체 텍스트다(조각이 아님).
export interface StreamState {
  reasoning: string; // 모델의 생각 과정
  content: string; // 사용자에게 보일 답
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  maxTokens?: number;
  temperature?: number;
  toolChoice?: 'auto' | 'required'; // required: 반드시 도구를 하나 고르게 한다
  thinking?: boolean; // false면 생각 단계 없이 바로 답한다(기본 true)
  onStream?: (s: StreamState) => void;
}

export interface ChatReply {
  text: string;
  reasoning: string;
  toolCalls: ToolCall[];
  tokensPerSecond?: number;
  hitLimit?: boolean; // 토큰 한도에 걸려 중간에 멈춤
  contextFull?: boolean; // 입력이 컨텍스트보다 길어서 잘렸거나 꽉 참
}

export interface LLMEngine {
  readonly id: string;
  isLoaded(): boolean;
  load(modelPath: string): Promise<void>;
  loadVision(path: string): Promise<boolean>; // 이미지 이해 파일(mmproj)을 붙인다
  supportsImages(): boolean;
  chat(req: ChatRequest): Promise<ChatReply>;
  stop(): Promise<void>;
  unload(): Promise<void>;
}
