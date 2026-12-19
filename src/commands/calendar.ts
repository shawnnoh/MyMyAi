import { L, isEn } from '../i18n';
import * as Calendar from 'expo-calendar/legacy';
import { requestCalendarPermission } from '../privacy/permissions';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { register } from '../registry/registry';

type CalInfo = { id: string; title?: string | null; visible?: boolean; syncEvents?: boolean };
type RawEvent = { id: string; title?: string | null; s: Date; e: Date; allDay: boolean; location?: string | null; calendarId: string };
type NativeInstance = {
  eventId: string; title: string | null; begin: number; end: number; allDay: boolean;
  location: string | null; calendarId: string; canceled: boolean; declined: boolean;
};
// 로컬 모듈 modules/calendar(Android). 없으면 expo-calendar 경로를 쓴다
const NativeCal = requireOptionalNativeModule<{
  calendars(): CalInfo[];
  instances(startMs: number, endMs: number): NativeInstance[];
}>('MyMyCalendar');

// 폰 캘린더(구글·삼성 등 기기에 동기화된 일정)를 읽기만 한다.
// 주의: expo-calendar(legacy)는 Android에서 읽기에도 READ_CALENDAR와 WRITE_CALENDAR를 둘 다 요구한다.
// 처음에 WRITE를 막았더니 읽기 권한을 줘도 항상 "권한 없음"이 됐다(2026-12-16). 그래서 둘 다 받되,
// 일정을 만들거나 지우는 명령은 등록하지 않았다. 추가할 때는 permission: 'confirm'으로.
// 일정 내용은 기기 밖으로 나가지 않는다. 모델도 폰 안에서 돈다.
//
// 빠지는 일정 주의(2026-12-16 실기기: "공유받은 일정이 안 나온다", 넓혀 가져온 뒤에도 그대로):
// expo-calendar의 getEventsAsync는 Android에서 "기간 안에서 시작해서 끝나는" 일정만, 그리고 표시(VISIBLE)로 켜진
// 캘린더만 돌려준다. 그래서 로컬 모듈 modules/calendar(MyMyCalendar)로 Instances 표를 직접 읽어 겹치는 일정을 전부 가져온다.
// 동기화(SYNC_EVENTS)가 꺼진 캘린더는 폰에 일정 자체가 없으므로 이름을 알려 준다. 실기기 확인 전.

type Range = 'today' | 'tomorrow' | 'week';

function rangeOf(range: Range) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (range === 'tomorrow') start.setDate(start.getDate() + 1);
  const end = new Date(start);
  end.setDate(end.getDate() + (range === 'week' ? 7 : 1));
  return { start, end };
}

