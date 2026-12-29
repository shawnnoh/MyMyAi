// 화면 없이 백엔드를 돌려 보는 시험: node dist/smoke.js "문장" "문장" ...
// MYMYAI_DATA(데이터 폴더), MYMYAI_MODELS(모델 폴더), MYMYAI_BIN(llama-server 폴더)을 환경 변수로 준다.
import { Backend, type BackendEvent } from './backend';
import { ServerEngine } from './engine';

(async () => {
  const engine = new ServerEngine(process.env.MYMYAI_BIN!);
  const seen: BackendEvent[] = [];
  const be = new Backend(
    {
      send: (ev) => {
        seen.push(ev);
        if (ev.type === 'item') console.log(`  [${ev.item.kind}]`, ev.item.kind === 'card' ? JSON.stringify(ev.item.card).slice(0, 200) : ev.item.text.replace(/\s+/g, ' ').slice(0, 300));
        else if (ev.type === 'tool') console.log(`  (tool ${ev.name} ${ev.state})`);
        else if (ev.type === 'fired') console.log('  (fired)', ev.body);
        else if (ev.type === 'model') console.log('  (model)', JSON.stringify(ev.model));
      },
      confirm: async (q, d) => {
        console.log('  (confirm)', q, d ? JSON.stringify(d).slice(0, 200) : '');
        return process.env.SMOKE_CONFIRM !== '0';
      },
    },
    engine,
  );
  const st = await be.init();
  console.log('init', st.lang, 'chat', st.chat?.title, 'draft', st.draft, 'items', st.items.length, 'chats', st.chats.length);
  console.log('tools', be.tools().map((t) => `${t.id}${t.enabled ? '' : '(off)'}`).join(', '));
  const t0 = Date.now();
  await be.autoLoad();
  console.log('load ms', Date.now() - t0);
  (globalThis as { __mymyTrace?: unknown }).__mymyTrace = (step: string, info: unknown) => console.log(`  {${step}}`, JSON.stringify(info));
  for (const text of process.argv.slice(2)) {
    const sw = text.match(/^--(on|off)=(\w+)$/); // 도구 켜기·끄기
    if (sw) {
      await be.toolSet(sw[2], { enabled: sw[1] === 'on' });
      continue;
    }
    const cf = text.match(/^--confirm=([01])$/); // 확인 창 답 바꾸기
    if (cf) {
      process.env.SMOKE_CONFIRM = cf[1];
      continue;
    }
    if (text === '--new') {
      await be.newChat();
      continue;
    }
    const m = text.match(/^--wait=(\d+)$/);
    if (m) {
      await new Promise((r) => setTimeout(r, Number(m[1])));
      continue;
    }
    const t = Date.now();
    console.log(`> ${text}`);
    const before = seen.length;
    await be.send(text);
    const reasoning = seen.slice(before).filter((e) => e.type === 'reasoning').length;
    const content = seen.slice(before).filter((e) => e.type === 'content').length;
    console.log(`  ${((Date.now() - t) / 1000).toFixed(1)}s  stream events: reasoning ${reasoning}, content ${content}`);
  }
  const end = await be.state();
  console.log('end chats', end.chats.map((c) => c.title).join(' | '), 'memory notes', be.memory().notes.length);
  await be.shutdown();
  process.exit(0);
})().catch((e) => {
  console.error('SMOKE FAIL', e);
  process.exit(1);
});
