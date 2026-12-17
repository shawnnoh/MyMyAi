import { requireOptionalNativeModule } from 'expo-modules-core';

// Wi-Fi 세기(modules/wifi의 네이티브 모듈, Android). 기기 상태만 읽고 네트워크 요청은 하지 않는다.

export interface WifiLink {
  connected: boolean;
  enabled: boolean;
  ssid?: string | null;
  bssid?: string | null;
  rssi?: number;
  linkMbps?: number;
  txMbps?: number;
  rxMbps?: number;
  freqMHz?: number;
  standard?: number;
}

export interface WifiAp {
  ssid: string | null;
  bssid: string;
  rssi: number;
  freqMHz: number;
  ageSec: number;
  secure: boolean;
}

interface WifiNative {
  isAvailable(): boolean;
  isEnabled(): boolean;
  isLocationOn(): boolean;
  read(): WifiLink;
  scanResults(): WifiAp[];
  startScan(): boolean;
}

const native = requireOptionalNativeModule<WifiNative>('MyMyWifi');

const safe = <T>(f: () => T, fallback: T): T => {
  try {
    return f();
  } catch {
    return fallback;
  }
};

export const isWifiAvailable = () => !!native && safe(() => native.isAvailable(), false);
export const isWifiEnabled = () => !!native && safe(() => native.isEnabled(), false);
export const isLocationOn = () => !!native && safe(() => native.isLocationOn(), false);
export const readWifi = (): WifiLink => (native ? safe(() => native.read(), { connected: false, enabled: false }) : { connected: false, enabled: false });
export const wifiScanResults = (): WifiAp[] => (native ? safe(() => native.scanResults(), []) : []);
export const startWifiScan = (): boolean => !!native && safe(() => native.startScan(), false);

// 2.4/5/6GHz 채널 번호
export function wifiChannel(f: number): number | null {
  if (f >= 2412 && f <= 2472) return (f - 2407) / 5;
  if (f === 2484) return 14;
  if (f >= 5150 && f <= 5895) return (f - 5000) / 5;
  if (f >= 5955 && f <= 7115) return (f - 5950) / 5;
  return null;
}

export function wifiBand(f: number): string {
  if (f < 3000) return '2.4GHz';
  if (f < 5925) return '5GHz';
  return '6GHz';
}

// WifiInfo.getWifiStandard 값 → 이름
export function wifiStandardName(n?: number): string | null {
  switch (n) {
    case 1: return '802.11a/b/g';
    case 4: return 'Wi-Fi 4 (n)';
    case 5: return 'Wi-Fi 5 (ac)';
    case 6: return 'Wi-Fi 6 (ax)';
    case 7: return 'Wi-Fi 6 (ad)';
    case 8: return 'Wi-Fi 7 (be)';
    default: return null;
  }
}

// dBm → 0~100 (−100 이하 0, −50 이상 100)
export const rssiPercent = (dbm: number) => Math.max(0, Math.min(100, 2 * (dbm + 100)));

export type RssiLevel = 'excellent' | 'good' | 'fair' | 'weak' | 'poor';
export function rssiLevel(dbm: number): RssiLevel {
  if (dbm >= -55) return 'excellent';
  if (dbm >= -67) return 'good';
  if (dbm >= -72) return 'fair';
  if (dbm >= -80) return 'weak';
  return 'poor';
}
