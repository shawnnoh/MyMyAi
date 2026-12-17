import { getLocales } from 'expo-localization';
import { kvGet, kvSet } from '../store/db';

// 단위 설정(설정 > 단위). 앱 안 계산과 도구 인자는 항상 미터법(m, km/h, °C)이고, 보여줄 때만 바꾼다.
// 모델에게도 이 설정을 알려서 답할 때 같은 단위를 쓰게 한다.

export type LengthUnit = 'metric' | 'imperial';
export type TempUnit = 'C' | 'F';
// 사용자가 고른 값. 'system'이면 폰의 지역 설정(Android 지역 설정의 단위)을 따른다. 기본은 'system'
export interface UnitPrefs {
  length: 'system' | LengthUnit;
  temp: 'system' | TempUnit;
}
export interface Units {
  length: LengthUnit;
  temp: TempUnit;
}

const KEY = 'units.v1';
let prefs: UnitPrefs = { length: 'system', temp: 'system' };
let units: Units = resolve(prefs);
const listeners = new Set<(u: Units) => void>();

// 폰 설정: 미국식(us)과 영국식(uk)은 야드파운드법으로 본다
export function systemUnits(): Units {
  try {
    const l = getLocales()[0];
    return {
      length: l?.measurementSystem === 'us' || l?.measurementSystem === 'uk' ? 'imperial' : 'metric',
      temp: l?.temperatureUnit === 'fahrenheit' ? 'F' : 'C',
    };
  } catch {
    return { length: 'metric', temp: 'C' };
  }
}

function resolve(p: UnitPrefs): Units {
  const sys = systemUnits();
  return { length: p.length === 'system' ? sys.length : p.length, temp: p.temp === 'system' ? sys.temp : p.temp };
}

export async function loadUnits() {
  try {
    const raw = await kvGet(KEY);
    if (raw) prefs = { ...prefs, ...JSON.parse(raw) };
  } catch {
    // 기본값 유지
  }
  units = resolve(prefs);
}

export const getUnits = () => units;
export const getUnitPrefs = () => prefs;

// 폰 지역 설정을 바꾸고 돌아왔을 때 다시 계산한다
export function refreshUnits() {
  units = resolve(prefs);
  listeners.forEach((f) => f(units));
}

export async function setUnitPrefs(patch: Partial<UnitPrefs>) {
  prefs = { ...prefs, ...patch };
  await kvSet(KEY, JSON.stringify(prefs));
  refreshUnits();
}

export function onUnitsChange(f: (u: Units) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

const FT = 3.28084;
const MI = 1609.344;

// 거리(장소까지 등): 1000m / 0.6mi
export function distanceText(m: number) {
  if (units.length === 'imperial') {
    const ft = m * FT;
    if (ft < 1000) return `${Math.round(ft)}ft`;
    const mi = m / MI;
    return `${mi.toFixed(mi < 10 ? 1 : 0)}mi`;
  }
  return m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)}km`;
}

// 높이·정확도처럼 짧은 길이: 12m / 39ft
export function lengthText(m: number) {
  return units.length === 'imperial' ? `${Math.round(m * FT)}ft` : `${Math.round(m)}m`;
}
export const lengthValue = (m: number) => (units.length === 'imperial' ? m * FT : m);
export const lengthUnit = () => (units.length === 'imperial' ? 'ft' : 'm');

export function speedText(kmh: number) {
  return units.length === 'imperial' ? `${Math.round(kmh / 1.609344)}mph` : `${Math.round(kmh)}km/h`;
}
export const speedValue = (kmh: number) => (units.length === 'imperial' ? kmh / 1.609344 : kmh);
export const speedUnit = () => (units.length === 'imperial' ? 'mph' : 'km/h');

export function tempText(c: number) {
  return units.temp === 'F' ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

// 모델에게 주는 한 줄
export function unitsPrompt() {
  const len = units.length === 'imperial' ? '야드파운드법(마일 mi, 피트 ft, mph)' : '미터법(km, m, km/h)';
  const t = units.temp === 'F' ? '화씨(°F)' : '섭씨(°C)';
  return `- 단위: 사용자에게 말할 때 길이는 ${len}, 온도는 ${t}로 말해. 도구 인자는 항상 미터·km/h로 바꿔서 넣어(예: 500ft→152m, 30mph→48km/h)`;
}
