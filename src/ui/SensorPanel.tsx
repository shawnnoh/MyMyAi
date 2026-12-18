import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  Accelerometer,
  Barometer,
  DeviceMotion,
  Gyroscope,
  LightSensor,
  Magnetometer,
  Pedometer,
} from 'expo-sensors';
import { bluetoothState } from '../commands/ble';
import { nfcState } from '../sensors/nfc';
import { isProximityAvailable } from '../sensors/proximity';
import { isTorchAvailable } from '../sensors/torch';
import { isPitchAvailable } from '../sensors/pitch';
import { isWifiAvailable, isWifiEnabled } from '../sensors/wifi';
import { COMMAND_LABEL } from '../commands/labels';
import { openAppSettings, PERMISSIONS, type PermissionKind, type PermStatus } from '../privacy/permissions';
import { listCommands } from '../registry/registry';
import { isSensorAllowed, setSensorAllowed } from '../registry/sensorPolicy';
import { SensorLiveView, type LiveSensorKey } from './SensorLiveView';
import { L, isEn, useLang } from '../i18n';
import { C } from './theme';

// 하드웨어 센서와 데이터 접근 목록, 권한 설정.
// - 있음/없음: 이 기기에 그 센서가 있는지
// - OS 권한: Android가 앱에 허용했는지. 필요한 항목은 여기서 바로 요청할 수 있다
// - AI 사용: 사용자가 AI에게 이 센서를 쓰게 할지. 끄면 그 센서를 쓰는 명령이 도구 목록에서 빠진다
// - 누르면 실시간 값 화면으로 간다(값을 읽을 수 있는 센서만)

type Availability = 'yes' | 'no' | 'off' | 'unknown' | 'not_in_app';

interface Item {
  key: string;
  nameKo: string;
  nameEn: string;
  subKo?: string; // 한국어 화면에서 영어 이름 옆에 붙는 설명
  subEn?: string; // 영어 화면에서 이름 밑에 보이는 설명
  group: 'motion' | 'environment' | 'other' | 'data' | 'planned';
  check: () => Promise<Availability>;
  permission?: PermissionKind;
  live?: LiveSensorKey;
  androidOnly?: boolean; // iOS에는 앱이 쓸 수 있는 방법이 없어서 목록에서 뺀다
}

const fromSensor = (s: { isAvailableAsync: () => Promise<boolean> }) => async (): Promise<Availability> => {
  try {
    return (await s.isAvailableAsync()) ? 'yes' : 'no';
  } catch {
    return 'unknown';
  }
};

