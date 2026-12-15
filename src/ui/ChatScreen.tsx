import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { runTurn } from '../agent/loop';
import type { ChatMessage, LLMEngine } from '../engine/types';
import type { ModelEntry } from '../models/catalog';
import type { Card, CommandContext, LiveViewKind } from '../registry/types';
import { clearConversation, listEgress, loadMessages, saveMessage, type EgressRow } from '../store/db';
import { LivePanel } from './LivePanel';
import { C } from './theme';

const CONVERSATION = 'main';

type Item =
  | { key: string; kind: 'user' | 'assistant' | 'system'; text: string }
  | { key: string; kind: 'card'; card: Card };

const SUGGESTIONS = ['나침반 켜줘', '이 선반 수평 맞아?', '근처에 블루투스 기기 몇 개 있어?', '자이로스코프가 뭐야?'];

const TOOL_LABEL: Record<string, string> = {
  compass_open: '나침반 여는 중',
  compass_read: '방위 측정 중',
  level_open: '수평계 여는 중',
  level_read: '기울기 측정 중',
  ble_scan: '주변 블루투스 기기 찾는 중',
  battery_get: '배터리 확인 중',
  sensor_info: '센서 설명 찾는 중',
};

interface Props {
  engine: LLMEngine;
  model: ModelEntry;
  onChangeModel: () => void;
}

let seq = 0;
const nextKey = () => `m${Date.now()}_${seq++}`;

