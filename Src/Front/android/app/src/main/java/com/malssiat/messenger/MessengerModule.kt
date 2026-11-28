package com.malssiat.messenger

import android.app.ActivityOptions
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Telephony
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.malssiat.notification.ConversationIntents
import com.malssiat.notification.ReplyActions

/**
 * 답장 화면의 "복사하고 메신저 열기"에 쓰는 네이티브 모듈 (#69).
 * JS 쪽 사용법은 src/native/Messenger.ts 참고.
 * 복사한 답장과 메시지 내용은 로그에 남기지 않는다.
 */
class MessengerModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    /** 답장을 클립보드에 복사한다 */
    @ReactMethod
    fun copyText(text: String, promise: Promise) {
        runCatching {
            val clipboard = reactContext.getSystemService(ClipboardManager::class.java)
                ?: error("clipboard unavailable")
            clipboard.setPrimaryClip(ClipData.newPlainText(CLIP_LABEL, text))
        }
            .onSuccess { promise.resolve(null) }
            .onFailure { promise.reject(E_COPY_FAILED, "복사하지 못했습니다.") }
    }

    /**
     * 클립보드 글자를 읽는다 (05 연락 D04 "붙여넣기"). 비어 있거나 글자가 아니면 "".
     * Android 10부터 화면에 보이는 앱만 읽을 수 있어서 사용자가 버튼을 누른 순간에만 부른다.
     * Android 12부터는 시스템이 "붙여넣음" 안내를 직접 띄운다.
     */
    @ReactMethod
    fun readText(promise: Promise) {
        runCatching {
            val clipboard = reactContext.getSystemService(ClipboardManager::class.java)
                ?: error("clipboard unavailable")
            clipText(clipboard.primaryClip, reactContext)
        }
            .onSuccess { promise.resolve(it) }
            .onFailure { promise.reject(E_READ_FAILED, "붙여넣지 못했습니다.") }
    }

    /**
     * 앱 첫 화면을 연다. 설치되지 않았거나 열 수 있는 화면이 없으면 E_APP_NOT_INSTALLED.
     * 런처 앱 목록은 AndroidManifest의 <queries>(MAIN/LAUNCHER)로 보이게 해 두었다.
     */
    @ReactMethod
    fun openApp(packageName: String, promise: Promise) {
        val intent = reactContext.packageManager.getLaunchIntentForPackage(packageName)
        if (intent == null) {
            promise.reject(E_APP_NOT_INSTALLED, "앱을 찾을 수 없습니다.")
            return
        }
        runCatching { startActivity(intent) }
            .onSuccess { promise.resolve(null) }
            .onFailure { promise.reject(E_APP_NOT_INSTALLED, "앱을 열 수 없습니다.") }
    }

    /**
     * 알림에 담겨 있던 동작으로 그 대화방을 연다.
     * 열었으면 true, 기억해 둔 동작이 없거나 메신저가 취소했으면 false (JS가 openApp으로 첫 화면을 연다).
     */
    @ReactMethod
    fun openConversation(packageName: String, conversationId: String, promise: Promise) {
        val pending = ConversationIntents.get(packageName, conversationId)
        if (pending == null) {
            promise.resolve(false)
            return
        }
        try {
            sendFromForeground(pending)
            promise.resolve(true)
        } catch (e: PendingIntent.CanceledException) {
            ConversationIntents.remove(packageName, conversationId)
            promise.resolve(false)
        } catch (e: RuntimeException) {
            promise.resolve(false)
        }
    }

    /** 그 대화방 알림에 바로 답장 동작이 남아 있는지 (#91). 확인 팝업 종류를 정할 때만 쓴다 */
    @ReactMethod
    fun canReply(packageName: String, conversationId: String, promise: Promise) {
        promise.resolve(ReplyActions.get(packageName, conversationId) != null)
    }

    /**
     * 알림의 답장 동작으로 글자를 보낸다 (#91).
     * 자동 전송 없음: JS는 사용자가 확인 팝업에서 "바로 보내기"를 누른 뒤에만 부른다.
     * 동작이 없거나 메신저가 취소했으면 E_REPLY_UNAVAILABLE (JS가 복사하고 메신저 열기로 안내).
     * 보낸 글자는 로그에 남기지 않는다.
     */
    @ReactMethod
    fun sendReply(packageName: String, conversationId: String, text: String, promise: Promise) {
        val action = ReplyActions.get(packageName, conversationId)
        if (action == null) {
            promise.reject(E_REPLY_UNAVAILABLE, "바로 답장할 수 있는 알림이 없습니다.")
            return
        }
        if (text.isBlank()) {
            promise.reject(E_SEND_FAILED, "보낼 내용이 없습니다.")
            return
        }
        try {
            sendFromForeground(action.actionIntent, ReplyActions.buildReplyIntent(action, text))
            promise.resolve(null)
        } catch (e: PendingIntent.CanceledException) {
            ReplyActions.remove(packageName, conversationId)
            promise.reject(E_REPLY_UNAVAILABLE, "알림이 사라져 보낼 수 없습니다.")
        } catch (e: RuntimeException) {
            promise.reject(E_SEND_FAILED, "보내지 못했습니다.")
        }
    }

    /** 기기의 기본 문자 앱 패키지 (없으면 null) */
    @ReactMethod
    fun getDefaultSmsPackage(promise: Promise) {
        promise.resolve(runCatching { Telephony.Sms.getDefaultSmsPackage(reactContext) }.getOrNull())
    }

    private fun startActivity(intent: Intent) {
        val activity = reactContext.currentActivity
        if (activity != null) {
            activity.startActivity(intent)
        } else {
            reactContext.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    /**
     * 다른 앱이 만든 PendingIntent로 화면을 열 때, Android 14(API 34)부터는 보내는 쪽(지금 화면에 보이는 말씨앗)이
     * 화면 열기를 허락한다고 옵션으로 밝혀야 한다. 사용자가 버튼을 누른 순간에만 부른다.
     */
    private fun sendFromForeground(pending: PendingIntent, fillIn: Intent? = null) {
        val options: Bundle? = when {
            Build.VERSION.SDK_INT >= 36 -> ActivityOptions.makeBasic()
                .setPendingIntentBackgroundActivityStartMode(
                    ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOW_IF_VISIBLE,
                )
                .toBundle()
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> ActivityOptions.makeBasic()
                .setPendingIntentBackgroundActivityStartMode(
                    @Suppress("DEPRECATION") ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED,
                )
                .toBundle()
            else -> null
        }
        pending.send(reactContext, 0, fillIn, null, null, null, options)
    }

    companion object {
        const val NAME = "Messenger"
        private const val CLIP_LABEL = "말씨앗 답장"
        private const val E_COPY_FAILED = "COPY_FAILED"
        private const val E_READ_FAILED = "READ_FAILED"
        private const val E_REPLY_UNAVAILABLE = "REPLY_UNAVAILABLE"
        private const val E_SEND_FAILED = "SEND_FAILED"

        /**
         * 클립보드 내용을 글자로 바꾼다. 항목이 여러 개면 줄바꿈으로 잇는다.
         * 글자 항목만 쓴다: 사진(URI)·인텐트 항목은 coerceToText가 "content://…" 같은 주소를 돌려주므로 뺀다.
         * 서식이 있는 글자(HTML)는 coerceToText로 보이는 글자만 남긴다.
         */
        internal fun clipText(clip: ClipData?, context: Context): String {
            if (clip == null) return ""
            return (0 until clip.itemCount)
                .map { clip.getItemAt(it) }
                .filter { it.text != null || it.htmlText != null }
                .mapNotNull { it.coerceToText(context)?.toString() }
                .filter { it.isNotBlank() }
                .joinToString("\n")
        }
        private const val E_APP_NOT_INSTALLED = "APP_NOT_INSTALLED"
    }
}
