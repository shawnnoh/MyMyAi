import { findPlace } from '../sensors/location';
import { lookupPlaceWithApproval } from './api';

// 나침반 목표(compass_open target) 이름 → 좌표. 저장한 장소를 먼저 보고(폰 안), 없으면 주소 찾기 API 도구(OpenStreetMap)로 찾는다.
// 그때는 사용자 승인을 받고 이름만 보낸다(내 좌표는 안 보냄). 앱 안 지명표와 거리 계산 도구(distance_to)는 2026-12-18 Shawn 결정으로 뺐다.

export interface Target {
  name: string; // 화면에 보일 이름
  lat: number;
  lon: number;
  kind: 'saved' | 'api';
  others?: string[]; // 같은 이름의 다른 곳
}

// 저장한 장소 → (승인 받고) OpenStreetMap 순으로 찾는다
export async function resolveTarget(name: string, confirm: (q: string) => Promise<boolean>): Promise<Target | { error: string }> {
  const saved = await findPlace(name);
  if (saved) return { name: saved.name, lat: saved.lat, lon: saved.lon, kind: 'saved' };
  const r = await lookupPlaceWithApproval(name, confirm);
  if (!r.ok) return { error: r.error };
  return { name: r.name, lat: r.lat, lon: r.lon, kind: 'api', others: r.others };
}

