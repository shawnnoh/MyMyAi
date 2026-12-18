import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  FlatList,
  Image,
  Keyboard,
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
import { clearConversation, kvGet, kvSet, listEgress, loadMessages, saveMessage, type EgressRow } from '../store/db';
import { createChat, defaultTitle, deleteChat, getChat, listChats, titleFrom, updateChat, type Chat } from '../store/chats';
import { ChatDrawer, MenuIcon } from './ChatDrawer';
import { ChatSettings } from './ChatSettings';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COMMAND_LABEL } from '../commands/labels';
import { LivePanel } from './LivePanel';
import { SettingsScreen, type SettingsTab } from './SettingsScreen';
import { ThinkingView, type ThinkingStep } from './ThinkingView';
import { WatchBar } from './WatchBar';
import { cancelAllWatches, onWatchFired } from '../watch/watches';
import { stopBlink } from '../sensors/blink';
import { setTorch } from '../sensors/torch';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  attachmentSummary,
  clearPending,
  fromCameraShot,
  markPending,
  MAX_ATTACHMENTS,
  pickFiles,
  pickPhotos,
  recoverPending,
  sizeText,
  type Attachment,
} from '../attach/attachments';
import { CameraModal } from './CameraModal';
import { visionPath } from '../models/download';
import { DrawingView } from './DrawingView';
import { C } from './theme';
import { L, useLang } from '../i18n';

const ACTIVE_CHAT_KEY = 'activeChat';

type Item =
  | { key: string; kind: 'user' | 'assistant' | 'system' | 'note'; text: string; attachments?: Attachment[] }
  | { key: string; kind: 'card'; card: Card };

const suggestions = () => [
  L('나침반 켜줘', 'Turn on the compass'),
  L('이 선반 수평 맞아?', 'Is this shelf level?'),
  L('근처에 블루투스 기기 몇 개 있어?', 'How many Bluetooth devices are nearby?'),
  L('자이로스코프가 뭐야?', 'What is a gyroscope?'),
];

// 도구가 끝난 뒤 생각 과정에 남는 문구
const TOOL_DONE = COMMAND_LABEL;

const toolLabel = (): Record<string, string> => ({
  compass_open: L('나침반 여는 중', 'Opening compass'),
  compass_read: L('방위 측정 중', 'Reading heading'),
  level_open: L('수평계 여는 중', 'Opening level'),
  level_read: L('기울기 측정 중', 'Measuring tilt'),
  ble_scan: L('주변 블루투스 기기 찾는 중', 'Scanning for Bluetooth devices'),
  battery_get: L('배터리 확인 중', 'Checking battery'),
  sensor_info: L('센서 설명 찾는 중', 'Looking up sensor info'),
  sensor_read: L('센서 측정 중', 'Reading sensor'),
  calendar_events: L('일정 확인 중', 'Checking calendar'),
  alert_set: L('알림 거는 중', 'Setting alert'),
  alert_cancel: L('알림 취소 중', 'Canceling alert'),
  memory_save: L('기억하는 중', 'Remembering'),
  location_read: L('위치 재는 중', 'Getting location'),
  place_save: L('장소 저장하는 중', 'Saving place'),
  nfc_read: L('NFC 태그 기다리는 중(폰 뒷면에 대 주세요)', 'Waiting for NFC tag (hold it to the back of the phone)'),
  camera_open: L('카메라 여는 중', 'Opening camera'),
  flashlight: L('손전등 켜고 끄는 중', 'Toggling flashlight'),
  sketch_draw: L('그림 그리는 중', 'Drawing'),
  distance_to: L('거리 계산하는 중', 'Measuring distance'),
});

interface Props {
  engine: LLMEngine;
  model: ModelEntry;
  onSelectModel: (model: ModelEntry, path: string) => void; // 설정에서 다른 모델을 고르면 App이 다시 로드한다
}

let seq = 0;
const nextKey = () => `m${Date.now()}_${seq++}`;

