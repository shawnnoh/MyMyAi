import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LiveViewKind } from '../registry/types';
import { headingName, watchOrientation, type OrientationSample } from '../sensors/orientation';
import { C } from './theme';
import { L, isEn, useLang } from '../i18n';

// 라이브 패널: 센서를 보면서 쓰는 도구 화면.
// 열려 있는 동안만 센서를 구독하고, 종료하면 바로 끈다.

interface Props {
  kind: LiveViewKind;
  target?: number; // 나침반에서 찾을 방위(도, 자북 기준)
  targetLabel?: string;
  onClose: (summary: string) => void;
}

const titles = (): Record<LiveViewKind, string> => ({
  compass: L('🧭 나침반', '🧭 Compass'),
  level: L('📐 수평계', '📐 Level'),
});
const IDLE_LIMIT_MS = 5 * 60 * 1000; // 켜둔 채 잊어버려도 배터리를 쓰지 않게 자동 종료

// 나침반 부드럽게 만들기
// - 센서 값은 "목표 각도"만 바꾼다. 원판은 화면 프레임마다(requestAnimationFrame) 목표 쪽으로 조금씩 다가간다.
//   센서 이벤트는 Android에서 몰려오거나 띄엄띄엄 오기 때문에, 이벤트마다 애니메이션을 새로 시작하면
//   (이전 방식) 시작·중단이 반복되며 끊겨 보였다. 프레임 단위로 따라가면 이벤트 간격과 상관없이 매끄럽다.
// - 원판은 Animated.Value를 프레임마다 setValue해서 React 렌더링 없이 돌린다.
// - 글자(방위·자기장)는 초당 5번까지만 다시 그린다.
// - 회전 각도는 0°/360° 경계에서 한 바퀴 휙 돌지 않도록 누적 각도로 관리한다.
const COMPASS_INTERVAL_MS = 40;
const LEVEL_INTERVAL_MS = 100;
const TEXT_UPDATE_MS = 200;
const HEADING_SMOOTHING = 0.3; // 센서 떨림을 줄이는 저역 통과 필터 계수(샘플 단위)
const DIAL_FOLLOW_MS = 90; // 원판이 목표 각도를 따라가는 시간 상수. 작을수록 빠르게, 클수록 부드럽게

