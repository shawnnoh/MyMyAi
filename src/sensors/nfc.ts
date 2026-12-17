import { L } from '../i18n';
import NfcManager, { Ndef, NfcTech, type TagEvent } from 'react-native-nfc-manager';

// NFC 태그 읽기. 폰 뒷면에 태그를 대면 ID와 안에 든 내용(NDEF: 글자·주소)을 읽는다.
// 태그 내용은 데이터로만 다룬다. 주소가 들어 있어도 열지 않는다.

let started = false;
async function ensureStarted() {
  if (!started) {
    await NfcManager.start();
    started = true;
  }
}

export async function nfcState(): Promise<'on' | 'off' | 'unsupported'> {
  try {
    if (!(await NfcManager.isSupported())) return 'unsupported';
    await ensureStarted();
    return (await NfcManager.isEnabled()) ? 'on' : 'off';
  } catch {
    return 'unsupported';
  }
}

export interface NfcRead {
  id: string | null;
  techs: string[];
  records: string[];
}

function decodeRecords(tag: TagEvent): string[] {
  const out: string[] = [];
  for (const r of tag.ndefMessage ?? []) {
    try {
      const payload = Uint8Array.from(r.payload as number[]);
      if (Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_TEXT)) out.push(`${L('글자', 'Text')}: ${Ndef.text.decodePayload(payload)}`);
      else if (Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI)) out.push(`${L('주소', 'URL')}: ${Ndef.uri.decodePayload(payload)}`);
      else out.push(L(`기타 데이터 ${payload.length}바이트`, `Other data, ${payload.length} bytes`));
    } catch {
      out.push(L('읽을 수 없는 기록', 'Unreadable record'));
    }
  }
  return out;
}

// 태그를 댈 때까지 기다린다(최대 timeoutMs). 못 읽으면 null
export async function readNfcTag(timeoutMs = 20000): Promise<NfcRead | null> {
  await ensureStarted();
  const timer = setTimeout(() => void NfcManager.cancelTechnologyRequest().catch(() => {}), timeoutMs);
  try {
    await NfcManager.requestTechnology([NfcTech.Ndef, NfcTech.NfcA, NfcTech.NfcB, NfcTech.NfcF, NfcTech.NfcV, NfcTech.IsoDep]);
    const tag = await NfcManager.getTag();
    if (!tag) return null;
    return { id: tag.id ?? null, techs: (tag.techTypes ?? []).map((t) => t.split('.').pop() ?? t), records: decodeRecords(tag) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    void NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}

export function cancelNfc() {
  void NfcManager.cancelTechnologyRequest().catch(() => {});
}
