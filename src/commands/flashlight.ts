import { L } from '../i18n';
import { register } from '../registry/registry';
import { isTorchOn, setTorch } from '../sensors/torch';
import { blinkSteps, isBlinking, MIN_PERIOD_MS, morseSteps, sosSteps, startBlink, stepsDurationMs, stopBlink } from '../sensors/blink';

// 손전등 켜기·끄기·깜빡이기. 언제든 되돌릴 수 있어서 확인 없이 실행한다.
// 깜빡임은 초당 3번을 넘지 않는다(광과민성 발작 위험). 최대 10분, "손전등 꺼"로 언제든 멈춘다.
type Args = { state?: 'on' | 'off' | 'toggle' | 'blink' | 'sos' | 'morse'; count?: number; interval_ms?: number; text?: string };

register<Args>({
  name: 'flashlight',
  description:
    'Turns the flashlight (camera flash) on, off, or blinks it. Examples: "turn on the flashlight" -> on, "flashlight off" -> off, "blink 5 times" -> blink count 5, ' +
    '"blink every second" -> blink interval_ms 1000, "send SOS" -> sos (repeats until turned off), "HELLO in morse" -> morse text HELLO (English letters and digits only). Blinking is at most 3 times per second',
  parameters: {
    type: 'object',
    properties: {
      state: { type: 'string', enum: ['on', 'off', 'toggle', 'blink', 'sos', 'morse'], description: 'Required. blink to blink, sos for SOS, morse for Morse code. off also stops blinking' },
      count: { type: 'number', description: 'Number of blinks (1-100). Default 5' },
      interval_ms: { type: 'number', description: 'Length of one blink (on+off) in ms. Minimum 334, default 600' },
      text: { type: 'string', description: 'English letters and digits to send in Morse' },
    },
    required: ['state'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['flashlight'],
  run: async ({ state = 'toggle', count, interval_ms, text }) => {
    try {
      if (state === 'blink' || state === 'sos' || state === 'morse') {
        let steps;
        let label: string;
        let repeat = false;
        let slowed = false;
        if (state === 'sos') {
          steps = sosSteps();
          repeat = true;
          label = 'SOS';
        } else if (state === 'morse') {
          const m = morseSteps(text ?? '');
          if (!m.used) return { ok: false, error: L('모스부호는 영어 글자와 숫자만 보낼 수 있어요. 예: "모스부호로 HELLO"', 'Morse code supports only English letters and numbers. e.g. "Morse HELLO"') };
          steps = m.steps;
          label = L(`모스 ${m.used}`, `Morse ${m.used}`);
        } else {
          const p = interval_ms ?? 600;
          slowed = p < MIN_PERIOD_MS;
          const n = Math.max(1, Math.min(100, Math.round(count ?? 5)));
          steps = blinkSteps(n, p);
          label = L(`${n}번 깜빡임`, `Blink ${n} times`);
        }
        startBlink(steps, { repeat, label });
        const secs = Math.round(stepsDurationMs(steps) / 1000);
        const lines = [
          repeat ? L('끌 때까지 반복해요(최대 10분)', 'Repeats until you stop it (max 10 min)') : L(`약 ${secs}초`, `About ${secs}s`),
          L('"손전등 꺼"라고 하면 멈춰요', 'Say "turn off the flashlight" to stop'),
        ];
        if (slowed) lines.push(L('안전을 위해 초당 3번보다 빠르게는 깜빡이지 않아요', "For safety it won't blink faster than 3 times a second"));
        return {
          ok: true,
          reply: L(`🔦 ${label} 시작했어.`, `🔦 Started: ${label}.`),
          data: { blinking: label, seconds: repeat ? undefined : secs, repeat, slowedForSafety: slowed || undefined },
          card: { title: `🔦 ${label}`, lines, note: L('앱이 화면에 떠 있는 동안 확실히 동작해요', 'Works reliably while the app is on screen') },
        };
      }
      const wasBlinking = stopBlink();
      const want = state === 'toggle' ? (wasBlinking ? false : !isTorchOn()) : state === 'on';
      const now = setTorch(want);
      return {
        ok: true,
        reply: now ? L('손전등 켰어.', 'Flashlight on.') : L('손전등 껐어.', 'Flashlight off.'),
        data: { flashlight: now ? 'on' : 'off', stoppedBlinking: wasBlinking || undefined },
        card: { title: now ? L('🔦 손전등 켬', '🔦 Flashlight on') : L('🔦 손전등 끔', '🔦 Flashlight off'), lines: [now ? L('"손전등 꺼"라고 하면 꺼요', 'Say "turn off the flashlight" to turn it off') : L('꺼졌어요', 'It is off')] },
      };
    } catch (e) {
      stopBlink();
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  },
});

export { isBlinking };
