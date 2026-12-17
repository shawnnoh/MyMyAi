import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  isLocationOn,
  isWifiAvailable,
  readWifi,
  rssiLevel,
  rssiPercent,
  startWifiScan,
  wifiBand,
  wifiChannel,
  wifiScanResults,
  wifiStandardName,
  type RssiLevel,
  type WifiAp,
  type WifiLink,
} from '../sensors/wifi';
import { openAppSettings, PERMISSIONS, type PermStatus } from '../privacy/permissions';
import { L, useLang } from '../i18n';
import { C } from './theme';

// Wi-Fi 세기 실시간 화면.
// 위: 연결된 Wi-Fi(1초마다 dBm, 최근 60초 그래프, 최저/평균/최고, 대역·채널·속도)
// 아래: 잡히는 Wi-Fi 목록(3초마다 다시 읽고, 30초마다 새로 스캔. Android가 2분에 4번만 허용)
// 기기 상태만 읽고 네트워크 요청은 하지 않는다.

const READ_MS = 1000;
const LIST_MS = 3000;
const SCAN_MS = 30000;
const HISTORY = 60;

const LEVEL_COLOR: Record<RssiLevel, string> = {
  excellent: C.good,
  good: C.good,
  fair: C.warn,
  weak: C.warn,
  poor: C.bad,
};

const levelLabel = (l: RssiLevel) =>
  ({
    excellent: L('아주 좋음', 'Excellent'),
    good: L('좋음', 'Good'),
    fair: L('보통', 'Fair'),
    weak: L('약함', 'Weak'),
    poor: L('매우 약함', 'Poor'),
  })[l];

const levelHint = (l: RssiLevel) =>
  ({
    excellent: L('뭘 해도 충분해요', 'Plenty for anything'),
    good: L('영상 통화·스트리밍 문제없어요', 'Fine for video calls and streaming'),
    fair: L('웹·메시지는 괜찮고 영상은 가끔 끊길 수 있어요', 'OK for web and chat; video may stutter'),
    weak: L('느리거나 자주 끊길 수 있어요', 'May be slow or drop out'),
    poor: L('곧 끊길 수 있어요. 공유기 쪽으로 가 보세요', 'May disconnect soon. Move toward the router'),
  })[l];

