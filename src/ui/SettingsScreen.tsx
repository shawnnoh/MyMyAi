import React from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ModelEntry } from '../models/catalog';
import { GeneralPanel } from './GeneralPanel';
import { MemoryPanel } from './MemoryPanel';
import { ModelPanel } from './ModelPanel';
import { SensorPanel } from './SensorPanel';
import { ToolsPanel } from './ToolsPanel';
import { L, useLang } from '../i18n';
import { C } from './theme';

// 환경설정 화면. 기본(모델 다운로드·선택과 단위), 도구(AI가 쓰는 기능), 센서·권한, 메모리(대화에 깔리는 기억).

export type SettingsTab = 'model' | 'tools' | 'api' | 'sensors' | 'memory';

interface Props {
  activeModelId: string;
  initialTab?: SettingsTab;
  onSelectModel: (model: ModelEntry, path: string) => void;
  onVisionReady?: (model: ModelEntry) => void;
  onClose: () => void;
}

const titles = (): { key: SettingsTab; label: string }[] => [
  { key: 'model', label: L('기본', 'General') }, // 모델 선택 + 단위
  { key: 'tools', label: L('도구', 'Tools') },
  { key: 'api', label: L('API 도구', 'API tools') },
  { key: 'sensors', label: L('센서·권한', 'Sensors') },
  { key: 'memory', label: L('메모리', 'Memory') },
];

export function SettingsScreen({ activeModelId, initialTab = 'model', onSelectModel, onVisionReady, onClose }: Props) {
  useLang();
  const insets = useSafeAreaInsets();
  // 왼쪽 메뉴에서 항목을 골라 들어오므로 화면 안에는 탭이 없고 고른 항목 하나만 보여준다(2026-12-18 Shawn)
  const tab = initialTab;
  const title = titles().find((t) => t.key === tab)?.label ?? L('설정', 'Settings');

  return (
    <KeyboardAvoidingView style={s.root} behavior="padding">
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Text style={s.title}>{title}</Text>
        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={s.close}>{L('닫기', 'Close')}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled">
        {tab === 'model' && (
          <View>
            <ModelPanel
              activeModelId={activeModelId}
              onSelect={(m, path) => (m.id === activeModelId ? onClose() : onSelectModel(m, path))}
              onVisionReady={onVisionReady}
            />
            <Text style={s.section}>{L('언어·단위', 'Language & units')}</Text>
            <GeneralPanel />
          </View>
        )}
        {tab === 'tools' && <ToolsPanel />}
        {tab === 'api' && <ToolsPanel api />}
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
  body: { padding: 16, gap: 12 },
});
