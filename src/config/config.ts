// 초기 설정을 md 파일에서 읽는다(2026-12-18 Shawn: "소스 안에 md로 저장해서 고치기 쉽게").
// - prompts.md: 모델에게 주는 내장 프롬프트
// - profile.md: 메모리 기본 프로필(에이전트 이름·말투)
// - tools.md: 도구 설명(모델에게 보이는 설명과 인자 설명)
// - settings.md: 앱 기본값(번역 켜기, 기록 길이, 언어·단위 기본 등)
// md는 빌드할 때 문자열로 묶인다(metro.md-transformer.js). 이것이 기본값이다.
// 설정 > 기본에서 md 파일을 내보내고, 고친 파일을 가져올 수 있다(2026-12-18 Shawn). 가져온 파일은 폰(kv)에 저장되고
// 덩어리·열쇠 단위로 기본값을 덮는다(가져온 파일에 없는 것은 기본값 그대로). 값은 쓸 때마다 읽으므로 가져오면 바로 반영된다.
import { kvGet, kvSet } from '../store/db';
import promptsMd from './prompts.md';
import profileMd from './profile.md';
import settingsMd from './settings.md';
import toolsMd from './tools.md';

// "## 이름" 덩어리로 나눈다. <!-- --> 메모는 지우고, 덩어리 앞뒤 빈 줄은 버린다. 첫 "## " 앞(제목·설명)은 무시한다
export function sections(md: string, level = 2): Record<string, string> {
  const out: Record<string, string> = {};
  const head = new RegExp(`^${'#'.repeat(level)} +(\\S+)\\s*$`);
  let key: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (key !== null) out[key] = trimBlank(buf);
  };
  for (const line of stripComments(md).split(/\r?\n/)) {
    const m = line.match(head);
    if (m) {
      flush();
      key = m[1];
      buf = [];
    } else if (key !== null) buf.push(line);
  }
  flush();
  return out;
}

function stripComments(md: string) {
  // 메모만 있던 줄은 줄째 지운다(빈 줄이 남지 않게)
  return md.replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*\r?\n/gm, '').replace(/<!--[\s\S]*?-->/g, '');
}

function trimBlank(lines: string[]) {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b).join('\n');
}

