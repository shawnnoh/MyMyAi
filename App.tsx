import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import './src/commands'; // 명령 등록
import { LlamaEngine } from './src/engine/LlamaEngine';
import { MODEL_CATALOG, type ModelEntry } from './src/models/catalog';
import { isDownloaded, modelPath } from './src/models/download';
import { kvGet, kvSet } from './src/store/db';
import { ChatScreen } from './src/ui/ChatScreen';
import { ModelSetupScreen } from './src/ui/ModelSetupScreen';
import { C } from './src/ui/theme';

type Phase =
  | { name: 'boot' }
  | { name: 'setup' }
  | { name: 'loading'; model: ModelEntry }
  | { name: 'chat'; model: ModelEntry }
  | { name: 'error'; message: string };

export default function App() {
  const engine = useRef(new LlamaEngine()).current;
  const [phase, setPhase] = useState<Phase>({ name: 'boot' });

  const loadModel = async (model: ModelEntry, path: string) => {
    setPhase({ name: 'loading', model });
    try {
      await engine.load(path);
      await kvSet('activeModel', model.id);
      setPhase({ name: 'chat', model });
    } catch (e) {
      setPhase({ name: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  useEffect(() => {
    (async () => {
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

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      {phase.name === 'boot' && <Splash text="시작하는 중…" />}
      {phase.name === 'loading' && <Splash text={`${phase.model.name} 불러오는 중… 처음에는 시간이 조금 걸려요.`} />}
      {phase.name === 'setup' && <ModelSetupScreen onReady={loadModel} />}
      {phase.name === 'chat' && (
        <ChatScreen
          engine={engine}
          model={phase.model}
          onChangeModel={async () => {
            await engine.unload();
            setPhase({ name: 'setup' });
          }}
        />
      )}
      {phase.name === 'error' && (
        <View style={s.center}>
          <Text style={s.errorTitle}>모델을 불러오지 못했어요</Text>
          <Text style={s.sub}>{phase.message}</Text>
          <Text style={s.link} onPress={() => setPhase({ name: 'setup' })}>
            모델 다시 고르기
          </Text>
        </View>
      )}
    </View>
  );
}

function Splash({ text }: { text: string }) {
  return (
    <View style={s.center}>
      <ActivityIndicator color={C.accent} size="large" />
      <Text style={s.sub}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  sub: { color: C.sub, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  errorTitle: { color: C.text, fontSize: 18, fontWeight: '600' },
  link: { color: C.accent, fontSize: 15, marginTop: 8 },
});
