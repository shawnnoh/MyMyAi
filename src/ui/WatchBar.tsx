import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { cancelWatch, listWatches, onWatchesChange, type Watch } from '../watch/watches';
import { C } from './theme';
import { L } from '../i18n';

// 채팅 화면 위에 붙는 상태 바: 대기 중인 알림을 한 줄씩 보여주고 취소할 수 있게 한다.
// 대기 중인 알림이 없으면 아무것도 그리지 않는다.

function remaining(dueAt: number, now: number) {
  const s = Math.max(0, Math.ceil((dueAt - now) / 1000));
  if (s < 60) return L(`${s}초 남음`, `${s}s left`);
  if (s < 3600) return L(`${Math.floor(s / 60)}분 ${s % 60}초 남음`, `${Math.floor(s / 60)}m ${s % 60}s left`);
  return L(`${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분 남음`, `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`);
}

export function WatchBar() {
  const [watches, setWatches] = useState<Watch[]>(listWatches);
  const [now, setNow] = useState(Date.now());

  useEffect(() => onWatchesChange(setWatches), []);

  // 타이머가 있을 때만 1초마다 남은 시간을 다시 그린다
  const hasTimer = watches.some((w) => w.dueAt);
  useEffect(() => {
    if (!hasTimer) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hasTimer]);

  if (!watches.length) return null;

  return (
    <View style={s.bar}>
      {watches.map((w) => (
        <View key={w.id} style={s.row}>
          <Text style={s.text} numberOfLines={1}>
            {w.icon} {w.label} {L('알림 대기', 'alert pending')}
            <Text style={s.status}>
              {w.dueAt ? ` · ${remaining(w.dueAt, now)}` : w.status ? ` · ${w.status}` : ''}
            </Text>
          </Text>
          <Pressable onPress={() => cancelWatch(w.id)} hitSlop={10}>
            <Text style={s.cancel}>{L('취소', 'Cancel')}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    backgroundColor: C.surface2,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1, color: C.text, fontSize: 13, fontWeight: '600' },
  status: { color: C.sub, fontWeight: '400' },
  cancel: { color: C.bad, fontSize: 13, fontWeight: '600' },
});
