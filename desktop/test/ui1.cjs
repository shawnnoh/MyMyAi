// 화면 시험 1: 첫 화면 → 메시지 보내기 → 답 확인 → 설정 화면
const path = require('path');
const out = (n) => path.join(__dirname, 'shots', n);
require('fs').mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
module.exports = async ({ shot, js, wait }) => {
  const type = (text) => js(`(() => { const t = document.querySelector('.composer textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.click()`);
  const waitIdle = async (max = 120000) => { const t = Date.now(); await wait(500); while (Date.now() - t < max) { if (await js(`!document.querySelector('.stop')`)) return; await wait(300); } };
  // 모델이 올라올 때까지
  for (let i = 0; i < 100; i++) { if (await js(`!!document.querySelector('.dot.ok')`)) break; await wait(300); }
  await shot(out('1_start.png'));
  await type('고양이 그려줘');
  await click('.composer .primary');
  await wait(1500);
  await shot(out('2_busy.png'));
  await waitIdle();
  await shot(out('3_drawn.png'));
  await type('10초 뒤에 알려줘');
  await click('.composer .primary');
  await waitIdle();
  await shot(out('4_timer.png'));
  await js(`[...document.querySelectorAll('.menu button')][0].click()`);
  await wait(800);
  await shot(out('5_model.png'));
  await js(`[...document.querySelectorAll('.tabs button')][2].click()`);
  await wait(500);
  await shot(out('6_api.png'));
  await js(`[...document.querySelectorAll('.tabs button')][4].click()`);
  await wait(500);
  await shot(out('7_general.png'));
  console.log('TEXT', JSON.stringify(await js(`[...document.querySelectorAll('.msg, .card')].map(e => e.className + ': ' + e.innerText.slice(0, 120))`)));
};
