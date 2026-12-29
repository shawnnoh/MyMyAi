import { L } from '../i18n';
import { Platform as RNPlatform } from 'react-native';
import type { ToolSpec } from '../engine/types';
import { logCommand } from '../store/db';
import { isSensorAllowed } from './sensorPolicy';
import { ANY_SENSOR, API_TOOLS, getApiKey, getOverride, isToolEnabled } from './toolConfig';
import type { Command, CommandContext, CommandResult, Platform } from './types';
import { onConfigChange, toolDoc } from '../config/config';

const commands = new Map<string, Command<any>>();

// 도구 설명은 src/config/tools.md(또는 설정 > 기본에서 가져온 tools.md)가 있으면 그걸 쓰고, 없으면 코드에 적힌 것을 쓴다
const codeDocs = new Map<string, { description: string; params: Record<string, string | undefined> }>();
function applyToolDoc(cmd: Command<any>) {
  const code = codeDocs.get(cmd.name);
  if (!code) return;
  const doc = toolDoc(cmd.name);
  cmd.description = doc?.description || code.description;
  const props = (cmd.parameters as { properties?: Record<string, { description?: string }> }).properties;
  if (props) for (const k of Object.keys(props)) {
    const d = doc?.params[k] || code.params[k];
    if (d !== undefined) props[k] = { ...props[k], description: d };
  }
}
onConfigChange(() => {
  for (const c of commands.values()) applyToolDoc(c);
});

export function register<A>(cmd: Command<A>) {
  const props = (cmd.parameters as { properties?: Record<string, { description?: string }> }).properties ?? {};
  codeDocs.set(cmd.name, { description: cmd.description, params: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v.description])) });
  commands.set(cmd.name, cmd);
  applyToolDoc(cmd);
  if (cmd.api) API_TOOLS.add(cmd.name);
}

// 켜진 API 도구가 연결해도 되는 주소(Egress 허용 목록에 쓴다)
export function allowedApiHosts(): string[] {
  return [...commands.values()].filter((c) => c.api && isToolEnabled(c.name)).map((c) => c.api!.host);
}

function currentPlatform(): Platform {
  return RNPlatform.OS === 'ios' ? 'ios' : 'android';
}

// 설정 화면에서 센서별로 어떤 명령이 쓰는지 보여줄 때 쓴다.
export function listCommands(): Command<any>[] {
  return [...commands.values()];
}

// 모델에게 보이는 호출 이름(메뉴 > 도구에서 바꿀 수 있음). 앱 안에서는 c.name(id)을 쓴다
export function toolName(id: string) {
  return getOverride(id).alias || id;
}

// 모델이 부른 이름 → 명령 id. 바꾼 이름이 먼저, 원래 이름도 받아준다
export function toolId(name: string): string | null {
  for (const c of commands.values()) if (getOverride(c.name).alias === name) return c.name;
  return commands.has(name) ? name : null;
}

// 이 도구가 프롬프트에 들어갈 때 같이 넣을 센서 안내(메뉴 > 도구에서 고름).
// 기본: 인자에 따라 센서가 달라지는 도구(sensorsFor: alert_set, sensor_read)는 Any(['*']), 나머지는 코드의 sensors
export function defaultToolSensors(id: string): string[] {
  const c = commands.get(id);
  if (!c) return [];
  return c.sensorsFor ? [ANY_SENSOR] : c.sensors;
}
export function toolSensors(id: string): string[] {
  return getOverride(id).sensors ?? defaultToolSensors(id);
}

// 이 기기에서 실제로 되고, 사용자가 끄지 않은 도구·센서만 쓰는 명령만 LLM에 보여준다.
export function toolSpecs(): ToolSpec[] {
  const p = currentPlatform();
  return [...commands.values()]
    // sensorsFor가 있는 명령은 켜진 센서가 하나라도 있으면 보여주고, 실행할 때 센서별로 막는다
    .filter((c) => !c.hidden && isToolEnabled(c.name) && c.platforms.includes(p) && (c.sensorsFor ? c.sensors.some(isSensorAllowed) : c.sensors.every(isSensorAllowed)))
    .map((c) => ({
      type: 'function' as const,
      function: { name: toolName(c.name), description: getOverride(c.name).description || c.description, parameters: c.parameters },
    }));
}

// 꺼져 있지만 사용자에게 "켤까요?"라고 물어볼 수 있는 도구인지(1차 판단, loop.ts).
// 이 기기에 없거나 숨긴 명령, 키가 필요한데 키가 없는 API 도구는 물어도 쓸 수 없으니 묻지 않는다
export function offerable(id: string): boolean {
  const c = commands.get(id);
  if (!c || c.hidden || isToolEnabled(id)) return false;
  if (!c.platforms.includes(currentPlatform())) return false;
  if (c.api?.keyRequired && !getApiKey(id)) return false;
  return true;
}

// 꺼 둔 API 도구가 키가 없어서 지금은 켜도 못 쓰는지
export const apiKeyMissing = (id: string) => !!commands.get(id)?.api?.keyRequired && !getApiKey(id);

