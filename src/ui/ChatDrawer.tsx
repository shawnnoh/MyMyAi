import React from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Chat } from '../store/chats';
import type { SettingsTab } from './SettingsScreen';
import { L, useLang } from '../i18n';
import { C } from './theme';
import { appName, SLOGAN } from '../brand';

// 왼쪽 메뉴: 새 채팅, 채팅 목록, 설정(기본·도구·센서·권한·메모리), 완전 종료

interface Props {
  visible: boolean;
  chats: Chat[];
  activeId: string | null;
  modelName: string;
  busy: boolean; // 답을 만드는 중에는 방을 바꾸지 않는다
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onChatMenu: (chat: Chat) => void; // 길게 누르면 채팅방 설정
  onSettings: (tab: SettingsTab) => void;
  onQuit?: () => void; // 완전 종료(모델을 내리고 앱을 닫음). iOS는 앱이 스스로 끄는 것을 금지해서 넘기지 않는다
}

function when(ts: number) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function ChatDrawer(p: Props) {
  useLang();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={p.visible} transparent animationType="fade" onRequestClose={p.onClose}>
      <View style={s.wrap}>
        <View style={[s.panel, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 10 }]}>
          <View style={s.brand}>
            <View style={{ flex: 1 }}>
              <Text style={s.brandTitle}>{appName()}</Text>
              <Text style={s.brandSlogan}>{SLOGAN}</Text>
              <Text style={s.brandSub}>{p.modelName} · {L('기기 안에서 실행', 'Runs on device')}</Text>
            </View>
            {p.onQuit ? (
              <Pressable style={s.quit} onPress={p.onQuit} hitSlop={8}>
                <Text style={s.quitText}>{L('종료', 'Quit')}</Text>
              </Pressable>
            ) : null}
          </View>

          <Pressable style={[s.newBtn, p.busy && s.dim]} disabled={p.busy} onPress={p.onNew}>
            <Text style={s.newText}>{L('+  새 채팅', '+  New chat')}</Text>
          </Pressable>

          <Text style={s.section}>{L('채팅', 'Chats')}</Text>
          <FlatList
            style={{ flex: 1 }}
            data={p.chats}
            keyExtractor={(c) => c.id}
            ListEmptyComponent={<Text style={s.empty}>{L('채팅이 없어요', 'No chats yet')}</Text>}
            renderItem={({ item }) => {
              const on = item.id === p.activeId;
              return (
                <Pressable
                  style={[s.chat, on && s.chatOn, p.busy && !on && s.dim]}
                  disabled={p.busy && !on}
                  onPress={() => p.onSelect(item.id)}
                  onLongPress={() => p.onChatMenu(item)}
                  delayLongPress={350}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[s.chatTitle, on && { color: C.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.instructions ? (
                      <Text style={s.chatSub} numberOfLines={1}>
                        ⚑ {item.instructions}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={s.chatWhen}>{when(item.updated_at)}</Text>
                </Pressable>
              );
            }}
          />
          <Text style={s.hint}>{L('길게 누르면 채팅방 설정', 'Long-press a chat for its settings')}</Text>

          <View style={s.footer}>
            <Text style={s.section}>{L('설정', 'Settings')}</Text>
            {(
              [
                ['model', L('기본', 'General')],
                ['tools', L('도구', 'Tools')],
                ['api', L('API 도구', 'API tools')],
                ['sensors', L('센서·권한', 'Sensors & permissions')],
                ['memory', L('메모리', 'Memory')],
              ] as [SettingsTab, string][]
            ).map(([tab, label]) => (
              <Pressable key={tab} style={s.item} onPress={() => p.onSettings(tab)}>
                <Text style={s.itemText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Pressable style={s.backdrop} onPress={p.onClose} />
      </View>
    </Modal>
  );
}

// ☰ 기호는 일부 Android 글꼴에 없을 수 있어서 막대 세 개로 그린다
export function MenuIcon() {
  return (
    <View style={s.icon}>
      <View style={s.bar} />
      <View style={s.bar} />
      <View style={s.bar} />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, flexDirection: 'row' },
  panel: { width: '82%', maxWidth: 340, backgroundColor: C.surface, paddingHorizontal: 14, borderRightWidth: 1, borderRightColor: C.border },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  brand: { paddingHorizontal: 4, marginBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  quit: { borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  quitText: { color: C.bad, fontSize: 13, fontWeight: '700' },
  brandTitle: { color: C.text, fontSize: 20, fontWeight: '700' },
  brandSlogan: { color: C.accent, fontSize: 13, fontWeight: '600', marginTop: 1 },
  brandSub: { color: C.good, fontSize: 12, marginTop: 2 },
  newBtn: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  newText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  section: { color: C.sub, fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 6, marginLeft: 4 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 10, borderRadius: 10 },
  chatOn: { backgroundColor: C.surface2 },
  chatTitle: { color: C.sub, fontSize: 15, fontWeight: '600' },
  chatSub: { color: C.sub, fontSize: 12, marginTop: 2 },
  chatWhen: { color: C.sub, fontSize: 11 },
  empty: { color: C.sub, fontSize: 13, padding: 10 },
  hint: { color: C.sub, fontSize: 11, marginLeft: 4, marginTop: 4 },
  footer: { borderTopWidth: 1, borderTopColor: C.border, marginTop: 8 },
  item: { paddingVertical: 10, paddingHorizontal: 10 },
  itemText: { color: C.text, fontSize: 15 },
  dim: { opacity: 0.4 },
  icon: { width: 22, height: 16, justifyContent: 'space-between' },
  bar: { height: 2, borderRadius: 1, backgroundColor: C.text },
});
