import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FIT_LABEL, fitFor, MODEL_CATALOG, pickRecommended, type ModelEntry } from '../models/catalog';
import { readDeviceSpec, type DeviceSpec } from '../models/device';
import { downloadModel, isDownloaded, modelPath, type DownloadHandle } from '../models/download';
import { C } from './theme';

interface Props {
  onReady: (model: ModelEntry, path: string) => void;
}

export function ModelSetupScreen({ onReady }: Props) {
  const [spec, setSpec] = useState<DeviceSpec | null>(null);
  const [downloaded, setDownloaded] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ got: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handle = useRef<DownloadHandle | null>(null);

  useEffect(() => {
    (async () => {
      setSpec(await readDeviceSpec());
      const state: Record<string, boolean> = {};
      for (const m of MODEL_CATALOG) state[m.id] = await isDownloaded(m);
      setDownloaded(state);
    })();
  }, []);

  if (!spec) {
    return (
      <View style={[s.root, s.center]}>
        <ActivityIndicator color={C.accent} />
        <Text style={s.sub}>기기 사양을 확인하는 중…</Text>
      </View>
    );
  }

  const recommended = pickRecommended(spec.totalRamGB, spec.freeDiskGB);

  const start = async (m: ModelEntry) => {
    setError(null);
    if (downloaded[m.id]) return onReady(m, modelPath(m));
    setActive(m.id);
    setProgress({ got: 0, total: 0 });
    try {
      handle.current = downloadModel(m, (got, total) => setProgress({ got, total }));
      const path = await handle.current.promise;
      setDownloaded((d) => ({ ...d, [m.id]: true }));
      onReady(m, path);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActive(null);
      setProgress(null);
      handle.current = null;
    }
  };

  const pause = async () => {
    await handle.current?.pause();
  };

  return (
    <ScrollView style={s.root} contentContainerStyle={s.content}>
      <Text style={s.title}>나만의AI</Text>
      <Text style={s.sub}>폰 안에서만 동작하는 AI예요. 먼저 이 기기에 맞는 모델을 받아야 해요.</Text>

      <View style={s.specBox}>
        <Text style={s.specText}>{spec.modelName}</Text>
        <Text style={s.sub}>
          RAM {spec.totalRamGB}GB · 남은 저장공간 {spec.freeDiskGB}GB
        </Text>
      </View>

      {MODEL_CATALOG.map((m) => {
        const fit = recommended?.id === m.id ? 'recommended' : fitFor(m, spec.totalRamGB, spec.freeDiskGB);
        const disabled = fit === 'no' || (active !== null && active !== m.id);
        const isActive = active === m.id;
        const pct = progress && progress.total > 0 ? Math.floor((progress.got / progress.total) * 100) : 0;
        return (
          <View key={m.id} style={[s.card, fit === 'recommended' && s.cardRecommended]}>
            <View style={s.row}>
              <Text style={s.modelName}>{m.name}</Text>
              <Text style={[s.badge, fit === 'no' && { color: C.bad }, fit === 'tight' && { color: C.warn }]}>
                {FIT_LABEL[fit]}
              </Text>
            </View>
            <Text style={s.sub}>{m.description}</Text>
            <Text style={s.sub}>
              약 {m.approxSizeGB}GB · {m.license}
            </Text>

            {isActive && progress ? (
              <View style={{ marginTop: 12 }}>
                <View style={s.barBg}>
                  <View style={[s.barFill, { width: `${pct}%` }]} />
                </View>
                <View style={s.row}>
                  <Text style={s.sub}>
                    {pct}% · {(progress.got / 1024 ** 3).toFixed(2)}GB
                  </Text>
                  <Pressable onPress={pause}>
                    <Text style={s.link}>일시정지</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable style={[s.button, disabled && s.buttonOff]} disabled={disabled} onPress={() => start(m)}>
                <Text style={s.buttonText}>{downloaded[m.id] ? '이 모델로 시작' : '다운로드'}</Text>
              </Pressable>
            )}
          </View>
        );
      })}

      {error && <Text style={s.error}>{error}</Text>}
      <Text style={s.footnote}>
        모델 파일은 Hugging Face에서 받아요. 이 다운로드가 앱이 기본으로 하는 유일한 외부 통신이에요. Wi-Fi 사용을
        권장해요.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  content: { padding: 20, paddingTop: 64, gap: 12 },
  title: { color: C.text, fontSize: 28, fontWeight: '700' },
  sub: { color: C.sub, fontSize: 14, lineHeight: 20 },
  specBox: { backgroundColor: C.surface, borderRadius: 12, padding: 14, marginVertical: 8 },
  specText: { color: C.text, fontSize: 16, fontWeight: '600' },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: C.border, gap: 4 },
  cardRecommended: { borderColor: C.accent },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modelName: { color: C.text, fontSize: 18, fontWeight: '600' },
  badge: { color: C.good, fontSize: 13, fontWeight: '600' },
  button: { marginTop: 12, backgroundColor: C.accent, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  buttonOff: { opacity: 0.35 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  barBg: { height: 8, backgroundColor: C.surface2, borderRadius: 4, overflow: 'hidden', marginBottom: 6 },
  barFill: { height: 8, backgroundColor: C.accent },
  link: { color: C.accent, fontSize: 14 },
  error: { color: C.bad, fontSize: 14 },
  footnote: { color: C.sub, fontSize: 12, lineHeight: 18, marginTop: 8 },
});
