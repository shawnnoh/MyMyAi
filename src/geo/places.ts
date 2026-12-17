import { L } from '../i18n';
import * as SQLite from 'expo-sqlite';
import { distanceM } from '../sensors/location';

// 가장 가까운 도시·카운티 찾기. 앱에 들어 있는 GeoNames 표(assets/geo/cities.db, CC BY 4.0)만 쓴다.
// 좌표는 기기 밖으로 나가지 않는다(Geocoder·지도 API 안 씀). 주소·동 단위는 모른다.
// 범위: 미국은 인구 1천 명 이상 모든 곳(약 1만7천 곳, 카운티·주 포함), 나머지 나라는 인구 1만5천 명 이상 도시.
// 표를 바꾸면 DB_NAME의 버전을 올린다(이전 파일 위에 덮어쓰지 않으므로).

const DB_NAME = 'geo-cities-v2.db'; // v2: 이름 검색표(alias, 한글 별칭 포함) 추가
// 문자열처럼 `${GEO_CREDIT}`로 쓰면 그때 언어로 바뀐다(import 시점에 굳지 않게 toString으로 만듦)
export const GEO_CREDIT = {
  toString: () => L('지명 데이터: GeoNames (geonames.org, CC BY 4.0)', 'Place data: GeoNames (geonames.org, CC BY 4.0)'),
};

let opening: Promise<SQLite.SQLiteDatabase | null> | null = null;
function geoDb() {
  if (!opening) {
    opening = (async () => {
      try {
        await SQLite.importDatabaseFromAssetAsync(DB_NAME, { assetId: require('../../assets/geo/cities.db') });
        return await SQLite.openDatabaseAsync(DB_NAME);
      } catch {
        opening = null; // 다음에 다시 시도
        return null;
      }
    })();
  }
  return opening;
}

interface Row {
  name: string;
  cc: string;
  admin1: string | null;
  admin2: string | null;
  lat: number;
  lon: number;
  pop: number;
  country: string | null;
}

export interface NearPlace {
  label: string; // "Cupertino, Santa Clara County, CA" / "Seongnam-si, Gyeonggi-do, South Korea"
  name: string;
  country: string;
  distanceM: number;
  population: number;
}

const SQL =
  'SELECT p.name, p.cc, p.admin1, p.admin2, p.lat, p.lon, p.pop, c.name AS country FROM place p LEFT JOIN country c ON c.cc = p.cc ' +
  'WHERE p.lat BETWEEN ? AND ? AND p.lon BETWEEN ? AND ? AND p.pop >= ?';

async function nearest(lat: number, lon: number, minPop: number, maxDeg: number): Promise<{ row: Row; d: number } | null> {
  const db = await geoDb();
  if (!db) return null;
  // 작은 상자부터 넓혀 가며 후보를 찾고, 그 안에서 실제 거리로 고른다
  for (const deg of [0.3, 1, 3, 10].filter((x) => x <= maxDeg)) {
    const dLon = Math.min(180, deg / Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
    const rows = await db.getAllAsync<Row>(SQL, [lat - deg, lat + deg, lon - dLon, lon + dLon, minPop]);
    if (!rows.length) continue;
    let best: { row: Row; d: number } | null = null;
    for (const r of rows) {
      const d = distanceM({ lat, lon }, r);
      if (!best || d < best.d) best = { row: r, d };
    }
    return best;
  }
  return null;
}

const toNear = ({ row, d }: { row: Row; d: number }): NearPlace => ({
  label:
    row.cc === 'US'
      ? [row.name, row.admin2, row.admin1].filter(Boolean).join(', ')
      : [row.name, row.admin1 !== row.name ? row.admin1 : null, row.country].filter(Boolean).join(', '),
  name: row.name,
  country: row.country ?? row.cc,
  distanceM: Math.round(d),
  population: row.pop,
});

// 가장 가까운 곳과, 그곳이 작은 마을이면 근처 큰 도시(인구 10만 이상)도 같이 준다
export async function nearestPlace(lat: number, lon: number): Promise<{ near: NearPlace; bigCity?: NearPlace } | null> {
  const n = await nearest(lat, lon, 0, 10);
  if (!n) return null;
  const near = toNear(n);
  if (n.row.pop >= 100000) return { near };
  const big = await nearest(lat, lon, 100000, 3);
  return big ? { near, bigCity: toNear(big) } : { near };
}

export function nearText(r: { near: NearPlace; bigCity?: NearPlace }, distText: (m: number) => string) {
  const a = L(`${r.near.label} 근처(${distText(r.near.distanceM)})`, `Near ${r.near.label} (${distText(r.near.distanceM)})`);
  return r.bigCity ? `${a} · ${L('큰 도시', 'Big city')}: ${r.bigCity.name}(${distText(r.bigCity.distanceM)})` : a;
}

// ── 이름으로 도시 찾기 ──
// alias 표: 영어 이름·ASCII 이름·한글 별칭을 소문자로, 공백·하이픈·점 없이 저장해 두었다.
// 같은 이름이 여러 곳이면 인구 순. 정확히 맞는 게 없으면 앞부분이 맞는 것(예: "newyork" → New York City).

export interface FoundPlace extends Omit<NearPlace, 'distanceM'> {
  lat: number;
  lon: number;
}

const normName = (x: string) =>
  x
    .toLowerCase()
    .replace(/[\s\-'.,]/g, '')
    .replace(/(특별시|광역시|특별자치시|특별자치도)$/, '');

const FIND_SQL =
  'SELECT p.name, p.cc, p.admin1, p.admin2, p.lat, p.lon, p.pop, c.name AS country FROM alias a JOIN place p ON p.id = a.id ' +
  'LEFT JOIN country c ON c.cc = p.cc WHERE ';

export async function findPlacesByName(name: string, limit = 3): Promise<FoundPlace[]> {
  const db = await geoDb();
  if (!db) return [];
  const raw = name.split(',')[0]; // "Portland, OR" 같은 꼴은 앞만 본다
  const q = normName(raw);
  if (q.length < 2) return [];
  let rows = await db.getAllAsync<Row>(FIND_SQL + 'a.name = ? GROUP BY p.id ORDER BY p.pop DESC LIMIT ?', [q, limit + 2]);
  if (!rows.length && q.length >= 3) {
    rows = await db.getAllAsync<Row>(FIND_SQL + 'a.name >= ? AND a.name < ? GROUP BY p.id ORDER BY p.pop DESC LIMIT ?', [q, q + '\uffff', limit + 2]);
  }
  // 주 약자를 같이 줬으면("Portland, ME") 그 주를 앞으로
  const hint = name.split(',')[1]?.trim().toUpperCase();
  if (hint) rows.sort((a, b) => Number(b.admin1?.toUpperCase() === hint) - Number(a.admin1?.toUpperCase() === hint));
  return rows.slice(0, limit).map((r) => {
    const n = toNear({ row: r, d: 0 });
    return { label: n.label, name: n.name, country: n.country, population: n.population, lat: r.lat, lon: r.lon };
  });
}
