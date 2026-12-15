// 명령 레지스트리 타입.
// LLM은 코드를 만들지 않고, 여기 등록된 명령만 이름과 인자로 호출한다.

export type Permission = 'auto' | 'confirm';
export type Platform = 'android' | 'ios';
export type LiveViewKind = 'compass' | 'level';

export interface Card {
  title: string;
  lines: string[];
  note?: string;
}

export type CommandResult =
  | { ok: true; data: Record<string, unknown>; card?: Card }
  | { ok: false; error: string };

export interface CommandContext {
  openLiveView: (kind: LiveViewKind) => void;
  confirm: (question: string) => Promise<boolean>;
}

export interface Command<A = Record<string, unknown>> {
  name: string;
  description: string; // LLM에게 보이는 설명. 짧고 분명하게, 예시 요청 포함
  parameters: Record<string, unknown>; // JSON Schema
  permission: Permission;
  platforms: Platform[];
  sensors: string[]; // 투명성 기록용
  confirmText?: (args: A) => string;
  run: (args: A, ctx: CommandContext) => Promise<CommandResult>;
}