const ALL_ITEMS: Item[] = [
  // 움직임
  { key: 'accelerometer', nameKo: '가속도계', nameEn: 'Accelerometer', group: 'motion', check: fromSensor(Accelerometer), live: 'accelerometer' },
  { key: 'gyroscope', nameKo: '자이로스코프', nameEn: 'Gyroscope', group: 'motion', check: fromSensor(Gyroscope), live: 'gyroscope' },
  { key: 'magnetometer', nameKo: '지자기 센서', nameEn: 'Magnetometer', group: 'motion', check: fromSensor(Magnetometer), live: 'magnetometer' },
  { key: 'rotation_vector', nameKo: '자세(회전 벡터)', nameEn: 'Rotation Vector', group: 'motion', check: fromSensor(DeviceMotion), live: 'rotation_vector' },
  { key: 'pedometer', nameKo: '걸음 수', nameEn: 'Step Counter', group: 'motion', check: fromSensor(Pedometer), permission: 'activity', live: 'pedometer' },
  // 환경
  { key: 'barometer', nameKo: '기압계', nameEn: 'Barometer', group: 'environment', check: fromSensor(Barometer), live: 'barometer' },
  { key: 'light', nameKo: '조도 센서', nameEn: 'Ambient Light', group: 'environment', check: fromSensor(LightSensor), live: 'light' },
  // 기타 하드웨어
  {
    key: 'bluetooth_le',
    nameKo: '블루투스(BLE)',
    nameEn: 'Bluetooth LE',
    group: 'other',
    permission: 'bluetooth',
    live: 'bluetooth_le',
    check: async () => {
      const st = await bluetoothState();
      return st === 'on' ? 'yes' : st === 'off' ? 'off' : st === 'unsupported' ? 'no' : 'unknown';
    },
  },
  { key: 'flashlight', nameKo: '손전등', nameEn: 'Flashlight', subEn: 'Camera flash', subKo: '카메라 플래시', group: 'other', check: async () => (isTorchAvailable() ? 'yes' : 'no'), live: 'flashlight' },
  {
    key: 'wifi',
    nameKo: 'Wi-Fi 신호',
    nameEn: 'Wi-Fi Signal',
    subEn: 'Live strength and nearby networks',
    subKo: '실시간 세기·주변 목록',
    group: 'other',
    permission: 'location',
    live: 'wifi',
    androidOnly: true, // iOS는 주변 Wi-Fi 스캔·신호 세기를 앱에 주지 않는다
    check: async () => (!isWifiAvailable() ? 'no' : isWifiEnabled() ? 'yes' : 'off'),
  },
  { key: 'battery', nameKo: '배터리', nameEn: 'Battery', group: 'other', check: async () => 'yes', live: 'battery' },
  // 데이터 접근
  { key: 'calendar', nameKo: '캘린더', nameEn: 'Calendar', subEn: 'Read-only', subKo: '읽기 전용', group: 'data', permission: 'calendar', check: async () => 'yes', live: 'calendar' },
  { key: 'gnss', nameKo: '위성 위치(GPS)', nameEn: 'GPS', subEn: 'Coordinates only, no address lookup', subKo: '좌표만, 주소 변환 안 함', group: 'other', permission: 'location', check: async () => 'yes', live: 'gnss' },
  { key: 'microphone', nameKo: '마이크', nameEn: 'Microphone', subEn: 'Sound level only, no recording saved', subKo: '소리 크기만, 녹음 저장 안 함', group: 'other', permission: 'microphone', check: async () => 'yes', live: 'microphone' },
  { key: 'tuner', nameKo: '튜너(음 높이)', nameEn: 'Tuner', subEn: 'Note name, Hz and cents from the mic', subKo: '마이크로 음 이름·Hz·센트', group: 'other', permission: 'microphone', check: async () => (isPitchAvailable() ? 'yes' : 'no'), live: 'tuner' },
  { key: 'camera', nameKo: '카메라', nameEn: 'Camera', subEn: 'In-app camera, only when you shoot', subKo: '앱 안 카메라, 직접 찍을 때만', group: 'other', permission: 'camera', check: async () => 'yes', live: 'camera' },
  { key: 'proximity', nameKo: '근접 센서', nameEn: 'Proximity', group: 'environment', check: async () => (isProximityAvailable() ? 'yes' : 'no'), live: 'proximity', androidOnly: true },
  {
    key: 'nfc',
    nameKo: 'NFC',
    nameEn: 'NFC', subEn: 'Read only', subKo: '읽기만',
    group: 'other',
    live: 'nfc',
    check: async () => {
      const st = await nfcState();
      return st === 'on' ? 'yes' : st === 'off' ? 'off' : 'no';
    },
  },
];
const ITEMS = ALL_ITEMS.filter((h) => Platform.OS === 'android' || !h.androidOnly);

// 화면 이름: 한국어는 nameKo + nameEn, 영어는 nameEn + subEn
const itemName = (h: Item) => (isEn() ? h.nameEn : h.nameKo);
const itemSub = (h: Item) => (isEn() ? h.subEn ?? '' : h.subKo ? `${h.nameEn} (${h.subKo})` : h.nameEn);

const groupLabel = (): Record<Item['group'], string> => ({
  motion: L('움직임', 'Motion'),
  environment: L('환경', 'Environment'),
  other: L('기타 하드웨어', 'Other hardware'),
  data: L('데이터 접근', 'Data access'),
  planned: L('아직 앱에서 쓰지 않는 하드웨어', 'Hardware not used by the app yet'),
});
// planned 그룹은 비어 있으면 숨긴다

