import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Battery from 'expo-battery';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { distanceM, distanceText, ensureLocationPermission, listPlaces, watchFix, type Place } from '../sensors/location';
import { GEO_CREDIT, nearestPlace, nearText } from '../geo/places';
import { lengthText, lengthUnit, lengthValue, speedUnit, speedValue } from '../settings/units';
import { declinationAt } from '../geo/wmm';
import { ensureMicPermission, soundLabel, startSoundMeter } from '../sensors/sound';
import { isProximityAvailable, watchProximity } from '../sensors/proximity';
import { cancelNfc, readNfcTag } from '../sensors/nfc';
import { isTorchOn, setTorch } from '../sensors/torch';
import { noteOf, watchPitch, type Note } from '../sensors/pitch';
import { listCommands } from '../registry/registry';
import type { CommandResult } from '../registry/types';
import { Accelerometer, Barometer, DeviceMotion, Gyroscope, LightSensor, Magnetometer, Pedometer } from 'expo-sensors';
import { L, useLang } from '../i18n';
import { C } from './theme';
import { WifiMeter } from './WifiMeter';

// 센서 하나의 값을 실시간으로 보여주는 화면. 열려 있는 동안만 센서를 켜고, 닫으면 바로 끈다.
// 값은 초당 10번만 화면에 반영한다(그 이상은 읽을 수도 없고 배터리만 쓴다).

export type LiveSensorKey =
  | 'accelerometer'
  | 'gyroscope'
  | 'magnetometer'
  | 'barometer'
  | 'light'
  | 'rotation_vector'
  | 'pedometer'
  | 'battery'
  | 'gnss'
  | 'microphone'
  | 'proximity'
  // 아래는 계속 흐르는 값이 아니라 눌러서 한 번 읽는 화면
  | 'bluetooth_le'
  | 'calendar'
  | 'nfc'
  | 'camera'
  | 'flashlight'
  | 'tuner'
  | 'wifi';

export const LIVE_SENSORS: LiveSensorKey[] = [
  'accelerometer',
  'gyroscope',
  'magnetometer',
  'barometer',
  'light',
  'rotation_vector',
  'pedometer',
  'battery',
  'gnss',
  'microphone',
  'proximity',
  'bluetooth_le',
  'calendar',
  'nfc',
  'camera',
  'flashlight',
  'tuner',
  'wifi',
];

const ON_DEMAND: LiveSensorKey[] = ['bluetooth_le', 'calendar', 'nfc', 'camera', 'flashlight', 'tuner', 'wifi'];

interface Props {
  sensorKey: LiveSensorKey;
  title: string;
  onBack: () => void;
}

interface Row {
  label: string;
  value: number;
  unit: string;
  max?: number; // 막대 그래프 범위(±max). 없으면 막대를 그리지 않는다
  digits?: number;
}

interface View_ {
  rows: Row[];
  headline?: string;
  lines?: string[]; // 숫자로 못 나타내는 값(저장한 장소까지 거리 등)
  note?: string;
}

const DEG = 180 / Math.PI;
const UI_MS = 100;

