// 명령 레지스트리 타입.
// LLM은 코드를 만들지 않고, 여기 등록된 명령만 이름과 인자로 호출한다.

export type Permission = 'auto' | 'confirm';
export type Platform = 'android' | 'ios';
export type LiveViewKind = 'compass' | 'level';

export interface LiveViewOptions {
  target?: number; // 나침반: 찾을 방위(도, 자북 기준). 화면에 목표 표시와 "왼쪽으로 N°" 안내가 뜬다
  targetLabel?: string; // 화면에 보일 이름(예: "북쪽", "주차 쪽"). 편각 보정으로 각도가 45°의 배수가 아니어도 이름을 지킨다
}

export interface Card {
  title: string;
  lines: string[];
  note?: string;
  drawing?: import('../draw/shapes').Drawing; // 그리기 결과(sketch_draw). 카드 안에 그림으로 보인다
}

export type CommandResult =
  // reply: 카드만으로 답이 끝나는 결과면 짧은 답 한 줄. 이번 라운드 결과가 모두 reply를 가지면
  // 모델을 다시 돌리지 않고 이 줄로 답한다(카드 뒤에 또 생각하며 같은 말을 반복하던 것, 실기기 2026-12-16)
  | { ok: true; data: Record<string, unknown>; card?: Card; reply?: string }
  | { ok: false; error: string };

export interface CommandContext {
  openLiveView: (kind: LiveViewKind, opts?: LiveViewOptions) => void;
  confirm: (question: string) => Promise<boolean>;
  openCamera?: () => void; // 앱 안 카메라. 찍은 사진은 입력창에 첨부된다
}

export interface Command<A = Record<string, unknown>> {
  name: string;
  description: string; // LLM에게 보이는 설명. 짧고 분명하게, 예시 요청 포함
  parameters: Record<string, unknown>; // JSON Schema
  permission: Permission;
  platforms: Platform[];
  sensors: string[]; // 이 명령이 쓸 수 있는 센서 전부(설정 화면, 투명성 기록용)
  sensorsFor?: (args: A) => string[];
  hidden?: boolean; // true면 LLM 도구 목록에 넣지 않는다(바로 실행 경로에서만 쓴다) // 인자에 따라 실제로 쓰는 센서가 다를 때(예: sensor_read)
  confirmText?: (args: A) => string;
  run: (args: A, ctx: CommandContext) => Promise<CommandResult>;
}
