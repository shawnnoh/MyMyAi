import { L } from '../i18n';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { Camera } from 'expo-camera';
import * as Calendar from 'expo-calendar/legacy';
import * as Location from 'expo-location';
import { Pedometer } from 'expo-sensors';
import { Linking, PermissionsAndroid, Platform, type Permission } from 'react-native';

// OS 권한 확인과 요청. 명령과 설정 화면이 같은 함수를 쓴다.

export type PermStatus = 'granted' | 'denied' | 'blocked' | 'not_needed';

// 블루투스 스캔에 필요한 권한. Android 12(API 31)부터는 "근처 기기", 그 전에는 위치 권한이다.
function bluetoothPermissions(): Permission[] {
  if (Platform.OS !== 'android') return [];
  return Number(Platform.Version) >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
}

export async function checkBluetoothPermission(): Promise<PermStatus> {
  const wanted = bluetoothPermissions();
  if (!wanted.length) return 'not_needed';
  for (const p of wanted) {
    if (!(await PermissionsAndroid.check(p))) return 'denied';
  }
  return 'granted';
}

export async function requestBluetoothPermission(): Promise<PermStatus> {
  const wanted = bluetoothPermissions();
  if (!wanted.length) return 'not_needed';
  const res = await PermissionsAndroid.requestMultiple(wanted);
  const values = wanted.map((p) => res[p]);
  if (values.every((v) => v === PermissionsAndroid.RESULTS.GRANTED)) return 'granted';
  // "다시 묻지 않음"이면 앱에서 다시 물을 수 없다. 시스템 설정에서 바꿔야 한다.
  if (values.some((v) => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) return 'blocked';
  return 'denied';
}

// expo 권한 응답을 공통 상태로 바꾼다
function fromExpo(r: { granted: boolean; canAskAgain: boolean }): PermStatus {
  if (r.granted) return 'granted';
  return r.canAskAgain ? 'denied' : 'blocked';
}

// 캘린더 읽기
export async function checkCalendarPermission(): Promise<PermStatus> {
  return fromExpo(await Calendar.getCalendarPermissionsAsync());
}
export async function requestCalendarPermission(): Promise<PermStatus> {
  return fromExpo(await Calendar.requestCalendarPermissionsAsync());
}

// 걸음 수(신체 활동 인식). Android 10 이상에서 필요
export async function checkActivityPermission(): Promise<PermStatus> {
  if (Platform.OS === 'android' && Number(Platform.Version) < 29) return 'not_needed';
  return fromExpo(await Pedometer.getPermissionsAsync());
}
export async function requestActivityPermission(): Promise<PermStatus> {
  if (Platform.OS === 'android' && Number(Platform.Version) < 29) return 'not_needed';
  return fromExpo(await Pedometer.requestPermissionsAsync());
}

// 위치(앱을 쓰는 동안만), 마이크, 카메라
const checkLocation = async () => fromExpo(await Location.getForegroundPermissionsAsync());
const requestLocation = async () => fromExpo(await Location.requestForegroundPermissionsAsync());
const checkMic = async () => fromExpo(await getRecordingPermissionsAsync());
const requestMic = async () => fromExpo(await requestRecordingPermissionsAsync());
const checkCamera = async () => fromExpo(await Camera.getCameraPermissionsAsync());
const requestCamera = async () => fromExpo(await Camera.requestCameraPermissionsAsync());

export type PermissionKind = 'bluetooth' | 'calendar' | 'activity' | 'location' | 'microphone' | 'camera';

export const PERMISSIONS: Record<PermissionKind, { label: string; check: () => Promise<PermStatus>; request: () => Promise<PermStatus> }> = {
  bluetooth: { get label() { return L('근처 기기', 'Nearby devices'); }, check: checkBluetoothPermission, request: requestBluetoothPermission },
  calendar: { get label() { return L('캘린더', 'Calendar'); }, check: checkCalendarPermission, request: requestCalendarPermission },
  activity: { get label() { return L('신체 활동', 'Physical activity'); }, check: checkActivityPermission, request: requestActivityPermission },
  location: { get label() { return L('위치', 'Location'); }, check: checkLocation, request: requestLocation },
  microphone: { get label() { return L('마이크', 'Microphone'); }, check: checkMic, request: requestMic },
  camera: { get label() { return L('카메라', 'Camera'); }, check: checkCamera, request: requestCamera },
};

export function openAppSettings() {
  void Linking.openSettings();
}
