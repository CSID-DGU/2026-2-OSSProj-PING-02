package com.malssiat.reminder

import android.content.Context

/**
 * "나중에 답하기" 알림 예약 목록 (#91). 대화 키 → 알릴 시각(epoch ms)만 저장한다.
 *
 * 이름·메시지 내용은 저장하지 않는다 (SharedPreferences는 암호화되지 않음).
 * 이름은 알림을 띄울 때 암호화된 알림 DB에서 읽는다 ([ReminderReceiver]).
 * 폰을 다시 켜면 AlarmManager 예약이 사라져서, 이 목록으로 다시 예약한다.
 * 대화 키는 JS의 toConversationKey와 같은 "패키지::대화방 ID".
 */
class ReminderStore(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun put(conversationKey: String, atMillis: Long) {
        prefs.edit().putLong(conversationKey, atMillis).apply()
    }

    fun remove(conversationKey: String) {
        prefs.edit().remove(conversationKey).apply()
    }

    fun get(conversationKey: String): Long? =
        if (prefs.contains(conversationKey)) prefs.getLong(conversationKey, 0L) else null

    fun all(): Map<String, Long> =
        prefs.all.mapNotNull { (key, value) -> (value as? Long)?.let { key to it } }.toMap()

    companion object {
        private const val PREFS = "malssiat.reminders"
    }
}
