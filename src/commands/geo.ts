import { L, isEn } from '../i18n';
import { register } from '../registry/registry';
import { bearingDeg, currentFix, distanceM, distanceText, ensureLocationPermission, findPlace } from '../sensors/location';
import { headingName } from '../sensors/orientation';
import { findPlacesByName, GEO_CREDIT } from '../geo/places';

// 도시·지명까지 거리와 방향. 저장한 장소를 먼저 보고, 없으면 앱 안 지명표(GeoNames)에서 이름으로 찾는다.
// 지금 좌표와 그 도시의 좌표로 직선(대권) 거리를 계산한다. 도로 거리·길찾기는 아니다. 밖으로 나가는 것 없음.

export interface Target {
  name: string; // 화면에 보일 이름
  lat: number;
  lon: number;
  kind: 'saved' | 'city';
  others?: string[]; // 같은 이름의 다른 곳
}

// 저장한 장소 → 도시 순으로 찾는다
export async function resolveTarget(name: string): Promise<Target | null> {
  const saved = await findPlace(name);
  if (saved) return { name: saved.name, lat: saved.lat, lon: saved.lon, kind: 'saved' };
  const found = await findPlacesByName(name, 3);
  if (!found.length) return null;
  const [first, ...rest] = found;
  return { name: first.label, lat: first.lat, lon: first.lon, kind: 'city', others: rest.map((r) => r.label) };
}

register<{ to: string }>({
  name: 'distance_to',
  description:
    '지금 위치에서 도시·지명(또는 저장한 장소)까지 직선 거리와 방향을 계산한다. 앱 안 지명표에서 그 도시 좌표를 찾아 GPS 좌표와 비교한다. ' +
    '도로 거리나 걸리는 시간은 모른다. 예: "여기서 서울까지 거리?"→to 서울, "뉴욕까지 몇 마일이야?"→to New York, "LA가 어느 쪽이야?"→to Los Angeles, "포틀랜드 메인주까지"→to "Portland, ME"',
  parameters: {
    type: 'object',
    properties: { to: { type: 'string', description: '도시 이름은 영어로 바꿔서 넣어(서울→Seoul, 뉴욕→New York). 저장한 장소는 저장한 이름 그대로. 미국 주를 구분하려면 "Portland, ME"' } },
    required: ['to'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['gnss'],
  run: async ({ to }) => {
    const t = await resolveTarget(to);
    if (!t) {
      return {
        ok: false,
        error: L(
          `"${to}"을(를) 지명표에서 못 찾았어요. 도시 이름을 영어로 말하거나(예: Seattle) 큰 도시 이름으로 다시 말해 주세요.`,
          `Couldn't find "${to}" in the place list. Try the English city name (e.g. Seattle) or a bigger nearby city.`,
        ),
      };
    }
    if (!(await ensureLocationPermission())) {
      return { ok: false, error: L('거리를 재려면 위치 권한이 필요해요. 설정 > 센서·권한에서 허용해 주세요.', 'Location permission is needed to measure distance. Allow it in Settings > Sensors & permissions.') };
    }
    const f = await currentFix();
    const d = distanceM(f, t);
    const b = bearingDeg(f, t);
    const dir = isEn() ? headingName(b).en : headingName(b).ko;
    const lines = [
      L(`${t.name}까지 직선 ${distanceText(d)}`, `${distanceText(d)} in a straight line to ${t.name}`),
      L(`방향: ${dir}쪽 (${Math.round(b)}°)`, `Direction: ${dir} (${Math.round(b)}°)`),
    ];
    if (t.others?.length) lines.push(L(`같은 이름: ${t.others.join(' / ')}`, `Same name: ${t.others.join(' / ')}`));
    return {
      ok: true,
      reply: L(`${t.name}까지 직선으로 ${distanceText(d)}, ${dir}쪽이야.`, `${t.name} is ${distanceText(d)} away in a straight line, to the ${dir}.`),
      data: {
        to: t.name,
        distanceM: Math.round(d),
        distanceText: distanceText(d),
        bearingDeg: Math.round(b),
        direction: headingName(b).ko,
        sameNameElsewhere: t.others?.length ? t.others : undefined,
        note: '직선(대권) 거리. 도로 거리·소요 시간 아님. 같은 이름이 여럿이면 인구가 가장 많은 곳 기준. 그쪽을 가리키게 하려면 compass_open(target=이 이름)',
      },
      card: {
        title: `📏 ${t.name}`,
        lines,
        note: t.kind === 'city' ? L(`도로 거리 아님 · ${GEO_CREDIT}`, `Not road distance · ${GEO_CREDIT}`) : L('도로 거리 아님', 'Not road distance'),
      },
    };
  },
});
