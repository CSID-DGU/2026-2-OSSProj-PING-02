package com.malssiat.messenger

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * 05 연락 D04 "붙여넣기"용 클립보드 읽기 (#91).
 * 실행: cd android && ./gradlew :app:testDebugUnitTest
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ClipTextTest {

    private val context = RuntimeEnvironment.getApplication()

    @Test
    fun `클립보드가 비어 있으면 빈 글자`() {
        assertEquals("", MessengerModule.clipText(null, context))
    }

    @Test
    fun `복사한 글자를 그대로 돌려준다`() {
        val clip = ClipData.newPlainText("kakao", "내일 3시에 볼까?\n장소는 정해서 알려줄게")
        assertEquals("내일 3시에 볼까?\n장소는 정해서 알려줄게", MessengerModule.clipText(clip, context))
    }

    @Test
    fun `서식 있는 글자(HTML)는 보이는 글자만 남긴다`() {
        val clip = ClipData.newHtmlText("kakao", "안녕 반가워", "<b>안녕</b> 반가워")
        assertEquals("안녕 반가워", MessengerModule.clipText(clip, context))
    }

    @Test
    fun `항목이 여러 개면 줄바꿈으로 잇고 빈 항목은 뺀다`() {
        val clip = ClipData.newPlainText("kakao", "첫 줄")
        clip.addItem(ClipData.Item(""))
        clip.addItem(ClipData.Item("둘째 줄"))
        assertEquals("첫 줄\n둘째 줄", MessengerModule.clipText(clip, context))
    }

    @Test
    fun `글자가 없는 항목(인텐트·사진 주소)은 주소 대신 빈 글자`() {
        val clip = ClipData.newIntent("intent", Intent(Intent.ACTION_VIEW))
        clip.addItem(ClipData.Item(Uri.parse("content://media/external/images/1")))
        assertEquals("", MessengerModule.clipText(clip, context))
    }

    @Test
    fun `시스템 클립보드에 복사한 내용을 읽을 수 있다`() {
        val clipboard = context.getSystemService(ClipboardManager::class.java)
        clipboard.setPrimaryClip(ClipData.newPlainText("kakao", "전체 메시지"))
        assertEquals("전체 메시지", MessengerModule.clipText(clipboard.primaryClip, context))
    }
}
