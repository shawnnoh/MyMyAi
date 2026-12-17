import { resolveTarget } from './geo';
import { L } from '../i18n';
import { register } from '../registry/registry';
import { parseDirection } from './alerts';
import { bearingDeg, currentFix, distanceM, distanceText, ensureLocationPermission, lastKnownFixQuiet, toMagnetic } from '../sensors/location';
import { headingName, sampleOrientation } from '../sensors/orientation';

const NO_ARGS = { type: 'object', properties: {}, required: [] };

const turnTo = (heading: number, target: number) => ((target - heading + 540) % 360) - 180;

register<{ target?: string }>({
  name: 'compass_open',
  description:
    '나침반 화면을 띄워 방향을 계속 보여준다. 방향을 "찾거나 맞춰야" 할 때 이걸 쓴다(폰을 돌려 보면서 맞춰야 하니까). ' +
    'target을 주면 그 방향 표시와 "왼쪽으로 30° 돌리세요" 안내가 뜨고, 맞으면 진동한다. ' +
    'target에 place_save로 저장한 장소 이름을 주면 GPS로 그 장소 쪽을 가리킨다. ' +
    '예: "북쪽이 어디야?"→target 북, "남쪽 찾아줘"→target 남, "주차한 데 어느 쪽이야?"→target 주차, "나침반 켜줘"→target 없음',
  parameters: {
    type: 'object',
    properties: {
      target: { type: 'string', description: '찾을 방향. 북/북동/동/남동/남/남서/서/북서, 0~359 각도, 또는 저장한 장소 이름. 그냥 나침반이면 비움' },
    },
    required: [],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer', 'magnetometer'],
  run: async ({ target }, ctx) => {
    let t = target ? parseDirection(target) : null;
    let placeInfo: Record<string, unknown> | undefined;
    let label: string | undefined;
    let trueNote: string | undefined;
    if (t !== null) {
      // "북쪽"은 보통 진북을 뜻한다. 위치 권한이 이미 있으면 묻지 않고 마지막 위치의 편각으로 자북 각도로 바꾼다
      label = L(`${headingName(t).ko}쪽`, headingName(t).en);
      const at = await lastKnownFixQuiet();
      if (at) {
        t = toMagnetic(t, at);
        trueNote = '진북 기준(그 자리의 편각 보정함)';
      } else trueNote = '자북 기준(위치 권한이 없어 편각 보정 못 함. 지역에 따라 10° 이상 차이 날 수 있음)';
    }
    if (target && t === null) {
      // 방위가 아니면 저장한 장소인지 본다
      // 저장한 장소 → 앱 안 지명표의 도시 순으로 찾는다
      const p = await resolveTarget(target);
      if (!p) return { ok: false, error: L(`"${target}"이(가) 어느 방향인지 모르겠어요. 북/남/동/서, 각도, 저장한 장소, 또는 도시 이름으로 알려 주세요.`, `I don't know which direction "${target}" is. Give me north/south/east/west, an angle, a saved place, or a city name.`) };
      if (!(await ensureLocationPermission())) return { ok: false, error: L('장소 방향을 찾으려면 위치 권한이 필요해요.', 'Location permission is needed to find the direction of a place.') };
      const f = await currentFix();
      t = toMagnetic(bearingDeg(f, p), f); // 나침반은 자북 기준. 그 자리의 편각으로 보정
      label = L(`${p.name} 쪽`, `toward ${p.name}`);
      const d = distanceM(f, p);
      placeInfo = { place: p.name, distance: distanceText(d), note: d < 30 ? 'GPS 오차 범위 안이라 거의 다 옴. 방향이 부정확할 수 있음' : '이동하면 방향이 바뀌니 다시 물어보면 새로 잼' };
    }
    ctx.openLiveView('compass', { target: t ?? undefined, targetLabel: label });
    return {
      ok: true,
      reply: t === null
        ? L('나침반 켰어.', 'Compass is on.')
        : placeInfo?.place
          ? L(`${placeInfo!.place} 쪽(${placeInfo!.distance})을 가리키는 나침반을 켰어. 화면 안내대로 돌려봐.`, `Compass is pointing toward ${placeInfo!.place} (${placeInfo!.distance}). Turn as the screen shows.`)
          : L(`${label}을 가리키는 나침반을 켰어. 맞으면 진동해.`, `Compass is pointing ${label}. It vibrates when you're aligned.`),
      data: {
        opened: 'compass',
        ...placeInfo,
        target: label,
        basis: trueNote,
        note: t === null ? '사용자가 종료할 때까지 화면에 표시됨' : '화면에 목표 방향과 돌릴 방향 안내가 표시됨. 맞으면 진동',
      },
    };
  },
});

register({
  name: 'compass_read',
  description:
    '지금 폰 윗부분이 가리키는 방위 "값만" 한 번 잰다. 숫자나 방위 이름이 필요할 때 쓴다. 방향을 찾아야 하면 compass_open을 써. ' +
    '예: "지금 몇 도야?", "이 창문 어느 방향이야?"(창 쪽으로 폰을 대고), "우리 집 남향이야?"',
  parameters: NO_ARGS,
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer', 'magnetometer'],
  run: async () => {
    const s = await sampleOrientation(1000);
    if (!s || s.heading === null) return { ok: false, error: L('방위를 측정하지 못했어요. 지자기 센서가 없는 기기일 수 있어요.', "Couldn't measure the heading. This device may not have a magnetometer.") };
    const deg = Math.round(s.heading);
    const name = headingName(s.heading);
    // 값만 재도 쓸모 있게: 북쪽(그리고 다른 기본 방위)으로 얼마나 돌려야 하는지 함께 준다
    const turnNorth = Math.round(turnTo(s.heading, 0));
    const northHint = Math.abs(turnNorth) <= 8 ? L('폰 위쪽이 거의 북쪽', 'The top of the phone is pointing almost north') : L(`북쪽은 폰 기준 ${turnNorth > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.abs(turnNorth)}°`, `North is ${Math.abs(turnNorth)}° to the ${turnNorth > 0 ? 'right' : 'left'} of the phone`);
    const reliable = s.fieldStrength > 20 && s.fieldStrength < 70;
    return {
      ok: true,
      data: {
        headingDeg: deg,
        direction: name.ko,
        northIs: northHint,
        reference: '자북',
        fieldStrengthMicroTesla: Math.round(s.fieldStrength),
        reliable,
        hint: reliable ? undefined : '주변 금속이나 자석의 영향이 있을 수 있음. 폰을 8자로 돌려 보정 권장',
      },
      card: {
        title: L('🧭 방위 측정', '🧭 Heading'),
        lines: [L(`${name.ko} ${deg}° (${name.en})`, `${name.en} ${deg}°`), northHint, L(`자기장 ${Math.round(s.fieldStrength)}µT`, `Magnetic field ${Math.round(s.fieldStrength)}µT`)],
        note: reliable ? L('자북 기준', 'Relative to magnetic north') : L('주변 자기장 영향으로 부정확할 수 있어요', 'May be inaccurate due to nearby magnetic interference'),
      },
    };
  },
});

register({
  name: 'level_open',
  description: '수평계 화면을 띄워 기울기를 계속 보여준다. 예: "수평계 켜줘"',
  parameters: NO_ARGS,
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer'],
  run: async (_args, ctx) => {
    ctx.openLiveView('level');
    return { ok: true, reply: L('수평계 켰어.', 'Level is on.'), data: { opened: 'level', note: '사용자가 종료할 때까지 화면에 표시됨' } };
  },
});

register({
  name: 'level_read',
  description:
    '폰을 올려둔 면의 기울기를 한 번 측정한다. 예: "이 선반 수평 맞아?", "이 경사 몇 도야?"',
  parameters: NO_ARGS,
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer'],
  run: async () => {
    const s = await sampleOrientation(1500);
    if (!s) return { ok: false, error: L('기울기를 측정하지 못했어요.', "Couldn't measure the tilt.") };
    const roll = Math.round(s.roll * 10) / 10;
    const pitch = Math.round(s.pitch * 10) / 10;
    const total = Math.round(Math.hypot(s.roll, s.pitch) * 10) / 10;
    const isLevel = total < 0.5;
    return {
      ok: true,
      data: {
        leftRightDeg: roll,
        frontBackDeg: pitch,
        totalTiltDeg: total,
        isLevel,
        lowerSide: isLevel ? '없음' : describeLowSide(s.roll, s.pitch),
      },
      card: {
        title: L('📐 기울기 측정', '📐 Tilt'),
        lines: [L(`좌우 ${roll}° · 앞뒤 ${pitch}°`, `Left-right ${roll}° · Front-back ${pitch}°`), isLevel ? L('수평이에요', "It's level") : L(`${describeLowSide(s.roll, s.pitch)} 쪽이 낮아요`, `The ${describeLowSide(s.roll, s.pitch, true)} side is lower`)],
        note: L('폰을 면 위에 화면이 위로 가게 눕혀서 측정', 'Measured with the phone lying screen-up on the surface'),
      },
    };
  },
});

// 확인 필요: 부호와 좌우·앞뒤 대응은 실기기에서 한 번 맞춰볼 것.
function describeLowSide(roll: number, pitch: number, en = false) {
  if (Math.abs(roll) >= Math.abs(pitch)) return roll > 0 ? (en ? 'left' : '왼쪽') : en ? 'right' : '오른쪽';
  return pitch > 0 ? (en ? 'bottom (charging port)' : '아래(충전구)') : en ? 'top (camera)' : '위(카메라)';
}