export function ChatScreen({ engine, model, onChangeModel }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [live, setLive] = useState<LiveViewKind | null>(null);
  const [egress, setEgress] = useState<EgressRow[] | null>(null);
  const history = useRef<ChatMessage[]>([]);
  const listRef = useRef<FlatList<Item>>(null);

  useEffect(() => {
    (async () => {
      const rows = await loadMessages(CONVERSATION);
      const restored: Item[] = [];
      for (const r of rows) {
        if (r.card) restored.push({ key: `c${r.id}`, kind: 'card', card: JSON.parse(r.card) });
        if (r.content) {
          restored.push({ key: `r${r.id}`, kind: r.role, text: r.content });
          history.current.push({ role: r.role, content: r.content });
        }
      }
      setItems(restored);
    })();
  }, []);

  const push = useCallback((item: Item) => setItems((prev) => [...prev, item]), []);

  const ctx: CommandContext = {
    openLiveView: (kind) => setLive(kind),
    confirm: (question) =>
      new Promise((resolve) =>
        Alert.alert('확인', question, [
          { text: '취소', style: 'cancel', onPress: () => resolve(false) },
          { text: '실행', onPress: () => resolve(true) },
        ]),
      ),
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    setStreaming('');
    push({ key: nextKey(), kind: 'user', text });
    await saveMessage({ conversation: CONVERSATION, role: 'user', content: text });

    try {
      const result = await runTurn(engine, history.current, text, ctx, {
        onToken: (t) => setStreaming((s) => s + t),
        onResetStream: () => setStreaming(''),
        onToolStart: (name) => setStatus(TOOL_LABEL[name] ?? '도구 실행 중'),
        onCard: (card) => {
          setStatus(null);
          push({ key: nextKey(), kind: 'card', card });
          void saveMessage({ conversation: CONVERSATION, role: 'assistant', content: '', card });
        },
      });
      const answer = result.text || '(답변이 비어 있어요)';
      push({ key: nextKey(), kind: 'assistant', text: answer });
      history.current.push({ role: 'user', content: text }, { role: 'assistant', content: answer });
      await saveMessage({ conversation: CONVERSATION, role: 'assistant', content: answer, engine: engine.id });
    } catch (e) {
      push({ key: nextKey(), kind: 'system', text: `오류: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setStreaming('');
      setStatus(null);
      setBusy(false);
    }
  };

  const reset = () =>
    Alert.alert('대화 지우기', '이 대화 기록을 모두 지울까요? 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: async () => {
          await clearConversation(CONVERSATION);
          history.current = [];
          setItems([]);
        },
      },
    ]);

  const renderItem = ({ item }: { item: Item }) => {
    if (item.kind === 'card') {
      return (
        <View style={s.card}>
          <Text style={s.cardTitle}>{item.card.title}</Text>
          {item.card.lines.map((l, i) => (
            <Text key={i} style={s.cardLine}>
              {l}
            </Text>
          ))}
          {item.card.note ? <Text style={s.cardNote}>{item.card.note}</Text> : null}
        </View>
      );
    }
    if (item.kind === 'system') return <Text style={s.systemLine}>{item.text}</Text>;
    const mine = item.kind === 'user';
    return (
      <View style={[s.bubble, mine ? s.bubbleUser : s.bubbleAi]}>
        <Text style={s.bubbleText}>{item.text}</Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.header}>
        <Pressable onPress={onChangeModel}>
          <Text style={s.headerTitle}>나만의AI</Text>
          <Text style={s.headerSub}>{model.name} · 기기 안에서 실행 ▾</Text>
        </Pressable>
        <View style={s.headerRight}>
          <Pressable onPress={async () => setEgress(await listEgress())} hitSlop={8}>
            <Text style={s.headerBtn}>송신 기록</Text>
          </Pressable>
          <Pressable onPress={reset} hitSlop={8}>
            <Text style={s.headerBtn}>지우기</Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(i) => i.key}
        renderItem={renderItem}
        contentContainerStyle={s.list}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyTitle}>무엇을 도와줄까?</Text>
            {SUGGESTIONS.map((q) => (
              <Pressable key={q} style={s.chip} onPress={() => send(q)}>
                <Text style={s.chipText}>{q}</Text>
              </Pressable>
            ))}
          </View>
        }
        ListFooterComponent={
          busy ? (
            <View style={[s.bubble, s.bubbleAi]}>
              <Text style={s.bubbleText}>{streaming || (status ? `⏳ ${status}…` : '생각하는 중…')}</Text>
            </View>
          ) : undefined
        }
      />

      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={input}
          onChangeText={setInput}
          placeholder="메시지를 입력해"
          placeholderTextColor={C.sub}
          multiline
          editable={!busy}
        />
        {busy ? (
          <Pressable style={[s.sendBtn, { backgroundColor: C.bad }]} onPress={() => engine.stop()}>
            <Text style={s.sendText}>중단</Text>
          </Pressable>
        ) : (
          <Pressable style={s.sendBtn} onPress={() => send(input)}>
            <Text style={s.sendText}>전송</Text>
          </Pressable>
        )}
      </View>

      {live && (
        <LivePanel
          kind={live}
          onClose={(summary) => {
            setLive(null);
            push({ key: nextKey(), kind: 'system', text: summary });
          }}
        />
      )}

      <Modal visible={egress !== null} animationType="slide" onRequestClose={() => setEgress(null)}>
        <View style={s.modal}>
          <View style={s.header}>
            <Text style={s.headerTitle}>송신 기록</Text>
            <Pressable onPress={() => setEgress(null)} hitSlop={8}>
              <Text style={s.headerBtn}>닫기</Text>
            </Pressable>
          </View>
          <Text style={s.egressSummary}>
            개인 정보가 포함된 전송: {egress?.filter((e) => e.contains_personal).length ?? 0}건
          </Text>
          <FlatList
            data={egress ?? []}
            keyExtractor={(e) => String(e.id)}
            contentContainerStyle={s.list}
            ListEmptyComponent={<Text style={s.systemLine}>아직 외부로 나간 통신이 없어요.</Text>}
            renderItem={({ item }) => (
              <View style={s.card}>
                <Text style={s.cardTitle}>{item.description}</Text>
                <Text style={s.cardLine}>
                  {new Date(item.at).toLocaleString()} · {item.host}
                </Text>
                <Text style={s.cardNote}>
                  보낸 데이터 {item.bytes_out}바이트 · 개인 정보 {item.contains_personal ? '포함' : '없음'}
                </Text>
              </View>
            )}
          />
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  modal: { flex: 1, backgroundColor: C.bg },
  header: {
    paddingTop: 52,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: { color: C.text, fontSize: 18, fontWeight: '700' },
  headerSub: { color: C.good, fontSize: 12, marginTop: 2 },
  headerRight: { flexDirection: 'row', gap: 16 },
  headerBtn: { color: C.accent, fontSize: 14 },
  list: { padding: 14, gap: 8, flexGrow: 1 },
  bubble: { maxWidth: '86%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: C.userBubble },
  bubbleAi: { alignSelf: 'flex-start', backgroundColor: C.surface },
  bubbleText: { color: C.text, fontSize: 16, lineHeight: 23 },
  systemLine: { color: C.sub, fontSize: 13, textAlign: 'center', paddingVertical: 6 },
  card: {
    alignSelf: 'stretch',
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    gap: 4,
  },
  cardTitle: { color: C.text, fontSize: 16, fontWeight: '600', marginBottom: 2 },
  cardLine: { color: C.text, fontSize: 15, lineHeight: 21 },
  cardNote: { color: C.sub, fontSize: 12, marginTop: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingTop: 80 },
  emptyTitle: { color: C.text, fontSize: 20, fontWeight: '600', marginBottom: 8 },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  chipText: { color: C.text, fontSize: 14 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 10,
    paddingBottom: 18,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    color: C.text,
    backgroundColor: C.surface,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
  },
  sendBtn: { backgroundColor: C.accent, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11 },
  sendText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  egressSummary: { color: C.good, fontSize: 14, padding: 16 },
});
