package com.malssiat.notification

import android.app.Notification
import android.database.sqlite.SQLiteDatabase
import android.os.Bundle
import android.os.Process
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import com.malssiat.notification.data.NotificationDatabase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * #91 인스타 1:1에서 대화 상대가 내 인스타 아이디로 잡히던 문제 + 내가 보낸 메시지(from_me).
 * 알림 모양은 NotificationParserAppFormatsTest의 실기기 원본(conversationTitle = 내 아이디,
 * android.title = "내아이디: 상대")을 따른다. 이름·ID는 가짜 값.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class InstagramFromMeTest {

    private val context = RuntimeEnvironment.getApplication()
    private val ig = "com.instagram.android"
    private val me = Person.Builder().setName("my.insta.id").setKey("999").build()
    private val friend = Person.Builder().setName("친구1").setKey("111").build()

    private fun sbn(pkg: String, notification: Notification) =
        @Suppress("DEPRECATION")
        StatusBarNotification(pkg, pkg, 2, "direct|me;thread_id:thread1", 10000, 0, 0, notification, Process.myUserHandle(), 1_795_000_000_000L)

    private fun igDm(vararg messages: NotificationCompat.MessagingStyle.Message, user: Person = me): Notification {
        val style = NotificationCompat.MessagingStyle(user)
            .setGroupConversation(false)
            .setConversationTitle("my.insta.id")
        messages.forEach { style.addMessage(it) }
        return NotificationCompat.Builder(context, "ig_direct")
            .setContentTitle("my.insta.id: 친구1")
            .setContentText(messages.last().text)
            .setShortcutId("thread_shortcut_me_thread1")
            .setStyle(style)
            .addExtras(Bundle().apply { putString("com.instagram.android.igns.logging.push_category", "direct_v2_text") })
            .build()
    }

    private fun msg(text: String, time: Long, from: Person?) = NotificationCompat.MessagingStyle.Message(text, time, from)

    // ── 파서 ──

    @Test
    fun `바로가기 이름이 없으면 내 아이디나 "내아이디 - 상대" 대신 상대 이름`() {
        val items = NotificationParser.parse(sbn(ig, igDm(msg("안녕", 1L, friend))), "Instagram", null)
        assertEquals("친구1", items.single().conversationTitle)
    }

    @Test
    fun `내가 보낸 메시지(person 없음)는 from_me이고 방 이름은 상대 이름`() {
        val items = NotificationParser.parse(
            sbn(ig, igDm(msg("토요일 어때?", 1L, friend), msg("좋아!", 2L, null))),
            "Instagram",
            null,
        )
        assertEquals(listOf(false, true), items.map { it.fromMe })
        assertEquals(listOf("친구1", "친구1"), items.map { it.conversationTitle })
        assertEquals("my.insta.id", items[1].sender)
        assertNull(items[1].senderId)
        assertFalse(items[1].isGroupConversation)
    }

    @Test
    fun `본인 Person을 그대로 넣어도(key가 같으면) 내 메시지로 본다`() {
        val items = NotificationParser.parse(
            sbn(ig, igDm(msg("안녕", 1L, friend), msg("응", 2L, me))),
            "Instagram",
            "친구1",
        )
        assertEquals(listOf(false, true), items.map { it.fromMe })
        assertFalse(items.first().isGroupConversation) // 나를 다른 사람으로 세어 단톡이 되지 않음
    }

    @Test
    fun `내 메시지만 있고 상대 이름을 모르면 방 이름을 내 이름으로 두지 않는다`() {
        val items = NotificationParser.parse(sbn(ig, igDm(msg("좋아!", 2L, null))), "Instagram", null)
        assertEquals("", items.single().conversationTitle)
        assertTrue(items.single().fromMe)
    }

    @Test
    fun `카카오톡 1대1도 내 이름이 제목이면 쓰지 않는다`() {
        val kakaoMe = Person.Builder().setName("민재").build()
        val style = NotificationCompat.MessagingStyle(kakaoMe)
            .addMessage(msg("밥 먹자", 1L, Person.Builder().setName("연비").setKey("room-hash").build()))
            .addMessage(msg("그래", 2L, null))
        val n = NotificationCompat.Builder(context, "chat")
            .setContentTitle("민재") // 내 답장이 마지막이면 제목이 내 이름일 수 있음
            .setStyle(style)
            .build()
        val items = NotificationParser.parse(sbn("com.kakao.talk", n), "카카오톡", null)
        assertEquals(listOf("연비", "연비"), items.map { it.conversationTitle })
        assertEquals(listOf(false, true), items.map { it.fromMe })
    }

    @Test
    fun `MessagingStyle이 아닌 인스타 1대1 - conversationTitle(아이디)을 쓰지 않고 제목의 "아이디 - " 를 뗀다`() {
        val n = NotificationCompat.Builder(context, "ig_direct")
            .setContentTitle("my.insta.id: 친구1")
            .setContentText("안녕")
            .addExtras(Bundle().apply {
                putCharSequence(Notification.EXTRA_CONVERSATION_TITLE, "my.insta.id")
                putString("com.instagram.android.igns.logging.push_category", "direct_v2_text")
            })
            .build()
        val item = NotificationParser.parse(sbn(ig, n), "Instagram", null).single()
        assertEquals("친구1", item.conversationTitle)
        assertEquals("친구1", item.sender)
        assertFalse(item.isGroupConversation)
    }

    // ── DB v7 마이그레이션 (예전 행 정리) ──

    private fun v6Database(): SQLiteDatabase {
        val db = SQLiteDatabase.create(null)
        db.execSQL(
            "CREATE TABLE `notification_messages` (" +
                "`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                "`package_name` TEXT NOT NULL, `app_name` TEXT NOT NULL, " +
                "`conversation_id` TEXT NOT NULL, `conversation_title` TEXT NOT NULL, " +
                "`sender` TEXT NOT NULL, `text` TEXT NOT NULL, `is_group` INTEGER NOT NULL, " +
                "`message_time` INTEGER NOT NULL, `message_id` TEXT, " +
                "`notification_key` TEXT NOT NULL, `saved_at` INTEGER NOT NULL, " +
                "`is_mention` INTEGER NOT NULL DEFAULT 0, `content_type` TEXT NOT NULL DEFAULT 'text', " +
                "`sender_id` TEXT, `is_placeholder` INTEGER NOT NULL DEFAULT 0)"
        )
        return db
    }

    private fun SQLiteDatabase.insert(
        pkg: String,
        conversation: String,
        title: String,
        sender: String,
        senderId: String?,
        time: Long,
        group: Boolean = false,
    ) = execSQL(
        "INSERT INTO notification_messages (package_name, app_name, conversation_id, conversation_title, " +
            "sender, text, is_group, message_time, message_id, notification_key, saved_at, sender_id) " +
            "VALUES (?, 'app', ?, ?, ?, 'x', ?, ?, NULL, 'k', 0, ?)",
        arrayOf(pkg, conversation, title, sender, if (group) 1 else 0, time, senderId),
    )

    private fun SQLiteDatabase.rows(): List<Triple<String, String, Boolean>> =
        rawQuery("SELECT conversation_title, sender, from_me FROM notification_messages ORDER BY id", null).use { c ->
            buildList {
                while (c.moveToNext()) add(Triple(c.getString(0), c.getString(1), c.getInt(2) == 1))
            }
        }

    private fun migrate(db: SQLiteDatabase) = NotificationDatabase.MIGRATION_6_7_SQL.forEach { db.execSQL(it) }

    @Test
    fun `v7 - 인스타 1대1에서 sender_id 없는 행은 나, 방 이름이 내 아이디면 상대 이름으로`() {
        val db = v6Database()
        db.insert(ig, "t1", "my.insta.id", "친구1", "ig:111", 1)
        db.insert(ig, "t1", "my.insta.id", "my.insta.id", null, 2)
        migrate(db)
        assertEquals(
            listOf(Triple("친구1", "친구1", false), Triple("친구1", "my.insta.id", true)),
            db.rows(),
        )
    }

    @Test
    fun `v7 - 내가 보낸 적 없는 방의 "내아이디 - 상대" 이름과 다른 방에서 알게 된 내 아이디도 고친다`() {
        val db = v6Database()
        db.insert(ig, "t2", "my.insta.id: 친구2", "친구2", "ig:222", 1)
        db.insert(ig, "t3", "my.insta.id", "친구3", "ig:333", 1)
        db.insert(ig, "t4", "", "my.insta.id", null, 1) // 다른 방의 내 메시지로 내 아이디를 앎
        migrate(db)
        val titles = db.rows().map { it.first }
        assertEquals(listOf("친구2", "친구3", ""), titles)
    }

    @Test
    fun `v7 - 맞는 이름·단톡·다른 앱은 건드리지 않는다`() {
        val db = v6Database()
        db.insert(ig, "t5", "친구5", "친구5", "ig:555", 1)
        db.insert(ig, "g1", "우리 모임", "실명1", "ig:111", 1, group = true)
        db.insert("com.kakao.talk", "room", "연비", "연비", null, 1)
        migrate(db)
        assertEquals(
            listOf(
                Triple("친구5", "친구5", false),
                Triple("우리 모임", "실명1", false),
                Triple("연비", "연비", false), // 카카오톡은 sender_id가 원래 없어서 나로 보지 않음
            ),
            db.rows(),
        )
    }
}
