import { Vibration } from 'react-native';

// "되면 알려줘" 대기 목록. 조건을 지켜보다가 맞으면 진동으로 알리고 목록에서 뺀다.
// 한계: 앱이 화면에 떠 있는 동안만 확실히 동작한다. 앱을 내리면 Android가 JS 타이머와 센서를 멈출 수 있다.
// 백그라운드 알림(포그라운드 서비스, 로컬 알림)은 다음 단계.

export interface Watch {
  id: string;
  icon: string;
  label: string; // 예: "3초 뒤", "어두워지면"
  message: string; // 알릴 때 보여줄 문구
  createdAt: number;
  dueAt?: number; // 타이머만
  status?: string; // 지금 값. 예: "지금 120 lux"
}

type Stop = () => void;

const watches = new Map<string, { watch: Watch; stop: Stop }>();
const changeListeners = new Set<(list: Watch[]) => void>();
const firedListeners = new Set<(w: Watch) => void>();

export const MAX_WATCHES = 5;

function emitChange() {
  const list = listWatches();
  for (const l of changeListeners) l(list);
}

export function listWatches(): Watch[] {
  return [...watches.values()].map((v) => v.watch).sort((a, b) => a.createdAt - b.createdAt);
}

export function onWatchesChange(cb: (list: Watch[]) => void) {
  changeListeners.add(cb);
  return () => void changeListeners.delete(cb);
}

export function onWatchFired(cb: (w: Watch) => void) {
  firedListeners.add(cb);
  return () => void firedListeners.delete(cb);
}

// start는 감시를 시작하고 멈추는 함수를 돌려준다. 조건이 맞으면 fire(), 값이 바뀌면 setStatus()를 부른다.
export function addWatch(
  w: Omit<Watch, 'id' | 'createdAt'>,
  start: (fire: () => void, setStatus: (s: string) => void) => Stop,
): Watch | null {
  if (watches.size >= MAX_WATCHES) return null;
  const watch: Watch = { ...w, id: `w${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, createdAt: Date.now() };
  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    entry.stop();
    watches.delete(watch.id);
    Vibration.vibrate([0, 500, 250, 500, 250, 500]);
    for (const l of firedListeners) l(watch);
    emitChange();
  };
  const setStatus = (s: string) => {
    if (done || watch.status === s) return;
    watch.status = s;
    emitChange();
  };
  const entry = { watch, stop: () => {} };
  watches.set(watch.id, entry);
  entry.stop = start(fire, setStatus);
  emitChange();
  return watch;
}

export function cancelWatch(id: string) {
  const e = watches.get(id);
  if (!e) return false;
  e.stop();
  watches.delete(id);
  emitChange();
  return true;
}

export function cancelAllWatches() {
  const n = watches.size;
  for (const id of [...watches.keys()]) cancelWatch(id);
  return n;
}
