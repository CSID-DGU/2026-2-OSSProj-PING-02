package com.malssiat.notification.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory

/**
 * 알림 메시지를 담는 로컬 DB.
 *
 * 대화 원문이라 SQLCipher(net.zetetic:sqlcipher-android)로 암호화한다.
 * 암호는 기기에서 만든 무작위 값을 Android Keystore로 감싸 보관한다 ([DatabasePassphrase]).
 * 암호화 전에 만든 평문 DB는 처음 열 때 암호화 DB로 옮긴다 ([DatabaseEncryption]).
 * 오래된 메시지는 보관 기간이 지나면 지운다 ([NotificationRetention]).
 */
@Database(
    entities = [NotificationEntity::class],
    version = 7,
    exportSchema = false,
)
abstract class NotificationDatabase : RoomDatabase() {

    abstract fun notificationDao(): NotificationDao

    companion object {
        private const val DB_NAME = "malssiat_notifications.db"

        /** v2: 테스트용 원본 수집 테이블 추가 (v6에서 다시 삭제) */
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `raw_notification_dumps` (" +
                        "`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "`package_name` TEXT NOT NULL, " +
                        "`app_name` TEXT NOT NULL, " +
                        "`posted_at` INTEGER NOT NULL, " +
                        "`summary` TEXT NOT NULL, " +
                        "`json` TEXT NOT NULL, " +
                        "`saved_at` INTEGER NOT NULL)"
                )
            }
        }

        /**
         * v3: 대화방 ID(conversation_id)와 메시지 ID(message_id) 추가, 중복 판단 기준을 대화방 이름 → 대화방 ID로 변경.
         * 유니크 인덱스를 바꿔야 해서 테이블을 새로 만들고 옮긴다.
         * 기존 행은 대화방 ID를 알 수 없으므로 새 규칙의 이름 기반 ID("name:대화방 이름")를 넣는다.
         */
        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `notification_messages_new` (" +
                        "`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "`package_name` TEXT NOT NULL, `app_name` TEXT NOT NULL, " +
                        "`conversation_id` TEXT NOT NULL, `conversation_title` TEXT NOT NULL, " +
                        "`sender` TEXT NOT NULL, `text` TEXT NOT NULL, `is_group` INTEGER NOT NULL, " +
                        "`message_time` INTEGER NOT NULL, `message_id` TEXT, " +
                        "`notification_key` TEXT NOT NULL, `saved_at` INTEGER NOT NULL)"
                )
                db.execSQL(
                    "INSERT OR IGNORE INTO `notification_messages_new` (" +
                        "id, package_name, app_name, conversation_id, conversation_title, sender, text, " +
                        "is_group, message_time, message_id, notification_key, saved_at) " +
                        "SELECT id, package_name, app_name, 'name:' || conversation_title, conversation_title, " +
                        "sender, text, " +
                        "is_group, message_time, NULL, notification_key, saved_at FROM `notification_messages`"
                )
                db.execSQL("DROP TABLE `notification_messages`")
                db.execSQL("ALTER TABLE `notification_messages_new` RENAME TO `notification_messages`")
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_notification_messages_package_name_message_id` " +
                        "ON `notification_messages` (`package_name`, `message_id`)"
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS " +
                        "`index_notification_messages_package_name_conversation_id_sender_text_message_time` " +
                        "ON `notification_messages` " +
                        "(`package_name`, `conversation_id`, `sender`, `text`, `message_time`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_notification_messages_package_name_message_time` " +
                        "ON `notification_messages` (`package_name`, `message_time`)"
                )
            }
        }

        /** v4: 멘션 여부(is_mention)와 메시지 종류(content_type) 추가. 기존 행은 일반 텍스트로 본다 */
        private val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "ALTER TABLE `notification_messages` ADD COLUMN `is_mention` INTEGER NOT NULL DEFAULT 0"
                )
                db.execSQL(
                    "ALTER TABLE `notification_messages` ADD COLUMN `content_type` TEXT NOT NULL DEFAULT 'text'"
                )
            }
        }

        /**
         * v5: 보낸 사람 ID(sender_id, 친구 매칭용)와 안내 문구 여부(is_placeholder) 추가.
         * 기존 행 중 카카오톡 미리보기 꺼짐 문구·사진/이모티콘·인스타 공유 안내 문구는 안내 문구로 표시한다.
         */
        private val MIGRATION_4_5 = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE `notification_messages` ADD COLUMN `sender_id` TEXT")
                db.execSQL(
                    "ALTER TABLE `notification_messages` ADD COLUMN `is_placeholder` INTEGER NOT NULL DEFAULT 0"
                )
                db.execSQL(
                    "UPDATE `notification_messages` SET `is_placeholder` = 1 " +
                        "WHERE `text` = '새로운 메시지가 있습니다.' " +
                        "OR `text` IN ('사진을 보냈습니다.', '이모티콘을 보냈습니다.', '동영상을 보냈습니다.') " +
                        "OR `text` LIKE '회원님에게 %보냈습니다%'"
                )
            }
        }

        /** v6: 알림 형식 확인이 끝나서 테스트용 원본 기록 테이블 삭제 (대화 원문이 담겨 있으므로 남기지 않음) */
        private val MIGRATION_5_6 = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("DROP TABLE IF EXISTS `raw_notification_dumps`")
            }
        }

        /**
         * v7 (#91): 내가 보낸 메시지 여부(from_me) 추가 + 인스타 1:1에서 대화 상대가 내 아이디로 잡힌 행 정리.
         * 예전 행에는 "내가 보냄" 정보가 없어 추정한다 (팀 결정):
         * - 인스타 1:1에서 sender_id가 빈 행 = 나 (상대 메시지에는 sender_id "ig:…"가 있고, 내 메시지는 person이 없어 비어 있음).
         *   미리보기 꺼짐처럼 MessagingStyle이 아닌 인스타 알림(드묾)도 비어 있어 나로 잘못 표시될 수 있다.
         * - 인스타 1:1 대화방 이름이 비었거나, 내 이름(내가 보낸 행의 sender)과 같거나, "내아이디: 상대" 꼴이면
         *   그 방에서 나 아닌 보낸 사람 중 가장 최근 이름으로 바꾼다 (없으면 빈 값 → 화면이 보낸 사람으로 대신함).
         */
        internal val MIGRATION_6_7_SQL: List<String> by lazy {
            val latestOther =
                "SELECT o.`sender` FROM `notification_messages` o " +
                    "WHERE o.`package_name` = `notification_messages`.`package_name` " +
                    "AND o.`conversation_id` = `notification_messages`.`conversation_id` " +
                    "AND o.`from_me` = 0 AND o.`sender` <> '' " +
                    "ORDER BY o.`message_time` DESC, o.`id` DESC LIMIT 1"
            listOf(
                "ALTER TABLE `notification_messages` ADD COLUMN `from_me` INTEGER NOT NULL DEFAULT 0",
                "UPDATE `notification_messages` SET `from_me` = 1 " +
                    "WHERE `package_name` = '$INSTAGRAM' AND `is_group` = 0 AND `sender_id` IS NULL",
                "UPDATE `notification_messages` SET `conversation_title` = COALESCE(($latestOther), '') " +
                    "WHERE `package_name` = '$INSTAGRAM' AND `is_group` = 0 AND (" +
                    "`conversation_title` = '' " +
                    "OR `conversation_title` IN (SELECT m.`sender` FROM `notification_messages` m " +
                    "WHERE m.`package_name` = '$INSTAGRAM' AND m.`from_me` = 1 AND m.`sender` <> '') " +
                    "OR EXISTS (SELECT 1 FROM `notification_messages` p " +
                    "WHERE p.`package_name` = `notification_messages`.`package_name` " +
                    "AND p.`conversation_id` = `notification_messages`.`conversation_id` " +
                    "AND p.`from_me` = 0 AND p.`sender` <> '' " +
                    "AND `notification_messages`.`conversation_title` LIKE '%: ' || p.`sender`))",
            )
        }

        private val MIGRATION_6_7 = object : Migration(6, 7) {
            override fun migrate(db: SupportSQLiteDatabase) {
                MIGRATION_6_7_SQL.forEach { db.execSQL(it) }
            }
        }

        private const val INSTAGRAM = "com.instagram.android"

        @Volatile
        private var instance: NotificationDatabase? = null

        fun get(context: Context): NotificationDatabase =
            instance ?: synchronized(this) {
                instance ?: build(context.applicationContext).also { instance = it }
            }

        /** Keystore·파일 작업이 있으므로 메인 스레드가 아닌 곳에서 처음 불러야 한다 */
        private fun build(context: Context): NotificationDatabase {
            val passphrase = DatabaseEncryption.prepare(context, DB_NAME, DatabasePassphrase(context))
            return Room.databaseBuilder(context, NotificationDatabase::class.java, DB_NAME)
                .openHelperFactory(SupportOpenHelperFactory(passphrase))
                .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, MIGRATION_6_7)
                .build()
        }
    }
}
