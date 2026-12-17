import * as Location from 'expo-location';
import { kvGet, kvSet } from '../store/db';
import { declinationAt } from '../geo/wmm';

// 위치(GPS). 좌표만 쓴다. 주소로 바꾸기(Geocoder)는 좌표가 OS를 통해 밖으로 나가서 쓰지 않는다.
// 저장한 장소("주차", "집")는 폰 안(kv)에만 둔다.

export interface Fix {
  lat: number;
  lon: number;
  accuracyM: number | null;
  altitudeM: number | null;
  speedKmh: number | null;
  at: number;
}

export async function ensureLocationPermission(): Promise<boolean> {
  const cur = await Location.getForegroundPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Location.requestForegroundPermissionsAsync()).granted;
}

const toFix = (p: Location.LocationObject): Fix => ({
  lat: p.coords.latitude,
  lon: p.coords.longitude,
  accuracyM: p.coords.accuracy ?? null,
  altitudeM: p.coords.altitude ?? null,
  speedKmh: p.coords.speed !== null && p.coords.speed !== undefined && p.coords.speed >= 0 ? p.coords.speed * 3.6 : null,
  at: p.timestamp,
});

export async function currentFix(): Promise<Fix> {
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return toFix(p);
}

export async function watchFix(cb: (f: Fix) => void): Promise<() => void> {
  const sub = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 2 },
    (p) => cb(toFix(p)),
  );
  return () => sub.remove();
}

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// a에서 b로 가는 방위(진북 기준, 도)
export function bearingDeg(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
// 나침반은 자북 기준이다. 편각(진북과 자북의 차이)은 장소마다 달라서(서울 약 -9°, 샌프란시스코 약 +13°,
// 뉴욕 약 -12°) 그 좌표의 편각을 WMM으로 계산해 뺀다. 예전에는 한국 값(-8.5°)으로 고정했었다.
export const toMagnetic = (trueDeg: number, at: { lat: number; lon: number }) =>
  (((trueDeg - declinationAt(at.lat, at.lon)) % 360) + 360) % 360;

// 권한이 이미 있을 때만, 묻지 않고 마지막으로 알려진 위치를 쓴다(진북 방향 보정용). 없으면 null
export async function lastKnownFixQuiet(): Promise<{ lat: number; lon: number } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const p = await Location.getLastKnownPositionAsync({ maxAge: 7 * 24 * 3600 * 1000 });
    return p ? { lat: p.coords.latitude, lon: p.coords.longitude } : null;
  } catch {
    return null;
  }
}

// 설정 > 단위에 따라 m/km 또는 ft/mi
export { distanceText } from '../settings/units';

// 저장한 장소
export interface Place {
  name: string;
  lat: number;
  lon: number;
  altitudeM: number | null;
  accuracyM: number | null;
  savedAt: number;
}
const KEY = 'places.v1';
const MAX_PLACES = 30;

export async function listPlaces(): Promise<Place[]> {
  try {
    return JSON.parse((await kvGet(KEY)) ?? '[]');
  } catch {
    return [];
  }
}
export async function savePlace(name: string, f: Fix): Promise<Place> {
  const list = (await listPlaces()).filter((p) => p.name !== name);
  const place: Place = { name, lat: f.lat, lon: f.lon, altitudeM: f.altitudeM, accuracyM: f.accuracyM, savedAt: Date.now() };
  list.unshift(place);
  await kvSet(KEY, JSON.stringify(list.slice(0, MAX_PLACES)));
  return place;
}
export async function deletePlace(name: string) {
  await kvSet(KEY, JSON.stringify((await listPlaces()).filter((p) => p.name !== name)));
}
// "주차", "주차 위치", "차" 처럼 조금 달라도 찾는다
export async function findPlace(name: string): Promise<Place | null> {
  const list = await listPlaces();
  const n = name.replace(/\s|위치|장소|한 ?곳|한 ?데|곳|데$/g, '');
  return (
    list.find((p) => p.name === name) ??
    list.find((p) => {
      const pn = p.name.replace(/\s|위치|장소|한 ?곳|한 ?데|곳|데$/g, '');
      return !!n && !!pn && (pn.includes(n) || n.includes(pn));
    }) ??
    null
  );
}
