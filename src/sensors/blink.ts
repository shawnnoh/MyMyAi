import { setTorch } from './torch';

// 손전등 깜빡임: 횟수, SOS, 모스부호. 켜고 끄는 시각표를 만들어 JS 타이머로 돌린다(앱이 화면에 있을 때만 확실함).
// 안전: 초당 3번을 넘지 않게 한 번 켜짐+꺼짐을 333ms 이상으로 둔다(광과민성 발작 기준 3Hz). 최대 10분.

export const MIN_PERIOD_MS = 334; // 켜짐+꺼짐 한 번. 3Hz 미만
export const MAX_RUN_MS = 10 * 60 * 1000;
const MORSE_UNIT_MS = 200; // 점 길이. 점+간격 = 400ms라 3Hz 미만

// [켜짐 ms, 꺼짐 ms] 묶음
export type Step = [number, number];

export function blinkSteps(count: number, periodMs: number): Step[] {
  const p = Math.max(MIN_PERIOD_MS, Math.round(periodMs));
  const n = Math.max(1, Math.min(100, Math.round(count)));
  return Array.from({ length: n }, () => [Math.round(p / 2), p - Math.round(p / 2)] as Step);
}

const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..',
  M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..', '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-', '5': '.....', '6': '-....',
  '7': '--...', '8': '---..', '9': '----.',
};

// 모스부호 시각표. 점 1, 선 3, 부호 사이 1, 글자 사이 3, 단어 사이 7(단위). 모르는 글자는 뺀다
export function morseSteps(text: string): { steps: Step[]; used: string } {
  const words = text.toUpperCase().split(/\s+/).map((w) => [...w].filter((c) => MORSE[c]).join('')).filter(Boolean);
  const u = MORSE_UNIT_MS;
  const steps: Step[] = [];
  words.forEach((w, wi) => {
    [...w].forEach((c, ci) => {
      const code = MORSE[c];
      [...code].forEach((sym, si) => {
        const last = si === code.length - 1;
        const gap = !last ? u : ci < w.length - 1 ? 3 * u : wi < words.length - 1 ? 7 * u : 7 * u;
        steps.push([sym === '.' ? u : 3 * u, gap]);
      });
    });
  });
  return { steps, used: words.join(' ') };
}

export const sosSteps = () => morseSteps('SOS').steps;

let timer: ReturnType<typeof setTimeout> | null = null;
let running: { label: string; until: number } | null = null;

export function isBlinking() {
  return running;
}

export function stopBlink() {
  if (timer) clearTimeout(timer);
  timer = null;
  const was = !!running;
  running = null;
  if (was) {
    try {
      setTorch(false);
    } catch {}
  }
  return was;
}

// repeat: 끝나면 처음부터 다시(최대 10분). 한 번 켜 보고 안 되면 오류를 던진다
export function startBlink(steps: Step[], opts: { repeat: boolean; label: string }) {
  stopBlink();
  if (!steps.length) return;
  setTorch(false); // 사용 가능 확인(안 되면 여기서 던짐)
  const until = Date.now() + MAX_RUN_MS;
  running = { label: opts.label, until };
  let i = 0;
  const tick = () => {
    if (!running || Date.now() > until) return void stopBlink();
    if (i >= steps.length) {
      if (!opts.repeat) return void stopBlink();
      i = 0;
    }
    const [on, off] = steps[i++];
    try {
      setTorch(true);
    } catch {
      return void stopBlink();
    }
    timer = setTimeout(() => {
      try {
        setTorch(false);
      } catch {
        return void stopBlink();
      }
      timer = setTimeout(tick, off);
    }, on);
  };
  tick();
}

export function stepsDurationMs(steps: Step[]) {
  return steps.reduce((a, [on, off]) => a + on + off, 0);
}
