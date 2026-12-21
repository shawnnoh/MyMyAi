// PC에서 쓰는 명령만 등록한다. 폰 센서 명령(나침반·수평계·GPS·NFC·손전등 등)은 하드웨어가 없어서 뺀다.
import '../../../src/commands/memory';
import '../../../src/commands/draw';
import '../../../src/commands/alerts';
import '../../../src/commands/api';
import { listCommands } from '../../../src/registry/registry';
import { L } from '../../../src/i18n';

// 알림은 PC에서 타이머만 된다(센서 조건은 폰 전용)
for (const c of listCommands()) {
  if (c.name !== 'alert_set') continue;
  const run = c.run;
  c.run = async (args: any, ctx: any) => {
    if (args?.kind && args.kind !== 'timer') return { ok: false, error: L('PC에서는 시간 알림(타이머)만 돼요. 센서 조건 알림은 폰에서만 돼요.', 'On PC only timer alerts work. Sensor-based alerts need the phone app.') };
    const r = await run(args, ctx);
    // 폰용 문구(진동, 위 상태 바)를 PC에 맞게 바꾼다
    if (r.ok && r.card) {
      const what = r.card.title.replace(/^\S+\s*/, '');
      r.card = { ...r.card, lines: [r.card.lines[0], L('시간이 되면 알림을 띄워요. 위 막대에서 취소할 수 있어요.', 'A notification pops up when it is time. You can cancel it in the bar above.')], note: L('앱이 켜져 있는 동안만 동작해요', 'Works only while the app is running') };
      r.reply = L(`알림을 걸었어요 (${what}). 시간이 되면 알림으로 알려 드릴게요.`, `Alert set (${what}). I'll notify you when it is time.`);
    }
    return r;
  };
}
