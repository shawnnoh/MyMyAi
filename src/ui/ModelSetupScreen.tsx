import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ModelEntry } from '../models/catalog';
import { ModelPanel } from './ModelPanel';
import { C } from './theme';
import { L, useLang } from '../i18n';
import { appName, SLOGAN } from '../brand';

// 첫 실행 화면: 모델을 아직 받지 않았을 때만 보인다. 이후에는 설정 화면의 "모델" 탭에서 바꾼다.

interface Props {
  onReady: (model: ModelEntry, path: string) => void;
}

export function ModelSetupScreen({ onReady }: Props) {
  useLang();
  const insets = useSafeAreaInsets(); // 상태 표시줄·하단 내비게이션 바 높이
  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}
    >
      <Text style={s.title}>{appName()}</Text>
      <Text style={s.slogan}>{SLOGAN}</Text>
      <Text style={s.sub}>{L('폰 안에서만 동작하는 AI예요. 먼저 이 기기에 맞는 모델을 받아야 해요.', 'An AI that runs only on your phone. First, download a model that fits this device.')}</Text>
      <ModelPanel onSelect={onReady} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  content: { padding: 20, gap: 12 },
  title: { color: C.text, fontSize: 28, fontWeight: '700' },
  slogan: { color: C.accent, fontSize: 16, fontWeight: '600', marginTop: -8 },
  sub: { color: C.sub, fontSize: 14, lineHeight: 20, marginBottom: 8 },
});
