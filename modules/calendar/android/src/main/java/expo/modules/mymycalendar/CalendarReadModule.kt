package expo.modules.mymycalendar

import android.content.ContentUris
import android.provider.CalendarContract
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 캘린더를 읽기만 한다. 쓰기·지우기는 없다.
// expo-calendar는 VISIBLE=1인 캘린더와 "기간 안에서 시작해 기간 안에서 끝나는" 일정만 돌려줘서
// 공유받은 일정이 빠졌다(실기기, 2026-12-16). 여기서는 Instances 표에서 기간과 겹치는 일정을 조건 없이 가져오고,
// 캘린더마다 표시·동기화 상태를 같이 돌려줘서 왜 빠지는지 알릴 수 있게 한다.
class CalendarReadModule : Module() {
  private val resolver get() = appContext.reactContext?.contentResolver

  override fun definition() = ModuleDefinition {
    Name("MyMyCalendar")

    Function("calendars") {
      val r = resolver ?: return@Function emptyList<Map<String, Any?>>()
      val cols = arrayOf(
        CalendarContract.Calendars._ID,
        CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
        CalendarContract.Calendars.ACCOUNT_NAME,
        CalendarContract.Calendars.ACCOUNT_TYPE,
        CalendarContract.Calendars.OWNER_ACCOUNT,
        CalendarContract.Calendars.VISIBLE,
        CalendarContract.Calendars.SYNC_EVENTS,
        CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL,
      )
      val out = mutableListOf<Map<String, Any?>>()
      r.query(CalendarContract.Calendars.CONTENT_URI, cols, null, null, null)?.use { c ->
        while (c.moveToNext()) {
          out += mapOf(
            "id" to c.getLong(0).toString(),
            "title" to c.getString(1),
            "accountName" to c.getString(2),
            "accountType" to c.getString(3),
            "ownerAccount" to c.getString(4),
            "visible" to (c.getInt(5) != 0),
            "syncEvents" to (c.getInt(6) != 0),
            "accessLevel" to c.getInt(7),
          )
        }
      }
      out
    }

    // startMs~endMs와 겹치는 모든 일정 회차(반복 일정 포함). 표시 여부로 거르지 않는다.
    Function("instances") { startMs: Double, endMs: Double ->
      val r = resolver ?: return@Function emptyList<Map<String, Any?>>()
      val b = CalendarContract.Instances.CONTENT_URI.buildUpon()
      ContentUris.appendId(b, startMs.toLong())
      ContentUris.appendId(b, endMs.toLong())
      val cols = arrayOf(
        CalendarContract.Instances.EVENT_ID,
        CalendarContract.Instances.TITLE,
        CalendarContract.Instances.BEGIN,
        CalendarContract.Instances.END,
        CalendarContract.Instances.ALL_DAY,
        CalendarContract.Instances.EVENT_LOCATION,
        CalendarContract.Instances.CALENDAR_ID,
        CalendarContract.Instances.STATUS,
        CalendarContract.Instances.SELF_ATTENDEE_STATUS,
      )
      val out = mutableListOf<Map<String, Any?>>()
      r.query(b.build(), cols, null, null, "${CalendarContract.Instances.BEGIN} ASC")?.use { c ->
        while (c.moveToNext()) {
          out += mapOf(
            "eventId" to c.getLong(0).toString(),
            "title" to c.getString(1),
            "begin" to c.getLong(2).toDouble(),
            "end" to c.getLong(3).toDouble(),
            "allDay" to (c.getInt(4) != 0),
            "location" to c.getString(5),
            "calendarId" to c.getLong(6).toString(),
            "canceled" to (!c.isNull(7) && c.getInt(7) == CalendarContract.Events.STATUS_CANCELED),
            "declined" to (!c.isNull(8) && c.getInt(8) == CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED),
          )
        }
      }
      out
    }
  }
}
