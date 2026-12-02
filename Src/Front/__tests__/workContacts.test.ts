import type { ConversationSummary } from "../src/services";
import { selectMustCheck } from "../src/utils/home";

// #172 홈 꼭 챙길 연락: 직장·별/하트 친구 (HomeRules.test.ts와 같은 item 헬퍼)
const item = (
  id: string,
  minutesAgo: number,
  text: string,
  extra: Partial<ConversationSummary> = {}
): ConversationSummary => {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  return {
    conversation: {
      id,
      app: "SMS",
      kind: "direct",
      title: id,
      personId: null,
      lastMessageAt: at,
    },
    lastMessage: {
      id: `${id}-m`,
      conversationId: id,
      accountId: null,
      senderName: id,
      text,
      receivedAt: at,
      truncated: false,
    },
    analysis: {
      conversationId: id,
      status: "done",
      needsReply: true,
      mentionsMe: false,
      tags: [],
      priority: "high",
      highlightedMessageIds: [],
    },
    replied: false,
    hasTruncated: false,
    ...extra,
  };
};

// #172 관계 "직장"이거나 별·하트 친구의 답장 필요 대화도 (최근 3일 안)
test("꼭 챙길 연락: 직장·별/하트 친구의 답장 필요 대화는 마감 말이 없어도, 3일 안 것만 (#172)", () => {
  const normal = { conversationId: "", status: "done" as const, needsReply: true, mentionsMe: false, tags: [], priority: "normal" as const, highlightedMessageIds: [] };
  const person = (id: string, minutesAgo: number, conv: Partial<ConversationSummary["conversation"]>, extra: Partial<ConversationSummary> = {}) => {
    const base = item(id, minutesAgo, "내일 회의 자료 검토 부탁드려요", { analysis: { ...normal, conversationId: id }, ...extra });
    return { ...base, conversation: { ...base.conversation, ...conv } };
  };
  const list = [
    person("work", 10, { relation: "work" }),
    person("star", 20, { favorite: true }),
    person("new", 5, {}),
    person("old-work", 4 * 24 * 60, { relation: "work" }),
    person("replied-work", 15, { relation: "work" }, { replied: true }),
    person("no-reply-work", 15, { relation: "work" }, { analysis: { ...normal, conversationId: "no-reply-work", needsReply: false } }),
  ];
  expect(selectMustCheck(list).map(i => i.conversation.id)).toEqual(["work", "star"]);
});
