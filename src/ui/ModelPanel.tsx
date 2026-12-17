import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { FIT_LABEL, fitFor, MODEL_CATALOG, pickRecommended, type ModelEntry } from '../models/catalog';
import { readDeviceSpec, type DeviceSpec } from '../models/device';
import {
  deleteModel,
  deleteVision,
  downloadModel,
  downloadVision,
  isDownloaded,
  isVisionDownloaded,
  modelPath,
  type DownloadHandle,
} from '../models/download';
import { L, useLang } from '../i18n';
import { C } from './theme';

// 모델 다운로드와 선택. 첫 실행 화면과 설정 화면의 "모델" 탭이 함께 쓴다.

interface Props {
  activeModelId?: string | null; // 지금 채팅에 쓰고 있는 모델
  onSelect: (model: ModelEntry, path: string) => void;
  onVisionReady?: (model: ModelEntry) => void; // 이미지 이해 파일을 다 받았을 때
}

export function ModelPanel({ activeModelId, onSelect, onVisionReady }: Props) {
  useLang();
  const [spec, setSpec] = useState<DeviceSpec | null>(null);
  const [downloaded, setDownloaded] = useState<Record<string, boolean>>({});
  const [vision, setVision] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ got: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handle = useRef<DownloadHandle | null>(null);

  const refresh = async () => {
    const state: Record<string, boolean> = {};
    const v: Record<string, boolean> = {};
    for (const m of MODEL_CATALOG) {
      state[m.id] = await isDownloaded(m);
      v[m.id] = await isVisionDownloaded(m);
    }
    setDownloaded(state);
    setVision(v);
  };

  useEffect(() => {
    (async () => {
      setSpec(await readDeviceSpec());
      await refresh();
    })();
    // 화면을 닫으면 받던 모델은 일시정지해 둔다. 다음에 다시 누르면 이어서 받는다.
    return () => {
      void handle.current?.pause();
    };
  }, []);

  if (!spec) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={C.accent} />
        <Text style={s.sub}>{L('기기 사양을 확인하는 중…', 'Checking device specs…')}</Text>
      </View>
    );
  }

  const recommended = pickRecommended(spec.totalRamGB, spec.freeDiskGB);

  const start = async (m: ModelEntry) => {
    setError(null);
    if (downloaded[m.id]) return onSelect(m, modelPath(m));
    setActive(m.id);
    setProgress({ got: 0, total: 0 });
    try {
      handle.current = downloadModel(m, (got, total) => setProgress({ got, total }));
      const path = await handle.current.promise;
      setDownloaded((d) => ({ ...d, [m.id]: true }));
      onSelect(m, path);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActive(null);
      setProgress(null);
      handle.current = null;
    }
  };

  const startVision = async (m: ModelEntry) => {
    setError(null);
    const key = `${m.id}:vision`;
    setActive(key);
    setProgress({ got: 0, total: 0 });
    try {
      handle.current = downloadVision(m, (got, total) => setProgress({ got, total }));
      await handle.current.promise;
      setVision((v) => ({ ...v, [m.id]: true }));
      onVisionReady?.(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActive(null);
      setProgress(null);
      handle.current = null;
    }
  };

  const removeVision = (m: ModelEntry) =>
    Alert.alert(L('이미지 이해 파일 삭제', 'Delete image support file'), L(`약 ${m.vision?.approxSizeMB}MB를 지울까요? 지우면 첨부한 사진을 볼 수 없어요. 지금 쓰는 모델은 다시 불러올 때부터 적용돼요.`, `Delete about ${m.vision?.approxSizeMB}MB? Without it, attached photos can't be seen. The model in use is affected the next time it loads.`), [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      {
        text: L('삭제', 'Delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteVision(m);
          await refresh();
        },
      },
    ]);

  const remove = (m: ModelEntry) =>
    Alert.alert(L('모델 삭제', 'Delete model'), L(`${m.name} 파일(약 ${m.approxSizeGB}GB)을 지울까요? 다시 쓰려면 새로 받아야 해요.`, `Delete ${m.name} (about ${m.approxSizeGB}GB)? You'll need to download it again to use it.`), [
      { text: L('취소', 'Cancel'), style: 'cancel' },
      {
        text: L('삭제', 'Delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteModel(m);
          await refresh();
        },
      },
    ]);

  return (
    <View style={s.root}>
      <View style={s.specBox}>
        <Text style={s.specText}>{spec.modelName}</Text>
        <Text style={s.sub}>
          RAM {spec.totalRamGB}GB · {L('남은 저장공간', 'Free storage')} {spec.freeDiskGB}GB
        </Text>
      </View>

      {MODEL_CATALOG.map((m) => {
        const fit = recommended?.id === m.id ? 'recommended' : fitFor(m, spec.totalRamGB, spec.freeDiskGB);
        const inUse = activeModelId === m.id;
        const isDown = downloaded[m.id];
        const disabled = (!isDown && fit === 'no') || (active !== null && active !== m.id);
        const isActive = active === m.id;
        const pct = progress && progress.total > 0 ? Math.floor((progress.got / progress.total) * 100) : 0;
        return (
          <View key={m.id} style={[s.card, inUse ? s.cardInUse : fit === 'recommended' && s.cardRecommended]}>
            <View style={s.row}>
              <Text style={s.modelName}>{m.name}</Text>
              {inUse ? (
                <Text style={[s.badge, { color: C.accent }]}>{L('사용 중', 'In use')}</Text>
              ) : (
                <Text style={[s.badge, fit === 'no' && { color: C.bad }, fit === 'tight' && { color: C.warn }]}>
                  {FIT_LABEL[fit]}
                </Text>
              )}
            </View>
            <Text style={s.sub}>{m.description}</Text>
            <Text style={s.sub}>
              {L('약', 'About')} {m.approxSizeGB}GB · {m.license} · {isDown ? L('받음', 'Downloaded') : L('받지 않음', 'Not downloaded')}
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
                  <Pressable onPress={() => handle.current?.pause()}>
                    <Text style={s.link}>{L('일시정지', 'Pause')}</Text>
                  </Pressable>
                </View>
              </View>
            ) : inUse ? null : (
              <View style={s.buttons}>
                <Pressable style={[s.button, disabled && s.buttonOff]} disabled={disabled} onPress={() => start(m)}>
                  <Text style={s.buttonText}>{isDown ? L('이 모델 사용', 'Use this model') : L('다운로드', 'Download')}</Text>
                </Pressable>
                {isDown && (
                  <Pressable style={s.buttonGhost} disabled={active !== null} onPress={() => remove(m)}>
                    <Text style={[s.buttonText, { color: C.bad }]}>{L('삭제', 'Delete')}</Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* 이미지 이해 파일: 모델을 받은 뒤에만 받을 수 있다 */}
            {isDown && m.vision && (
              <View style={s.visionRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.visionTitle}>🖼️ {L('이미지 이해', 'Image understanding')} {vision[m.id] ? L('· 받음', '· Downloaded') : ''}</Text>
                  <Text style={s.sub}>
                    {active === `${m.id}:vision` && progress
                      ? L(`받는 중 ${progress.total > 0 ? Math.floor((progress.got / progress.total) * 100) : 0}% · ${(progress.got / 1024 ** 2).toFixed(0)}MB`, `Downloading ${progress.total > 0 ? Math.floor((progress.got / progress.total) * 100) : 0}% · ${(progress.got / 1024 ** 2).toFixed(0)}MB`)
                      : L(`첨부한 사진을 보려면 필요해요 · 약 ${m.vision.approxSizeMB}MB`, `Needed to see attached photos · about ${m.vision.approxSizeMB}MB`)}
                  </Text>
                </View>
                {active === `${m.id}:vision` ? (
                  <Pressable onPress={() => handle.current?.pause()}>
                    <Text style={s.link}>{L('일시정지', 'Pause')}</Text>
                  </Pressable>
                ) : vision[m.id] ? (
                  <Pressable disabled={active !== null} onPress={() => removeVision(m)}>
                    <Text style={[s.link, { color: C.bad }]}>{L('삭제', 'Delete')}</Text>
                  </Pressable>
                ) : (
                  <Pressable disabled={active !== null} onPress={() => startVision(m)}>
                    <Text style={[s.link, active !== null && { opacity: 0.35 }]}>{L('받기', 'Get')}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })}

      {error && <Text style={s.error}>{error}</Text>}
      <Text style={s.footnote}>
        {L('모델 파일은 Hugging Face에서 받아요. 이 다운로드가 앱이 기본으로 하는 유일한 외부 통신이에요. Wi-Fi 사용을 권장해요. 받는 중에 화면을 닫으면 일시정지되고, 다시 누르면 이어서 받아요.', 'Model files are downloaded from Hugging Face. This download is the only network traffic the app makes by default. Wi-Fi is recommended. Closing the screen pauses the download, and tapping again resumes it.')}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 12 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 40 },
  sub: { color: C.sub, fontSize: 14, lineHeight: 20 },
  specBox: { backgroundColor: C.surface, borderRadius: 12, padding: 14 },
  specText: { color: C.text, fontSize: 16, fontWeight: '600' },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: C.border, gap: 4 },
  cardRecommended: { borderColor: C.good },
  cardInUse: { borderColor: C.accent },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modelName: { color: C.text, fontSize: 18, fontWeight: '600' },
  badge: { color: C.good, fontSize: 13, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
  button: { flex: 1, backgroundColor: C.accent, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  buttonGhost: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
  },
  buttonOff: { opacity: 0.35 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  barBg: { height: 8, backgroundColor: C.surface2, borderRadius: 4, overflow: 'hidden', marginBottom: 6 },
  barFill: { height: 8, backgroundColor: C.accent },
  link: { color: C.accent, fontSize: 14, fontWeight: '600' },
  visionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  visionTitle: { color: C.text, fontSize: 14, fontWeight: '600' },
  error: { color: C.bad, fontSize: 14 },
  footnote: { color: C.sub, fontSize: 12, lineHeight: 18, marginTop: 4 },
});
