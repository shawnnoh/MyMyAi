// PC에 없는 폰 하드웨어 모듈 자리. 무엇을 읽거나 불러도 자기 자신을 돌려주고 아무 일도 하지 않는다.
const fn = function () { return stub; };
const stub = new Proxy(fn, {
  get(_t, k) {
    if (k === 'then') return undefined;
    if (k === '__esModule') return false;
    if (k === Symbol.toPrimitive) return () => '';
    if (k === 'toString' || k === 'valueOf') return () => '';
    if (k === Symbol.iterator) return function* () {};
    if (k === 'length') return 0;
    return stub;
  },
  apply() { return stub; },
  construct() { return stub; },
});
module.exports = stub;