export function SensorLiveView({ sensorKey, title, onBack }: Props) {
  useLang();
  const [view, setView] = useState<View_ | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastUi = useRef(0);

  useEffect(() => {
    const push = (v: View_, force = false) => {
      const now = Date.now();
      if (!force && now - lastUi.current < UI_MS) return;
      lastUi.current = now;
      setView(v);
    };
    let remove: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      try {
        switch (sensorKey) {
          case 'accelerometer': {
            Accelerometer.setUpdateInterval(50);
            const sub = Accelerometer.addListener(({ x, y, z }) =>
              push({
                rows: [
                  { label: 'X', value: x, unit: 'g', max: 2, digits: 3 },
                  { label: 'Y', value: y, unit: 'g', max: 2, digits: 3 },
                  { label: 'Z', value: z, unit: 'g', max: 2, digits: 3 },
                ],
                headline: L(`전체 ${Math.hypot(x, y, z).toFixed(3)} g`, `Total ${Math.hypot(x, y, z).toFixed(3)} g`),
                note: L('가만히 두면 중력 때문에 전체 값이 약 1g예요', 'At rest, the total is about 1g because of gravity'),
              }),
            );
            remove = () => sub.remove();
            break;
          }
          case 'gyroscope': {
            Gyroscope.setUpdateInterval(50);
            const sub = Gyroscope.addListener(({ x, y, z }) =>
              push({
                rows: [
                  { label: 'X', value: x * DEG, unit: '°/s', max: 360, digits: 1 },
                  { label: 'Y', value: y * DEG, unit: '°/s', max: 360, digits: 1 },
                  { label: 'Z', value: z * DEG, unit: '°/s', max: 360, digits: 1 },
                ],
                headline: L(`회전 속도 ${(Math.hypot(x, y, z) * DEG).toFixed(1)} °/s`, `Rotation rate ${(Math.hypot(x, y, z) * DEG).toFixed(1)} °/s`),
                note: L('가만히 두면 0에 가까워요', 'Close to 0 when held still'),
              }),
            );
            remove = () => sub.remove();
            break;
          }
          case 'magnetometer': {
            Magnetometer.setUpdateInterval(50);
            const sub = Magnetometer.addListener(({ x, y, z }) => {
              const f = Math.hypot(x, y, z);
              push({
                rows: [
                  { label: 'X', value: x, unit: 'µT', max: 100, digits: 1 },
                  { label: 'Y', value: y, unit: 'µT', max: 100, digits: 1 },
                  { label: 'Z', value: z, unit: 'µT', max: 100, digits: 1 },
                ],
                headline: L(`세기 ${f.toFixed(1)} µT`, `Strength ${f.toFixed(1)} µT`),
                note: f > 20 && f < 70 ? L('지구 자기장 범위(25~65µT)예요', 'Within the Earth magnetic field range (25-65µT)') : L('주변 금속·자석 영향이 있어요', 'Nearby metal or magnets are affecting it'),
              });
            });
            remove = () => sub.remove();
            break;
          }
          case 'barometer': {
            Barometer.setUpdateInterval(200);
            const sub = Barometer.addListener(({ pressure }) => {
              const alt = 44330 * (1 - Math.pow(pressure / 1013.25, 1 / 5.255));
              push({
                rows: [{ label: L('기압', 'Pressure'), value: pressure, unit: 'hPa', digits: 2 }],
                headline: L(`추정 해발고도 약 ${lengthText(alt)}`, `Estimated altitude about ${lengthText(alt)}`),
                note: L('고도는 표준 대기 기준 추정이라 날씨에 따라 수십 m 틀릴 수 있어요', 'Altitude is estimated from a standard atmosphere and can be off by tens of meters depending on weather'),
              });
            });
            remove = () => sub.remove();
            break;
          }
          case 'light': {
            LightSensor.setUpdateInterval(200);
            const sub = LightSensor.addListener(({ illuminance }) =>
              push({
                rows: [{ label: L('조도', 'Light'), value: illuminance, unit: 'lux', digits: 0 }],
                headline:
                  illuminance < 10
                    ? L('아주 어두움', 'Very dark')
                    : illuminance < 100
                      ? L('어두운 실내', 'Dim indoors')
                      : illuminance < 500
                        ? L('보통 실내', 'Normal indoors')
                        : illuminance < 5000
                          ? L('밝은 실내·흐린 야외', 'Bright indoors or overcast outdoors')
                          : L('햇빛', 'Sunlight'),
                note: L('센서는 보통 화면 위쪽 카메라 근처에 있어요. 손으로 가려 보세요', 'The sensor is usually near the front camera at the top of the screen. Try covering it with your hand'),
              }),
            );
            remove = () => sub.remove();
            break;
          }
          case 'rotation_vector': {
            DeviceMotion.setUpdateInterval(50);
            const sub = DeviceMotion.addListener((m) => {
              if (!m.rotation) return;
              push({
                rows: [
                  { label: L('요(α)', 'Yaw (α)'), value: m.rotation.alpha * DEG, unit: '°', max: 180, digits: 1 },
                  { label: L('피치(β)', 'Pitch (β)'), value: m.rotation.beta * DEG, unit: '°', max: 180, digits: 1 },
                  { label: L('롤(γ)', 'Roll (γ)'), value: m.rotation.gamma * DEG, unit: '°', max: 180, digits: 1 },
                ],
                note: L('가속도계·자이로·지자기를 합쳐 계산한 자세예요', 'Orientation computed from the accelerometer, gyroscope and magnetometer'),
              });
            });
            remove = () => sub.remove();
            break;
          }
          case 'pedometer': {
            const perm = await Pedometer.requestPermissionsAsync();
            if (!perm.granted) {
              setError(L('신체 활동 권한이 없어서 걸음을 셀 수 없어요. 목록의 "권한 요청"을 눌러 주세요.', 'Physical activity permission is missing, so steps cannot be counted. Tap "Request" in the list.'));
              return;
            }
            push({ rows: [{ label: L('걸음', 'Steps'), value: 0, unit: L('걸음', 'steps'), digits: 0 }], headline: L('걸어 보세요', 'Start walking') }, true);
            const sub = Pedometer.watchStepCount(({ steps }) =>
              push({ rows: [{ label: L('걸음', 'Steps'), value: steps, unit: L('걸음', 'steps'), digits: 0 }], headline: L('이 화면을 연 뒤 걸음 수', 'Steps since opening this screen') }, true),
            );
            remove = () => sub.remove();
            break;
          }
          case 'battery': {
            const show = async () => {
              const level = await Battery.getBatteryLevelAsync();
              const state = await Battery.getBatteryStateAsync();
              const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
              if (!cancelled)
                push(
                  {
                    rows: [{ label: L('잔량', 'Level'), value: level * 100, unit: '%', digits: 0 }],
                    headline: charging ? L('충전 중', 'Charging') : L('충전 안 함', 'Not charging'),
                  },
                  true,
                );
            };
            await show();
            const a = Battery.addBatteryLevelListener(() => void show());
            const b = Battery.addBatteryStateListener(() => void show());
            remove = () => {
              a.remove();
              b.remove();
            };
            break;
          }
          case 'gnss': {
            if (!(await ensureLocationPermission())) {
              setError(L('위치 권한이 없어서 좌표를 읽을 수 없어요. 목록의 "권한 요청"을 눌러 주세요.', 'Location permission is missing, so coordinates cannot be read. Tap "Request" in the list.'));
              return;
            }
            const places: Place[] = await listPlaces();
            // 가장 가까운 도시는 500m 넘게 움직였을 때만 다시 찾는다
            let nearLine = '';
            let nearAt: { lat: number; lon: number } | null = null;
            push({ rows: [], headline: L('위성 신호를 찾는 중… 실내에서는 오래 걸리거나 부정확할 수 있어요', 'Searching for satellites… indoors it can take long or be inaccurate') }, true);
            remove = await watchFix((f) => {
              if (!nearAt || distanceM(nearAt, f) > 500) {
                nearAt = { lat: f.lat, lon: f.lon };
                void nearestPlace(f.lat, f.lon).then((r) => {
                  nearLine = r ? `🏙️ ${nearText(r, distanceText)}` : '';
                });
              }
              const dec = declinationAt(f.lat, f.lon);
              push(
                {
                  rows: [
                    { label: L('위도', 'Latitude'), value: f.lat, unit: '°', digits: 6 },
                    { label: L('경도', 'Longitude'), value: f.lon, unit: '°', digits: 6 },
                    ...(f.altitudeM !== null ? [{ label: L('고도', 'Altitude'), value: lengthValue(f.altitudeM), unit: lengthUnit(), digits: 0 }] : []),
                    ...(f.speedKmh !== null ? [{ label: L('속도', 'Speed'), value: speedValue(f.speedKmh), unit: speedUnit(), digits: 1 }] : []),
                  ],
                  headline: f.accuracyM !== null ? L(`정확도 ±${lengthText(f.accuracyM)}`, `Accuracy ±${lengthText(f.accuracyM)}`) : L('정확도 모름', 'Accuracy unknown'),
                  lines: [
                    ...(nearLine ? [nearLine] : []),
                    L(`🧭 편각 ${dec >= 0 ? '동' : '서'} ${Math.abs(dec).toFixed(1)}° (자북이 진북보다 ${dec >= 0 ? '동' : '서'}쪽)`, `🧭 Declination ${Math.abs(dec).toFixed(1)}° ${dec >= 0 ? 'E' : 'W'} (magnetic north is ${dec >= 0 ? 'east' : 'west'} of true north)`),
                    ...places.map((p) => L(`📍 ${p.name}까지 ${distanceText(distanceM(f, p))}`, `📍 ${distanceText(distanceM(f, p))} to ${p.name}`)),
                  ],
                  note: L(`도시 이름은 앱 안 표에서 찾고 주소로 바꾸지 않아요. 좌표는 밖으로 안 나가요. ${GEO_CREDIT}`, `City names come from a table inside the app, not from an address lookup. Coordinates never leave the device. ${GEO_CREDIT}`),
                },
                true,
              );
            });
            break;
          }
          case 'microphone': {
            if (!(await ensureMicPermission())) {
              setError(L('마이크 권한이 없어서 소리 크기를 잴 수 없어요. 목록의 "권한 요청"을 눌러 주세요.', 'Microphone permission is missing, so sound level cannot be measured. Tap "Request" in the list.'));
              return;
            }
            let peak = 0;
            remove = await startSoundMeter((db) => {
              peak = Math.max(peak, db);
              push({
                rows: [
                  { label: L('지금', 'Now'), value: db, unit: 'dB', digits: 0 },
                  { label: L('최고', 'Peak'), value: peak, unit: 'dB', digits: 0 },
                ],
                headline: soundLabel(db),
                note: L('보정하지 않은 대략값이에요(±10dB). 녹음 파일은 저장하지 않고 음량만 읽어요', 'Uncalibrated estimate (±10dB). No recording is saved; only the volume is read'),
              });
            }, 150);
            break;
          }
          case 'proximity': {
            if (!isProximityAvailable()) {
              setError(L('이 기기에서는 근접 센서를 읽을 수 없어요.', "Can't read the proximity sensor on this device."));
              return;
            }
            let changes = 0;
            remove = watchProximity((e) => {
              changes++;
              push(
                {
                  rows: [
                    { label: L('거리값', 'Distance'), value: e.distance, unit: 'cm', digits: 1 },
                    { label: L('바뀐 횟수', 'Changes'), value: changes - 1, unit: L('번', 'times'), digits: 0 },
                  ],
                  headline: e.near ? L('✋ 가려짐', '✋ Covered') : L('열려 있음', 'Clear'),
                  note: L('화면 위쪽(카메라 근처)을 손으로 가려 보세요. 대부분 폰은 가까움/멂 두 값만 줘요', 'Cover the top of the screen (near the camera) with your hand. Most phones only report near or far'),
                },
                true,
              );
            });
            break;
          }
        }
        if (cancelled) remove?.();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      remove?.();
    };
  }, [sensorKey]);

  return (
    <View style={s.root}>
      <Pressable onPress={onBack} hitSlop={10} style={s.back}>
        <Text style={s.backText}>{L('‹ 센서 목록', '‹ Sensors')}</Text>
      </Pressable>
      <Text style={s.title}>{title}</Text>

      {ON_DEMAND.includes(sensorKey) ? (
        <OnDemandView sensorKey={sensorKey} />
      ) : error ? (
        <Text style={s.error}>{error}</Text>
      ) : !view ? (
        <Text style={s.sub}>{L('센서 값을 기다리는 중… 값이 안 나오면 이 기기에 없는 센서일 수 있어요.', 'Waiting for sensor values… if none appear, this device may not have the sensor.')}</Text>
      ) : (
        <View style={s.card}>
          {view.headline ? <Text style={s.headline}>{view.headline}</Text> : null}
          {view.rows.map((r) => (
            <View key={r.label} style={s.row}>
              <Text style={s.label}>{r.label}</Text>
              {r.max ? <Bar value={r.value} max={r.max} /> : <View style={{ flex: 1 }} />}
              <Text style={s.value}>
                {r.value.toFixed(r.digits ?? 2)} <Text style={s.unit}>{r.unit}</Text>
              </Text>
            </View>
          ))}
          {view.lines?.map((l) => (
            <Text key={l} style={s.line}>
              {l}
            </Text>
          ))}
          {view.note ? <Text style={s.note}>{view.note}</Text> : null}
        </View>
      )}
      {sensorKey !== 'flashlight' && sensorKey !== 'wifi' && <Text style={s.sub}>{L('이 화면을 닫으면 센서도 꺼져요. 값은 기기 밖으로 나가지 않아요.', 'Closing this screen turns the sensor off. Values never leave the device.')}</Text>}
    </View>
  );
}

