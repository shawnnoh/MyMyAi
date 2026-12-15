import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import type { LiveViewKind } from '../registry/types';
import { headingName, watchOrientation, type OrientationSample } from '../sensors/orientation';
import { C } from './theme';

// 라이브 패널: 센서를 보면서 쓰는 도구 화면.
// 열려 있는 동안만 센서를 구독하고, 종료하면 바로 끈다.

interface Props {
  kind: LiveViewKind;
  onClose: (summary: string) => void;
}

const TITLES: Record<LiveViewKind, string> = { compass: '🧭 나침반', level: '📐 수평계' };
const IDLE_LIMIT_MS = 5 * 60 * 1000; // 켜둔 채 잊어버려도 배터리를 쓰지 않게 자동 종료

export function LivePanel({ kind, onClose }: Props) {
  const [sample, setSample] = useState<OrientationSample | null>(null);
  const [minimized, setMinimized] = useState(false);
  const startedAt = useRef(Date.now());
  const last = useRef<OrientationSample | null>(null);
  const smooth = useRef<{ sin: number; cos: number; roll: number; pitch: number } | null>(null);
  const wasLevel = useRef(false);

  const close = () => {
    const sec = Math.round((Date.now() - startedAt.current) / 1000);
    const l = last.current;
    let tail = '';
    if (l && kind === 'compass' && l.heading !== null) {
      tail = ` · 마지막 방위 ${headingName(l.heading).ko} ${Math.round(l.heading)}°`;
    } else if (l && kind === 'level') {
      tail = ` · 마지막 기울기 좌우 ${l.roll.toFixed(1)}° 앞뒤 ${l.pitch.toFixed(1)}°`;
    }
    onClose(`${TITLES[kind]} 사용 종료 · ${sec}초${tail}`);
  };

  useEffect(() => {
    const stop = watchOrientation((raw) => {
      // 값이 떨리지 않게 저역 통과 필터를 건다. 방위는 0°/360° 경계 때문에 sin·cos로 평균한다.
      const k = 0.15;
      const rad = ((raw.heading ?? 0) * Math.PI) / 180;
      const prev = smooth.current;
      const next = prev
        ? {
            sin: prev.sin + k * (Math.sin(rad) - prev.sin),
            cos: prev.cos + k * (Math.cos(rad) - prev.cos),
            roll: prev.roll + k * (raw.roll - prev.roll),
            pitch: prev.pitch + k * (raw.pitch - prev.pitch),
          }
        : { sin: Math.sin(rad), cos: Math.cos(rad), roll: raw.roll, pitch: raw.pitch };
      smooth.current = next;
      const heading = raw.heading === null ? null : ((Math.atan2(next.sin, next.cos) * 180) / Math.PI + 360) % 360;
      const s = { heading, roll: next.roll, pitch: next.pitch, fieldStrength: raw.fieldStrength };
      last.current = s;
      setSample(s);

      if (kind === 'level') {
        const level = Math.hypot(s.roll, s.pitch) < 0.5;
        if (level && !wasLevel.current) Vibration.vibrate(40); // 화면을 안 봐도 수평을 알 수 있게
        wasLevel.current = level;
      }
    }, 100);
    const timer = setTimeout(close, IDLE_LIMIT_MS);
    return () => {
      stop();
      clearTimeout(timer);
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
      <Pressable style={s.pill} onPress={() => setMinimized(false)}>
        <Text style={s.pillText}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <View style={s.sheet}>
      <View style={s.header}>
        <Text style={s.title}>{TITLES[kind]}</Text>
        <View style={s.headerButtons}>
          <Pressable onPress={() => setMinimized(true)} hitSlop={10}>
            <Text style={s.headerBtn}>—</Text>
          </Pressable>
          <Pressable onPress={close} hitSlop={10}>
            <Text style={[s.headerBtn, { color: C.bad }]}>✕ 종료</Text>
          </Pressable>
        </View>
      </View>
      {kind === 'compass' ? <Compass sample={sample} /> : <Level sample={sample} />}
    </View>
  );
}

function Compass({ sample }: { sample: OrientationSample | null }) {
  if (!sample || sample.heading === null) return <Text style={s.waiting}>센서 값을 기다리는 중…</Text>;
  const h = sample.heading;
  const name = headingName(h);
  const reliable = sample.fieldStrength > 20 && sample.fieldStrength < 70;
  return (
    <View style={s.body}>
      <View style={s.pointer} />
      {/* 원판을 방위 반대로 돌려서 N이 항상 실제 북쪽을 향하게 한다 */}
      <View style={[s.dial, { transform: [{ rotate: `${-h}deg` }] }]}>
        <Text style={[s.dialMark, s.dialN]}>N</Text>
        <Text style={[s.dialMark, s.dialE]}>E</Text>
        <Text style={[s.dialMark, s.dialS]}>S</Text>
        <Text style={[s.dialMark, s.dialW]}>W</Text>
      </View>
      <Text style={s.big}>
        {name.ko} {Math.round(h)}°
      </Text>
      <Text style={[s.sub, !reliable && { color: C.warn }]}>
        {reliable
          ? `자북 기준 · 자기장 ${Math.round(sample.fieldStrength)}µT`
          : `자기장 ${Math.round(sample.fieldStrength)}µT · 폰을 8자로 돌려 보정해 주세요`}
      </Text>
    </View>
  );
}

function Level({ sample }: { sample: OrientationSample | null }) {
  if (!sample) return <Text style={s.waiting}>센서 값을 기다리는 중…</Text>;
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
      <Text style={[s.big, level && { color: C.good }]}>{level ? '수평' : `${total.toFixed(1)}°`}</Text>
      <Text style={s.sub}>
        좌우 {sample.roll.toFixed(1)}° · 앞뒤 {sample.pitch.toFixed(1)}°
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
    paddingBottom: 28,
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