export function LivePanel({ kind, target, targetLabel, onClose }: Props) {
  useLang();
  const insets = useSafeAreaInsets(); // 하단 내비게이션 바에 가리지 않게
  const [sample, setSample] = useState<OrientationSample | null>(null);
  const [minimized, setMinimized] = useState(false);
  const startedAt = useRef(Date.now());
  const last = useRef<OrientationSample | null>(null);
  const smooth = useRef<{ sin: number; cos: number; roll: number; pitch: number } | null>(null);
  const wasLevel = useRef(false);
  const lastTextUpdate = useRef(0);
  // 원판 회전값(도). 누적 각도라 360을 넘거나 음수가 될 수 있다.
  const dialRotation = useRef(new Animated.Value(0)).current;
  // 렌더할 때마다 interpolate를 새로 만들면 애니메이션 노드가 다시 연결되며 멈칫한다. 한 번만 만든다.
  const dialRotate = useRef(
    dialRotation.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }),
  ).current;
  const dialTarget = useRef<number | null>(null); // 센서가 정한 목표 각도(누적)
  const dialShown = useRef<number | null>(null); // 지금 화면에 그려진 각도(누적)
  const hasHeading = useRef(false); // 첫 방위값은 필터 없이 그대로 쓴다(북쪽에서 천천히 돌아오는 것 방지)

  const close = () => {
    const sec = Math.round((Date.now() - startedAt.current) / 1000);
    const l = last.current;
    let tail = '';
    if (l && kind === 'compass' && l.heading !== null) {
      tail = L(` · 마지막 방위 ${headingName(l.heading).ko} ${Math.round(l.heading)}°`, ` · Last heading ${headingName(l.heading).en} ${Math.round(l.heading)}°`);
    } else if (l && kind === 'level') {
      tail = L(` · 마지막 기울기 좌우 ${l.roll.toFixed(1)}° 앞뒤 ${l.pitch.toFixed(1)}°`, ` · Last tilt left/right ${l.roll.toFixed(1)}° front/back ${l.pitch.toFixed(1)}°`);
    }
    onClose(L(`${titles()[kind]} 사용 종료 · ${sec}초${tail}`, `${titles()[kind]} closed · ${sec}s${tail}`));
  };

  useEffect(() => {
    const interval = kind === 'compass' ? COMPASS_INTERVAL_MS : LEVEL_INTERVAL_MS;
    const stop = watchOrientation((raw) => {
      // 값이 떨리지 않게 저역 통과 필터를 건다. 방위는 0°/360° 경계 때문에 sin·cos로 평균한다.
      const prev = smooth.current;
      const k = 0.15;
      let sin = prev?.sin ?? 0;
      let cos = prev?.cos ?? 1;
      if (raw.heading !== null) {
        const rad = (raw.heading * Math.PI) / 180;
        if (hasHeading.current) {
          sin += HEADING_SMOOTHING * (Math.sin(rad) - sin);
          cos += HEADING_SMOOTHING * (Math.cos(rad) - cos);
        } else {
          sin = Math.sin(rad);
          cos = Math.cos(rad);
          hasHeading.current = true;
        }
      }
      const next = {
        sin,
        cos,
        roll: prev ? prev.roll + k * (raw.roll - prev.roll) : raw.roll,
        pitch: prev ? prev.pitch + k * (raw.pitch - prev.pitch) : raw.pitch,
      };
      smooth.current = next;
      const heading = raw.heading === null ? null : ((Math.atan2(next.sin, next.cos) * 180) / Math.PI + 360) % 360;
      const s = { heading, roll: next.roll, pitch: next.pitch, fieldStrength: raw.fieldStrength };
      last.current = s;

      if (kind === 'compass') {
        if (heading !== null) {
          // 원판은 방위 반대로 돈다. 직전 목표에서 가장 짧은 쪽(-180~180)으로만 움직인다.
          const target = -heading;
          const cur = dialTarget.current;
          const delta = cur === null ? 0 : ((((target - cur) % 360) + 540) % 360) - 180;
          dialTarget.current = cur === null ? target : cur + delta;
        }
        const now = Date.now();
        if (now - lastTextUpdate.current >= TEXT_UPDATE_MS) {
          lastTextUpdate.current = now;
          setSample(s);
        }
        return;
      }

      setSample(s);
      const level = Math.hypot(s.roll, s.pitch) < 0.5;
      if (level && !wasLevel.current) Vibration.vibrate(40); // 화면을 안 봐도 수평을 알 수 있게
      wasLevel.current = level;
    }, interval);
    // 화면 프레임마다 원판을 목표 각도 쪽으로 움직인다(지수 감쇠: 프레임 간격이 달라도 같은 속도)
    let raf = 0;
    let lastT: number | null = null;
    const tick = (t: number) => {
      const dt = lastT === null ? 16 : Math.min(t - lastT, 100);
      lastT = t;
      const target = dialTarget.current;
      if (target !== null) {
        const shown = dialShown.current;
        const next = shown === null ? target : shown + (target - shown) * (1 - Math.exp(-dt / DIAL_FOLLOW_MS));
        if (shown === null || Math.abs(next - shown) > 0.01) {
          dialShown.current = next;
          dialRotation.setValue(next);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    if (kind === 'compass') raf = requestAnimationFrame(tick);

    const timer = setTimeout(close, IDLE_LIMIT_MS);
    return () => {
      stop();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  if (minimized) {
    const label =
      kind === 'compass'
        ? sample?.heading != null
          ? `🧭 ${headingName(sample.heading).en} ${Math.round(sample.heading)}°`
          : '🧭 …'
        : `📐 ${sample ? Math.hypot(sample.roll, sample.pitch).toFixed(1) : '…'}°`;
    return (
      <Pressable style={[s.pill, { bottom: 96 + insets.bottom }]} onPress={() => setMinimized(false)}>
        <Text style={s.pillText}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
      <View style={s.header}>
        <Text style={s.title}>{titles()[kind]}</Text>
        <View style={s.headerButtons}>
          <Pressable onPress={() => setMinimized(true)} hitSlop={10}>
            <Text style={s.headerBtn}>—</Text>
          </Pressable>
          <Pressable onPress={close} hitSlop={10}>
            <Text style={[s.headerBtn, { color: C.bad }]}>{L('✕ 종료', '✕ Close')}</Text>
          </Pressable>
        </View>
      </View>
      {kind === 'compass' ? <Compass sample={sample} rotate={dialRotate} target={target} targetLabel={targetLabel} /> : <Level sample={sample} />}
    </View>
  );
}

// 목표 방위까지 얼마나 돌려야 하는지. 양수면 오른쪽(시계 방향)
const turnTo = (heading: number, target: number) => ((target - heading + 540) % 360) - 180;
const ALIGNED_DEG = 8;

function Compass({
  sample,
  rotate,
  target,
  targetLabel,
}: {
  sample: OrientationSample | null;
  rotate: Animated.AnimatedInterpolation<string>;
  target?: number;
  targetLabel?: string;
}) {
  // 목표 방향에 맞춰지는 순간 짧게 진동해서 화면을 안 봐도 알 수 있게 한다
  const aligned = useRef(false);
  const h0 = sample?.heading ?? null;
  const isAligned = target !== undefined && h0 !== null && Math.abs(turnTo(h0, target)) <= ALIGNED_DEG;
  useEffect(() => {
    if (isAligned && !aligned.current) Vibration.vibrate(60);
    aligned.current = isAligned;
  }, [isAligned]);

  if (!sample || sample.heading === null) return <Text style={s.waiting}>{L('센서 값을 기다리는 중…', 'Waiting for sensor data…')}</Text>;
  const h = sample.heading;
  const name = headingName(h);
  const reliable = sample.fieldStrength > 20 && sample.fieldStrength < 70;
  const targetName = target === undefined ? '' : targetLabel ? targetLabel : target % 45 === 0 ? L(`${headingName(target).ko}쪽`, headingName(target).en) : `${Math.round(target)}°`;
  const turn = target === undefined ? 0 : turnTo(h, target);
  return (
    <View style={s.body}>
      <View style={s.pointer} />
      {/* 원판을 방위 반대로 돌려서 N이 항상 실제 북쪽을 향하게 한다 */}
      <Animated.View style={[s.dial, { transform: [{ rotate }] }]}>
        <Text style={[s.dialMark, s.dialN]}>N</Text>
        <Text style={[s.dialMark, s.dialE]}>E</Text>
        <Text style={[s.dialMark, s.dialS]}>S</Text>
        <Text style={[s.dialMark, s.dialW]}>W</Text>
        {/* 찾는 방향 표시: 원판과 함께 돌아서 항상 실제 그 방향을 가리킨다 */}
        {target !== undefined && (
          <View style={[s.targetArm, { transform: [{ rotate: `${target}deg` }] }]}>
            <View style={[s.targetDot, isAligned && { backgroundColor: C.good }]} />
          </View>
        )}
      </Animated.View>
      {target !== undefined && (
        <Text style={[s.guide, isAligned && { color: C.good }]}>
          {isAligned
            ? L(`✓ 지금 폰 위쪽이 ${targetName}이에요`, `✓ The top of the phone now points ${targetName}`)
            : L(`${targetName}: ${turn > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.abs(Math.round(turn))}° 돌리세요`, `${targetName}: turn ${Math.abs(Math.round(turn))}° ${turn > 0 ? 'right' : 'left'}`)}
        </Text>
      )}
      <Text style={s.big}>
        {isEn() ? name.en : name.ko} {Math.round(h)}°
      </Text>
      <Text style={[s.sub, !reliable && { color: C.warn }]}>
        {reliable
          ? L(`자북 기준 · 자기장 ${Math.round(sample.fieldStrength)}µT`, `Magnetic north · field ${Math.round(sample.fieldStrength)}µT`)
          : L(`자기장 ${Math.round(sample.fieldStrength)}µT · 폰을 8자로 돌려 보정해 주세요`, `Field ${Math.round(sample.fieldStrength)}µT · Move the phone in a figure 8 to calibrate`)}
      </Text>
    </View>
  );
}

function Level({ sample }: { sample: OrientationSample | null }) {
  if (!sample) return <Text style={s.waiting}>{L('센서 값을 기다리는 중…', 'Waiting for sensor data…')}</Text>;
  const RANGE = 15; // 화면에 표시할 최대 기울기(도)
  const R = 80;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v / RANGE));
  // 기포는 높은 쪽으로 움직인다. roll > 0이면 오른쪽이 높고, pitch > 0이면 폰 윗부분이 높다.
  const dx = clamp(sample.roll) * R;
  const dy = -clamp(sample.pitch) * R;
  const total = Math.hypot(sample.roll, sample.pitch);
  const level = total < 0.5;
  return (
    <View style={s.body}>
      <View style={s.levelRing}>
        <View style={s.levelCenter} />
        <View
          style={[s.bubble, { transform: [{ translateX: dx }, { translateY: dy }] }, level && { backgroundColor: C.good }]}
        />
      </View>
      <Text style={[s.big, level && { color: C.good }]}>{level ? L('수평', 'Level') : `${total.toFixed(1)}°`}</Text>
      <Text style={s.sub}>
        {L('좌우', 'Left/right')} {sample.roll.toFixed(1)}° · {L('앞뒤', 'Front/back')} {sample.pitch.toFixed(1)}°
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  headerButtons: { flexDirection: 'row', gap: 20, alignItems: 'center' },
  headerBtn: { color: C.sub, fontSize: 15, fontWeight: '600' },
  title: { color: C.text, fontSize: 17, fontWeight: '600' },
  body: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  waiting: { color: C.sub, textAlign: 'center', padding: 40 },
  big: { color: C.text, fontSize: 30, fontWeight: '700' },
  sub: { color: C.sub, fontSize: 13 },
  pointer: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 14,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: C.bad,
  },
  dial: {
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 2,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  dialMark: { position: 'absolute', color: C.text, fontSize: 18, fontWeight: '700', width: 24, textAlign: 'center' },
  dialN: { top: 8, left: 88, color: C.bad },
  targetArm: { position: 'absolute', top: 0, left: 0, width: 196, height: 196, alignItems: 'center' },
  targetDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: C.accent, marginTop: 30 },
  guide: { color: C.accent, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  dialS: { bottom: 8, left: 88 },
  dialE: { right: 8, top: 88 },
  dialW: { left: 8, top: 88 },
  levelRing: {
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 2,
    borderColor: C.border,
    backgroundColor: C.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelCenter: { position: 'absolute', width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.sub },
  bubble: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.accent, opacity: 0.9 },
  pill: {
    position: 'absolute',
    right: 16,
    bottom: 96,
    backgroundColor: C.surface2,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pillText: { color: C.text, fontSize: 14, fontWeight: '600' },
});
