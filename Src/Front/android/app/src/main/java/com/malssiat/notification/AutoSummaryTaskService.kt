package com.malssiat.notification

import android.content.Context
import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * 새 연락 자동 요약 (#93)을 화면 없이 돌리는 Headless JS 서비스.
 * [AutoSummaryScheduler]가 1시간 묶음이 끝나면 띄우고, JS의 "MalssiatAutoSummary" 작업(index.js)이
 * 저장된 토큰으로 세션을 복구한 뒤 쌓인 대화방을 AI로 보낸다. 작업이 끝나면 서비스도 멈춘다.
 */
class AutoSummaryTaskService : HeadlessJsTaskService() {

    override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
        HeadlessJsTaskConfig(
            TASK_KEY,
            Arguments.createMap(),
            TIMEOUT_MS,
            // 앱이 앞에 있을 때도 돌아도 됨 (JS가 같은 작업을 한 번만 돌게 막음)
            true,
        )

    companion object {
        /** JS AUTO_SUMMARY_TASK와 같은 이름 */
        const val TASK_KEY = "MalssiatAutoSummary"

        /** 대화방 8개를 차례로 보내는 시간 (AI 응답 최대 35초 × 여유) */
        private const val TIMEOUT_MS = 5 * 60 * 1000L

        fun start(context: Context) {
            val intent = Intent(context, AutoSummaryTaskService::class.java)
            context.startService(intent)
            acquireWakeLockNow(context)
        }
    }
}
