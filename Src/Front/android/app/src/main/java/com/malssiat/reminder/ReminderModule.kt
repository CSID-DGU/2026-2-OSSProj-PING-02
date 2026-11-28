package com.malssiat.reminder

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * "나중에 답하기" 알림 예약 (#91). JS 쪽 사용법은 src/native/Reminders.ts 참고.
 * 대화 키와 시각만 받는다 (이름은 알림을 띄울 때 알림 DB에서 읽음).
 */
class ReminderModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    /** atMillis(epoch ms)에 알림 예약. 같은 대화는 시각만 바뀐다 */
    @ReactMethod
    fun schedule(conversationKey: String, atMillis: Double, promise: Promise) {
        runCatching { ReminderScheduler.schedule(reactContext, conversationKey, atMillis.toLong()) }
            .onSuccess { promise.resolve(null) }
            .onFailure { promise.reject(E_SCHEDULE_FAILED, "알림을 예약하지 못했습니다.") }
    }

    /** 예약 취소 (답장함·확인함·미룬 것 취소) */
    @ReactMethod
    fun cancel(conversationKey: String, promise: Promise) {
        runCatching { ReminderScheduler.cancel(reactContext, conversationKey) }
            .onSuccess { promise.resolve(null) }
            .onFailure { promise.reject(E_SCHEDULE_FAILED, "알림 예약을 취소하지 못했습니다.") }
    }

    companion object {
        const val NAME = "Reminders"
        private const val E_SCHEDULE_FAILED = "SCHEDULE_FAILED"
    }
}
