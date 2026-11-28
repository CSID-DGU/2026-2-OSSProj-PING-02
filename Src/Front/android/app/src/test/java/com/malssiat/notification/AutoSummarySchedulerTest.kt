package com.malssiat.notification

import com.malssiat.notification.AutoSummaryScheduler.Action
import com.malssiat.notification.AutoSummaryScheduler.WINDOW_MS
import org.junit.Assert.assertEquals
import org.junit.Test

/** #93 새 연락 자동 요약 1시간 묶음 판단 */
class AutoSummarySchedulerTest {
    private val now = 1_800_000_000_000L

    @Test
    fun `묶음이 없을 때 새 메시지가 오면 1시간 묶음을 시작한다`() {
        assertEquals(Action.Start, AutoSummaryScheduler.onSavedAction(dueAt = 0L, now = now))
    }

    @Test
    fun `진행 중인 묶음에 온 메시지는 같은 묶음에 쌓이고 끝 시각은 그대로다`() {
        val dueAt = now + 20 * 60 * 1000L
        assertEquals(Action.Wait(20 * 60 * 1000L), AutoSummaryScheduler.onSavedAction(dueAt, now))
    }

    @Test
    fun `끝났는데 보내지 못한 묶음이 있으면 새 메시지가 올 때 바로 보낸다`() {
        assertEquals(Action.FireNow, AutoSummaryScheduler.onSavedAction(dueAt = now - 1, now = now))
        assertEquals(Action.FireNow, AutoSummaryScheduler.onSavedAction(dueAt = now, now = now))
    }

    @Test
    fun `리스너가 다시 연결되면 남은 시간만큼 기다리거나 바로 보낸다`() {
        assertEquals(Action.Idle, AutoSummaryScheduler.resumeAction(dueAt = 0L, now = now))
        assertEquals(Action.Wait(WINDOW_MS), AutoSummaryScheduler.resumeAction(now + WINDOW_MS, now))
        assertEquals(Action.FireNow, AutoSummaryScheduler.resumeAction(now - 5, now))
    }

    @Test
    fun `묶음 길이는 1시간이다`() {
        assertEquals(60 * 60 * 1000L, WINDOW_MS)
    }
}
