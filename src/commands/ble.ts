import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, State } from 'react-native-ble-plx';
import { register } from '../registry/registry';

let manager: BleManager | null = null;
function ble() {
  if (!manager) manager = new BleManager();
  return manager;
}

async function ensurePermission(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  const wanted =
    Number(Platform.Version) >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(wanted);
  const denied = wanted.some((p) => res[p] !== PermissionsAndroid.RESULTS.GRANTED);
  return denied ? '"근처 기기" 권한이 없어서 스캔할 수 없어요. 설정에서 허용해 주세요.' : null;
}

interface Seen {
  name: string | null;
  rssi: number;
}

function bucket(rssi: number): 'near' | 'mid' | 'far' {
  if (rssi >= -60) return 'near';
  if (rssi >= -80) return 'mid';
  return 'far';
}

register<{ durationSec?: number }>({
  name: 'ble_scan',
  description:
    '주변 블루투스(BLE) 기기를 찾아 개수와 가까운 정도를 알려준다. 예: "근처에 블루투스 기기 몇 개 있어?"',
  parameters: {
    type: 'object',
    properties: {
      durationSec: { type: 'number', minimum: 3, maximum: 20, description: '스캔 시간(초). 기본 8' },
    },
    required: [],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['bluetooth_le'],
  run: async ({ durationSec = 8 }) => {
    const denied = await ensurePermission();
    if (denied) return { ok: false, error: denied };

    const m = ble();
    if ((await m.state()) !== State.PoweredOn) {
      return { ok: false, error: '블루투스가 꺼져 있어요. 켠 다음 다시 요청해 주세요.' };
    }

    const seen = new Map<string, Seen>();
    let scanError: string | null = null;
    m.startDeviceScan(null, { allowDuplicates: true }, (err, device) => {
      if (err) {
        scanError = err.message;
        return;
      }
      if (!device || device.rssi == null) return;
      const prev = seen.get(device.id);
      // 가장 강했던 신호를 대표값으로 쓴다
      seen.set(device.id, {
        name: device.name ?? device.localName ?? prev?.name ?? null,
        rssi: Math.max(device.rssi, prev?.rssi ?? -127),
      });
    });
    await new Promise((r) => setTimeout(r, durationSec * 1000));
    m.stopDeviceScan();
    if (scanError && seen.size === 0) return { ok: false, error: `스캔 실패: ${scanError}` };

    const list = [...seen.values()].sort((a, b) => b.rssi - a.rssi);
    const count = { near: 0, mid: 0, far: 0 };
    for (const d of list) count[bucket(d.rssi)]++;
    const named = list.filter((d) => d.name);
    const nearest = list.slice(0, 3).map((d) => ({ name: d.name ?? '이름 없음', rssi: d.rssi }));

    // 스캔 결과는 저장하지 않는다. 다른 사람의 기기가 포함되기 때문이다.
    return {
      ok: true,
      data: {
        total: list.length,
        near: count.near,
        mid: count.mid,
        far: count.far,
        namedCount: named.length,
        nearest,
        caveat: '개수는 대략적임. 신호를 내는 BLE 기기만 잡히고, 거리는 신호 세기로 추정한 것',
      },
      card: {
        title: `📡 주변 블루투스 기기 ${list.length}개`,
        lines: [
          `가까움 ${count.near} · 중간 ${count.mid} · 멂 ${count.far}`,
          `이름이 확인된 기기 ${named.length}개`,
          ...nearest.map((d) => `· ${d.name} (${d.rssi} dBm)`),
        ],
        note: `${durationSec}초 스캔 · 개수와 거리는 추정값`,
      },
    };
  },
});
