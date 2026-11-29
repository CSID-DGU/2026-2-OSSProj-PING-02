package com.malssiat.notification

import android.app.Notification
import android.app.RemoteInput
import android.content.Intent
import android.os.Build
import android.os.Bundle

/**
 * 대화방별로 알림의 "답장" 동작(RemoteInput이 달린 Notification.Action)을 메모리에만 보관한다 (#91 바로 답장).
 *
 * - [ConversationIntents]와 같은 방식: PendingIntent는 DB에 저장할 수 없어서 앱 프로세스가 죽으면 사라지고,
 *   알림 리스너가 다시 연결될 때 알림창에 남아 있는 알림으로 다시 채워진다.
 * - 알림이 사라지면(사용자가 지움, 메신저에서 읽음) 그 동작도 지운다 → 바로 답장은 알림이 남아 있을 때만.
 * - 같은 대화방의 새 알림에 답장 동작이 없으면(미리보기 끔 등) 예전 동작도 지운다.
 * - 메시지 내용은 담기지 않는다. 보내는 글자는 사용자가 확인 팝업에서 "바로 보내기"를 누를 때만 넘긴다.
 * 키는 DB와 같은 (패키지, conversationId)다.
 */
object ReplyActions {
    private const val MAX_ENTRIES = 100

    private class Entry(val notificationKey: String, val action: Notification.Action)

    private val entries = object : LinkedHashMap<String, Entry>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Entry>?) =
            size > MAX_ENTRIES
    }

    private fun keyOf(packageName: String, conversationId: String) = "$packageName::$conversationId"

    @Synchronized
    fun put(packageName: String, conversationId: String, notificationKey: String, action: Notification.Action) {
        entries[keyOf(packageName, conversationId)] = Entry(notificationKey, action)
    }

    @Synchronized
    fun get(packageName: String, conversationId: String): Notification.Action? =
        entries[keyOf(packageName, conversationId)]?.action

    @Synchronized
    fun remove(packageName: String, conversationId: String) {
        entries.remove(keyOf(packageName, conversationId))
    }

    /** 알림이 사라지면 그 알림에서 온 답장 동작을 모두 지운다 */
    @Synchronized
    fun removeByNotification(notificationKey: String) {
        entries.values.removeAll { it.notificationKey == notificationKey }
    }

    @Synchronized
    internal fun clear() = entries.clear()

    /**
     * 알림에서 글자를 직접 입력할 수 있는 답장 동작을 찾는다. 없으면 null.
     * - 의미가 "답장"으로 표시된 동작(Android 9+)을 먼저, 없으면 자유 입력 RemoteInput이 달린 첫 동작
     * - 고르기만 되는 입력(빠른 답장 버튼, allowFreeFormInput=false)과 데이터 전용 입력은 쓰지 않는다
     * - 본 알림에 없으면 워치용 동작(WearableExtender)에서도 찾는다 (거기에만 답장을 넣는 앱이 있음)
     */
    fun findReplyAction(notification: Notification): Notification.Action? {
        val candidates = (notification.actions.orEmpty().toList() +
            Notification.WearableExtender(notification).actions)
            .filter { action -> action.actionIntent != null && freeFormInputs(action).isNotEmpty() }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            candidates.firstOrNull { it.semanticAction == Notification.Action.SEMANTIC_ACTION_REPLY }
                ?.let { return it }
        }
        return candidates.firstOrNull()
    }

    /**
     * 답장 동작에 실어 보낼 Intent. 메신저는 RemoteInput 결과로 글자를 읽는다.
     * 자유 입력 칸마다 같은 글자를 넣고, 입력 출처는 "직접 입력"으로 표시한다.
     */
    fun buildReplyIntent(action: Notification.Action, text: String): Intent {
        val inputs = freeFormInputs(action).toTypedArray()
        val results = Bundle().apply {
            inputs.forEach { putCharSequence(it.resultKey, text) }
        }
        val intent = Intent()
        RemoteInput.addResultsToIntent(inputs, intent, results)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            RemoteInput.setResultsSource(intent, RemoteInput.SOURCE_FREE_FORM_INPUT)
        }
        return intent
    }

    private fun freeFormInputs(action: Notification.Action): List<RemoteInput> =
        action.remoteInputs.orEmpty().filter { input ->
            input.allowFreeFormInput &&
                !(Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && input.isDataOnly)
        }
}
