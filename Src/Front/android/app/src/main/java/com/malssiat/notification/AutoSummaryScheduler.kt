package com.malssiat.notification

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log

/**
 * 새 연락 자동 요약의 1시간 묶음 (#93, 팀 확정: 1시간마다 끊어서 보냄).
 *
 * - 알림 리스너가 새 메시지를 저장했을 때 진행 중인 묶음이 없으면, 지금부터 1시간 뒤를 묶음 끝으로 정한다.
 *   그 사이에 오는 메시지는 같은 묶음에 쌓인다 (기다리지 않고 1시간이 되면 끊음).
 * - 1시간이 되면 [AutoSummaryTaskService]를 띄워 JS(runAutoSummary)가 쌓인 대화방을 AI로 보낸다.
 *   어떤 대화방을 보낼지는 JS가 정한다 (요약이 없거나 그 뒤에 새 메시지가 온 대화방).
 * - 묶음 끝 시각은 저장해 두어서, 프로세스가 다시 시작돼도 리스너가 연결될 때 [resume]으로 이어 간다.
 * - 앱을 열면 JS가 1시간을 기다리지 않고 바로 보낸다. 이때 남은 묶음이 끝나도 보낼 것이 없으면 아무것도 보내지 않는다.
 *
 * 메시지 내용은 여기서 다루지 않는다 (시각만 저장).
 */
object AutoSummaryScheduler {
    const val WINDOW_MS = 60 * 60 * 1000L

    private const val TAG = "MalssiatAutoSummary"
    private const val PREFS = "malssiat_auto_summary"
    private const val KEY_DUE_AT = "due_at"

    private val handler by lazy { Handler(Looper.getMainLooper()) }
    private var pending: Runnable? = null

    /** 저장된 묶음 끝 시각([dueAt], 없으면 0)과 지금으로 할 일을 정한다 (단위 테스트용으로 분리) */
    sealed interface Action {
        /** 새 1시간 묶음 시작 */
        data object Start : Action
        /** 진행 중인 묶음: [delayMs] 뒤에 보냄 */
        data class Wait(val delayMs: Long) : Action
        /** 이미 끝난 묶음: 지금 보냄 */
        data object FireNow : Action
        /** 진행 중인 묶음 없음 (리스너 재연결 때) */
        data object Idle : Action
    }

    /** 새 메시지를 저장했을 때 */
    fun onSavedAction(dueAt: Long, now: Long): Action = when {
        dueAt > now -> Action.Wait(dueAt - now)
        dueAt > 0L -> Action.FireNow
        else -> Action.Start
    }

    /** 리스너가 다시 연결됐을 때 */
    fun resumeAction(dueAt: Long, now: Long): Action = when {
        dueAt == 0L -> Action.Idle
        dueAt <= now -> Action.FireNow
        else -> Action.Wait(dueAt - now)
    }

    /** 새 메시지를 저장했을 때. 진행 중인 묶음이 없으면 1시간 묶음을 시작한다 */
    @Synchronized
    fun onMessagesSaved(context: Context, now: Long = System.currentTimeMillis()) {
        val app = context.applicationContext
        apply(app, onSavedAction(prefs(app).getLong(KEY_DUE_AT, 0L), now), now)
    }

    /** 리스너가 연결될 때(프로세스 재시작 등) 남은 묶음을 이어 간다 */
    @Synchronized
    fun resume(context: Context, now: Long = System.currentTimeMillis()) {
        val app = context.applicationContext
        apply(app, resumeAction(prefs(app).getLong(KEY_DUE_AT, 0L), now), now)
    }

    private fun apply(app: Context, action: Action, now: Long) {
        when (action) {
            Action.Start -> {
                prefs(app).edit().putLong(KEY_DUE_AT, now + WINDOW_MS).apply()
                schedule(app, WINDOW_MS)
            }
            // 이미 진행 중. 프로세스가 다시 시작돼 타이머만 사라졌으면 다시 건다
            is Action.Wait -> if (pending == null) schedule(app, action.delayMs)
            // 프로세스가 내려가 있던 동안 끝난 묶음: 지금 보내고, 새 묶음은 다음 메시지부터
            Action.FireNow -> fire(app)
            Action.Idle -> Unit
        }
    }

    private fun schedule(app: Context, delayMs: Long) {
        pending?.let(handler::removeCallbacks)
        val task = Runnable {
            synchronized(this) {
                pending = null
                fire(app)
            }
        }
        pending = task
        handler.postDelayed(task, delayMs)
    }

    private fun fire(app: Context) {
        prefs(app).edit().remove(KEY_DUE_AT).apply()
        // 백그라운드 서비스 시작이 막히는 기기(Android 8+ 제한)면 이번 묶음은 건너뜀.
        // 쌓인 연락은 앱을 열 때 JS가 보내므로 잃지 않음
        runCatching { AutoSummaryTaskService.start(app) }
            .onSuccess { Log.d(TAG, "1시간 묶음이 끝나 자동 요약 시작") }
            .onFailure { Log.w(TAG, "자동 요약 서비스를 시작하지 못함 (앱을 열 때 보냄)", it) }
    }

    private fun prefs(app: Context) = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
