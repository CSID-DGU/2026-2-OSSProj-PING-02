package com.malssiat.reminder

import com.malssiat.notification.data.NotificationEntity

/**
 * "나중에 답하기" 알림 문구 (#91, 팀 확정). TODO(Figma 문구 확인): 알림 문구 시안이 없어 임시 문구.
 * - 메시지 내용은 넣지 않는다.
 * - 이름을 모르면(알림 DB를 못 읽음·메시지가 보관 기간이 지나 지워짐) 이름 없는 문구.
 * - 잠금 화면(publicVersion)에는 항상 이름 없는 문구.
 */
data class ReminderContent(val title: String, val body: String) {
    companion object {
        const val NAMELESS_TITLE = "다시 보기로 한 대화가 있어요"
        const val BODY = "나중에 답하기로 한 대화예요. 오늘도 미뤄도 괜찮아요."

        val NAMELESS = ReminderContent(NAMELESS_TITLE, BODY)

        fun of(name: String?, isGroup: Boolean): ReminderContent {
            val trimmed = name?.trim().orEmpty()
            if (trimmed.isEmpty()) return NAMELESS
            val title = if (isGroup) "${trimmed}에 답장해 볼까요?" else "${trimmed}님에게 답장해 볼까요?"
            return ReminderContent(title, BODY)
        }

        /**
         * 대화방 메시지(최신순)로 이름을 정한다. JS deviceConversationService의 toConversation과 같은 규칙:
         * 가장 최근 메시지의 대화방 이름 → 없으면 1:1은 보낸 사람, 단톡은 "{앱} 단체방".
         */
        fun fromRows(rows: List<NotificationEntity>): ReminderContent {
            val latest = rows.firstOrNull() ?: return NAMELESS
            val isGroup = rows.any { it.isGroupConversation }
            val name = latest.conversationTitle.ifBlank {
                if (isGroup) "${latest.appName} 단체방" else latest.sender
            }
            return of(name, isGroup)
        }
    }
}
