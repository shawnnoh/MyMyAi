import { L } from '../i18n';
import { logEgress } from '../store/db';
import { allowedApiHosts } from '../registry/registry';

// Egress Gateway: 앱 코드가 외부로 나가는 유일한 문.
// 이 앱의 JS 코드는 fetch나 다운로드를 직접 부르지 않고 반드시 여기를 거친다.
//
// 한계: 네이티브 라이브러리가 직접 여는 연결은 여기서 막을 수 없다.
// 그래서 의존성 감사와 릴리스 전 패킷 캡처 테스트(PCAPdroid 등)를 함께 해야 한다.

export type EgressPurpose = 'model_download' | 'byok_api' | 'search' | 'api_tool' | 'web_page';

const ALLOWLIST: Record<EgressPurpose, string[]> = {
  // Hugging Face는 실제 파일을 CDN 호스트(*.cdn.hf.co)로 리다이렉트한다. 리다이렉트 대상은 여기서 검사하지 못한다.
  model_download: ['huggingface.co'],
  byok_api: [], // BYOK 단계에서 사용자가 켠 제공사만 추가
  search: [],
  api_tool: [], // 메뉴 > API 도구에서 켠 도구의 주소만(allowedApiHosts, 부를 때마다 다시 봄)
  web_page: [], // 웹 검색 도구가 승인 받은 검색 한 번 동안, 그 검색 결과의 주소만(allowSearchResultHosts)
};

// 웹 검색 결과 페이지 읽기: 사용자가 승인한 그 검색의 결과 주소만 잠깐 열어 두고, 끝나면 비운다
let searchResultHosts = new Set<string>();
export function allowSearchResultHosts(hosts: string[]) {
  searchResultHosts = new Set(hosts);
}

let offline = false;

export function setOffline(v: boolean) {
  offline = v;
}
export function isOffline() {
  return offline;
}

export class EgressBlocked extends Error {}

export function assertAllowed(url: string, purpose: EgressPurpose) {
  if (offline) throw new EgressBlocked(L('오프라인 스위치가 켜져 있어서 외부 통신을 막았어요.', 'Offline mode is on, so outside connections are blocked.'));
  const host = new URL(url).hostname;
  if (purpose === 'web_page' && !url.startsWith('https://')) throw new EgressBlocked(L('https 주소만 열 수 있어요.', 'Only https addresses can be opened.'));
  const list = purpose === 'api_tool' ? allowedApiHosts() : purpose === 'web_page' ? [...searchResultHosts] : ALLOWLIST[purpose];
  const ok = list.some((h) => host === h || host.endsWith(`.${h}`));
  if (!ok) throw new EgressBlocked(L(`허용 목록에 없는 주소예요: ${host}`, `This address is not on the allowlist: ${host}`));
  return host;
}

// 통신을 실제로 수행한 쪽에서 결과와 함께 호출한다.
export async function recordEgress(entry: {
  host: string;
  purpose: EgressPurpose;
  description: string;
  bytesOut: number;
  containsPersonal: boolean;
}) {
  await logEgress(entry);
}

export async function gatewayFetch(
  url: string,
  init: RequestInit,
  meta: { purpose: EgressPurpose; description: string; containsPersonal: boolean },
) {
  const host = assertAllowed(url, meta.purpose);
  const body = typeof init.body === 'string' ? init.body : '';
  const res = await fetch(url, init);
  await recordEgress({ host, bytesOut: body.length, ...meta });
  return res;
}
