import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { checkConfig, CONFIG_FILES, configText, isConfigOverridden, onConfigChange, setConfigOverride, type ConfigFile } from '../config/config';
import { L } from '../i18n';
import { C } from './theme';

// 설정 > 기본 > 초기 설정 파일(2026-12-18 Shawn): 프롬프트·기본 프로필·도구 설명·앱 기본값 md를 내보내고,
// 고친 파일을 가져와 앱에 묶인 기본값을 덮는다. 가져온 파일은 폰 안(kv)에만 저장되고 밖으로 나가지 않는다.
// 내보내기는 사용자가 고른 폴더에 파일을 쓴다(Android 저장소 접근 프레임워크). 네트워크 요청 없음.

const INFO: Record<ConfigFile, { name: [string, string]; what: [string, string] }> = {
  prompts: { name: ['내장 프롬프트', 'Built-in prompts'], what: ['AI에게 주는 규칙·번역·요약 문구', 'Rules, translation and summary text given to the AI'] },
  profile: { name: ['기본 프로필', 'Default profile'], what: ['에이전트 이름·말투 기본값(메모리를 초기화할 때 쓰임)', 'Default agent name and tone (used when memory is reset)'] },
  tools: { name: ['도구 설명', 'Tool descriptions'], what: ['AI에게 보이는 도구·인자 설명', 'Tool and argument descriptions shown to the AI'] },
  settings: { name: ['앱 기본값', 'App defaults'], what: ['번역 켜기, 기록 길이, 언어·단위 기본', 'Translation on/off, history length, default language and units'] },
};
const fileName = (f: ConfigFile) => `mymyai-${f}.md`;

const REASON: Record<string, [string, string]> = {
  too_long: ['파일이 너무 커요(20만 자까지).', 'The file is too large (up to 200,000 characters).'],
  no_sections: ['"## 이름" 덩어리가 하나도 없어요. md 형식을 확인해 주세요.', 'No "## name" sections found. Check the md format.'],
  wrong_file: ['이 종류의 설정 파일이 아닌 것 같아요. 아는 항목이 하나도 없어요.', 'This does not look like this kind of settings file. No known entries found.'],
};

export function ConfigFilesCard() {
  const [, bump] = useState(0);
  const [busy, setBusy] = useState<ConfigFile | null>(null);
  useEffect(() => onConfigChange(() => bump((n) => n + 1)), []);

  const exportFile = async (f: ConfigFile) => {
    const text = configText(f);
    try {
      setBusy(f);
      if (Platform.OS === 'android') {
        const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!perm.granted) return;
        const uri = await FileSystem.StorageAccessFramework.createFileAsync(perm.directoryUri, fileName(f).replace(/\.md$/, ''), 'text/markdown');
        await FileSystem.writeAsStringAsync(uri, text);
        Alert.alert(L('내보냈어요', 'Exported'), L(`고른 폴더에 ${fileName(f)} 파일을 저장했어요.`, `Saved ${fileName(f)} to the folder you chose.`));
      } else {
        await Share.share({ title: fileName(f), message: text });
      }
    } catch (e) {
      Alert.alert(L('내보내지 못했어요', "Couldn't export"), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (f: ConfigFile) => {
    try {
      setBusy(f);
      const r = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true, type: ['text/*', 'application/octet-stream', '*/*'] });
      if (r.canceled || !r.assets[0]) return;
      const text = await FileSystem.readAsStringAsync(r.assets[0].uri);
      const why = checkConfig(f, text);
      if (why) return Alert.alert(L('가져올 수 없어요', "Can't import"), L(REASON[why][0], REASON[why][1]));
      Alert.alert(
        L(`${INFO[f].name[0]} 가져오기`, `Import ${INFO[f].name[1]}`),
        L(
          `"${r.assets[0].name}"(${text.length.toLocaleString()}자)로 바꿀까요? AI 동작이 달라질 수 있으니 믿을 수 있는 파일만 가져오세요. 파일에 없는 항목은 기본값을 그대로 써요.`,
          `Replace with "${r.assets[0].name}" (${text.length.toLocaleString()} characters)? This can change how the AI behaves, so only import files you trust. Entries missing from the file keep their defaults.`,
        ),
        [
          { text: L('취소', 'Cancel'), style: 'cancel' },
          { text: L('가져오기', 'Import'), onPress: () => void setConfigOverride(f, text) },
        ],
      );
    } catch (e) {
      Alert.alert(L('가져올 수 없어요', "Can't import"), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const reset = (f: ConfigFile) =>
    Alert.alert(L('기본값으로', 'Reset to default'), L(`가져온 ${INFO[f].name[0]} 파일을 지우고 앱에 들어 있는 기본값으로 돌아갈까요?`, `Remove the imported ${INFO[f].name[1]} file and go back to the built-in default?`), [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      { text: L('되돌리기', 'Reset'), style: 'destructive', onPress: () => void setConfigOverride(f, null) },
    ]);

  return (
    <View style={s.card}>
      <Text style={s.title}>{L('초기 설정 파일 (md)', 'Setup files (md)')}</Text>
      <Text style={s.sub}>
        {L(
          '내보낸 md 파일을 고쳐서 다시 가져오면 앱을 새로 빌드하지 않고 바꿀 수 있어요. 가져온 파일은 이 폰에만 저장돼요.',
          'Export an md file, edit it, and import it back to change things without rebuilding the app. Imported files stay on this phone.',
        )}
      </Text>
      {CONFIG_FILES.map((f) => {
        const over = isConfigOverridden(f);
        return (
          <View key={f} style={s.row}>
            <View style={s.rowHead}>
              <Text style={s.name}>{L(INFO[f].name[0], INFO[f].name[1])}</Text>
              <View style={[s.badge, over && s.badgeOn]}>
                <Text style={[s.badgeText, over && { color: C.accent }]}>{over ? L('가져온 파일', 'Imported') : L('기본값', 'Default')}</Text>
              </View>
            </View>
            <Text style={s.what}>
              {L(INFO[f].what[0], INFO[f].what[1])} · {fileName(f)}
            </Text>
            <View style={s.btns}>
              <Pressable style={s.btn} disabled={busy !== null} onPress={() => void exportFile(f)}>
                <Text style={s.btnText}>{L('내보내기', 'Export')}</Text>
              </Pressable>
              <Pressable style={s.btn} disabled={busy !== null} onPress={() => void importFile(f)}>
                <Text style={s.btnText}>{L('가져오기', 'Import')}</Text>
              </Pressable>
              {over && (
                <Pressable style={[s.btn, { borderColor: C.bad }]} disabled={busy !== null} onPress={() => reset(f)}>
                  <Text style={[s.btnText, { color: C.bad }]}>{L('기본값으로', 'Reset')}</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, gap: 6 },
  title: { color: C.text, fontSize: 16, fontWeight: '600', marginBottom: 4 },
  sub: { color: C.sub, fontSize: 13, lineHeight: 18 },
  row: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10, marginTop: 6, gap: 4 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { color: C.text, fontSize: 15, fontWeight: '600' },
  what: { color: C.sub, fontSize: 12, lineHeight: 17 },
  badge: { borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 8, paddingVertical: 2 },
  badgeOn: { borderColor: C.accent },
  badgeText: { color: C.sub, fontSize: 11 },
  btns: { flexDirection: 'row', gap: 8, marginTop: 4 },
  btn: { borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 7 },
  btnText: { color: C.text, fontSize: 13 },
});
