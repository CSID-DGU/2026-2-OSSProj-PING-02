package com.malssiat.reminder

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.malssiat.MainActivity
import com.malssiat.R
import com.malssiat.notification.data.NotificationDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * "나중에 답하기" 시각이 되면 알림을 띄운다 (#91). 폰을 다시 켜거나 앱이 업데이트되면 예약을 다시 건다.
 * 알림을 누르면 그 대화 상세(D03)로 간다: MainActivity를 malssiat://reminder?conversationId=… 로 열고
 * JS(src/services/reminder/reminderLaunch.ts)가 받아서 이동한다.
 * 이름은 암호화된 알림 DB에서 읽고, 로그에는 대화 키·이름을 남기지 않는다.
 */
class ReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_FIRE -> {
                val key = intent.getStringExtra(EXTRA_KEY) ?: return
                val pending = goAsync()
                scope.launch {
                    try {
                        fire(context.applicationContext, key)
                    } catch (e: RuntimeException) {
                        Log.e(TAG, "나중에 답하기 알림 실패", e)
                    } finally {
                        pending.finish()
                    }
                }
            }
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED ->
                ReminderScheduler.rescheduleAll(context.applicationContext)
        }
    }

    private suspend fun fire(context: Context, conversationKey: String) {
        val store = ReminderStore(context)
        // 그사이 취소됐거나(답장함 등) 다른 시각으로 바뀌었으면 띄우지 않는다 (바뀐 시각은 그 예약이 띄움)
        val at = store.get(conversationKey) ?: return
        if (at > System.currentTimeMillis() + EARLY_TOLERANCE_MS) return
        store.remove(conversationKey)

        val content = loadContent(context, conversationKey)
        show(context, conversationKey, content)
    }

    /** 알림 DB에서 대화방 이름을 읽는다. 못 읽으면(DB 열기 실패·메시지가 지워짐) 이름 없는 문구 */
    private suspend fun loadContent(context: Context, conversationKey: String): ReminderContent {
        val (packageName, conversationId) = splitKey(conversationKey) ?: return ReminderContent.NAMELESS
        return runCatching {
            val rows = NotificationDatabase.get(context).notificationDao()
                .getRecentByConversation(packageName, conversationId, NAME_LOOKUP_ROWS)
            ReminderContent.fromRows(rows)
        }.getOrElse {
            Log.w(TAG, "알림 DB에서 이름을 읽지 못함", it)
            ReminderContent.NAMELESS
        }
    }

    private fun show(context: Context, conversationKey: String, content: ReminderContent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return // 알림 권한을 거절함 (목록의 "나중에 답하기" 표시는 그대로 남음)
        }
        ensureChannel(context)
        val manager = NotificationManagerCompat.from(context)
        val publicVersion = baseBuilder(context, ReminderContent.NAMELESS).build()
        val notification = baseBuilder(context, content)
            .setContentIntent(openIntent(context, conversationKey))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .build()
        try {
            manager.notify(notificationIdOf(conversationKey), notification)
        } catch (e: SecurityException) {
            Log.w(TAG, "알림 권한 없음", e)
        }
    }

    private fun baseBuilder(context: Context, content: ReminderContent) =
        NotificationCompat.Builder(context, CHANNEL_ID)
            // TODO(에셋): 알림용 흰색 단색 아이콘을 받으면 교체 (지금은 앱 아이콘)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(content.title)
            .setContentText(content.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(content.body))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)

    private fun openIntent(context: Context, conversationKey: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .setData(launchUri(conversationKey))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(
            context,
            notificationIdOf(conversationKey),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "나중에 답하기로 한 대화를 정한 시간에 알려 드려요"
                lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
            },
        )
    }

    companion object {
        private const val TAG = "MalssiatReminder"
        const val ACTION_FIRE = "com.malssiat.reminder.FIRE"
        const val EXTRA_KEY = "conversationKey"
        private const val CHANNEL_ID = "reply_reminders"
        private const val CHANNEL_NAME = "나중에 답하기"
        private const val NAME_LOOKUP_ROWS = 20
        /** 일반 알람이 조금 일찍 울려도 띄운다 */
        private const val EARLY_TOLERANCE_MS = 60_000L
        private const val SEPARATOR = "::"

        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

        /** JS의 parseConversationKey와 같다: 첫 "::" 앞이 패키지, 뒤가 대화방 ID */
        internal fun splitKey(conversationKey: String): Pair<String, String>? {
            val i = conversationKey.indexOf(SEPARATOR)
            if (i <= 0) return null
            return conversationKey.substring(0, i) to conversationKey.substring(i + SEPARATOR.length)
        }

        internal fun launchUri(conversationKey: String): Uri =
            Uri.Builder()
                .scheme("malssiat")
                .authority("reminder")
                .appendQueryParameter("conversationId", conversationKey)
                .build()

        internal fun notificationIdOf(conversationKey: String): Int = conversationKey.hashCode()
    }
}
