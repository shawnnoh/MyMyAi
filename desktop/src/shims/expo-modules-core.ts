// 폰의 네이티브 모듈(손전등·근접·Wi-Fi 등)은 PC에 없다
export const requireOptionalNativeModule = () => null;
export const requireNativeModule = () => {
  throw new Error('native module not available on desktop');
};
export class EventEmitter {
  addListener() { return { remove() {} }; }
  removeAllListeners() {}
}
export const Platform = { OS: 'android' };
