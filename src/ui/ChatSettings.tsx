import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Chat } from '../store/chats';
import { L, useLang } from '../i18n';
import { C } from './theme';

// 채팅방 설정: 이름, 이 방에서의 지시(역할·말투·주제), 대화 내용 지우기, 방 삭제

interface Props {
  chat: Chat | null; // null이면 닫힘
  onClose: () => void;
  onSave: (title: string, instructions: string) => void;
  onClear: () => void;
  onClearSummary: () => void;
  onDelete: () => void;
}

const examples = () => [
  L('영어 선생님처럼 내 영어 문장을 고쳐줘', 'Act as my English tutor and correct my sentences'),
  L('반말로 짧게 답해', 'Answer casually and briefly'),
  L('캠핑 준비 얘기만 하는 방이야', 'This chat is only about camping prep'),
];

export function ChatSettings({ chat, onClose, onSave, onClear, onClearSummary, onDelete }: Props) {
  useLang();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [inst, setInst] = useState('');
  useEffect(() => {
    if (chat) {
      setTitle(chat.title);
      setInst(chat.instructions);
    }
  }, [chat]);

  const confirm = (msg: string, ok: string, run: () => void) =>
    Alert.alert(L('확인', 'Confirm'), msg, [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      { text: ok, style: 'destructive', onPress: run },
    ]);

  return (
    <Modal visible={chat !== null} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.root} behavior="padding">
        <View style={[s.header, { paddingTop: insets.top + 12 }]}>
          <Text style={s.title}>{L('채팅방 설정', 'Chat settings')}</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={s.link}>{L('닫기', 'Close')}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>{L('이름', 'Name')}</Text>
          <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder={L('채팅 이름', 'Chat name')} placeholderTextColor={C.sub} maxLength={40} />

          <Text style={s.label}>{L('이 채팅방에서 지킬 것', 'Instructions for this chat')}</Text>
          <TextInput
            style={[s.input, s.multi]}
            value={inst}
            onChangeText={setInst}
            placeholder={L('예: 영어 선생님처럼 답해 / 반말로 / 요리 얘기만', 'e.g. act as a tutor / be casual / cooking only')}
            placeholderTextColor={C.sub}
            multiline
            maxLength={500}
          />
          <View style={s.chips}>
            {examples().map((e) => (
              <Pressable key={e} style={s.chip} onPress={() => setInst(e)}>
                <Text style={s.chipText}>{e}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.note}>
            {L('이 방에서 AI에게 묻는 모든 말에 함께 들어가요. 메모리(이름·말투·기억한 내용)는 모든 방이 같이 써요. 여기 적은 게 메모리의 말투·규칙보다 우선해요.',
              'Sent along with every message in this chat. Memory (names, tone, remembered notes) is shared by all chats. These instructions take priority over memory tone and rules.')}
          </Text>

          <Pressable style={s.save} onPress={() => onSave(title, inst)}>
            <Text style={s.saveText}>{L('저장', 'Save')}</Text>
          </Pressable>

          <Text style={s.label}>{L('지난 대화 요약 (세션 메모리)', 'Earlier conversation summary (session memory)')}</Text>
          <View style={s.summaryBox}>
            <Text style={chat?.summary ? s.summaryText : s.note}>
              {chat?.summary ||
                L('아직 없어요. 대화가 길어지면 오래된 부분을 AI가 요약해서 여기에 모아 둬요.', 'Nothing yet. When the chat gets long, the AI summarizes older parts here.')}
            </Text>
          </View>
          <Text style={s.note}>
            {L('AI에게는 최근 대화와 이 요약만 넘어가요. 요약은 폰 안에서 만들고 밖으로 보내지 않아요. 이 방에서만 써요.',
              'The AI only gets recent messages plus this summary. It is made on the phone and never sent out. Used in this chat only.')}
          </Text>
          {chat?.summary ? (
            <Pressable style={s.dangerBtn} onPress={() => confirm(L('요약을 지울까요? 이미 요약된 옛 대화는 AI가 더 이상 기억하지 못해요. 대화 내용은 화면에 남아요.', 'Delete the summary? The AI will no longer remember the older, already-summarized messages. The messages stay on screen.'), L('지우기', 'Delete'), onClearSummary)}>
              <Text style={s.dangerText}>{L('요약 지우기', 'Delete summary')}</Text>
            </Pressable>
          ) : null}

          <View style={s.danger}>
            <Pressable style={s.dangerBtn} onPress={() => confirm(L('이 방의 대화 내용을 모두 지울까요? 방과 설정은 남아요. 되돌릴 수 없어요.', 'Delete all messages in this chat? The chat and its settings stay. This cannot be undone.'), L('지우기', 'Clear'), onClear)}>
              <Text style={s.dangerText}>{L('대화 내용 지우기', 'Clear messages')}</Text>
            </Pressable>
            <Pressable style={s.dangerBtn} onPress={() => confirm(L('이 채팅방과 대화 내용을 모두 삭제할까요? 되돌릴 수 없어요.', 'Delete this chat and all its messages? This cannot be undone.'), L('삭제', 'Delete'), onDelete)}>
              <Text style={s.dangerText}>{L('채팅방 삭제', 'Delete chat')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { color: C.text, fontSize: 20, fontWeight: '700' },
  link: { color: C.accent, fontSize: 15, fontWeight: '600' },
  body: { padding: 16, gap: 10 },
  label: { color: C.sub, fontSize: 13, fontWeight: '700', marginTop: 8 },
  input: { backgroundColor: C.surface, color: C.text, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, borderWidth: 1, borderColor: C.border },
  multi: { minHeight: 110, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { color: C.sub, fontSize: 12 },
  note: { color: C.sub, fontSize: 12, lineHeight: 18 },
  summaryBox: { backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  summaryText: { color: C.text, fontSize: 14, lineHeight: 20 },
  save: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 8 },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  danger: { marginTop: 24, gap: 10, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 16 },
  dangerBtn: { borderWidth: 1, borderColor: C.bad, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  dangerText: { color: C.bad, fontSize: 15, fontWeight: '600' },
});
