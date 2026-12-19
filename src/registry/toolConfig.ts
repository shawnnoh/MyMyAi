import { kvGet, kvSet } from '../store/db';

// 도구 설정(메뉴 > 도구). 코드에 등록된 도구마다 사용자가 바꾼 것만 저장한다.
// - enabled: 사용 안 함이면 모델에게 보이지 않고, 바로 실행·대신 실행도 하지 않는다
// - alias: 모델에게 보이는 호출 이름. 앱 안에서는 원래 이름(id)을 그대로 쓴다
// - description: 모델에게 보이는 설명. 인자 설명(parameters)은 코드 그대로
// - sensors: 이 도구가 프롬프트에 들어갈 때 함께 넣을 센서 안내(['*']=Any: 요청에 맞춰 고름). 실제로 센서를 막는 건 설정 > 센서·권한의 AI 사용 스위치(sensorPolicy)
// 도구를 새로 만들 수는 없다(원칙 4: 코드 생성 없음). 확인 받기(permission)도 여기서 바꾸지 않는다.

export interface ToolOverride {
  enabled?: boolean;
  alias?: string;
  description?: string;
  sensors?: string[];
}

const KEY = 'tools.v1';
let overrides: Record<string, ToolOverride> = {};
const listeners = new Set<() => void>();

// 센서 선택의 "Any": 미리 정하지 않고, 요청 문장에 맞는 센서 안내를 그때그때 넣는다(alert_set처럼 어떤 센서를 쓸지 요청마다 다른 도구)
export const ANY_SENSOR = '*';

// 내장 기능: 메뉴 > 도구 목록에 넣지 않고, 끄거나 이름·설명·센서를 바꿀 수 없다. 모델은 항상 쓸 수 있다.
// 알림(alert_set)은 앱의 기본 기능으로 고정(2026-12-17 Shawn). 저장된 덮어쓰기가 있어도 무시한다
export const BUILTIN_TOOLS = new Set(['alert_set', 'alert_cancel']);

export const ALIAS_RE = /^[a-zA-Z][a-zA-Z0-9_]{1,39}$/; // 채팅 템플릿에서 안전한 이름(영문·숫자·_)
export const DESCRIPTION_MAX = 2000;

export async function loadToolConfig() {
  try {
    const raw = await kvGet(KEY);
    if (raw) overrides = JSON.parse(raw) ?? {};
  } catch {
    overrides = {};
  }
}

// API 도구(외부로 나가는 도구) id. registry가 등록할 때 채운다. 기본이 꺼짐이다(사용자가 메뉴 > API 도구에서 켜야 함)
export const API_TOOLS = new Set<string>();

export const getOverride = (id: string): ToolOverride => (BUILTIN_TOOLS.has(id) ? {} : (overrides[id] ?? {}));
export const isToolEnabled = (id: string) =>
  BUILTIN_TOOLS.has(id) || (API_TOOLS.has(id) ? overrides[id]?.enabled === true : overrides[id]?.enabled !== false);

export function onToolConfigChange(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

async function save() {
  await kvSet(KEY, JSON.stringify(overrides));
  listeners.forEach((cb) => cb());
}

// 기본값과 같은 값은 저장하지 않는다(코드의 기본 설명이 바뀌면 그대로 따라가게)
export async function setToolOverride(id: string, patch: ToolOverride) {
  const next: ToolOverride = { ...overrides[id], ...patch };
  for (const k of Object.keys(next) as (keyof ToolOverride)[]) if (next[k] === undefined) delete next[k];
  if (Object.keys(next).length) overrides[id] = next;
  else delete overrides[id];
  await save();
}

export async function resetTool(id: string) {
  delete overrides[id];
  await save();
}

// 일반 도구만 되돌린다(API 도구의 켜짐·설정은 API 도구 화면에서 따로)
export async function resetAllTools(ids?: string[]) {
  if (ids) for (const id of ids) delete overrides[id];
  else overrides = {};
  await save();
}

// API 키: 도구별로 kv에 따로 둔다. 프롬프트·대화 기록·송신 기록에는 넣지 않는다.
// 지금 kv는 암호화 전(SQLite). 배포 전 SQLCipher(또는 Android Keystore)로 옮길 것
const KEY_STORE = 'apikeys.v1';
let apiKeys: Record<string, string> = {};
export async function loadApiKeys() {
  try {
    apiKeys = JSON.parse((await kvGet(KEY_STORE)) ?? '{}') ?? {};
  } catch {
    apiKeys = {};
  }
}
export const getApiKey = (id: string) => apiKeys[id] ?? '';
export async function setApiKey(id: string, key: string) {
  const k = key.trim();
  if (k) apiKeys[id] = k;
  else delete apiKeys[id];
  await kvSet(KEY_STORE, JSON.stringify(apiKeys));
  listeners.forEach((cb) => cb());
}
