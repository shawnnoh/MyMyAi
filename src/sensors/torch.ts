import { L } from '../i18n';
import { requireOptionalNativeModule } from 'expo-modules-core';

// 손전등(modules/torch의 네이티브 모듈, Android). 카메라 권한 없이 플래시만 켜고 끈다.
interface TorchNative {
  isAvailable(): boolean;
  isOn(): boolean;
  set(on: boolean): boolean;
}

const native = requireOptionalNativeModule<TorchNative>('MyMyTorch');

export function isTorchAvailable(): boolean {
  try {
    return !!native?.isAvailable();
  } catch {
    return false;
  }
}

export function isTorchOn(): boolean {
  try {
    return !!native?.isOn();
  } catch {
    return false;
  }
}

// 바뀐 상태를 돌려준다. 실패하면 오류 문구를 던진다
export function setTorch(on: boolean): boolean {
  if (!native || !isTorchAvailable()) throw new Error(L('이 기기에서는 손전등을 쓸 수 없어요.', "The flashlight isn't available on this device."));
  try {
    return native.set(on);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(/in use|사용 중|CAMERA_IN_USE|MAX_CAMERAS/i.test(msg) ? L('다른 앱이 카메라를 쓰고 있어서 손전등을 켤 수 없어요.', 'Another app is using the camera, so the flashlight cannot be turned on.') : msg);
  }
}
