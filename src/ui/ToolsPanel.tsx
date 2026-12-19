import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { defaultToolSensors, listCommands } from '../registry/registry';
import type { Command } from '../registry/types';
import {
  ALIAS_RE,
  ANY_SENSOR,
  BUILTIN_TOOLS,
  DESCRIPTION_MAX,
  getApiKey,
  getOverride,
  isToolEnabled,
  onToolConfigChange,
  resetAllTools,
  resetTool,
  setApiKey,
  setToolOverride,
} from '../registry/toolConfig';
import { sensorCatalog } from '../agent/capabilities';
import { L, useLang } from '../i18n';
import { C } from './theme';

// 메뉴 > 도구. 코드에 등록된 도구마다 사용함/사용 안 함, 호출 이름, 설명, 함께 넣을 센서 안내를 고친다.
// 바꾼 값만 저장하고(toolConfig), 기본값으로 되돌릴 수 있다. 새 도구를 만들 수는 없다(원칙 4).
// 메뉴 > API 도구도 같은 화면(api)이다. 다른 점: 기본 꺼짐, 키 칸, 어디로 무엇이 나가는지 표시.

// 대략적인 토큰 수(Gemma 토크나이저 기준 한글 약 1.6자, 영문 약 3.5자에 1토큰). 실제 값은 하네스로 잰다
function approxTokens(text: string) {
  const ko = (text.match(/[가-힣]/g) ?? []).length;
  return Math.round(ko / 1.6 + (text.length - ko) / 3.5);
}

