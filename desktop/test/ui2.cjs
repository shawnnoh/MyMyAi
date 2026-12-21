// 화면 시험 2: 다시 켰을 때 대화 복원 → 새 채팅(저장 안 됨) → API 도구 켜기 → 승인 창 → 취소/보내기 → 송신 기록 → 종료
const path = require('path');
const out = (n) => path.join(__dirname, 'shots', n);
module.exports = async ({ shot, js, wait }) => {
  const type = (text) => js(`(() => { const t = document.querySelector('.composer textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.click()`);
  const idle = () => js(`!document.querySelector('.stop')`);
  const waitFor = async (code, max = 120000) => { const t = Date.now(); while (Date.now() - t < max) { if (await js(code)) return true; await wait(300); } return false; };
  const info = async (tag) => console.log(tag, JSON.stringify(await js(`({ title: document.querySelector('.head .title').innerText, chats: [...document.querySelectorAll('.chat-title')].map(e => e.innerText), msgs: document.querySelectorAll('.msg, .card').length, last: [...document.querySelectorAll('.msg')].pop()?.innerText.slice(0, 200) })`)));
  await waitFor(`!!document.querySelector('.dot.ok')`);
  await info('RESTORED');
  await click('.side .new');
  await wait(500);
  await info('NEW_DRAFT');
  // API 도구: 위치 검색 켜기
  await js(`[...document.querySelectorAll('.menu button')][2].click()`);
  await wait(600);
  if (!(await js(`document.querySelector('.modal .switch input').checked`))) await js(`document.querySelector('.modal .switch input').click()`);
  await wait(600);
  await click('.modal-head .icon');
  await type('해운대구청 좌표를 주소 찾기 도구로 찾아줘');
  await click('.composer .primary');
  const asked = await waitFor(`!!document.querySelector('.modal .kv')`, 90000);
  console.log('CONFIRM_SHOWN', asked);
  await shot(out('8_confirm.png'));
  // 취소
  await js(`document.querySelector('.modal-foot button').click()`);
  await wait(500); await waitFor(`!document.querySelector('.stop')`);
  await info('AFTER_CANCEL');
  if (process.env.SEND_REAL === '1') {
    await click('.side .new'); await wait(400);
    await type('해운대구청 좌표를 주소 찾기 도구로 찾아줘');
    await click('.composer .primary');
    console.log('CONFIRM2', await waitFor(`!!document.querySelector('.modal .kv')`, 90000));
    await js(`document.querySelector('.modal-foot .primary')?.click()`);
    await wait(500); await waitFor(`!document.querySelector('.stop')`);
    await info('AFTER_SEND');
    await shot(out('9_sent.png'));
    await js(`[...document.querySelectorAll('.menu button')][5].click()`);
    await wait(600);
    await shot(out('10_egress.png'));
    console.log('EGRESS', JSON.stringify(await js(`[...document.querySelectorAll('.modal .box')].map(e => e.innerText.replace(/\\n/g, ' | ').slice(0, 160))`)));
    await click('.modal-head .icon');
  }
  // 종료(방 삭제 → 새 채팅)
  await click('.head .end');
  await wait(400);
  await js(`document.querySelector('.modal-foot .danger')?.click()`);
  await wait(800);
  await info('AFTER_END');
};
