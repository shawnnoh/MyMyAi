import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import './src/commands'; // 명령 등록
import { LlamaEngine } from './src/engine/LlamaEngine';
import { MODEL_CATALOG, type ModelEntry } from './src/models/catalog';
import { isDownloaded, isVisionDownloaded, modelPath, visionPath } from './src/models/download';
import { loadSensorPolicy } from './src/registry/sensorPolicy';
import { loadApiKeys, loadToolConfig } from './src/registry/toolConfig';
import { removeOldGeoTable } from './src/store/db';
import { loadMemory } from './src/memory/memory';
import { loadConfigOverrides } from './src/config/config';
import { loadUnits } from './src/settings/units';
import { loadLang } from './src/settings/language';
import { kvGet, kvSet } from './src/store/db';
import { ChatScreen } from './src/ui/ChatScreen';
import { ModelSetupScreen } from './src/ui/ModelSetupScreen';
import { C } from './src/ui/theme';
import { L, useLang } from './src/i18n';
import { appName, SLOGAN } from './src/brand';

type Phase =
  | { name: 'boot' }
  | { name: 'setup' }
  | { name: 'loading'; model: ModelEntry }
  | { name: 'chat'; model: ModelEntry }
  | { name: 'error'; message: string };

export default function App() {
  useLang();
  const engine = useRef(new LlamaEngine()).current;
  const [phase, setPhase] = useState<Phase>({ name: 'boot' });

  const loadModel = async (model: ModelEntry, path: string) => {
    setPhase({ name: 'loading', model });
    try {
      await engine.load(path);
      // 이미지 이해 파일을 받아 두었으면 붙인다. 실패해도 글 대화는 된다
      if (await isVisionDownloaded(model)) await engine.loadVision(visionPath(model)!);
      await kvSet('activeModel', model.id);
      setPhase({ name: 'chat', model });
    } catch (e) {
      setPhase({ name: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  useEffect(() => {
    (async () => {
      await loadSensorPolicy(); // 사용자가 꺼둔 센서는 도구 목록에서 뺀다
      await loadConfigOverrides(); // 설정 > 기본에서 가져온 md(프롬프트·프로필·도구 설명·기본값)
      await loadToolConfig(); // 메뉴 > 도구에서 바꾼 사용 여부·이름·설명·센서 안내
      await loadApiKeys(); // 메뉴 > API 도구의 키
      void removeOldGeoTable(); // 예전 지명표 파일 정리
      await loadUnits(); // 설정 > 기본 > 단위
      await loadLang(); // 설정 > 기본 > 언어
      await loadMemory(); // 대화할 때 깔아둘 메모리(이름, 말투, 기억한 내용)
      const id = await kvGet('activeModel');
      const model = MODEL_CATALOG.find((m) => m.id === id);
      if (model && (await isDownloaded(model))) await loadModel(model, modelPath(model));
      else setPhase({ name: 'setup' });
    })();
    return () => {
      void engine.unload();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Android는 화면이 상태 표시줄·내비게이션 바 아래까지 그려진다(edge-to-edge).
  // 각 화면은 useSafeAreaInsets로 그 높이만큼 여백을 둔다.
  return (
    <SafeAreaProvider>
      <View style={s.root}>
        <StatusBar style="light" />
        {phase.name === 'boot' && <Splash text={L('시작하는 중…', 'Starting…')} />}
        {phase.name === 'loading' && <Splash text={L(`${phase.model.name} 불러오는 중… 처음에는 시간이 조금 걸려요.`, `Loading ${phase.model.name}… The first time takes a little while.`)} />}
        {phase.name === 'setup' && <ModelSetupScreen onReady={loadModel} />}
        {phase.name === 'chat' && (
          <ChatScreen
            engine={engine}
            model={phase.model}
            onSelectModel={(m, path) => void loadModel(m, path)}
          />
        )}
        {phase.name === 'error' && (
          <View style={s.center}>
            <Text style={s.errorTitle}>{L('모델을 불러오지 못했어요', "Couldn't load the model")}</Text>
            <Text style={s.sub}>{phase.message}</Text>
            <Text style={s.link} onPress={() => setPhase({ name: 'setup' })}>
              {L('모델 다시 고르기', 'Choose a model again')}
            </Text>
          </View>
        )}
      </View>
    </SafeAreaProvider>
  );
}

function Splash({ text }: { text: string }) {
  return (
    <View style={s.center}>
      <Image source={require('./assets/brand/tiger.png')} style={s.mascot} resizeMode="contain" />
      <Text style={s.brand}>{appName()}</Text>
      <Text style={s.slogan}>{SLOGAN}</Text>
      <ActivityIndicator color={C.accent} size="large" style={{ marginTop: 18 }} />
      <Text style={s.sub}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  sub: { color: C.sub, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  brand: { color: C.text, fontSize: 34, fontWeight: '800' },
  mascot: { width: 180, height: 180, marginBottom: 4 },
  slogan: { color: C.accent, fontSize: 16, fontWeight: '600', marginTop: -8 },
  errorTitle: { color: C.text, fontSize: 18, fontWeight: '600' },
  link: { color: C.accent, fontSize: 15, marginTop: 8 },
});
