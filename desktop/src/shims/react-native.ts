// react-native 자리(화면 코드는 PC에서 따로 만든다. 여기는 공유 코드가 쓰는 것만)
// registry가 'android' | 'ios'만 알아서 PC는 android로 답한다. PC에서는 PC용 명령만 등록한다(src/main/commands.ts).
export const Platform = { OS: 'android' as const, Version: 0, select: <T,>(o: { android?: T; default?: T }) => o.android ?? o.default };
type VibrateHook = (() => void) | null;
let onVibrate: VibrateHook = null;
export const setVibrateHook = (f: VibrateHook) => { onVibrate = f; };
export const Vibration = { vibrate: () => onVibrate?.(), cancel: () => {} };
export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
export const Alert = { alert: () => {} };
export const Linking = { openURL: async () => {}, openSettings: async () => {} };
export const NativeModules = {};
export const PermissionsAndroid = {
  check: async () => false,
  request: async () => 'denied',
  requestMultiple: async () => ({}),
  PERMISSIONS: new Proxy({}, { get: (_t, k) => String(k) }) as Record<string, string>,
  RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' },
};
