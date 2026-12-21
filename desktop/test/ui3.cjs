module.exports = async ({ shot, js, wait }) => {
  const type = (text) => js(`(() => { const t = document.querySelector('.composer textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const waitFor = async (code, max = 120000) => { const t = Date.now(); while (Date.now() - t < max) { if (await js(code)) return true; await wait(300); } return false; };
  await waitFor(`!!document.querySelector('.dot.ok')`);
  await js(`[...document.querySelectorAll('.menu button')][2].click()`);
  await wait(600);
  console.log('SWITCHES', JSON.stringify(await js(`[...document.querySelectorAll('.modal .switch')].map(e => e.innerText + ':' + e.querySelector('input').checked)`)));
  await js(`document.querySelector('.modal-head .icon').click()`);
  await type('서울시청 주소 찾아줘');
  await js(`document.querySelector('.composer .primary').click()`);
  const r = await waitFor(`!!document.querySelector('.modal') || (!document.querySelector('.stop') && document.querySelectorAll('.msg').length >= 2)`, 90000);
  await wait(500);
  console.log('STATE', r, JSON.stringify(await js(`({ modal: document.querySelector('.modal')?.innerText.slice(0, 300), msgs: [...document.querySelectorAll('.msg, .steps')].map(e => e.className + ':' + e.innerText.slice(0, 200)) })`)));
};
