import { register } from '../registry/registry';
import { headingName, sampleOrientation } from '../sensors/orientation';

const NO_ARGS = { type: 'object', properties: {}, required: [] };

register({
  name: 'compass_open',
  description:
    '나침반 화면을 띄워 폰이 가리키는 방향을 계속 보여준다. 예: "나침반 켜줘", "나침반 보여줘"',
  parameters: NO_ARGS,
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer', 'magnetometer'],
  run: async (_args, ctx) => {
    ctx.openLiveView('compass');
    return { ok: true, data: { opened: 'compass', note: '사용자가 종료할 때까지 화면에 표시됨' } };
  },
});

register({
  name: 'compass_read',
  description:
    '지금 폰 윗부분이 가리키는 방위를 한 번 측정한다. 예: "지금 어느 방향이야?", "북쪽이 어디야?"',
  parameters: NO_ARGS,
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['accelerometer', 'magnetometer'],
  run: async () => {
    const s = await sampleOrientation(1000);
    if (!s || s.heading === null) return { ok: false, error: '방위를 측정하지 못했어요. 지자기 센서가 없는 기기일 수 있어요.' };
    const deg = Math.round(s.heading);
    const name = headingName(s.heading);
    const reliable = s.fieldStrength > 20 && s.fieldStrength < 70;
    return {
      ok: true,
      data: {
        headingDeg: deg,
        direction: name.ko,
        reference: '자북',
        fieldStrengthMicroTesla: Math.round(s.fieldStrength),
        reliable,
        hint: reliable ? undefined : '주변 금속이나 자석의 영향이 있을 수 있음. 폰을 8자로 돌려 보정 권장',
      },
      card: {
        title: '🧭 방위 측정',
        lines: [`${name.ko} ${deg}° (${name.en})`, `자기장 ${Math.round(s.fieldStrength)}µT`],
        note: reliable ? '자북 기준' : '주변 자기장 영향으로 부정확할 수 있어요',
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
    return { ok: true, data: { opened: 'level', note: '사용자가 종료할 때까지 화면에 표시됨' } };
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
    if (!s) return { ok: false, error: '기울기를 측정하지 못했어요.' };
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
        title: '📐 기울기 측정',
        lines: [`좌우 ${roll}° · 앞뒤 ${pitch}°`, isLevel ? '수평이에요' : `${describeLowSide(s.roll, s.pitch)} 쪽이 낮아요`],
        note: '폰을 면 위에 화면이 위로 가게 눕혀서 측정',
      },
    };
  },
});

// 확인 필요: 부호와 좌우·앞뒤 대응은 실기기에서 한 번 맞춰볼 것.
function describeLowSide(roll: number, pitch: number) {
  if (Math.abs(roll) >= Math.abs(pitch)) return roll > 0 ? '왼쪽' : '오른쪽';
  return pitch > 0 ? '아래(충전구)' : '위(카메라)';
}