function ToolRow({ cmd, all }: { cmd: Command<any>; all: Command<any>[] }) {
  const o = getOverride(cmd.name);
  const enabled = isToolEnabled(cmd.name);
  const [open, setOpen] = useState(false);
  const [alias, setAlias] = useState(o.alias ?? '');
  const [desc, setDesc] = useState(o.description ?? cmd.description);
  const defSensors = defaultToolSensors(cmd.name);
  const [sensors, setSensors] = useState<string[]>(o.sensors ?? defSensors);
  const [apiKey, setKey] = useState(getApiKey(cmd.name));
  const savedKey = getApiKey(cmd.name);
  const api = cmd.api;
  const catalog = useMemo(sensorCatalog, []);

  // 저장된 값이 바뀌면(기본값으로 되돌리기 등) 입력칸도 맞춘다
  useEffect(() => {
    setAlias(o.alias ?? '');
    setDesc(o.description ?? cmd.description);
    setSensors(o.sensors ?? defSensors);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.alias, o.description, o.sensors?.join(',')]);

  const shownName = o.alias || cmd.name;
  const changed = Boolean(o.alias || o.description || o.sensors);

  const aliasError = (() => {
    const a = alias.trim();
    if (!a || a === cmd.name) return null;
    if (!ALIAS_RE.test(a)) return L('영문으로 시작하고 영문·숫자·_만, 2~40자', 'Start with a letter; letters, digits and _ only, 2–40 chars');
    const clash = all.some((c) => c.name !== cmd.name && (c.name === a || getOverride(c.name).alias === a));
    return clash ? L('다른 도구와 이름이 겹쳐요', 'Another tool already uses this name') : null;
  })();

  const save = async () => {
    if (aliasError) return Alert.alert(L('호출 이름을 확인해 주세요', 'Check the call name'), aliasError);
    const a = alias.trim();
    const d = desc.trim();
    if (!d) return Alert.alert(L('설명이 비어 있어요', 'The description is empty'), L('비우려면 기본값으로 되돌려 주세요.', 'Use Reset to go back to the default.'));
    const same = (x: string[], y: string[]) => x.length === y.length && x.every((k) => y.includes(k));
    await setToolOverride(cmd.name, {
      alias: a && a !== cmd.name ? a : undefined,
      description: d !== cmd.description ? d : undefined,
      sensors: same(sensors, defSensors) ? undefined : sensors,
    });
    if (api && apiKey.trim() !== savedKey) await setApiKey(cmd.name, apiKey);
    setOpen(false);
  };

  const toggle = (v: boolean) => {
    if (!api) return void setToolOverride(cmd.name, { enabled: v ? undefined : false });
    if (v && api.keyRequired && !savedKey) {
      setOpen(true);
      return Alert.alert(L('API 키가 필요해요', 'An API key is needed'), L('아래 키 칸에 넣고 저장한 뒤 켜 주세요.', 'Enter it in the key field below, save, then turn it on.'));
    }
    void setToolOverride(cmd.name, { enabled: v ? true : undefined }); // API 도구는 꺼짐이 기본
  };

  const reset = () =>
    Alert.alert(L('이 도구를 기본값으로 되돌릴까요?', 'Reset this tool to its defaults?'), shownName, [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      { text: L('되돌리기', 'Reset'), onPress: () => void resetTool(cmd.name) },
    ]);

  // Any는 다른 센서와 같이 고르지 않는다(Any를 누르면 나머지를 비우고, 다른 센서를 누르면 Any를 뺀다)
  const toggleSensor = (key: string) =>
    setSensors((cur) => {
      if (key === ANY_SENSOR) return cur.includes(ANY_SENSOR) ? [] : [ANY_SENSOR];
      const rest = cur.filter((k) => k !== ANY_SENSOR);
      return rest.includes(key) ? rest.filter((k) => k !== key) : [...rest, key];
    });
  const nameOf = (k: string) => (k === ANY_SENSOR ? 'Any' : (catalog.find((c) => c.key === k)?.name ?? k));
  const isAny = sensors.includes(ANY_SENSOR);
  const sensorNames = sensors.map(nameOf).join(', ');

  return (
    <View style={[s.tool, !enabled && s.off]}>
      <View style={s.toolHead}>
        <Pressable style={{ flex: 1 }} onPress={() => setOpen((v) => !v)}>
          <Text style={s.toolName}>
            {shownName}
            {changed ? <Text style={s.changed}>  {L('수정됨', 'edited')}</Text> : null}
          </Text>
          {o.alias ? <Text style={s.meta}>{L('원래 이름', 'Original')}: {cmd.name}</Text> : null}
          <Text style={s.meta} numberOfLines={open ? undefined : 2}>
            {o.description ?? cmd.description}
          </Text>
          <Text style={s.meta}>
            {api ? `${api.provider} · ${api.host}${api.keyRequired ? (savedKey ? L(' · 키 있음', ' · key saved') : L(' · 키 없음', ' · no key')) : ''}
` : ''}
            {L('센서', 'Sensors')}: {(o.sensors ?? defSensors).length ? (o.sensors ?? defSensors).map(nameOf).join(', ') : L('없음', 'none')} · ≈{approxTokens(o.description ?? cmd.description)} {L('토큰', 'tokens')}
          </Text>
        </Pressable>
        <Switch value={enabled} onValueChange={toggle} />
      </View>

      {open && (
        <View style={s.editor}>
          {api && (
            <>
              <Text style={s.label}>{L('밖으로 나가는 것', 'What leaves the phone')}</Text>
              <Text style={s.hint}>
                {api.host}: {L(api.sends[0], api.sends[1])}. {L('부를 때마다 확인 창으로 묻고 송신 기록에 남겨요.', 'You are asked every time, and each call is logged.')}
                {api.terms ? ` ${L(api.terms[0], api.terms[1])}` : ''}
              </Text>
              <Text style={s.label}>{L('API 키', 'API key')}{api.keyRequired ? '' : L(' (필요 없음)', ' (not needed)')}</Text>
              <TextInput
                style={s.input}
                value={apiKey}
                onChangeText={setKey}
                placeholder={api.keyRequired ? L('키를 붙여 넣기', 'Paste your key') : L('비워 두기', 'Leave empty')}
                placeholderTextColor={C.sub}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              {api.keyHint ? <Text style={s.hint}>{L(api.keyHint[0], api.keyHint[1])} {L('키는 이 폰에만 저장되고 AI에게 보이지 않아요.', 'The key stays on this phone and is never shown to the AI.')}</Text> : null}
            </>
          )}
          <Text style={s.label}>{L('호출 이름', 'Call name')}</Text>
          <TextInput
            style={s.input}
            value={alias}
            onChangeText={setAlias}
            placeholder={cmd.name}
            placeholderTextColor={C.sub}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={40}
          />
          {aliasError ? <Text style={s.error}>{aliasError}</Text> : <Text style={s.hint}>{L('비우면 원래 이름을 써요', 'Leave empty to use the original name')}</Text>}

          <Text style={s.label}>{L('설명 (AI가 이 도구를 고르는 기준)', 'Description (how the AI decides to use it)')}</Text>
          <TextInput style={[s.input, s.desc]} value={desc} onChangeText={setDesc} multiline maxLength={DESCRIPTION_MAX} textAlignVertical="top" />
          <Text style={s.hint}>
            {desc.length}/{DESCRIPTION_MAX}{L('자', ' chars')} · ≈{approxTokens(desc)} {L('토큰', 'tokens')} · {L('짧을수록 답이 빨라요', 'Shorter is faster')}
          </Text>

          <Text style={s.label}>{L('함께 넣을 센서 안내', 'Sensor notes to include')}</Text>
          <View style={s.chips}>
            {[{ key: ANY_SENSOR, name: 'Any' }, ...catalog].map((c) => {
              const on = sensors.includes(c.key);
              return (
                <Pressable key={c.key} style={[s.chip, on && s.chipOn]} onPress={() => toggleSensor(c.key)}>
                  <Text style={[s.chipText, on && { color: C.text }]}>{c.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={s.hint}>
            {isAny
              ? L('Any: 요청 문장에 맞는 센서의 상태와 안내만 그때그때 넣어요(예: "아기 울면 알려줘" → 마이크).', 'Any: only sensors that match the request are included (e.g. "tell me if the baby cries" → microphone).')
              : sensorNames
                ? L(`이 도구가 쓰일 때 ${sensorNames}의 상태와 안내가 함께 들어가요.`, `When this tool is used, notes on ${sensorNames} are included.`)
                : L('센서 안내 없이 들어가요.', 'No sensor notes are included.')}{' '}
            {L('센서 사용 자체를 막으려면 설정 > 센서·권한에서 꺼요.', 'To block a sensor itself, turn it off in Settings > Sensors.')}
          </Text>

          <View style={s.actions}>
            <Pressable onPress={reset} hitSlop={8}>
              <Text style={s.link}>{L('기본값으로', 'Reset')}</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Text style={s.cancel}>{L('닫기', 'Close')}</Text>
              </Pressable>
              <Pressable style={s.saveBtn} onPress={() => void save()}>
                <Text style={s.saveText}>{L('저장', 'Save')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

export function ToolsPanel({ api = false }: { api?: boolean }) {
  useLang();
  const [, setTick] = useState(0);
  useEffect(() => onToolConfigChange(() => setTick((t) => t + 1)), []);
  const os = Platform.OS === 'ios' ? 'ios' : 'android';
  const tools = listCommands().filter((c) => !c.hidden && !BUILTIN_TOOLS.has(c.name) && c.platforms.includes(os) && Boolean(c.api) === api); // 알림 같은 내장 기능은 목록에 없다
  const on = tools.filter((c) => isToolEnabled(c.name)).length;

  const resetAll = () =>
    Alert.alert(L('모든 도구를 기본값으로 되돌릴까요?', 'Reset all tools to defaults?'), L('사용 여부, 호출 이름, 설명, 센서 안내가 처음 값으로 돌아가요.', 'On/off, call names, descriptions and sensor notes go back to the defaults.'), [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      { text: L('되돌리기', 'Reset'), style: 'destructive', onPress: () => void resetAllTools(tools.map((c) => c.name)) },
    ]);

  return (
    <View style={{ gap: 12 }}>
      <Text style={s.intro}>
        {api
          ? L(
              '인터넷으로 외부 서비스를 부르는 도구예요. 처음엔 모두 꺼져 있고, 켠 도구만 AI에게 보여요. 부를 때마다 무엇을 어디로 보내는지 묻고, 보낸 것은 송신 기록에 남아요. 키는 이 폰에만 저장돼요.',
              'Tools that call outside services over the internet. All start turned off; only tools you turn on are shown to the AI. You are asked every time what goes where, and every send is logged. Keys stay on this phone.',
            )
          : L(
          'AI가 쓸 수 있는 폰 기능 목록이에요. 끄면 AI에게 보이지 않아요. 설명은 AI가 도구를 고르는 기준이라 바꾸면 정확도와 속도가 달라져요. 질문마다 관련된 도구만 골라서 넣어요.',
          'Phone features the AI can use. Turned-off tools are hidden from the AI. The description is how the AI chooses a tool, so editing it changes accuracy and speed. Only tools related to each question are sent.',
        )}
      </Text>
      <View style={s.headRow}>
        <Text style={s.count}>
          {L('사용 중', 'On')} {on}/{tools.length}
        </Text>
        <Pressable onPress={resetAll} hitSlop={8}>
          <Text style={s.link}>{L('전체 기본값으로', 'Reset all')}</Text>
        </Pressable>
      </View>
      {tools.map((c) => (
        <ToolRow key={c.name} cmd={c} all={tools} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  intro: { color: C.sub, fontSize: 13, lineHeight: 19 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { color: C.sub, fontSize: 13 },
  link: { color: C.accent, fontSize: 13, fontWeight: '600' },
  tool: { backgroundColor: C.surface, borderRadius: 12, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border },
  off: { opacity: 0.55 },
  toolHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  toolName: { color: C.text, fontSize: 15, fontWeight: '700' },
  changed: { color: C.warn, fontSize: 11, fontWeight: '600' },
  meta: { color: C.sub, fontSize: 12, lineHeight: 17, marginTop: 2 },
  editor: { gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 },
  label: { color: C.sub, fontSize: 12, fontWeight: '700', marginTop: 6 },
  input: { backgroundColor: C.surface2, color: C.text, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  desc: { minHeight: 120, fontSize: 14, lineHeight: 20 },
  hint: { color: C.sub, fontSize: 11, lineHeight: 16 },
  error: { color: C.bad, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  chipOn: { backgroundColor: C.surface2, borderColor: C.accent },
  chipText: { color: C.sub, fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  cancel: { color: C.sub, fontSize: 14, fontWeight: '600' },
  saveBtn: { backgroundColor: C.accent, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
  saveText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