export function WifiMeter() {
  useLang();
  const [perm, setPerm] = useState<PermStatus | null>(null);
  const [locOn, setLocOn] = useState(true);
  const [link, setLink] = useState<WifiLink | null>(null);
  const [hist, setHist] = useState<number[]>([]);
  const [aps, setAps] = useState<WifiAp[]>([]);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const lastScan = useRef(0);

  const checkPerm = async () => {
    try {
      setPerm(await PERMISSIONS.location.check());
    } catch {
      setPerm('denied');
    }
    setLocOn(isLocationOn());
  };

  useEffect(() => {
    void checkPerm();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void checkPerm());
    return () => sub.remove();
  }, []);

  // 연결된 Wi-Fi: 1초마다
  useEffect(() => {
    if (!isWifiAvailable()) return;
    const tick = () => {
      const r = readWifi();
      setLink(r);
      if (r.connected && typeof r.rssi === 'number') setHist((h) => [...h.slice(-(HISTORY - 1)), r.rssi!]);
    };
    tick();
    const id = setInterval(tick, READ_MS);
    return () => clearInterval(id);
  }, []);

  // 주변 목록: 3초마다 읽고, 30초마다 새 스캔 요청
  const scan = (manual: boolean) => {
    const ok = startWifiScan();
    lastScan.current = Date.now();
    if (manual) setScanNote(ok ? L('새로 스캔 중… 몇 초 뒤 목록이 바뀌어요', 'Scanning… the list updates in a few seconds') : L('Android가 스캔 횟수를 제한했어요(2분에 4번). 조금 뒤 다시 눌러 주세요', 'Android limited scans (4 per 2 minutes). Try again shortly'));
  };
  useEffect(() => {
    if (perm !== 'granted') return;
    scan(false);
    const tick = () => {
      setAps(wifiScanResults());
      if (Date.now() - lastScan.current >= SCAN_MS) scan(false);
    };
    tick();
    const id = setInterval(tick, LIST_MS);
    return () => clearInterval(id);
  }, [perm]);

  if (!isWifiAvailable()) return <Text style={s.error}>{L('이 기기에서는 Wi-Fi 정보를 읽을 수 없어요.', "Can't read Wi-Fi info on this device.")}</Text>;

  const askPerm = async () => {
    if (perm === 'blocked') return openAppSettings();
    setPerm(await PERMISSIONS.location.request());
  };

  const needPerm = perm !== null && perm !== 'granted';
  const rssi = link?.connected ? link.rssi ?? null : null;
  const lvl = rssi !== null ? rssiLevel(rssi) : null;
  const ch = link?.freqMHz ? wifiChannel(link.freqMHz) : null;
  const std = wifiStandardName(link?.standard);
  const stats = hist.length ? { min: Math.min(...hist), max: Math.max(...hist), avg: Math.round(hist.reduce((a, b) => a + b, 0) / hist.length) } : null;

  const sorted = [...aps].sort((a, b) => b.rssi - a.rssi);
  const sameCh = ch !== null ? aps.filter((a) => wifiChannel(a.freqMHz) === ch && a.bssid !== link?.bssid).length : 0;

  return (
    <View style={{ gap: 12 }}>
      {/* 연결된 Wi-Fi */}
      <View style={s.card}>
        <Text style={s.caption}>{L('연결된 Wi-Fi', 'Connected Wi-Fi')}</Text>
        {!link ? (
          <Text style={s.sub}>{L('읽는 중…', 'Reading…')}</Text>
        ) : !link.enabled ? (
          <Text style={s.error}>{L('Wi-Fi가 꺼져 있어요.', 'Wi-Fi is off.')}</Text>
        ) : !link.connected ? (
          <Text style={s.sub}>{L('연결된 Wi-Fi가 없어요. 아래 목록에서 주변 신호는 볼 수 있어요.', 'Not connected. You can still see nearby networks below.')}</Text>
        ) : (
          <>
            <Text style={s.ssid} numberOfLines={1}>
              {link.ssid ?? L('(이름 숨김 · 위치 권한·위치 켜기 필요)', '(Name hidden · needs location permission and location on)')}
            </Text>
            <View style={s.bigRow}>
              <Text style={[s.big, lvl && { color: LEVEL_COLOR[lvl] }]}>{rssi}</Text>
              <Text style={s.bigUnit}>dBm</Text>
              <View style={{ flex: 1 }} />
              {lvl && (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[s.level, { color: LEVEL_COLOR[lvl] }]}>{levelLabel(lvl)}</Text>
                  <Text style={s.sub}>{rssiPercent(rssi!)}%</Text>
                </View>
              )}
            </View>
            {lvl && <Text style={s.sub}>{levelHint(lvl)}</Text>}
            <Graph values={hist} />
            {stats && (
              <Text style={s.sub}>
                {L(`최근 ${hist.length}초  최저 ${stats.min} · 평균 ${stats.avg} · 최고 ${stats.max} dBm`, `Last ${hist.length}s  min ${stats.min} · avg ${stats.avg} · max ${stats.max} dBm`)}
              </Text>
            )}
            <View style={s.chips}>
              {link.freqMHz ? <Chip text={`${wifiBand(link.freqMHz)}${ch !== null ? ` · ch ${ch}` : ''}`} /> : null}
              {std ? <Chip text={std} /> : null}
              {link.linkMbps && link.linkMbps > 0 ? <Chip text={L(`링크 ${link.linkMbps} Mbps`, `Link ${link.linkMbps} Mbps`)} /> : null}
              {link.rxMbps && link.rxMbps > 0 ? <Chip text={`↓ ${link.rxMbps} · ↑ ${link.txMbps ?? '?'} Mbps`} /> : null}
            </View>
            {ch !== null && perm === 'granted' && aps.length > 0 && (
              <Text style={s.sub}>
                {sameCh === 0
                  ? L('같은 채널을 쓰는 다른 Wi-Fi가 안 보여요', 'No other Wi-Fi seen on the same channel')
                  : L(`같은 채널을 쓰는 다른 Wi-Fi ${sameCh}개`, `${sameCh} other Wi-Fi on the same channel`)}
              </Text>
            )}
          </>
        )}
      </View>

      {/* 잡히는 Wi-Fi 목록 */}
      <View style={s.listHead}>
        <Text style={s.caption}>{L(`잡히는 Wi-Fi${sorted.length ? ` (${sorted.length})` : ''}`, `Nearby Wi-Fi${sorted.length ? ` (${sorted.length})` : ''}`)}</Text>
        {perm === 'granted' && (
          <Pressable onPress={() => scan(true)} hitSlop={8} style={s.scanBtn}>
            <Text style={s.scanText}>{L('다시 스캔', 'Rescan')}</Text>
          </Pressable>
        )}
      </View>
      {scanNote ? <Text style={s.sub}>{scanNote}</Text> : null}

      {needPerm ? (
        <View style={s.card}>
          <Text style={s.sub}>{L('Android는 주변 Wi-Fi 목록과 Wi-Fi 이름을 보려면 위치 권한을 요구해요. 좌표는 쓰지 않아요.', 'Android requires location permission to list nearby Wi-Fi and show network names. No coordinates are used.')}</Text>
          <Pressable style={s.btn} onPress={askPerm}>
            <Text style={s.btnText}>{perm === 'blocked' ? L('설정 열기', 'Open settings') : L('위치 권한 요청', 'Request location permission')}</Text>
          </Pressable>
        </View>
      ) : !locOn ? (
        <Text style={s.error}>{L('폰의 위치(GPS)가 꺼져 있으면 Android가 주변 Wi-Fi 목록을 비워서 줘요. 빠른 설정에서 위치를 켜 주세요.', 'With location turned off, Android returns an empty Wi-Fi list. Turn on Location in quick settings.')}</Text>
      ) : sorted.length === 0 ? (
        <Text style={s.sub}>{L('아직 잡힌 Wi-Fi가 없어요. 몇 초 기다려 보세요.', 'No Wi-Fi found yet. Wait a few seconds.')}</Text>
      ) : (
        <View style={s.list}>
          {sorted.map((a) => {
            const mine = link?.connected && a.bssid === link.bssid;
            const l = rssiLevel(a.rssi);
            const c = wifiChannel(a.freqMHz);
            return (
              <View key={a.bssid} style={[s.ap, mine && s.apMine]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.apName} numberOfLines={1}>
                    {a.secure ? '🔒 ' : ''}
                    {a.ssid ?? L('(숨겨진 네트워크)', '(Hidden network)')}
                    {mine ? L('  · 연결됨', '  · connected') : ''}
                  </Text>
                  <Text style={s.apSub}>
                    {wifiBand(a.freqMHz)}
                    {c !== null ? ` · ch ${c}` : ''}
                    {a.ageSec > 60 ? L(` · ${Math.round(a.ageSec)}초 전`, ` · ${Math.round(a.ageSec)}s ago`) : ''}
                  </Text>
                  <View style={s.meterBg}>
                    <View style={[s.meterFill, { width: `${rssiPercent(a.rssi)}%`, backgroundColor: LEVEL_COLOR[l] }]} />
                  </View>
                </View>
                <Text style={[s.apDbm, { color: LEVEL_COLOR[l] }]}>{a.rssi}</Text>
              </View>
            );
          })}
        </View>
      )}

      <Text style={s.note}>
        {L('연결된 Wi-Fi는 1초마다, 목록은 3초마다 다시 읽어요. Android가 스캔을 2분에 4번만 허용해서 목록은 30초쯤마다 새로워져요. 폰을 들고 걸어 다니면서 신호가 약한 곳을 찾아보세요. 이 정보는 기기 밖으로 나가지 않아요.',
          'Connected Wi-Fi updates every second and the list every 3 seconds. Android allows only 4 scans per 2 minutes, so the list refreshes about every 30 seconds. Walk around with the phone to find weak spots. This info never leaves the device.')}
      </Text>
    </View>
  );
}