// "- 열쇠: 값" 줄을 읽는다
export function keyValues(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*[-*]?\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

// ---------- 파일과 덮어쓰기 ----------
export type ConfigFile = 'prompts' | 'profile' | 'tools' | 'settings';
export const CONFIG_FILES: ConfigFile[] = ['prompts', 'profile', 'tools', 'settings'];
const BUNDLED: Record<ConfigFile, string> = { prompts: promptsMd, profile: profileMd, tools: toolsMd, settings: settingsMd };
const KV = 'configmd.v1';
export const CONFIG_MAX_CHARS = 200_000;
let overrides: Partial<Record<ConfigFile, string>> = {};
// 플랫폼 기본값(PC판 desktop/config/*.md): 묶인 기본값 위, 사용자가 가져온 파일 아래에 깔린다. 폰에서는 비어 있다
let platform: Partial<Record<ConfigFile, string>> = {};
const listeners = new Set<() => void>();

let PROMPTS: Record<string, string> = {};
let PROFILE: Record<string, string> = {};
let SETTINGS: Record<string, string> = {};
let TOOLS: Record<string, ToolDoc> = {};

// 기본값 위에 가져온 파일을 덩어리 단위로 덮는다
const layered = (file: ConfigFile) => ({ ...sections(BUNDLED[file]), ...(platform[file] ? sections(platform[file]!) : {}), ...(overrides[file] ? sections(overrides[file]!) : {}) });
const toolDocs = (md: string) => {
  const out: Record<string, ToolDoc> = {};
  for (const [id, body] of Object.entries(sections(md))) {
    const firstParam = body.search(/^### /m);
    const desc = trimBlank((firstParam < 0 ? body : body.slice(0, firstParam)).split('\n'));
    out[id] = { description: desc || undefined, params: firstParam < 0 ? {} : sections(body.slice(firstParam), 3) };
  }
  return out;
};
function rebuild() {
  PROMPTS = layered('prompts');
  PROFILE = layered('profile');
  const st = (md: string) => Object.assign({}, ...Object.values(sections(md)).map(keyValues)) as Record<string, string>;
  SETTINGS = { ...st(BUNDLED.settings), ...(platform.settings ? st(platform.settings) : {}), ...(overrides.settings ? st(overrides.settings) : {}) };
  TOOLS = toolDocs(BUNDLED.tools);
  for (const md of [platform.tools, overrides.tools]) {
    if (!md) continue;
    for (const [id, d] of Object.entries(toolDocs(md))) TOOLS[id] = { description: d.description ?? TOOLS[id]?.description, params: { ...TOOLS[id]?.params, ...d.params } };
  }
  for (const l of listeners) l();
}
rebuild();

export async function loadConfigOverrides() {
  try {
    const raw = await kvGet(KV);
    if (raw) overrides = JSON.parse(raw) ?? {};
  } catch {
    overrides = {};
  }
  rebuild();
}
// PC판처럼 기본 문구가 다른 플랫폼이 시작할 때 한 번 부른다
export function setPlatformDefaults(files: Partial<Record<ConfigFile, string>>) {
  platform = files;
  rebuild();
}
// 지금 쓰는 파일 내용(가져온 것이 있으면 그것, 없으면 기본값). 내보내기에 쓴다
export const configText = (file: ConfigFile) => overrides[file] ?? BUNDLED[file];
export const isConfigOverridden = (file: ConfigFile) => overrides[file] !== undefined;
export const onConfigChange = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
// 가져온 md가 쓸 만한지 본다. 문제가 있으면 이유, 없으면 null
export function checkConfig(file: ConfigFile, text: string): string | null {
  if (text.length > CONFIG_MAX_CHARS) return 'too_long';
  const mine = Object.keys(sections(text));
  if (!mine.length) return 'no_sections';
  const known = new Set(Object.keys(sections(BUNDLED[file])));
  if (!mine.some((k) => known.has(k))) return 'wrong_file'; // 아는 덩어리가 하나도 없으면 다른 파일로 본다
  return null;
}
// text가 null이면 기본값으로 되돌린다
export async function setConfigOverride(file: ConfigFile, text: string | null) {
  if (text === null) delete overrides[file];
  else overrides[file] = text;
  await kvSet(KV, JSON.stringify(overrides));
  rebuild();
}

// ---------- 프롬프트 ----------

// {이름}은 vars에서, {tool:id}는 toolName(id)로 채운다. 모르는 중괄호는 그대로 둔다
export function prompt(key: string, vars: Record<string, string | number> = {}, toolName: (id: string) => string = (id) => id): string {
  const t = PROMPTS[key];
  if (t === undefined) {
    console.warn(`prompts.md에 "${key}"가 없음`);
    return '';
  }
  return t.replace(/\{(tool:)?([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, tool: string | undefined, name: string) =>
    tool ? toolName(name) : name in vars ? String(vars[name]) : m,
  );
}

// "- 한국어 => English" 줄을 쌍으로
export function promptPairs(key: string): [string, string][] {
  return (PROMPTS[key] ?? '')
    .split('\n')
    .map((l) => l.match(/^\s*-\s*(.+?)\s*=>\s*(.+?)\s*$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2]]);
}

// ---------- 기본 프로필 ----------
export function profileDefaults(lang: 'ko' | 'en'): Record<string, string> {
  return keyValues(PROFILE[lang] ?? PROFILE.ko ?? '');
}
export function profileFallback(key: string): string {
  return keyValues(PROFILE.fallback ?? '')[key] ?? '';
}

// ---------- 앱 기본값 ----------
export function setting(key: string, fallback: string): string {
  const v = SETTINGS[key];
  return v === undefined || v === '' ? fallback : v;
}
export function settingOn(key: string, fallback: boolean): boolean {
  const v = SETTINGS[key]?.toLowerCase();
  if (v === 'on' || v === 'true' || v === 'yes') return true;
  if (v === 'off' || v === 'false' || v === 'no') return false;
  return fallback;
}
export function settingNum(key: string, fallback: number): number {
  const n = Number(SETTINGS[key]);
  return SETTINGS[key] !== undefined && SETTINGS[key] !== '' && Number.isFinite(n) ? n : fallback;
}

// ---------- 도구 설명 ----------
// "## 도구id" 아래 글이 설명, 그 안의 "### 인자" 아래 글이 그 인자의 설명
export interface ToolDoc {
  description?: string;
  params: Record<string, string>;
}
export function toolDoc(id: string): ToolDoc | undefined {
  return TOOLS[id];
}
