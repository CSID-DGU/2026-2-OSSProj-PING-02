package com.malssiat.reminder

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * "나중에 답하기" 알림을 AlarmManager로 예약한다 (#91).
 *
 * 정확한 시각 알람은 Android 14부터 "알람 및 리마인더" 특별 권한이 필요해서(팀 결정: 쓰지 않음)
 * 절전 모드에서도 울리는 일반 알람(setAndAllowWhileIdle)을 쓴다 → 몇 분 늦을 수 있다.
 * 대화마다 예약 하나: 같은 대화를 다시 미루면 시각만 바뀐다.
 */
object ReminderScheduler {

    fun schedule(context: Context, conversationKey: String, atMillis: Long) {
        ReminderStore(context).put(conversationKey, atMillis)
        setAlarm(context, conversationKey, atMillis)
    }

    fun cancel(context: Context, conversationKey: String) {
        ReminderStore(context).remove(conversationKey)
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        alarm.cancel(pendingIntent(context, conversationKey))
    }

    /** 폰을 다시 켰거나 앱이 업데이트된 뒤 저장된 예약을 다시 건다. 지난 시각은 바로 울린다 */
    fun rescheduleAll(context: Context) {
        ReminderStore(context).all().forEach { (key, at) -> setAlarm(context, key, at) }
    }

    private fun setAlarm(context: Context, conversationKey: String, atMillis: Long) {
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        alarm.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            atMillis.coerceAtLeast(System.currentTimeMillis()),
            pendingIntent(context, conversationKey),
        )
    }

    /** 대화마다 다른 PendingIntent가 되도록 data에 대화 키를 넣는다 (Intent.filterEquals는 extras를 보지 않음) */
    internal fun fireIntent(context: Context, conversationKey: String): Intent =
        Intent(context, ReminderReceiver::class.java)
            .setAction(ReminderReceiver.ACTION_FIRE)
            .setData(Uri.Builder().scheme("malssiat-reminder").opaquePart(conversationKey).build())
            .putExtra(ReminderReceiver.EXTRA_KEY, conversationKey)

    private fun pendingIntent(context: Context, conversationKey: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            0,
            fireIntent(context, conversationKey),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
}