// 최근 60초 dBm 막대 그래프(−100 ~ −30)
function Graph({ values }: { values: number[] }) {
  const pad = Array(Math.max(0, HISTORY - values.length)).fill(null) as (number | null)[];
  return (
    <View style={s.graph}>
      {[...pad, ...values].map((v, i) => {
        if (v === null) return <View key={i} style={s.gBar} />;
        const h = Math.max(4, Math.min(100, ((v + 100) / 70) * 100));
        return <View key={i} style={[s.gBar, { height: `${h}%`, backgroundColor: LEVEL_COLOR[rssiLevel(v)] }]} />;
      })}
    </View>
  );
}

function Chip({ text }: { text: string }) {
  return (
    <View style={s.chip}>
      <Text style={s.chipText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: C.border, gap: 10 },
  caption: { color: C.sub, fontSize: 13, fontWeight: '700' },
  ssid: { color: C.text, fontSize: 20, fontWeight: '700' },
  bigRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  big: { color: C.text, fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'], lineHeight: 60 },
  bigUnit: { color: C.sub, fontSize: 16, marginBottom: 8 },
  level: { fontSize: 18, fontWeight: '700' },
  sub: { color: C.sub, fontSize: 13, lineHeight: 18 },
  note: { color: C.sub, fontSize: 12, lineHeight: 18 },
  error: { color: C.warn, fontSize: 14, lineHeight: 20 },
  graph: { height: 64, flexDirection: 'row', alignItems: 'flex-end', gap: 1, backgroundColor: C.surface2, borderRadius: 8, padding: 4 },
  gBar: { flex: 1, borderRadius: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: C.surface2, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { color: C.text, fontSize: 12 },
  listHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  scanBtn: { borderWidth: 1, borderColor: C.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  scanText: { color: C.accent, fontSize: 13, fontWeight: '600' },
  list: { gap: 8 },
  ap: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  apMine: { borderColor: C.accent },
  apName: { color: C.text, fontSize: 15, fontWeight: '600' },
  apSub: { color: C.sub, fontSize: 12 },
  apDbm: { fontSize: 20, fontWeight: '700', minWidth: 44, textAlign: 'right', fontVariant: ['tabular-nums'] },
  meterBg: { height: 5, backgroundColor: C.surface2, borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 3 },
  btn: { backgroundColor: C.accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignSelf: 'flex-start' },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
