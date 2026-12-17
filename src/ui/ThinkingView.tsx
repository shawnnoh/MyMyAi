import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { C } from './theme';
import { L } from '../i18n';

// 답을 만드는 동안 보여주는 생각 상태. 항상 한 줄만 보여준다.
// 지금 하고 있는 단계(생각의 마지막 문장 또는 실행 중인 도구)만 보이고, 답이 나오기 시작하면 사라진다.

export type ThinkingStep =
  | { key: string; kind: 'think'; round: number; text: string }
  | { key: string; kind: 'tool'; round: number; name: string; label: string; state: 'running' | 'ok' | 'fail' };

interface Props {
  steps: ThinkingStep[];
  collapsed: boolean; // 답이 나오기 시작하면 true
}

// 생각 텍스트에서 마지막 줄(지금 생각하고 있는 부분)만 뽑는다
function lastLine(text: string) {
  const lines = text
    .split(/\n|[.!?。]\s/) // 정규식 lookbehind는 Hermes 호환을 위해 쓰지 않는다
    .map((l) => l.trim())
    .filter(Boolean);
  return lines[lines.length - 1] ?? '';
}

export function ThinkingView({ steps, collapsed }: Props) {
  if (collapsed) return null;

  const cur = steps[steps.length - 1];
  let line = L('생각하는 중…', 'Thinking…');
  if (cur?.kind === 'tool') {
    line = `🔧 ${cur.label}${cur.state === 'running' ? '…' : cur.state === 'ok' ? ' ✓' : ' ✕'}`;
  } else if (cur?.kind === 'think') {
    const t = lastLine(cur.text);
    if (t) line = `💭 ${t}`;
  }

  return (
    <View style={s.row}>
      <ActivityIndicator size="small" color={C.sub} />
      <Text style={s.text} numberOfLines={1} ellipsizeMode="tail">
        {line}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  // 높이를 고정해서 글이 바뀌어도 목록 높이가 흔들리지 않게 한다(스크롤 떨림 방지)
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch', height: 32, paddingRight: 24 },
  text: { flex: 1, color: C.sub, fontSize: 15, lineHeight: 20 },
});