export function ChatScreen({ engine, model, onSelectModel }: Props) {
  useLang();
  const insets = useSafeAreaInsets(); // 상태 표시줄·하단 내비게이션 바 높이
  const headerPad = { paddingTop: insets.top + 12 };
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [steps, setSteps] = useState<ThinkingStep[]>([]);
  // openId: 같은 화면을 다시 요청해도(최소화돼 있거나 이미 열려 있어도) 패널을 새로 띄우기 위한 값
  const [live, setLive] = useState<{ kind: LiveViewKind; openId: number; target?: number; targetLabel?: string } | null>(null);
  const [egress, setEgress] = useState<EgressRow[] | null>(null);
  const [settings, setSettings] = useState<SettingsTab | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null); // 지금 보고 있는 채팅방
  const [chats, setChats] = useState<Chat[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Chat | null>(null); // 설정을 열어 둔 채팅방
  const chatRef = useRef<Chat | null>(null);
  const convId = () => chatRef.current?.id ?? 'main';

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const history = useRef<ChatMessage[]>([]);
  const listRef = useRef<FlatList<Item>>(null);
  // 키보드가 올라오거나 내려가서 목록 높이가 바뀌어도, 보고 있던 대화(화면 아래쪽 기준)가 그대로 보이게 한다.
  // 목록이 줄어든 만큼 아래로, 늘어난 만큼 위로 스크롤을 옮긴다.
  const scrollY = useRef(0);
  const listHeight = useRef<number | null>(null);
  const contentHeight = useRef(0);
  // 사용자가 맨 아래를 보고 있을 때만 새 내용에 맞춰 따라 내려간다(위로 올려 읽는 중이면 건드리지 않음)
  const atBottom = useRef(true);
  // 보낸 직후에는 맨 아래로 끝까지 내려간다. 위로 올려 둔 상태에서 보내면 내리는 도중의 스크롤 알림이
  // atBottom을 다시 false로 돌려 중간에 멈췄다. 맨 아래에 닿거나 사용자가 직접 끌 때까지 이 표시를 유지한다.
  const forceBottom = useRef(false);
  // 맨 아래로 붙인다. 목록 맨 아래(생각 줄·흘러나오는 답)는 크기 변화 알림보다 늦게 자리를 잡아서,
  // 바로 한 번만 내리면 그 줄이 반쯤 가려진 채로 멈췄다. 다음 프레임과 잠시 뒤에 한 번씩 더 내린다.
  const followTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // FlatList.scrollToEnd는 "마지막 항목 끝 + 꼬리말 높이"로 위치를 계산해서 목록 아래 여백(paddingBottom)을 빼먹는다.
  // 그래서 생각 줄이 입력창 경계에 딱 붙은 채로 멈췄다(2026-12-16 실기기). 실제 내용 끝까지 가는 ScrollView의 것을 쓴다.
  const toEnd = (animated: boolean) => {
    const sv = (listRef.current as any)?.getNativeScrollRef?.();
    if (sv?.scrollToEnd) sv.scrollToEnd({ animated });
    else listRef.current?.scrollToEnd({ animated });
  };
  const followEnd = (animated: boolean) => {
    toEnd(animated);
    requestAnimationFrame(() => toEnd(false));
    if (followTimer.current) clearTimeout(followTimer.current);
    followTimer.current = setTimeout(() => {
      if (atBottom.current) toEnd(false);
    }, 120);
  };
  const onListLayout = (h: number) => {
    const prev = listHeight.current;
    listHeight.current = h;
    if (prev === null || prev === h) return;
    const next = Math.max(0, scrollY.current + (prev - h));
    scrollY.current = next;
    listRef.current?.scrollToOffset({ offset: next, animated: false });
  };

  const refreshChats = async () => setChats(await listChats());

  // 완전 종료: 알림·깜빡임·손전등을 멈추고 모델을 메모리에서 내린 뒤 앱을 닫는다.
  // 대화는 이미 DB에 저장돼 있어서 다시 켜면 그대로 이어진다.
  const quitApp = () => {
    Alert.alert(
      L('앱을 종료할까요?', 'Quit the app?'),
      L('모델을 메모리에서 내리고 대기 중인 알림도 꺼져요.', 'The model is unloaded and pending alerts stop.'),
      [
        { text: L('취소', 'Cancel'), style: 'cancel' },
        {
          text: L('종료', 'Quit'),
          style: 'destructive',
          onPress: async () => {
            setDrawerOpen(false);
            try { cancelAllWatches(); } catch {}
            try { stopBlink(); } catch {}
            try { setTorch(false); } catch {}
            try { await engine.unload(); } catch {}
            // 네이티브 모듈이 없으면(예전 빌드) 화면만 닫는다
            const exiter = requireOptionalNativeModule<{ exit(): boolean }>('MyMyAppExit');
            if (exiter) exiter.exit();
            else BackHandler.exitApp();
          },
        },
      ],
    );
  };

  // 채팅방을 연다: 화면 목록과 모델에게 넘길 기록을 그 방의 것으로 바꾼다
  const openChat = async (c: Chat) => {
    chatRef.current = c;
    setChat(c);
    void kvSet(ACTIVE_CHAT_KEY, c.id);
    const rows = await loadMessages(c.id);
    const restored: Item[] = [];
    const hist: ChatMessage[] = [];
    let pendingUser: ChatMessage | null = null;
    for (const r of rows) {
      if (r.card) restored.push({ key: `c${r.id}`, kind: 'card', card: JSON.parse(r.card) });
      if (r.content) restored.push({ key: `r${r.id}`, kind: r.role, text: r.content });
      // 모델에게 넘길 기록: 도구 호출까지 저장된 답(tools 열이 있는 것)만 질문과 짝지어 넘긴다.
      // 예전 행(tools 없음)은 글만 남아 있어서 "나침반 켜줘 → 켰어"만 보고 도구 없이 답하는 버릇을 배우므로 뺀다.
      if (r.role === 'user') pendingUser = { role: 'user', content: r.content };
      else if (r.role === 'assistant' && r.content) {
        if (pendingUser && r.tools !== null) {
          let tools: ChatMessage[] = [];
          try {
            tools = JSON.parse(r.tools);
          } catch {
            tools = [];
          }
          hist.push(pendingUser, ...tools, { role: 'assistant', content: r.content });
        }
        pendingUser = null;
      }
    }
    history.current = hist;
    contentHeight.current = 0;
    atBottom.current = true;
    setSteps([]);
    setStreaming('');
    setItems(restored);
  };

  const newChat = async () => {
    setDrawerOpen(false);
    if (busy) return;
    // 지금 방이 비어 있으면 새로 만들지 않고 그대로 쓴다
    if (items.length === 0 && chatRef.current) return;
    const c = await createChat();
    await openChat(c);
    await refreshChats();
  };

  const selectChat = async (id: string) => {
    setDrawerOpen(false);
    if (busy || id === chatRef.current?.id) return;
    const c = await getChat(id);
    if (c) await openChat(c);
  };

  useEffect(() => {
    (async () => {
      let list = await listChats();
      if (!list.length) list = [await createChat()];
      const last = await kvGet(ACTIVE_CHAT_KEY);
      setChats(list);
      await openChat(list.find((c) => c.id === last) ?? list[0]);

      // 사진·파일을 고르는 동안 앱이 꺼졌다가 다시 켜졌으면, 고른 것과 쓰던 글을 되찾는다
      const rec = await recoverPending();
      if (rec) {
        if (rec.pick.draft) setInput(rec.pick.draft);
        if (rec.attachments.length) {
          setAttachments(rec.attachments);
          setItems((prev) => [
            ...prev,
            { key: nextKey(), kind: 'system', text: L('메모리가 부족해서 앱이 다시 시작됐어요. 고른 사진은 다시 불러왔으니 메시지를 쓰고 전송해 주세요.', 'The app restarted because it ran low on memory. Your photos were restored, so type a message and send.') },
          ]);
        } else if (rec.pick.kind === 'files') {
          setItems((prev) => [
            ...prev,
            { key: nextKey(), kind: 'system', text: L('파일을 고르는 동안 메모리가 부족해서 앱이 다시 시작됐어요. 한 번 더 골라 주세요.', 'The app restarted because it ran low on memory while you were picking files. Please pick again.') },
          ]);
        }
      }
    })();
  }, []);

  const push = useCallback((item: Item) => setItems((prev) => [...prev, item]), []);

  // 걸어둔 알림이 울리면(진동은 watches.ts가 낸다) 대화에 남긴다
  useEffect(
    () =>
      onWatchFired((w) => {
        const text = `${w.icon} ${w.message}`;
        push({ key: nextKey(), kind: 'assistant', text });
        void saveMessage({ conversation: convId(), role: 'assistant', content: text });
      }),
    [push],
  );

  const ctx: CommandContext = {
    openLiveView: (kind, opts) => setLive({ kind, openId: Date.now(), target: opts?.target, targetLabel: opts?.targetLabel }),
    openCamera: () => setCameraOpen(true),
    confirm: (question) =>
      new Promise((resolve) =>
        Alert.alert(L('확인', 'Confirm'), question, [
          { text: L('취소', 'Cancel'), style: 'cancel', onPress: () => resolve(false) },
          { text: L('실행', 'Run'), onPress: () => resolve(true) },
        ]),
      ),
  };

  // + 버튼: 카메라, 사진, 파일
  const addAttachments = async (kind: 'photos' | 'files', pick: (limit: number) => Promise<Attachment[] | string>) => {
    setMenuOpen(false);
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) return Alert.alert(L(`첨부는 한 번에 ${MAX_ATTACHMENTS}개까지예요.`, `You can attach up to ${MAX_ATTACHMENTS} at a time.`));
    try {
      await markPending(kind, input); // 선택기에 가 있는 동안 앱이 꺼져도 되찾을 수 있게
      const r = await pick(room);
      await clearPending();
      if (typeof r === 'string') return Alert.alert(L('첨부할 수 없어요', "Can't attach"), r);
      if (r.length) setAttachments((prev) => [...prev, ...r].slice(0, MAX_ATTACHMENTS));
    } catch (e) {
      Alert.alert(L('첨부할 수 없어요', "Can't attach"), e instanceof Error ? e.message : String(e));
    }
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    const files = attachments;
    if ((!text && !files.length) || busy) return;
    setInput('');
    setAttachments([]);
    setMenuOpen(false);
    atBottom.current = true; // 보내면 새 대화를 따라 내려간다
    forceBottom.current = true;
    setBusy(true);
    setStreaming('');
    push({ key: nextKey(), kind: 'user', text, attachments: files });
    followEnd(true);
    // DB와 대화 기록에는 파일 내용 없이 이름만 남긴다
    const stored = [text, attachmentSummary(files)].filter(Boolean).join('\n');
    const cid = convId();
    await saveMessage({ conversation: cid, role: 'user', content: stored });
    // 첫 메시지로 방 이름을 정한다(이름을 직접 바꾸지 않았을 때만)
    if (chatRef.current && chatRef.current.title === defaultTitle() && items.length === 0) {
      const title = titleFrom(text || attachmentSummary(files));
      await updateChat(cid, { title });
      chatRef.current = { ...chatRef.current, title };
      setChat(chatRef.current);
    }
    void refreshChats();

    try {
      const result = await runTurn(engine, history.current, text, ctx, {
        onReasoning: (round, text) =>
          setSteps((prev) => {
            const i = prev.findIndex((st) => st.kind === 'think' && st.round === round);
            if (i < 0) return [...prev, { key: `t${round}`, kind: 'think', round, text }];
            const next = prev.slice();
            next[i] = { ...(prev[i] as Extract<ThinkingStep, { kind: 'think' }>), text };
            return next;
          }),
        onContent: (t) => setStreaming(t),
        onResetStream: () => setStreaming(''),
        onToolStart: (round, name) =>
          setSteps((prev) => [
            ...prev,
            { key: `x${round}_${prev.length}`, kind: 'tool', round, name, label: toolLabel()[name] ?? name, state: 'running' },
          ]),
        onToolEnd: (round, name, ok) =>
          setSteps((prev) =>
            prev.map((st) =>
              st.kind === 'tool' && st.round === round && st.name === name && st.state === 'running'
                ? { ...st, label: (TOOL_DONE[name] ?? st.label), state: ok ? 'ok' : 'fail' }
                : st,
            ),
          ),
        onCard: (card) => {
          push({ key: nextKey(), kind: 'card', card });
          void saveMessage({ conversation: convId(), role: 'assistant', content: '', card });
        },
      }, files, chatRef.current?.instructions ?? '');
      const answer = result.text || L('(답변이 비어 있어요)', '(The reply was empty)');
      push({ key: nextKey(), kind: 'assistant', text: answer });
      // 기억한 내용 같은 안내는 답 밑에 작은 글씨로
      for (const f of result.footnotes) {
        push({ key: nextKey(), kind: 'note', text: f });
        void saveMessage({ conversation: convId(), role: 'note', content: f });
      }
      history.current.push(
        { role: 'user', content: stored },
        ...result.toolMessages,
        { role: 'assistant', content: answer },
      );
      // 도구 호출·결과도 함께 저장해서 방을 다시 열었을 때 모델이 같은 흐름을 이어 간다
      await saveMessage({ conversation: cid, role: 'assistant', content: answer, engine: engine.id, tools: result.toolMessages });
      void refreshChats();
    } catch (e) {
      push({ key: nextKey(), kind: 'system', text: L(`오류: ${e instanceof Error ? e.message : String(e)}`, `Error: ${e instanceof Error ? e.message : String(e)}`) });
    } finally {
      setStreaming('');
      setSteps([]); // 답이 끝나면 생각 과정은 지우고 최종 답만 남긴다
      setBusy(false);
    }
  };

  // 채팅방 설정 화면의 동작
  const saveChat = async (title: string, instructions: string) => {
    if (!editing) return;
    await updateChat(editing.id, { title, instructions });
    const c = await getChat(editing.id);
    if (c && c.id === chatRef.current?.id) {
      chatRef.current = c;
      setChat(c);
    }
    setEditing(null);
    await refreshChats();
  };
  const clearChat = async () => {
    if (!editing) return;
    await clearConversation(editing.id);
    if (editing.id === chatRef.current?.id) {
      history.current = [];
      setItems([]);
    }
    setEditing(null);
    await refreshChats();
  };
  const removeChat = async () => {
    if (!editing) return;
    const id = editing.id;
    await deleteChat(id);
    setEditing(null);
    if (id === chatRef.current?.id) {
      const list = await listChats();
      await openChat(list[0] ?? (await createChat()));
    }
    await refreshChats();
  };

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
          {item.card.drawing ? <DrawingView drawing={item.card.drawing} /> : null}
          {item.card.note ? <Text style={s.cardNote}>{item.card.note}</Text> : null}
        </View>
      );
    }
    if (item.kind === 'system') return <Text style={s.systemLine}>{item.text}</Text>;
    if (item.kind === 'note') return <Text style={s.noteLine}>{item.text}</Text>;
    const mine = item.kind === 'user';
    const att = item.attachments ?? [];
    return (
      <View style={[s.bubble, mine ? s.bubbleUser : s.bubbleAi]}>
        {att.length > 0 && (
          <View style={s.bubbleAtt}>
            {att.map((a) =>
              a.kind === 'image' ? (
                <Image key={a.id} source={{ uri: a.uri }} style={s.bubbleImg} />
              ) : (
                <Text key={a.id} style={s.bubbleFile} numberOfLines={1}>
                  📎 {a.name}
                </Text>
              ),
            )}
          </View>
        )}
        {item.text ? <Text style={s.bubbleText}>{item.text}</Text> : null}
      </View>
    );
  };

  return (
    // Android도 화면이 키보드 아래까지 그려지므로(edge-to-edge) 키보드 높이만큼 직접 밀어 올린다
    <KeyboardAvoidingView style={s.root} behavior="padding">
      {/* 왼쪽: 메뉴(채팅 목록·설정), 가운데: 채팅방 이름(누르면 채팅방 설정), 오른쪽: 새 채팅 */}
      <View style={[s.header, headerPad]}>
        <Pressable onPress={() => { void refreshChats(); setDrawerOpen(true); }} hitSlop={12} style={s.iconBtn}>
          <MenuIcon />
        </Pressable>
        <Pressable style={s.headerMid} onPress={() => chat && setEditing(chat)} disabled={!chat}>
          <Text style={s.headerTitle} numberOfLines={1}>
            {chat?.title ?? L('마이마이AI', 'MyMyAI')}
          </Text>
        </Pressable>
        <Pressable onPress={newChat} hitSlop={12} style={[s.iconBtn, busy && { opacity: 0.35 }]} disabled={busy}>
          <Text style={s.newChatText}>+</Text>
        </Pressable>
      </View>

      {/* 대기 중인 알림이 있을 때만 보이는 상태 바 */}
      <WatchBar />

      <FlatList
        ref={listRef}
        onLayout={(e) => onListLayout(e.nativeEvent.layout.height)}
        onScroll={(e) => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
          scrollY.current = contentOffset.y;
          const near = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 80;
          if (near) forceBottom.current = false;
          atBottom.current = near || forceBottom.current;
        }}
        onScrollBeginDrag={() => {
          forceBottom.current = false; // 사용자가 직접 끌면 따라 내리기를 멈춘다
        }}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled"
        data={items}
        keyExtractor={(i) => i.key}
        renderItem={renderItem}
        contentContainerStyle={s.list}
        onContentSizeChange={(_w, h) => {
          const grew = h > contentHeight.current;
          contentHeight.current = h;
          // 답이 흘러나오는 동안 애니메이션 스크롤을 계속 걸면 떨린다. 바로 붙이고, 끝난 뒤에만 부드럽게 내린다.
          if (grew && atBottom.current) followEnd(!busy);
        }}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{L('무엇을 도와줄까?', 'How can I help?')}</Text>
            {suggestions().map((q) => (
              <Pressable key={q} style={s.chip} onPress={() => send(q)}>
                <Text style={s.chipText}>{q}</Text>
              </Pressable>
            ))}
          </View>
        }
        ListFooterComponent={
          busy ? (
            <View style={s.pending}>
              <ThinkingView steps={steps} collapsed={streaming.length > 0} />
              {streaming ? (
                <View style={[s.bubble, s.bubbleAi]}>
                  <Text style={s.bubbleText}>{streaming}</Text>
                </View>
              ) : null}
            </View>
          ) : undefined
        }
      />

      {/* + 메뉴: 카메라, 사진, 파일 */}
      {menuOpen && !busy && (
        <View style={s.menu}>
          <Pressable
            style={s.menuItem}
            onPress={() => {
              setMenuOpen(false);
              if (attachments.length >= MAX_ATTACHMENTS) return Alert.alert(L(`첨부는 한 번에 ${MAX_ATTACHMENTS}개까지예요.`, `You can attach up to ${MAX_ATTACHMENTS} at a time.`));
              setCameraOpen(true);
            }}
          >
            <Text style={s.menuIcon}>📷</Text>
            <Text style={s.menuText}>{L('카메라', 'Camera')}</Text>
          </Pressable>
          <Pressable style={s.menuItem} onPress={() => addAttachments('photos', pickPhotos)}>
            <Text style={s.menuIcon}>🖼️</Text>
            <Text style={s.menuText}>{L('사진', 'Photos')}</Text>
          </Pressable>
          <Pressable style={s.menuItem} onPress={() => addAttachments('files', pickFiles)}>
            <Text style={s.menuIcon}>📎</Text>
            <Text style={s.menuText}>{L('파일', 'Files')}</Text>
          </Pressable>
        </View>
      )}

      {/* 보내기 전 첨부 미리보기 */}
      {attachments.length > 0 && (
        <View style={s.attRow}>
          {attachments.map((a) => (
            <View key={a.id} style={s.attItem}>
              {a.kind === 'image' ? (
                <Image source={{ uri: a.uri }} style={s.attImg} />
              ) : (
                <View style={s.attFile}>
                  <Text style={s.attFileName} numberOfLines={2}>
                    📎 {a.name}
                  </Text>
                  <Text style={s.attFileMeta}>{a.text ? sizeText(a.size) : L('내용 못 읽음', 'Unreadable')}</Text>
                </View>
              )}
              <Pressable style={s.attRemove} hitSlop={8} onPress={() => setAttachments((p) => p.filter((x) => x.id !== a.id))}>
                <Text style={s.attRemoveText}>✕</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* 키보드가 떠 있으면 내비게이션 바 여백은 필요 없다(키보드가 그 자리를 덮는다) */}
      <View style={[s.inputRow, { paddingBottom: (keyboardOpen ? 0 : insets.bottom) + 10 }]}>
        <Pressable
          style={[s.plusBtn, menuOpen && { backgroundColor: C.accent }]}
          disabled={busy}
          onPress={() => setMenuOpen((v) => !v)}
          hitSlop={6}
        >
          <Text style={[s.plusText, busy && { opacity: 0.35 }]}>{menuOpen ? '×' : '+'}</Text>
        </Pressable>
        <TextInput
          style={s.input}
          value={input}
          onChangeText={setInput}
          placeholder={L('메시지를 입력해', 'Type a message')}
          placeholderTextColor={C.sub}
          multiline
          editable={!busy}
        />
        {busy ? (
          <Pressable style={[s.sendBtn, { backgroundColor: C.bad }]} onPress={() => engine.stop()}>
            <Text style={s.sendText}>{L('중단', 'Stop')}</Text>
          </Pressable>
        ) : (
          <Pressable style={s.sendBtn} onPress={() => send(input)}>
            <Text style={s.sendText}>{L('전송', 'Send')}</Text>
          </Pressable>
        )}
      </View>

      <CameraModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onShot={async (uri) => {
          setCameraOpen(false);
          const a = await fromCameraShot(uri);
          setAttachments((prev) => [...prev, a].slice(0, MAX_ATTACHMENTS));
        }}
      />

      {live && (
        <LivePanel
          key={live.openId}
          kind={live.kind}
          target={live.target}
          targetLabel={live.targetLabel}
          onClose={(summary) => {
            setLive(null);
            push({ key: nextKey(), kind: 'system', text: summary });
          }}
        />
      )}

      <ChatDrawer
        visible={drawerOpen}
        chats={chats}
        activeId={chat?.id ?? null}
        modelName={model.name}
        busy={busy}
        onClose={() => setDrawerOpen(false)}
        onSelect={(id) => void selectChat(id)}
        onNew={() => void newChat()}
        onChatMenu={(c) => {
          setDrawerOpen(false);
          setEditing(c);
        }}
        onSettings={(tab) => {
          setDrawerOpen(false);
          setSettings(tab);
        }}
        onQuit={Platform.OS === 'android' ? quitApp : undefined}
      />

      <ChatSettings chat={editing} onClose={() => setEditing(null)} onSave={(t, i) => void saveChat(t, i)} onClear={() => void clearChat()} onDelete={() => void removeChat()} />

      <Modal visible={settings !== null} animationType="slide" onRequestClose={() => setSettings(null)}>
        {settings && (
          <SettingsScreen
            activeModelId={model.id}
            initialTab={settings}
            onClose={() => setSettings(null)}
            onVisionReady={(m) => {
              if (m.id === model.id) void engine.loadVision(visionPath(m)!);
            }}
            onSelectModel={(m, path) => {
              setSettings(null);
              onSelectModel(m, path);
            }}
          />
        )}
      </Modal>

      <Modal visible={egress !== null} animationType="slide" onRequestClose={() => setEgress(null)}>
        <View style={s.modal}>
          <View style={[s.header, headerPad]}>
            <Text style={s.headerTitle}>{L('송신 기록', 'Sent log')}</Text>
            <Pressable onPress={() => setEgress(null)} hitSlop={8}>
              <Text style={s.headerBtn}>{L('닫기', 'Close')}</Text>
            </Pressable>
          </View>
          <Text style={s.egressSummary}>
            {L('개인 정보가 포함된 전송: ', 'Transfers with personal info: ')}{egress?.filter((e) => e.contains_personal).length ?? 0}{L('건', '')}
          </Text>
          <FlatList
            data={egress ?? []}
            keyExtractor={(e) => String(e.id)}
            contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 16 }]}
            ListEmptyComponent={<Text style={s.systemLine}>{L('아직 외부로 나간 통신이 없어요.', 'Nothing has been sent out yet.')}</Text>}
            renderItem={({ item }) => (
              <View style={s.card}>
                <Text style={s.cardTitle}>{item.description}</Text>
                <Text style={s.cardLine}>
                  {new Date(item.at).toLocaleString()} · {item.host}
                </Text>
                <Text style={s.cardNote}>
                  {L(`보낸 데이터 ${item.bytes_out}바이트 · 개인 정보 ${item.contains_personal ? '포함' : '없음'}`, `Data sent: ${item.bytes_out} bytes · Personal info: ${item.contains_personal ? 'included' : 'none'}`)}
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
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: { color: C.text, fontSize: 18, fontWeight: '700' },
  headerMid: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  iconBtn: { width: 40, height: 36, alignItems: 'center', justifyContent: 'center' },
  newChatText: { color: C.text, fontSize: 30, lineHeight: 32, fontWeight: '300' },
  headerBtn: { color: C.accent, fontSize: 14 },
  list: { padding: 14, paddingBottom: 24, gap: 8, flexGrow: 1 }, // 맨 아래 줄이 입력창 경계에 붙지 않게
  pending: { gap: 8, paddingBottom: 4 },
  bubble: { maxWidth: '86%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: C.userBubble },
  bubbleAi: { alignSelf: 'flex-start', backgroundColor: C.surface },
  bubbleText: { color: C.text, fontSize: 16, lineHeight: 23 },
  noteLine: { color: C.sub, fontSize: 12, marginTop: -4, marginLeft: 6, alignSelf: 'flex-start' },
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
  plusBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: { color: C.text, fontSize: 24, lineHeight: 26, fontWeight: '400' },
  menu: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  menuItem: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, backgroundColor: C.surface, borderRadius: 12 },
  menuIcon: { fontSize: 22 },
  menuText: { color: C.text, fontSize: 13, fontWeight: '600' },
  attRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingTop: 10 },
  attItem: { position: 'relative' },
  attImg: { width: 64, height: 64, borderRadius: 10, backgroundColor: C.surface2 },
  attFile: { width: 120, height: 64, borderRadius: 10, backgroundColor: C.surface, padding: 8, justifyContent: 'space-between' },
  attFileName: { color: C.text, fontSize: 12 },
  attFileMeta: { color: C.sub, fontSize: 11 },
  attRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.bad,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attRemoveText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  bubbleAtt: { gap: 6, marginBottom: 6 },
  bubbleImg: { width: 180, height: 180, borderRadius: 10, backgroundColor: C.surface2 },
  bubbleFile: { color: C.text, fontSize: 13, opacity: 0.9 },
  sendBtn: { backgroundColor: C.accent, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11 },
  sendText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  egressSummary: { color: C.good, fontSize: 14, padding: 16 },
});
