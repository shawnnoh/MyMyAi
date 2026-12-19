import { L, isEn } from '../i18n';
import { BleManager, State } from 'react-native-ble-plx';
import { requestBluetoothPermission } from '../privacy/permissions';
import { register } from '../registry/registry';

let manager: BleManager | null = null;
function ble() {
  if (!manager) manager = new BleManager();
  return manager;
}

// 설정 화면용: 이 기기에 BLE가 있는지, 지금 켜져 있는지
export async function bluetoothState(): Promise<'unsupported' | 'off' | 'on' | 'unknown'> {
  try {
    const st = await ble().state();
    if (st === State.Unsupported) return 'unsupported';
    if (st === State.PoweredOn) return 'on';
    if (st === State.PoweredOff) return 'off';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

async function ensurePermission(): Promise<string | null> {
  const st = await requestBluetoothPermission();
  if (st === 'granted' || st === 'not_needed') return null;
  return L('"근처 기기" 권한이 없어서 스캔할 수 없어요. 설정 > 센서·권한에서 허용해 주세요.', 'Can\'t scan without the "Nearby devices" permission. Allow it in Settings > Sensors & permissions.');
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
    'Scans for nearby Bluetooth (BLE) devices and reports how many and how close. Example: "how many Bluetooth devices are nearby?"',
  parameters: {
    type: 'object',
    properties: {
      durationSec: { type: 'number', minimum: 3, maximum: 20, description: 'Scan time in seconds. Default 8' },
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
      return { ok: false, error: L('블루투스가 꺼져 있어요. 켠 다음 다시 요청해 주세요.', 'Bluetooth is off. Turn it on and ask again.') };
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
    if (scanError && seen.size === 0) return { ok: false, error: L(`스캔 실패: ${scanError}`, `Scan failed: ${scanError}`) };

    const list = [...seen.values()].sort((a, b) => b.rssi - a.rssi);
    const count = { near: 0, mid: 0, far: 0 };
    for (const d of list) count[bucket(d.rssi)]++;
    const named = list.filter((d) => d.name);
    const DIST: Record<ReturnType<typeof bucket>, string> = { near: L('가까움', 'Near'), mid: L('중간', 'Medium'), far: L('멂', 'Far') };
    // 목록은 신호가 센 순서로 최대 30개. 이름 없는 기기는 "이름 없음"으로 보여준다
    const shown = list.slice(0, 30).map((d) => ({
      name: d.name ?? L('이름 없음', 'Unnamed'),
      rssi: d.rssi,
      distance: DIST[bucket(d.rssi)],
    }));

    // 스캔 결과는 저장하지 않는다. 다른 사람의 기기가 포함되기 때문이다.
    return {
      ok: true,
      data: {
        total: list.length,
        near: count.near,
        mid: count.mid,
        far: count.far,
        namedCount: named.length,
        devices: shown.slice(0, 10), // 모델에게는 앞쪽 10개만(입력이 길면 폰에서 느려진다)
        caveat: '개수는 대략적임. 신호를 내는 BLE 기기만 잡히고, 거리는 신호 세기로 추정한 것',
      },
      card: {
        title: L(`📡 주변 블루투스 기기 ${list.length}개`, `📡 ${list.length} nearby Bluetooth devices`),
        lines: [
          L(`가까움 ${count.near} · 중간 ${count.mid} · 멂 ${count.far} · 이름 확인 ${named.length}개`, `Near ${count.near} · Medium ${count.mid} · Far ${count.far} · ${named.length} named`),
          ...shown.map((d, i) => `${i + 1}. ${d.name} · ${d.distance} (${d.rssi} dBm)`),
        ],
        note: L(`${durationSec}초 스캔 · 신호 센 순서${list.length > shown.length ? ` · 상위 ${shown.length}개만 표시` : ''} · 거리는 추정값`, `${durationSec}s scan · strongest signal first${list.length > shown.length ? ` · top ${shown.length} shown` : ''} · distances are estimates`),
      },
    };
  },
});
