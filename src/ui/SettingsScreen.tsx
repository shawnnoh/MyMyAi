import React, { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ModelEntry } from '../models/catalog';
import { GeneralPanel } from './GeneralPanel';
import { MemoryPanel } from './MemoryPanel';
import { ModelPanel } from './ModelPanel';
import { SensorPanel } from './SensorPanel';
import { L, useLang } from '../i18n';
import { C } from './theme';

// 환경설정 화면. 기본(모델 다운로드·선택과 단위), 센서·권한, 메모리(대화에 깔리는 기억).

export type SettingsTab = 'model' | 'sensors' | 'memory';

interface Props {
  activeModelId: string;
  initialTab?: SettingsTab;
  onSelectModel: (model: ModelEntry, path: string) => void;
  onVisionReady?: (model: ModelEntry) => void;
  onClose: () => void;
}

const tabs = (): { key: SettingsTab; label: string }[] => [
  { key: 'model', label: L('기본', 'General') }, // 모델 선택 + 단위
  { key: 'sensors', label: L('센서·권한', 'Sensors') },
  { key: 'memory', label: L('메모리', 'Memory') },
];

export function SettingsScreen({ activeModelId, initialTab = 'model', onSelectModel, onVisionReady, onClose }: Props) {
  useLang();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  return (
    <KeyboardAvoidingView style={s.root} behavior="padding">
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Text style={s.title}>{L('설정', 'Settings')}</Text>
        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={s.close}>{L('닫기', 'Close')}</Text>
        </Pressable>
      </View>

      <View style={s.tabs}>
        {tabs().map((t) => (
          <Pressable key={t.key} style={[s.tab, tab === t.key && s.tabOn]} onPress={() => setTab(t.key)}>
            <Text style={[s.tabText, tab === t.key && s.tabTextOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled">
        {/* 탭을 바꿔도 받던 모델이 일시정지되지 않도록 모델 탭은 숨기기만 한다 */}
        <View style={tab !== 'model' && s.hidden}>
          <ModelPanel
            activeModelId={activeModelId}
            onSelect={(m, path) => (m.id === activeModelId ? onClose() : onSelectModel(m, path))}
            onVisionReady={onVisionReady}
          />
          <Text style={s.section}>{L('언어·단위', 'Language & units')}</Text>
          <GeneralPanel />
        </View>
        {tab === 'sensors' && <SensorPanel />}
        {tab === 'memory' && <MemoryPanel />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  section: { color: C.sub, fontSize: 13, fontWeight: '700', marginTop: 24, marginBottom: 8, marginLeft: 2 },
  root: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: { color: C.text, fontSize: 20, fontWeight: '700' },
  close: { color: C.accent, fontSize: 15, fontWeight: '600' },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    backgroundColor: C.surface,
    borderRadius: 10,
    padding: 3,
  },
  tab: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 8 },
  tabOn: { backgroundColor: C.surface2 },
  tabText: { color: C.sub, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: C.text },
  body: { padding: 16, gap: 12 },
  hidden: { display: 'none' },
});