// 도구 판단용 목록: 도구마다 호출 이름과 설명 앞부분만. 켜 둔 도구와 꺼 둔 도구 모두(어느 것을 보여줄지는 triage.ts가 고른다)
export function toolCatalog(): { id: string; name: string; summary: string }[] {
  const p = currentPlatform();
  return [...commands.values()]
    .filter((c) => !c.hidden && c.platforms.includes(p))
    .filter((c) => !isToolEnabled(c.name) || (c.sensorsFor ? c.sensors.some(isSensorAllowed) : c.sensors.every(isSensorAllowed)))
    .map((c) => {
      const d = (getOverride(c.name).description || c.description).replace(/\s+/g, ' ').trim();
      // 예시(Examples:) 앞까지만, 260자 이내. 첫 문장만 주면 sensor_read 같은 도구는 무엇을 재는지 안 보여서 덜 맞았다(40문장 중 34 → 36, 2026-12-28)
      const first = d.split(/\s*Examples?:/)[0];
      return { id: c.name, name: toolName(c.name), summary: first.length > 260 ? `${first.slice(0, 257)}...` : first };
    });
}

const TIMEOUT_MS = 30_000;

// Dispatcher: 존재 확인 → 인자 검증 → 권한 확인 → 실행(시간 제한) → 기록
export async function dispatch(name: string, args: Record<string, unknown>, ctx: CommandContext): Promise<CommandResult> {
  const cmd = commands.get(toolId(name) ?? name);
  if (!cmd) return { ok: false, error: L(`없는 명령이에요: ${name}`, `No such command: ${name}`) };
  if (!cmd.platforms.includes(currentPlatform())) {
    return { ok: false, error: L('이 기기에서는 지원하지 않는 기능이에요.', "This feature isn't supported on this device.") };
  }

  const used: string[] = cmd.sensorsFor ? cmd.sensorsFor(args) : cmd.sensors;
  const off = used.filter((k) => !isSensorAllowed(k));
  if (off.length) return { ok: false, error: L(`설정에서 AI 사용을 꺼둔 센서가 필요해요: ${off.join(', ')}`, `This needs a sensor that AI use is turned off for in Settings: ${off.join(', ')}`) };

  const problem = validate(cmd.parameters, args);
  if (problem) return { ok: false, error: L(`인자가 올바르지 않아요: ${problem}`, `Invalid arguments: ${problem}`) };

  // API 도구: 꺼져 있거나 필요한 키가 없으면 묻지도 보내지도 않는다
  if (cmd.api) {
    if (!isToolEnabled(cmd.name)) return { ok: false, error: L('메뉴 > API 도구에서 꺼 둔 도구예요.', 'This tool is turned off in Menu > API tools.') };
    if (cmd.api.keyRequired && !getApiKey(cmd.name)) return { ok: false, error: L(`${cmd.api.provider} API 키가 없어요. 메뉴 > API 도구에서 넣어 주세요.`, `No ${cmd.api.provider} API key. Add it in Menu > API tools.`) };
  }

  // API 도구는 permission과 상관없이 부를 때마다 무엇을 어디로 보내는지 안내하고 승인을 받는다(2026-12-18 Shawn)
  if (cmd.permission === 'confirm' || cmd.api) {
    const question = cmd.confirmText ? cmd.confirmText(args) : L(`${cmd.name} 명령을 실행할까요?`, `Run the ${cmd.name} command?`);
    const detail = cmd.api
      ? {
          tool: toolName(cmd.name),
          provider: cmd.api.provider,
          host: cmd.api.host,
          payload: Object.entries(args ?? {})
            .filter(([, v]) => v !== undefined && v !== null && v !== '' && typeof v !== 'object')
            .map(([k, v]): [string, string] => [k, String(v)]),
          sends: L(cmd.api.sends[0], cmd.api.sends[1]),
          paid: cmd.api.paid,
          terms: cmd.api.terms ? L(cmd.api.terms[0], cmd.api.terms[1]) : undefined,
        }
      : undefined;
    if (!(await ctx.confirm(question, detail))) return { ok: false, error: L('사용자가 취소했어요.', 'The user cancelled.') };
  }

  let result: CommandResult;
  try {
    result = await Promise.race([
      cmd.run(args, ctx),
      new Promise<CommandResult>((resolve) =>
        setTimeout(() => resolve({ ok: false, error: L('시간이 너무 오래 걸려서 중단했어요.', 'It took too long, so it was stopped.') }), cmd.timeoutMs ?? TIMEOUT_MS),
      ),
    ]);
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  await logCommand({ name: cmd.name, args, ok: result.ok, sensors: used });
  return result;
}

// 최소한의 JSON Schema 검사: 필수 값, 타입, enum, 숫자 범위.
function validate(schema: any, args: Record<string, unknown>): string | null {
  const props = schema?.properties ?? {};
  for (const key of schema?.required ?? []) {
    if (args[key] === undefined) return `${key} 값이 필요해요`;
  }
  for (const [key, value] of Object.entries(args)) {
    const spec = props[key];
    if (!spec) return `알 수 없는 인자: ${key}`;
    if (spec.type === 'number' || spec.type === 'integer') {
      if (typeof value !== 'number' || Number.isNaN(value)) return `${key}는 숫자여야 해요`;
      if (spec.minimum !== undefined && value < spec.minimum) return `${key}는 ${spec.minimum} 이상`;
      if (spec.maximum !== undefined && value > spec.maximum) return `${key}는 ${spec.maximum} 이하`;
    }
    if (spec.type === 'string') {
      if (typeof value !== 'string') return `${key}는 문자열이어야 해요`;
      if (spec.enum && !spec.enum.includes(value)) return `${key}는 ${spec.enum.join(', ')} 중 하나`;
    }
    if (spec.type === 'boolean' && typeof value !== 'boolean') return `${key}는 true/false여야 해요`;
  }
  return null;
}
