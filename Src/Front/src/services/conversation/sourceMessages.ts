import type { ConversationDetail, Message } from "./types";

/**
 * "원문 확인하기"에 보여 줄 메시지 (#120): 요약 카드가 본 범위 + 그 요약 뒤 새로 온 메시지 (오래된 것 → 최근).
 * 서비스가 범위를 주지 않으면(mock 등) 그 대화방 메시지 전부
 */
export const sourceMessagesOf = ({
  messages,
  sourceMessageIds,
}: Pick<ConversationDetail, "messages" | "sourceMessageIds">): Message[] => {
  if (!sourceMessageIds) return messages;
  const ids = new Set(sourceMessageIds);
  return messages.filter(m => ids.has(m.id));
};