const rangeLabel = (r: Range) => ({ today: L('오늘', 'Today'), tomorrow: L('내일', 'Tomorrow'), week: L('앞으로 7일', 'Next 7 days') })[r];
const DAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}(${(isEn() ? DAYS_EN : DAYS_KO)[d.getDay()]})`;

register<{ range?: Range }>({
  name: 'calendar_events',
  description: 'Reads events from the phone calendar. Examples: "what\'s on today?", "anything tomorrow?", "my schedule this week"',
  parameters: {
    type: 'object',
    properties: {
      range: { type: 'string', enum: ['today', 'tomorrow', 'week'], description: 'Period. Default today' },
    },
    required: [],
  },
  permission: 'auto', // 읽기만 한다. 일정 만들기·지우기 명령을 추가할 때는 'confirm'으로
  platforms: ['android', 'ios'],
  sensors: ['calendar'],
  run: async ({ range = 'today' }) => {
    const perm = await requestCalendarPermission();
    if (perm !== 'granted') {
      return { ok: false, error: L('캘린더 권한이 없어서 일정을 볼 수 없어요. 설정 > 센서·권한에서 허용해 주세요.', "Can't view events without calendar permission. Allow it in Settings > Sensors & permissions.") };
    }
    const { start, end } = rangeOf(range);
    const DAY = 24 * 3600 * 1000;
    // 앞뒤로 하루씩 넓혀 가져온다(종일 일정은 UTC 자정 기준이라 한국 시간과 9시간 어긋난다)
    const wideStart = new Date(start.getTime() - DAY);
    const wideEnd = new Date(end.getTime() + DAY);

    let calendars: CalInfo[];
    let raw: RawEvent[];
    if (NativeCal) {
      // 직접 읽기: 표시 여부와 상관없이 기간과 겹치는 일정 전부
      calendars = NativeCal.calendars();
      raw = NativeCal.instances(wideStart.getTime(), wideEnd.getTime())
        .filter((e) => !e.canceled && !e.declined)
        .map((e) => ({ id: e.eventId, title: e.title, s: new Date(e.begin), e: new Date(e.end), allDay: e.allDay, location: e.location, calendarId: e.calendarId }));
    } else {
      // 모듈이 없을 때(예: iOS)의 예전 경로
      const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
      calendars = cals.map((c) => ({ id: c.id, title: c.title, visible: c.isVisible !== false, syncEvents: c.isSynced !== false }));
      raw = (await Calendar.getEventsAsync(cals.map((c) => c.id), new Date(wideStart.getTime() - 13 * DAY), wideEnd)).map((e) => ({
        id: e.id, title: e.title, s: new Date(e.startDate), e: new Date(e.endDate), allDay: e.allDay, location: e.location, calendarId: e.calendarId,
      }));
    }
    if (!calendars.length) return { ok: false, error: L('이 폰에 캘린더가 없어요.', 'This phone has no calendars.') };

    const seen = new Set<string>();
    const events = raw
      .map((e) => {
        let s = e.s;
        let en = e.e;
        if (e.allDay) {
          // 종일 일정은 UTC 날짜 기준으로 저장된다. 그 날짜의 현지 자정으로 바꾼다
          s = new Date(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
          en = new Date(en.getUTCFullYear(), en.getUTCMonth(), en.getUTCDate());
          if (en <= s) en = new Date(s.getTime() + DAY);
        }
        return { ...e, s, e: en };
      })
      .filter((e) => e.s < end && e.e > start) // 기간과 겹치면 포함
      .filter((e) => {
        // 같은 일정이 두 계정에 동기화돼 있거나 같은 회차가 겹치면 한 번만
        const k = `${(e.title ?? '').trim()}@${e.s.getTime()}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.s.getTime() - b.s.getTime());

    // 동기화가 꺼진 캘린더는 폰에 일정 자체가 없다(공유받은 캘린더가 흔히 그렇다)
    const notSynced = calendars.filter((c) => c.syncEvents === false).map((c) => c.title ?? L('이름 없음', 'Unnamed'));
    // 숨김 캘린더도 이제 읽지만, 어느 캘린더에서 왔는지 보이게 이름을 붙인다
    const hidden = calendars.filter((c) => c.visible === false && c.syncEvents !== false).map((c) => c.title ?? L('이름 없음', 'Unnamed'));

    const calName = new Map(calendars.map((c) => [c.id, c.title]));
    const items = events.slice(0, 20).map((e) => ({
      title: e.title || L('(제목 없음)', '(No title)'),
      date: md(e.s),
      time: e.allDay
        ? e.e.getTime() - e.s.getTime() > 24 * 3600 * 1000
          ? L(`종일(~${md(new Date(e.e.getTime() - 1))})`, `All day (until ${md(new Date(e.e.getTime() - 1))})`)
          : L('종일', 'All day')
        : e.s < start
          ? L(`~${hm(e.e)}(이어짐)`, `until ${hm(e.e)} (continues)`)
          : `${hm(e.s)}~${hm(e.e)}`,
      location: e.location || undefined,
      calendar: calName.get(e.calendarId),
    }));

    const label = rangeLabel(range);
    return {
      ok: true,
      data: {
        range: label,
        count: events.length,
        events: items,
        truncated: events.length > items.length,
        calendarsRead: calendars.length - notSynced.length,
        notSyncedCalendars: notSynced.length ? notSynced : undefined,
        hiddenButRead: hidden.length ? hidden : undefined,
      },
      card: {
        title: L(`📅 ${label} 일정 ${events.length}개`, `📅 ${label}: ${events.length} event${events.length === 1 ? '' : 's'}`),
        lines: items.length
          ? items.map((i) => `${range === 'week' ? i.date + ' ' : ''}${i.time} ${i.title}${i.location ? ` · ${i.location}` : ''}`)
          : [L('일정이 없어요', 'No events')],
        note:
          [
            events.length > items.length ? L(`처음 ${items.length}개만 보여줘요`, `Showing the first ${items.length}`) : '',
            notSynced.length
              ? L(`동기화가 꺼져서 폰에 일정이 없는 캘린더: ${notSynced.join(', ')}. 구글 캘린더 앱 > 설정 > 계정에서 그 캘린더의 동기화를 켜 주세요`, `Calendars with sync off, so the phone has no events for them: ${notSynced.join(', ')}. Turn on sync for them in the Google Calendar app > Settings > account`)
              : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
      },
    };
  },
});