// 명령을 직접 실행한다. 설정 화면은 사용자가 보는 것이라 "AI가 사용" 스위치와 상관없이 쓴다.
async function runCommand(name: string, args: Record<string, unknown>): Promise<CommandResult> {
  const cmd = listCommands().find((c) => c.name === name);
  if (!cmd) return { ok: false, error: L('이 기기에서 쓸 수 없는 기능이에요.', "This feature isn't available on this device.") };
  try {
    return await cmd.run(args, { openLiveView: () => {}, confirm: async () => false });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

type Shown = { title: string; lines: string[]; note?: string } | { error: string } | null;

// 계속 흐르는 값이 아닌 센서: 버튼을 눌러 읽는다
function OnDemandView({ sensorKey }: { sensorKey: LiveSensorKey }) {
  useLang();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Shown>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (sensorKey === 'nfc') cancelNfc();
    };
  }, [sensorKey]);

  const run = async (fn: () => Promise<Shown>) => {
    setBusy(true);
    setShown(null);
    const r = await fn();
    if (!alive.current) return;
    setShown(r);
    setBusy(false);
  };
  const fromResult = (r: CommandResult): Shown =>
    r.ok && r.card ? { title: r.card.title, lines: r.card.lines ?? [], note: r.card.note } : { error: r.ok ? L('결과가 없어요', 'No result') : r.error };

  if (sensorKey === 'camera') return <CameraPreview />;
  if (sensorKey === 'flashlight') return <TorchSwitch />;
  if (sensorKey === 'tuner') return <Tuner />;
  if (sensorKey === 'wifi') return <WifiMeter />;

  const buttons: { label: string; onPress: () => void }[] =
    sensorKey === 'bluetooth_le'
      ? [{ label: busy ? L('스캔 중… (6초)', 'Scanning… (6s)') : L('주변 기기 스캔', 'Scan nearby devices'), onPress: () => run(async () => fromResult(await runCommand('ble_scan', { durationSec: 6 }))) }]
      : sensorKey === 'calendar'
        ? (['today', 'tomorrow', 'week'] as const).map((range) => ({
            label: { today: L('오늘', 'Today'), tomorrow: L('내일', 'Tomorrow'), week: L('7일', '7 days') }[range],
            onPress: () => run(async () => fromResult(await runCommand('calendar_events', { range }))),
          }))
        : [
            {
              label: busy ? L('폰 뒷면에 태그를 대 주세요…', 'Hold a tag to the back of the phone…') : L('태그 읽기', 'Read tag'),
              onPress: () =>
                run(async () => {
                  const t = await readNfcTag(20000);
                  if (!t) return { error: L('20초 안에 태그를 못 읽었어요. NFC가 켜져 있는지 확인하고 폰 뒷면 가운데에 대 보세요.', "Couldn't read a tag within 20 seconds. Check that NFC is on and hold the tag to the center of the back of the phone.") };
                  return {
                    title: L('🏷️ 태그를 읽었어요', '🏷️ Tag read'),
                    lines: [`ID: ${t.id ?? L('없음', 'none')}`, `${L('종류', 'Type')}: ${t.techs.join(', ') || L('모름', 'unknown')}`, ...(t.records.length ? t.records : [L('저장된 글자·주소 없음', 'No text or URL stored')])],
                    note: L('읽기만 해요. 태그에 쓰지 않아요', 'Read only. Nothing is written to the tag'),
                  };
                }),
            },
          ];

  return (
    <View style={{ gap: 12 }}>
      <View style={s.btnRow}>
        {buttons.map((b) => (
          <Pressable key={b.label} style={[s.btn, busy && { opacity: 0.6 }]} disabled={busy} onPress={b.onPress}>
            <Text style={s.btnText}>{b.label}</Text>
          </Pressable>
        ))}
      </View>
      {shown && 'error' in shown ? (
        <Text style={s.error}>{shown.error}</Text>
      ) : shown ? (
        <View style={s.card}>
          <Text style={s.headline}>{shown.title}</Text>
          {shown.lines.map((l, i) => (
            <Text key={i} style={s.line}>
              {l}
            </Text>
          ))}
          {shown.note ? <Text style={s.note}>{shown.note}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

// 튜너: 음 이름, 주파수, 맞는 음에서 벗어난 정도(센트)를 바늘로 보여준다
function Tuner() {
  useLang();
  const [hz, setHz] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const last = useRef(0);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let dead = false;
    watchPitch((v) => {
      const now = Date.now();
      if (v !== null && now - last.current < 80) return; // 화면은 초당 12번쯤만
      last.current = now;
      setHz(v);
    })
      .then((s) => (dead ? s() : (stop = s)))
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      dead = true;
      stop?.();
    };
  }, []);
  if (err) return <Text style={s.error}>{err}</Text>;
  const n: Note | null = hz ? noteOf(hz) : null;
  const inTune = n !== null && Math.abs(n.cents) <= 5;
  const color = n === null ? C.sub : inTune ? C.good : Math.abs(n.cents) <= 15 ? C.warn : C.text;
  return (
    <View style={s.card}>
      <Text style={[s.tunerNote, { color }]}>{n ? n.name : '–'}</Text>
      <Text style={s.tunerSub}>{n ? L(`${n.solfege} · ${hz!.toFixed(1)} Hz (정확히 ${n.target.toFixed(1)} Hz)`, `${n.solfege} · ${hz!.toFixed(1)} Hz (exact ${n.target.toFixed(1)} Hz)`) : L('소리를 내 보세요', 'Make a sound')}</Text>
      <View style={s.tunerScale}>
        {[-50, -25, 0, 25, 50].map((c) => (
          <View key={c} style={[s.tick, { left: `${50 + c}%` }, c === 0 && s.tickMid]} />
        ))}
        {n && <View style={[s.needle, { left: `${50 + Math.max(-50, Math.min(50, n.cents))}%`, backgroundColor: color }]} />}
      </View>
      <View style={s.row}>
        <Text style={s.note}>{L('♭ 낮음', '♭ Flat')}</Text>
        <Text style={[s.tunerCents, { color }]}>{n ? (inTune ? L('✓ 맞음', '✓ In tune') : `${n.cents > 0 ? '+' : ''}${n.cents} ${L('센트', 'cents')}`) : ''}</Text>
        <Text style={s.note}>{L('높음 ♯', 'Sharp ♯')}</Text>
      </View>
      <Text style={s.note}>{L('A4 = 440Hz 기준 · 50~1500Hz · 소리는 저장하지 않고 음 높이만 계산해요. 실기기에서 정확도 확인 전이에요.', 'A4 = 440Hz · 50-1500Hz · Sound is not saved; only the pitch is computed. Accuracy not yet checked on a real device.')}</Text>
    </View>
  );
}

// 손전등 스위치. 화면을 닫아도 켜진 채로 둔다(사용자가 켠 것이므로)
function TorchSwitch() {
  useLang();
  const [on, setOn] = useState(isTorchOn());
  const [err, setErr] = useState<string | null>(null);
  const flip = () => {
    try {
      setOn(setTorch(!on));
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <Pressable style={[s.torchBtn, on && { backgroundColor: C.accent }]} onPress={flip}>
        <Text style={s.torchIcon}>🔦</Text>
        <Text style={s.btnText}>{on ? L('켜짐 · 눌러서 끄기', 'On · tap to turn off') : L('꺼짐 · 눌러서 켜기', 'Off · tap to turn on')}</Text>
      </Pressable>
      {err ? <Text style={s.error}>{err}</Text> : null}
      <Text style={s.note}>{L('채팅에서 "플래시 켜줘", "손전등 꺼"라고 해도 돼요. 화면을 닫아도 켜진 채로 있어요.', 'You can also say "플래시 켜줘" or "손전등 꺼" in chat (Korean only for now). It stays on after you close this screen.')}</Text>
    </View>
  );
}

// 카메라 미리보기만. 찍지 않고 저장하지 않는다(사진은 채팅의 + 버튼으로)
function CameraPreview() {
  useLang();
  const [perm, request] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  if (!perm) return <Text style={s.sub}>{L('카메라 권한 확인 중…', 'Checking camera permission…')}</Text>;
  if (!perm.granted)
    return (
      <Pressable style={s.btn} onPress={() => void request()}>
        <Text style={s.btnText}>{L('카메라 권한 요청', 'Request camera permission')}</Text>
      </Pressable>
    );
  return (
    <View style={{ gap: 10 }}>
      <View style={s.camBox}>
        <CameraView style={{ flex: 1 }} facing={facing} animateShutter={false} />
      </View>
      <View style={s.btnRow}>
        <Pressable style={s.btn} onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}>
          <Text style={s.btnText}>{facing === 'back' ? L('앞 카메라로', 'Use front camera') : L('뒤 카메라로', 'Use back camera')}</Text>
        </Pressable>
      </View>
      <Text style={s.note}>{L('미리보기만 해요. 찍거나 저장하지 않아요. 사진을 AI에게 보여주려면 채팅의 + 버튼을 쓰세요.', 'Preview only. Nothing is shot or saved. To show a photo to the AI, use the + button in chat.')}</Text>
    </View>
  );
}

// 가운데가 0인 막대. 오른쪽은 +, 왼쪽은 -
function Bar({ value, max }: { value: number; max: number }) {
  const ratio = Math.max(-1, Math.min(1, value / max));
  return (
    <View style={s.barBg}>
      <View style={s.barMid} />
      <View
        style={[
          s.barFill,
          ratio >= 0 ? { left: '50%', width: `${ratio * 50}%` } : { right: '50%', width: `${-ratio * 50}%` },
        ]}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 12 },
  back: { alignSelf: 'flex-start', paddingVertical: 4 },
  backText: { color: C.accent, fontSize: 15, fontWeight: '600' },
  title: { color: C.text, fontSize: 22, fontWeight: '700' },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: C.border, gap: 14 },
  headline: { color: C.text, fontSize: 20, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { color: C.sub, fontSize: 14, width: 56 },
  value: { color: C.text, fontSize: 18, fontWeight: '600', minWidth: 110, textAlign: 'right', fontVariant: ['tabular-nums'] },
  unit: { color: C.sub, fontSize: 13, fontWeight: '400' },
  note: { color: C.sub, fontSize: 13, lineHeight: 18 },
  sub: { color: C.sub, fontSize: 13, lineHeight: 18 },
  error: { color: C.warn, fontSize: 14, lineHeight: 20 },
  line: { color: C.text, fontSize: 15, lineHeight: 21 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btn: { backgroundColor: C.accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16 },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  tunerNote: { fontSize: 72, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  tunerSub: { color: C.sub, fontSize: 15, textAlign: 'center' },
  tunerCents: { fontSize: 18, fontWeight: '700' },
  tunerScale: { height: 44, backgroundColor: C.surface2, borderRadius: 10, marginTop: 8 },
  tick: { position: 'absolute', top: 10, bottom: 10, width: 1, backgroundColor: C.border },
  tickMid: { top: 4, bottom: 4, width: 2, backgroundColor: C.good },
  needle: { position: 'absolute', top: 2, bottom: 2, width: 4, marginLeft: -2, borderRadius: 2 },
  torchBtn: { backgroundColor: C.surface2, borderRadius: 18, paddingVertical: 28, alignItems: 'center', gap: 8 },
  torchIcon: { fontSize: 44 },
  camBox: { height: 420, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  barBg: { flex: 1, height: 8, backgroundColor: C.surface2, borderRadius: 4, overflow: 'hidden' },
  barMid: { position: 'absolute', left: '50%', width: 1, top: 0, bottom: 0, backgroundColor: C.border },
  barFill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: C.accent },
});
