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
    'Opens the compass screen and keeps showing the direction. Use it when the user needs to find or face a direction (they turn the phone while watching). ' +
    'With target, it marks that direction, shows guidance like "turn left 30°", and vibrates when aligned. ' +
    'A place name saved with place_save as target points toward that place using GPS. ' +
    'Examples: "where is north?" -> target N, "find south" -> target S, "주차한 데 어느 쪽이야?" -> target 주차, "open the compass" -> no target',
  parameters: {
    type: 'object',
    properties: {
      target: { type: 'string', description: 'Direction to find: N/NE/E/SE/S/SW/W/NW, 0-359 degrees, or a saved place name. Empty for a plain compass' },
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
      // 저장한 장소 → (승인 받고) OpenStreetMap 순으로 찾는다
      const p = await resolveTarget(target, ctx.confirm);
      if ('error' in p) return { ok: false, error: p.error };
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
        note: t === null ? 'Shown on screen until the user closes it' : '화면에 목표 방향과 돌릴 방향 안내가 표시됨. 맞으면 진동',
      },
    };
  },
});

register({
  name: 'compass_read',
  description:
    'Measures once only the bearing the top of the phone points to. Use it when a number or direction name is needed. To find a direction, use compass_open. ' +
    'Examples: "what heading am I at?", "which way does this window face?" (phone held toward the window), "does my home face south?"',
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
        hint: reliable ? undefined : 'Nearby metal or magnets may affect it. Recommend calibrating by moving the phone in a figure 8',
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
  description: 'Opens the level screen and keeps showing the tilt. Example: "open the level"',
  parameters: NO_ARGS,
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer'],
  run: async (_args, ctx) => {
    ctx.openLiveView('level');
    return { ok: true, reply: L('수평계 켰어.', 'Level is on.'), data: { opened: 'level', note: 'Shown on screen until the user closes it' } };
  },
});

register({
  name: 'level_read',
  description:
    'Measures once the tilt of the surface the phone is on. Examples: "is this shelf level?", "how steep is this slope?"',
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
