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
  image?: string; // 이미지 파일 주소(file://, api_gpt_image가 앱 폴더에 저장한 그림)
  drawing?: import('../draw/shapes').Drawing; // 그리기 결과(sketch_draw). 카드 안에 그림으로 보인다
}

export type CommandResult =
  // reply: 카드만으로 답이 끝나는 결과면 짧은 답 한 줄. 이번 라운드 결과가 모두 reply를 가지면
  // 모델을 다시 돌리지 않고 이 줄로 답한다(카드 뒤에 또 생각하며 같은 말을 반복하던 것, 실기기 2026-12-16)
  | { ok: true; data: Record<string, unknown>; card?: Card; reply?: string }
  | { ok: false; error: string };

// API 도구 확인 창에 보여줄 내용(무엇을 어디로 보내는지). 없으면 일반 확인 창
export interface ConfirmDetail {
  tool: string; // 도구 호출 이름
  provider: string;
  host: string;
  payload: [string, string][]; // 보낼 값 [이름, 값]
  sends: string; // 함께 나가는 것(키·User-Agent 등)
  paid?: boolean; // 요금이 나가는 호출
  terms?: string;
}

export interface CommandContext {
  openLiveView: (kind: LiveViewKind, opts?: LiveViewOptions) => void;
  confirm: (question: string, detail?: ConfirmDetail) => Promise<boolean>;
  openCamera?: () => void; // 앱 안 카메라. 찍은 사진은 입력창에 첨부된다
  images?: string[]; // 이번 요청에 사용자가 첨부한 사진(file://). 사진 편집 API 도구가 쓴다
}

// 외부 API를 부르는 도구(메뉴 > API 도구). 기본은 꺼짐이고, 켜면 host만 Egress 허용 목록에 들어간다(원칙 2·3)
export interface ApiSpec {
  provider: string; // 화면에 보일 제공자 이름
  host: string; // 연결하는 주소(이 도구가 켜져 있을 때만 허용)
  sends: [string, string]; // 무엇이 밖으로 나가는지 [한국어, 영어]
  keyRequired: boolean; // 키가 없으면 켜도 실행하지 않는다
  keyHint?: [string, string]; // 키 받는 곳 안내
  terms?: [string, string]; // 이용 조건(요청 간격, 출처 표시 등)
  credit?: string; // 결과에 붙일 출처 표시
  paid?: boolean; // 부를 때마다 요금이 나가는 API(확인 창에 표시)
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
  api?: ApiSpec;
  timeoutMs?: number; // 실행 시간 제한(기본 30초). 이미지 생성처럼 오래 걸리는 API 도구만 늘린다 // 있으면 일반 도구가 아니라 API 도구(기본 꺼짐, 키 칸이 따로 있음)
  run: (args: A, ctx: CommandContext) => Promise<CommandResult>;
}