const availLabel = (): Record<Availability, string> => ({
  yes: L('있음', 'Available'),
  no: L('없음', 'Not available'),
  off: L('꺼져 있음', 'Off'),
  unknown: L('확인 못 함', 'Unknown'),
  not_in_app: L('지원 예정', 'Coming soon'),
});

const permLabel = (): Record<PermStatus, string> => ({
  granted: L('허용됨', 'Allowed'),
  denied: L('허용 안 됨', 'Not allowed'),
  blocked: L('거부됨 · 시스템 설정에서 바꿔야 해요', 'Denied · change it in system settings'),
  not_needed: L('필요 없음', 'Not needed'),
});

export function SensorPanel() {
  useLang();
  const [avail, setAvail] = useState<Record<string, Availability>>({});
  const [allowed, setAllowed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(ITEMS.map((h) => [h.key, isSensorAllowed(h.key)])),
  );
  const [perms, setPerms] = useState<Partial<Record<PermissionKind, PermStatus>>>({});
  const [live, setLive] = useState<Item | null>(null);

  const refresh = useCallback(async () => {
    const entries = await Promise.all(ITEMS.map(async (h) => [h.key, await h.check()] as const));
    setAvail(Object.fromEntries(entries));
    const p: Partial<Record<PermissionKind, PermStatus>> = {};
    for (const k of Object.keys(PERMISSIONS) as PermissionKind[]) {
      try {
        p[k] = await PERMISSIONS[k].check();
      } catch {
        // 확인 실패는 표시하지 않는다
      }
    }
    setPerms(p);
  }, []);

  useEffect(() => {
    void refresh();
    // 시스템 설정에서 권한을 바꾸고 돌아오면 다시 확인한다
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const toggle = async (key: string, v: boolean) => {
    setAllowed((a) => ({ ...a, [key]: v }));
    await setSensorAllowed(key, v);
  };

  const ask = async (kind: PermissionKind) => {
    if (perms[kind] === 'blocked') return openAppSettings();
    const st = await PERMISSIONS[kind].request();
    setPerms((p) => ({ ...p, [kind]: st }));
  };

  const askAll = async () => {
    for (const k of Object.keys(PERMISSIONS) as PermissionKind[]) {
      if (perms[k] === 'denied') await ask(k);
    }
    await refresh();
  };

  if (live?.live) return <SensorLiveView sensorKey={live.live} title={itemName(live)} onBack={() => setLive(null)} />;

  const commands = listCommands();
  const missingPerms = (Object.keys(PERMISSIONS) as PermissionKind[]).filter((k) => perms[k] === 'denied');
  const GROUP_LABEL = groupLabel();
  const AVAIL_LABEL = availLabel();
  const PERM_LABEL = permLabel();
  const groups = Object.keys(GROUP_LABEL) as Item['group'][];

  return (
    <View style={s.root}>
      {missingPerms.length > 0 && (
        <Pressable style={s.askAll} onPress={askAll}>
          <Text style={s.askAllText}>
            {L('필요한 권한 한 번에 요청', 'Request all needed permissions')} ({missingPerms.map((k) => PERMISSIONS[k].label).join(', ')})
          </Text>
        </Pressable>
      )}

      {groups.filter((g) => ITEMS.some((h) => h.group === g)).map((g) => (
        <View key={g} style={s.group}>
          <Text style={s.groupTitle}>{GROUP_LABEL[g]}</Text>
          {ITEMS.filter((h) => h.group === g).map((h) => {
            const a = avail[h.key];
            const usedBy = commands
              .filter((c) => c.sensors.includes(h.key))
              .map((c) => COMMAND_LABEL[c.name] ?? c.name);
            const dim = a === 'no' || a === 'not_in_app';
            const perm = h.permission ? perms[h.permission] : undefined;
            const canOpen = !!h.live && a !== 'no';
            return (
              <Pressable
                key={h.key}
                style={[s.card, dim && { opacity: 0.5 }]}
                disabled={!canOpen}
                onPress={() => setLive(h)}
              >
                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.name}>{itemName(h)}</Text>
                    {itemSub(h) ? <Text style={s.sub}>{itemSub(h)}</Text> : null}
                  </View>
                  <Text
                    style={[
                      s.avail,
                      a === 'yes' ? { color: C.good } : a === 'off' ? { color: C.warn } : { color: C.sub },
                    ]}
                  >
                    {a ? AVAIL_LABEL[a] : L('확인 중…', 'Checking…')}
                  </Text>
                  {canOpen && <Text style={s.chevron}>›</Text>}
                </View>

                {g !== 'planned' && (
                  <Text style={s.sub}>
                    {usedBy.length ? L(`쓰는 기능: ${usedBy.join(', ')}`, `Used by: ${usedBy.join(', ')}`) : L('아직 이 센서를 쓰는 AI 기능은 없어요', 'No AI feature uses this sensor yet')}
                  </Text>
                )}

                {h.permission && perm && perm !== 'not_needed' && (
                  <View style={s.row}>
                    <Text style={[s.sub, perm !== 'granted' && { color: C.warn }]}>
                      {L('OS 권한', 'OS permission')}({PERMISSIONS[h.permission].label}): {PERM_LABEL[perm]}
                    </Text>
                    {perm !== 'granted' && (
                      <Pressable onPress={() => ask(h.permission!)} hitSlop={8} style={s.permBtn}>
                        <Text style={s.permBtnText}>{perm === 'blocked' ? L('설정 열기', 'Open settings') : L('권한 요청', 'Request')}</Text>
                      </Pressable>
                    )}
                  </View>
                )}

                {usedBy.length > 0 && (
                  <View style={[s.row, s.toggleRow]}>
                    <Text style={s.toggleLabel}>{L('AI가 사용', 'Let AI use it')}</Text>
                    <Switch
                      value={allowed[h.key]}
                      onValueChange={(v) => toggle(h.key, v)}
                      disabled={a === 'no'}
                      trackColor={{ true: C.accent, false: C.surface2 }}
                    />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}

      <Text style={s.footnote}>
        {L('항목을 누르면 실시간 값이나 읽기 화면이 열려요. "AI가 사용"을 끄면 그 센서가 필요한 기능은 AI가 고를 수 있는 도구 목록에서 빠지고 실행도 막혀요. 움직임·환경 센서는 OS 권한 없이 쓸 수 있어요. 센서 값과 일정은 기기 밖으로 나가지 않아요.',
          'Tap an item to open its live values or a read screen. Turning off "Let AI use it" removes features that need that sensor from the tools the AI can pick, and blocks them from running. Motion and environment sensors work without OS permission. Sensor values and calendar events never leave the device.')}
      </Text>
      <Pressable onPress={openAppSettings} style={s.settingsBtn}>
        <Text style={s.link}>{L('Android 앱 권한 설정 열기', 'Open Android app permission settings')}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 16 },
  group: { gap: 8 },
  groupTitle: { color: C.sub, fontSize: 13, fontWeight: '700', marginLeft: 2 },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  toggleRow: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8, marginTop: 2 },
  name: { color: C.text, fontSize: 16, fontWeight: '600' },
  sub: { color: C.sub, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  avail: { fontSize: 13, fontWeight: '600' },
  chevron: { color: C.sub, fontSize: 22, marginLeft: 2 },
  toggleLabel: { color: C.text, fontSize: 14 },
  permBtn: { borderWidth: 1, borderColor: C.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  permBtnText: { color: C.accent, fontSize: 13, fontWeight: '600' },
  askAll: { backgroundColor: C.accent, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  askAllText: { color: '#fff', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  link: { color: C.accent, fontSize: 14, fontWeight: '600' },
  footnote: { color: C.sub, fontSize: 12, lineHeight: 18 },
  settingsBtn: { alignSelf: 'flex-start', paddingVertical: 8 },
});
