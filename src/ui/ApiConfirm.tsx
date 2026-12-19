import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { L } from '../i18n';
import type { ConfirmDetail } from '../registry/types';
import { C } from './theme';

// API 도구를 부르기 전에 띄우는 확인 창(2026-12-18 Shawn: "호출할 때 확인 창 디자인").
// 어디로(제공자·주소), 무엇을(보낼 값), 무엇이 함께 나가는지, 요금이 나가는지 보여주고 사용자가 고른다.
// 닫기(뒤로 가기·바깥 누르기)는 취소로 친다.

export interface ApiAsk {
  question: string;
  detail: ConfirmDetail;
}

// 인자 이름을 사람이 읽는 말로. 모르는 이름은 그대로 보여준다
const FIELD: Record<string, [string, string]> = {
  query: ['검색어', 'Search'],
  prompt: ['그림 설명', 'Description'],
  size: ['크기', 'Size'],
  edit: ['사진 고치기', 'Edit photo'],
  name: ['이름', 'Name'],
};
const fieldLabel = (k: string) => (FIELD[k] ? L(FIELD[k][0], FIELD[k][1]) : k);
const fieldValue = (k: string, v: string) => (k === 'edit' ? (v === 'true' ? L('예', 'Yes') : L('아니요', 'No')) : v);

export function ApiConfirm({ ask, onAnswer }: { ask: ApiAsk | null; onAnswer: (ok: boolean) => void }) {
  const insets = useSafeAreaInsets();
  const d = ask?.detail;
  return (
    <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => onAnswer(false)} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={() => onAnswer(false)}>
        {/* 시트 안을 눌러도 닫히지 않게 */}
        <Pressable style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
          {d && (
            <>
              <View style={s.handle} />
              <View style={s.head}>
                <View style={s.globe}>
                  <Text style={s.globeText}>🌐</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{L('인터넷으로 보낼까요?', 'Send over the internet?')}</Text>
                  <Text style={s.toolName}>{d.tool}</Text>
                </View>
              </View>

              <ScrollView style={s.body} contentContainerStyle={{ gap: 12 }}>
                <Text style={s.question}>{ask!.question}</Text>

                <View style={s.box}>
                  <Text style={s.label}>{L('받는 곳', 'Goes to')}</Text>
                  <Text style={s.provider}>{d.provider}</Text>
                  <Text style={s.host}>{d.host}</Text>
                </View>

                {d.payload.length > 0 && (
                  <View style={s.box}>
                    <Text style={s.label}>{L('보낼 내용', 'What is sent')}</Text>
                    {d.payload.map(([k, v]) => (
                      <View key={k} style={s.row}>
                        <Text style={s.rowKey}>{fieldLabel(k)}</Text>
                        <Text style={s.rowVal} numberOfLines={6} selectable>
                          {fieldValue(k, v)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={s.box}>
                  <Text style={s.label}>{L('함께 나가는 것', 'Also sent')}</Text>
                  <Text style={s.small}>{d.sends}</Text>
                </View>

                <View style={s.chips}>
                  {d.paid && (
                    <View style={[s.chip, s.chipWarn]}>
                      <Text style={[s.chipText, { color: C.warn }]}>{L('💳 내 API 키로 요금이 나가요', '💳 Your API key is charged')}</Text>
                    </View>
                  )}
                  <View style={s.chip}>
                    <Text style={s.chipText}>{L('📝 송신 기록에 남아요', '📝 Saved in the sent log')}</Text>
                  </View>
                </View>
                {!!d.terms && <Text style={s.terms}>{d.terms}</Text>}
              </ScrollView>

              <View style={s.buttons}>
                <Pressable style={[s.btn, s.cancel]} onPress={() => onAnswer(false)}>
                  <Text style={s.cancelText}>{L('취소', 'Cancel')}</Text>
                </Pressable>
                <Pressable style={[s.btn, s.ok]} onPress={() => onAnswer(true)}>
                  <Text style={s.okText}>{L('보내기', 'Send')}</Text>
                </Pressable>
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 8, maxHeight: '85%', borderTopWidth: 1, borderColor: C.border },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  globe: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  globeText: { fontSize: 22 },
  title: { color: C.text, fontSize: 18, fontWeight: '700' },
  toolName: { color: C.sub, fontSize: 12, marginTop: 2, fontFamily: 'monospace' },
  body: { flexGrow: 0 },
  question: { color: C.text, fontSize: 14, lineHeight: 20 },
  box: { backgroundColor: C.bg, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 12, gap: 4 },
  label: { color: C.sub, fontSize: 12, fontWeight: '600', marginBottom: 2 },
  provider: { color: C.text, fontSize: 16, fontWeight: '600' },
  host: { color: C.accent, fontSize: 13, fontFamily: 'monospace' },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 3 },
  rowKey: { color: C.sub, fontSize: 14, width: 78 },
  rowVal: { color: C.text, fontSize: 14, flex: 1, lineHeight: 20 },
  small: { color: C.text, fontSize: 13, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, paddingVertical: 5 },
  chipWarn: { borderColor: C.warn },
  chipText: { color: C.sub, fontSize: 12 },
  terms: { color: C.sub, fontSize: 12, lineHeight: 17 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cancel: { backgroundColor: C.surface2 },
  cancelText: { color: C.text, fontSize: 16, fontWeight: '600' },
  ok: { backgroundColor: C.accent },
  okText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
