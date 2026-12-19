import { L, isEn } from '../i18n';
import { register } from '../registry/registry';
import {
  bearingDeg,
  currentFix,
  distanceM,
  distanceText,
  ensureLocationPermission,
  findPlace,
  listPlaces,
  savePlace,
} from '../sensors/location';
import { headingName } from '../sensors/orientation';
import { lengthText, speedText } from '../settings/units';
import { isToolEnabled } from '../registry/toolConfig';

// 위치: 좌표·정확도·고도·속도, 저장한 장소까지의 거리·방향. 좌표는 밖으로 안 나간다.
// 도시·주소는 주소 찾기 API 도구(api_location_search, 승인 필요)가 맡는다. 앱 안 지명표는 2026-12-18 뺐다. Geocoder는 쓰지 않는다.

const noPerm = () => L('위치 권한이 필요해요. 설정 > 센서·권한에서 허용해 주세요.', 'Location permission is needed. Allow it in Settings > Sensors & permissions.');

register<{ place?: string }>({
  name: 'location_read',
  description:
    'Reads the current GPS location on the phone: coordinates, accuracy, altitude and speed. With place, also gives distance and direction to that saved place. It does not know the city, neighborhood or address (api_location_search does, if turned on). ' +
    'Examples: "my coordinates", "where am I?" (when api_location_search is off), "how fast am I going?", "주차한 데까지 얼마나 남았어?" -> place 주차, "list my saved places" -> no place',
  parameters: {
    type: 'object',
    properties: { place: { type: 'string', description: 'A place name saved with place_save (optional)' } },
    required: [],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['gnss'],
  run: async ({ place }) => {
    if (!(await ensureLocationPermission())) return { ok: false, error: noPerm() };
    const f = await currentFix();
    const acc = f.accuracyM !== null ? Math.round(f.accuracyM) : null;
    const lines = [`${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}${acc !== null ? ` (±${lengthText(acc)})` : ''}`];
    if (f.altitudeM !== null) lines.push(L(`해발 약 ${lengthText(f.altitudeM)}`, `Elevation about ${lengthText(f.altitudeM)}`));
    if (f.speedKmh !== null && f.speedKmh > 1) lines.push(`${L('속도', 'Speed')} ${speedText(f.speedKmh)}`);
    const data: Record<string, unknown> = {
      lat: Number(f.lat.toFixed(6)),
      lon: Number(f.lon.toFixed(6)),
      accuracyM: acc,
      altitudeM: f.altitudeM !== null ? Math.round(f.altitudeM) : null,
      speedKmh: f.speedKmh !== null ? Math.round(f.speedKmh) : null,
      // 사용자 단위로 바꾼 글(답할 때는 이걸 그대로 써)
      display: lines.join(' / '),
    };
    // 도시·주소는 이 도구가 모른다. 주소 찾기 API 도구가 켜져 있으면 그걸 쓰라고 알려 준다
    data.cityNote = isToolEnabled('api_location_search')
      ? 'City, neighborhood and address are not in this result. If the user wants them, call api_location_search without query'
      : 'City, neighborhood and address are unknown (the user can turn on address lookup in Menu > API tools). Do not make them up';
    if (place) {
      const p = await findPlace(place);
      if (!p) {
        const names = (await listPlaces()).map((x) => x.name);
        return { ok: false, error: L(`"${place}"(으)로 저장한 장소가 없어요.${names.length ? ` 저장한 곳: ${names.join(', ')}` : ' 먼저 "여기 저장해줘"라고 해 주세요.'}`, `No place saved as "${place}".${names.length ? ` Saved places: ${names.join(', ')}` : ' Say "save this place" first.'}`) };
      }
      const d = distanceM(f, p);
      const b = bearingDeg(f, p);
      const hn = headingName(b);
      const dir = hn.ko;
      const floors = p.altitudeM !== null && f.altitudeM !== null ? Math.round((p.altitudeM - f.altitudeM) / 3) : null;
      lines.push(L(`${p.name}까지 ${distanceText(d)}, ${dir}쪽`, `${distanceText(d)} to ${p.name}, ${hn.en}`));
      Object.assign(data, { place: p.name, distanceM: Math.round(d), distanceText: distanceText(d), bearingDeg: Math.round(b), direction: dir, savedAt: new Date(p.savedAt).toLocaleString() });
      if (floors !== null && Math.abs(floors) >= 1 && d < 100) data.floorHint = `GPS 고도로는 약 ${Math.abs(floors)}층 ${floors > 0 ? '위' : '아래'}(실내에선 부정확)`;
      if (d < 30) data.note = 'GPS 오차 범위 안이라 거의 다 왔음. 실내·지하는 GPS가 부정확함';
      else data.tip = 'compass_open에 target으로 이 장소 이름을 주면 그쪽을 가리키는 나침반을 띄울 수 있음';
    } else {
      const names = (await listPlaces()).map((x) => x.name);
      if (names.length) data.savedPlaces = names;
    }
    // 카드가 곧 답이라 모델을 다시 돌리지 않고 이 한 줄로 답한다(실기기에서 "여기가 어디야"에 같은 도구를 계속 다시 불렀다, 2026-12-17)
    let reply: string;
    if (place && typeof data.distanceText === 'string') {
      reply = L(`${data.place}까지 ${data.distanceText}, ${data.direction}쪽이야.`, `${data.distanceText} to ${data.place}, heading ${data.direction}.`);
    } else {
      reply = L(`지금 좌표는 ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}야.`, `Your coordinates are ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}.`);
      if (!isToolEnabled('api_location_search')) reply += L(' 도시·주소는 메뉴 > API 도구에서 주소 찾기를 켜면 알려줄 수 있어.', ' Turn on address lookup in Menu > API tools to get the city and address.');
    }
    if (f.speedKmh !== null && f.speedKmh > 1) reply += L(` 지금 ${speedText(f.speedKmh)}로 움직이는 중이야.`, ` Moving at ${speedText(f.speedKmh)}.`);
    return {
      ok: true,
      data,
      reply,
      card: { title: L('📍 현재 위치', '📍 Current location'), lines, note: `${acc !== null && acc > 50 ? L('실내라 GPS가 부정확할 수 있어요', 'GPS may be inaccurate indoors') : L('좌표는 밖으로 보내지 않아요', 'Coordinates never leave your phone')}` },
    };
  },
});

register<{ name: string }>({
  name: 'place_save',
  description:
    'Saves the current location on the phone under a name, for later distance or direction questions and arrival alerts. Examples: "여기 주차했어" -> name 주차, "여기 집으로 저장해" -> name 집, "save this as work" -> name work. Use the user\'s own word, in their language, as the name',
  parameters: {
    type: 'object',
    properties: { name: { type: 'string', description: 'Short place name in the user\'s words (주차, 집, 회사)' } },
    required: ['name'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['gnss'],
  run: async ({ name }) => {
    const n = (name ?? '').trim().slice(0, 20);
    if (!n) return { ok: false, error: L('장소 이름을 알려주세요.', 'Please tell me a name for the place.') };
    if (!(await ensureLocationPermission())) return { ok: false, error: noPerm() };
    const f = await currentFix();
    const p = await savePlace(n, f);
    const acc = p.accuracyM !== null ? Math.round(p.accuracyM) : null;
    return {
      ok: true,
      reply: L(`지금 위치를 ‘${p.name}’(으)로 저장했어.`, `Saved this spot as ‘${p.name}’.`),
      data: { saved: p.name, accuracyM: acc, footnote: L(`📍 지금 위치를 ‘${p.name}’(으)로 저장했어요`, `📍 Saved this location as ‘${p.name}’`) },
      card: {
        title: L(`📍 ‘${p.name}’ 저장`, `📍 ‘${p.name}’ saved`),
        lines: [`${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}${acc !== null ? ` (±${lengthText(acc)})` : ''}`],
        note: acc !== null && acc > 50 ? L('실내·지하라 위치가 부정확할 수 있어요', 'Indoors or underground, the location may be inaccurate') : L('폰 안에만 저장해요', 'Stored only on your phone'),
      },
    };
  },
});
