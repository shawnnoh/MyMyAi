import { L } from '../i18n';
import { Platform as RNPlatform } from 'react-native';
import type { ToolSpec } from '../engine/types';
import { logCommand } from '../store/db';
import { isSensorAllowed } from './sensorPolicy';
import type { Command, CommandContext, CommandResult, Platform } from './types';

const commands = new Map<string, Command<any>>();

export function register<A>(cmd: Command<A>) {
  commands.set(cmd.name, cmd);
}

function currentPlatform(): Platform {
  return RNPlatform.OS === 'ios' ? 'ios' : 'android';
}

// 설정 화면에서 센서별로 어떤 명령이 쓰는지 보여줄 때 쓴다.
export function listCommands(): Command<any>[] {
  return [...commands.values()];
}

// 이 기기에서 실제로 되고, 사용자가 끄지 않은 센서만 쓰는 명령만 LLM에 보여준다.
export function toolSpecs(): ToolSpec[] {
  const p = currentPlatform();
  return [...commands.values()]
    // sensorsFor가 있는 명령은 켜진 센서가 하나라도 있으면 보여주고, 실행할 때 센서별로 막는다
    .filter((c) => !c.hidden && c.platforms.includes(p) && (c.sensorsFor ? c.sensors.some(isSensorAllowed) : c.sensors.every(isSensorAllowed)))
    .map((c) => ({
      type: 'function' as const,
      function: { name: c.name, description: c.description, parameters: c.parameters },
    }));
}

const TIMEOUT_MS = 30_000;

// Dispatcher: 존재 확인 → 인자 검증 → 권한 확인 → 실행(시간 제한) → 기록
export async function dispatch(name: string, args: Record<string, unknown>, ctx: CommandContext): Promise<CommandResult> {
  const cmd = commands.get(name);
  if (!cmd) return { ok: false, error: L(`없는 명령이에요: ${name}`, `No such command: ${name}`) };
  if (!cmd.platforms.includes(currentPlatform())) {
    return { ok: false, error: L('이 기기에서는 지원하지 않는 기능이에요.', "This feature isn't supported on this device.") };
  }

  const used: string[] = cmd.sensorsFor ? cmd.sensorsFor(args) : cmd.sensors;
  const off = used.filter((k) => !isSensorAllowed(k));
  if (off.length) return { ok: false, error: L(`설정에서 AI 사용을 꺼둔 센서가 필요해요: ${off.join(', ')}`, `This needs a sensor that AI use is turned off for in Settings: ${off.join(', ')}`) };

  const problem = validate(cmd.parameters, args);
  if (problem) return { ok: false, error: L(`인자가 올바르지 않아요: ${problem}`, `Invalid arguments: ${problem}`) };

  if (cmd.permission === 'confirm') {
    const question = cmd.confirmText ? cmd.confirmText(args) : L(`${cmd.name} 명령을 실행할까요?`, `Run the ${cmd.name} command?`);
    if (!(await ctx.confirm(question))) return { ok: false, error: L('사용자가 취소했어요.', 'The user cancelled.') };
  }

  let result: CommandResult;
  try {
    result = await Promise.race([
      cmd.run(args, ctx),
      new Promise<CommandResult>((resolve) =>
        setTimeout(() => resolve({ ok: false, error: L('시간이 너무 오래 걸려서 중단했어요.', 'It took too long, so it was stopped.') }), TIMEOUT_MS),
      ),
    ]);
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  await logCommand({ name, args, ok: result.ok, sensors: used });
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
