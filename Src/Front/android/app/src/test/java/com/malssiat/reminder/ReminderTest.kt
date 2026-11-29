package com.malssiat.reminder

import android.app.AlarmManager
import com.malssiat.notification.data.NotificationEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * 나중에 답하기 알림 문구·예약 목록·AlarmManager 예약 (#91).
 * 실행: cd android && ./gradlew :app:testDebugUnitTest
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ReminderTest {

    private val context = RuntimeEnvironment.getApplication()
    private val alarm get() = shadowOf(context.getSystemService(AlarmManager::class.java))
    private val kakaoRoom = "com.kakao.talk::room-1"

    @Before
    fun setUp() {
        ReminderStore(context).all().keys.forEach { ReminderStore(context).remove(it) }
    }

    private fun row(
        title: String,
        sender: String = "지은",
        isGroup: Boolean = false,
        time: Long = 1_000,
    ) = NotificationEntity(
        packageName = "com.kakao.talk",
        appName = "카카오톡",
        conversationId = "room-1",
        conversationTitle = title,
        sender = sender,
        text = "내용은 알림에 넣지 않음",
        isGroupConversation = isGroup,
        messageTime = time,
        messageId = null,
        notificationKey = "k",
    )

    // ── 문구 ──

    @Test
    fun `1대1은 이름님에게, 단톡은 방 이름에`() {
        assertEquals("지은님에게 답장해 볼까요?", ReminderContent.of("지은", isGroup = false).title)
        assertEquals("대학교 친구들에 답장해 볼까요?", ReminderContent.of("대학교 친구들", isGroup = true).title)
        assertEquals(ReminderContent.BODY, ReminderContent.of("지은", isGroup = false).body)
    }

    @Test
    fun `이름을 모르면 이름 없는 문구`() {
        assertEquals(ReminderContent.NAMELESS, ReminderContent.of(null, isGroup = false))
        assertEquals(ReminderContent.NAMELESS, ReminderContent.of("  ", isGroup = true))
        assertEquals(ReminderContent.NAMELESS, ReminderContent.fromRows(emptyList()))
        assertEquals("다시 보기로 한 대화가 있어요", ReminderContent.NAMELESS.title)
    }

    @Test
    fun `알림 DB 행으로 이름을 정한다 (가장 최근 행 기준, 연락 목록과 같은 규칙)`() {
        // 최신순
        assertEquals(
            "지은님에게 답장해 볼까요?",
            ReminderContent.fromRows(listOf(row("지은", time = 2_000), row("옛 이름"))).title,
        )
        // 1:1인데 대화방 이름이 없으면 보낸 사람
        assertEquals("민지님에게 답장해 볼까요?", ReminderContent.fromRows(listOf(row("", sender = "민지"))).title)
        // 이름 모르는 단톡은 "{앱} 단체방"
        assertEquals(
            "카카오톡 단체방에 답장해 볼까요?",
            ReminderContent.fromRows(listOf(row("", sender = "민지", isGroup = true))).title,
        )
    }

    @Test
    fun `문구에 메시지 내용이 들어가지 않는다`() {
        val content = ReminderContent.fromRows(listOf(row("지은")))
        assertTrue("내용" !in content.title && "내용" !in content.body)
    }

    // ── 대화 키·여는 주소 ──

    @Test
    fun `대화 키를 JS와 같은 규칙으로 나눈다`() {
        assertEquals("com.kakao.talk" to "room-1", ReminderReceiver.splitKey(kakaoRoom))
        // 대화방 ID 안의 ::는 그대로
        assertEquals("com.instagram.android" to "a::b", ReminderReceiver.splitKey("com.instagram.android::a::b"))
        assertNull(ReminderReceiver.splitKey("mock-1"))
    }

    @Test
    fun `알림을 누르면 여는 주소에 대화 키가 담긴다`() {
        val uri = ReminderReceiver.launchUri("com.google.android.apps.messaging::tel:+8210 1234")
        assertEquals("malssiat", uri.scheme)
        assertEquals("reminder", uri.authority)
        assertEquals("com.google.android.apps.messaging::tel:+8210 1234", uri.getQueryParameter("conversationId"))
    }

    // ── 예약 ──

    @Test
    fun `예약하면 대화 키와 시각만 저장하고 알람을 건다`() {
        val at = System.currentTimeMillis() + 3_600_000
        ReminderScheduler.schedule(context, kakaoRoom, at)

        assertEquals(mapOf(kakaoRoom to at), ReminderStore(context).all())
        val scheduled = alarm.scheduledAlarms
        assertEquals(1, scheduled.size)
        assertEquals(at, scheduled[0].triggerAtMs)
    }

    @Test
    fun `같은 대화를 다시 미루면 예약 하나의 시각만 바뀐다`() {
        val first = System.currentTimeMillis() + 3_600_000
        val second = first + 86_400_000
        ReminderScheduler.schedule(context, kakaoRoom, first)
        ReminderScheduler.schedule(context, kakaoRoom, second)

        assertEquals(second, ReminderStore(context).get(kakaoRoom))
        assertEquals(1, alarm.scheduledAlarms.size)
        assertEquals(second, alarm.scheduledAlarms[0].triggerAtMs)
    }

    @Test
    fun `대화마다 따로 예약하고 취소하면 그 대화만 지운다`() {
        val at = System.currentTimeMillis() + 3_600_000
        ReminderScheduler.schedule(context, kakaoRoom, at)
        ReminderScheduler.schedule(context, "com.kakao.talk::room-2", at)
        assertEquals(2, alarm.scheduledAlarms.size)

        ReminderScheduler.cancel(context, kakaoRoom)
        assertNull(ReminderStore(context).get(kakaoRoom))
        assertEquals(1, alarm.scheduledAlarms.size)
    }

    @Test
    fun `재부팅 뒤 저장된 예약을 다시 건다 (지난 시각은 바로)`() {
        val future = System.currentTimeMillis() + 3_600_000
        ReminderStore(context).put(kakaoRoom, future)
        ReminderStore(context).put("com.kakao.talk::room-2", 1_000L)

        ReminderScheduler.rescheduleAll(context)

        val times = alarm.scheduledAlarms.map { it.triggerAtMs }
        assertEquals(2, times.size)
        assertTrue(future in times)
        assertTrue(times.any { it != future && it >= System.currentTimeMillis() - 5_000 })
    }
}
