package com.malssiat.notification

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Intent
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * 알림 바로 답장 동작 찾기·보관·보낼 Intent 만들기 (#91).
 * 실행: cd android && ./gradlew :app:testDebugUnitTest
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ReplyActionsTest {

    private val context = RuntimeEnvironment.getApplication()
    private var requestCode = 0

    @After
    fun tearDown() = ReplyActions.clear()

    private fun pending() = PendingIntent.getBroadcast(
        context,
        requestCode++,
        Intent("com.kakao.talk.REPLY"),
        PendingIntent.FLAG_MUTABLE,
    )

    private fun input(key: String = "reply", freeForm: Boolean = true) =
        RemoteInput.Builder(key)
            .setLabel("답장")
            .setAllowFreeFormInput(freeForm)
            .apply { if (!freeForm) setChoices(arrayOf("응", "아니")) }
            .build()

    private fun action(
        title: String,
        vararg inputs: RemoteInput,
        semantic: Int = Notification.Action.SEMANTIC_ACTION_NONE,
    ) = Notification.Action.Builder(null, title, pending())
        .apply { inputs.forEach { addRemoteInput(it) } }
        .setSemanticAction(semantic)
        .build()

    private fun notification(
        vararg actions: Notification.Action,
        wearable: List<Notification.Action> = emptyList(),
    ) = Notification.Builder(context, "chat")
        .setSmallIcon(android.R.drawable.sym_def_app_icon)
        .apply { actions.forEach { addAction(it) } }
        .apply {
            if (wearable.isNotEmpty()) extend(Notification.WearableExtender().addActions(wearable))
        }
        .build()

    @Test
    fun `답장 입력칸이 있는 동작을 찾는다`() {
        val read = action("읽음")
        val reply = action("답장", input())
        assertSame(reply, ReplyActions.findReplyAction(notification(read, reply)))
    }

    @Test
    fun `답장으로 표시된 동작을 먼저 고른다`() {
        val other = action("메모", input("memo"))
        val reply = action("답장", input(), semantic = Notification.Action.SEMANTIC_ACTION_REPLY)
        assertSame(reply, ReplyActions.findReplyAction(notification(other, reply)))
    }

    @Test
    fun `고르기만 되는 빠른 답장과 입력칸 없는 알림은 바로 답장이 아니다`() {
        assertNull(ReplyActions.findReplyAction(notification(action("빠른 답장", input(freeForm = false)))))
        assertNull(ReplyActions.findReplyAction(notification(action("읽음"))))
        assertNull(ReplyActions.findReplyAction(notification()))
    }

    @Test
    fun `본 알림에 없으면 워치용 동작에서 찾는다`() {
        val reply = action("답장", input())
        val found = ReplyActions.findReplyAction(notification(action("읽음"), wearable = listOf(reply)))
        assertNotNull(found)
        assertEquals("답장", found!!.title.toString())
    }

    @Test
    fun `보낼 Intent에 자유 입력 칸마다 글자를 넣고 직접 입력으로 표시한다`() {
        val reply = action("답장", input("text"), input("quick", freeForm = false))
        val intent = ReplyActions.buildReplyIntent(reply, "이번 주말은 어려워")

        val results = RemoteInput.getResultsFromIntent(intent)
        assertEquals("이번 주말은 어려워", results.getCharSequence("text").toString())
        assertNull(results.getCharSequence("quick"))
        assertEquals(RemoteInput.SOURCE_FREE_FORM_INPUT, RemoteInput.getResultsSource(intent))
    }

    @Test
    fun `대화방별로 보관하고 알림이 사라지면 지운다`() {
        val reply = action("답장", input())
        ReplyActions.put("com.kakao.talk", "room-1", "key-1", reply)
        ReplyActions.put("com.kakao.talk", "room-2", "key-2", reply)
        assertSame(reply, ReplyActions.get("com.kakao.talk", "room-1"))
        assertNull(ReplyActions.get("com.instagram.android", "room-1"))

        ReplyActions.removeByNotification("key-1")
        assertNull(ReplyActions.get("com.kakao.talk", "room-1"))
        assertNotNull(ReplyActions.get("com.kakao.talk", "room-2"))

        ReplyActions.remove("com.kakao.talk", "room-2")
        assertNull(ReplyActions.get("com.kakao.talk", "room-2"))
    }

    @Test
    fun `같은 대화방의 새 알림이 오면 새 동작으로 바뀌고 예전 알림을 지워도 남는다`() {
        val old = action("답장", input())
        val new = action("답장", input())
        ReplyActions.put("com.kakao.talk", "room-1", "key-old", old)
        ReplyActions.put("com.kakao.talk", "room-1", "key-new", new)
        ReplyActions.removeByNotification("key-old")
        assertSame(new, ReplyActions.get("com.kakao.talk", "room-1"))
    }

    @Test
    fun `100개를 넘으면 가장 오래 안 쓴 대화방부터 지운다`() {
        val reply = action("답장", input())
        (0..100).forEach { ReplyActions.put("com.kakao.talk", "room-$it", "key-$it", reply) }
        assertNull(ReplyActions.get("com.kakao.talk", "room-0"))
        assertNotNull(ReplyActions.get("com.kakao.talk", "room-100"))
    }
}
