import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  addNote,
  deleteNote,
  getMemory,
  MAX_NOTES,
  onMemoryChange,
  PROFILE_FIELDS,
  resetMemory,
  setNoteType,
  setProfile,
  updateNote,
  type MemoryNote,
  type MemoryState,
  type ProfileKey,
} from '../memory/memory';
import { L, useLang } from '../i18n';
import { C } from './theme';

// 설정 > 메모리 탭. 대화할 때마다 깔리는 기억(이름, 말투, 기억한 내용)을 보고 고치고 지운다.

function ProfileRow({ k, label, hint, value }: { k: ProfileKey; label: string; hint: string; value: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const dirty = text.trim() !== value;
  return (
    <View style={s.profileRow}>
      <Text style={s.profileLabel}>{label}</Text>
      <TextInput
        style={s.input}
        value={text}
        onChangeText={setText}
        placeholder={k === 'user_name' && !value ? L('폰에서 이름을 찾지 못했어요. 직접 입력해 주세요', "Couldn't find your name on the phone. Please type it in") : hint}
        placeholderTextColor={C.sub}
        onSubmitEditing={() => dirty && void setProfile(k, text)}
        onBlur={() => dirty && void setProfile(k, text)}
        returnKeyType="done"
        maxLength={60}
      />
    </View>
  );
}

function NoteRow({ note }: { note: MemoryNote }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  useEffect(() => setText(note.text), [note.text]);

  const save = () => {
    setEditing(false);
    if (text.trim() !== note.text) void updateNote(note.id, text);
  };
  const remove = () =>
    Alert.alert(L('이 기억을 지울까요?', 'Delete this memory?'), note.text, [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      { text: L('지우기', 'Delete'), style: 'destructive', onPress: () => void deleteNote(note.id) },
    ]);

  return (
    <View style={s.note}>
      {editing ? (
        <TextInput
          style={[s.input, s.noteInput]}
          value={text}
          onChangeText={setText}
          onBlur={save}
          onSubmitEditing={save}
          autoFocus
          multiline
          maxLength={200}
        />
      ) : (
        <Pressable style={{ flex: 1 }} onPress={() => setEditing(true)}>
          <Text style={s.noteText}>{note.text}</Text>
          <Text style={s.noteMeta}>
            {note.source === 'chat' ? L('대화 중 저장', 'Saved in chat') : L('직접 입력', 'Added by you')} · {new Date(note.createdAt).toLocaleDateString()}
          </Text>
        </Pressable>
      )}
      {!editing && (
        // 규칙은 "항상 지킬 것", 사실은 "알고 있을 것". 눌러서 바꾼다
        <Pressable
          onPress={() => void setNoteType(note.id, note.type === 'rule' ? 'fact' : 'rule')}
          hitSlop={8}
          style={[s.typeBadge, note.type === 'rule' && s.typeRule]}
        >
          <Text style={[s.typeText, note.type === 'rule' && { color: C.accent }]}>{note.type === 'rule' ? L('규칙', 'Rule') : L('사실', 'Fact')}</Text>
        </Pressable>
      )}
      <Pressable onPress={remove} hitSlop={10}>
        <Text style={s.delete}>{L('삭제', 'Delete')}</Text>
      </Pressable>
    </View>
  );
}

export function MemoryPanel() {
  useLang();
  const [mem, setMem] = useState<MemoryState>(getMemory);
  const [draft, setDraft] = useState('');
  useEffect(() => onMemoryChange(setMem), []);

  const add = async () => {
    const r = await addNote(draft, 'user');
    if (!r.ok && r.reason) Alert.alert(L('저장하지 못했어요', "Couldn't save"), r.reason);
    else setDraft('');
  };

  const reset = () =>
    Alert.alert(L('프로필을 기본값으로 되돌릴까요?', 'Reset profile to defaults?'), L('에이전트 이름, 내 이름, 말투가 처음 값으로 돌아가요. 기억한 내용은 그대로 둬요.', 'Agent name, your name and tone go back to the defaults. Saved memories stay.'), [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      { text: L('되돌리기', 'Reset'), onPress: () => void resetMemory(true) },
    ]);

  return (
    <View style={{ gap: 12 }}>
      <Text style={s.intro}>
        {L('대화할 때마다 AI가 이 내용을 기억하고 답에 반영해요. 폰 안에만 저장되고 밖으로 나가지 않아요.', 'The AI remembers this in every chat and uses it in its answers. It is stored only on your phone and never leaves it.')}
      </Text>

      <View style={s.card}>
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{L('기본 정보', 'Profile')}</Text>
          <Pressable onPress={reset} hitSlop={10}>
            <Text style={s.link}>{L('기본값으로', 'Reset')}</Text>
          </Pressable>
        </View>
        {PROFILE_FIELDS.map((f) => (
          <ProfileRow key={f.key} k={f.key} label={f.label} hint={f.hint} value={mem.profile[f.key]} />
        ))}
      </View>

      <View style={s.card}>
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{L('기억한 내용', 'Memories')}</Text>
          <Text style={s.count}>
            {mem.notes.length}/{MAX_NOTES}
          </Text>
        </View>
        {mem.notes.length === 0 && (
          <Text style={s.empty}>{L('아직 없어요. 대화 중에 "커피는 디카페인 좋아한다고 기억해"처럼 말하거나 아래에서 직접 넣어 보세요.', 'Nothing yet. In chat, say something like "remember that I like decaf coffee", or add one below.')}</Text>
        )}
        {mem.notes.map((n) => (
          <NoteRow key={n.id} note={n} />
        ))}
        <View style={s.addRow}>
          <TextInput
            style={[s.input, { flex: 1 }]}
            value={draft}
            onChangeText={setDraft}
            placeholder={L('기억할 내용 추가', 'Add something to remember')}
            placeholderTextColor={C.sub}
            onSubmitEditing={() => void add()}
            returnKeyType="done"
            maxLength={200}
          />
          <Pressable style={[s.addBtn, !draft.trim() && { opacity: 0.4 }]} disabled={!draft.trim()} onPress={() => void add()}>
            <Text style={s.addText}>{L('추가', 'Add')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  intro: { color: C.sub, fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: C.surface, borderRadius: 12, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  link: { color: C.accent, fontSize: 13, fontWeight: '600' },
  count: { color: C.sub, fontSize: 13 },
  profileRow: { gap: 4 },
  profileLabel: { color: C.sub, fontSize: 12, fontWeight: '600' },
  input: {
    backgroundColor: C.surface2,
    color: C.text,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  noteInput: { flex: 1, minHeight: 40 },
  noteText: { color: C.text, fontSize: 15, lineHeight: 21 },
  noteMeta: { color: C.sub, fontSize: 11, marginTop: 2 },
  typeBadge: { borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, marginTop: 2 },
  typeRule: { borderColor: C.accent },
  typeText: { color: C.sub, fontSize: 11, fontWeight: '600' },
  delete: { color: C.bad, fontSize: 13, fontWeight: '600', paddingTop: 2 },
  empty: { color: C.sub, fontSize: 13, lineHeight: 19 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 },
  addBtn: { backgroundColor: C.accent, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10 },
  addText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
