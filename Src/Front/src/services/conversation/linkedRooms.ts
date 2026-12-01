import type {
  Analysis,
  ConversationDetail,
  ConversationSummary,
  DeferredReply,
  MessengerApp,
} from "./types";

// 같은 친구의 여러 1:1 대화방(메신저·계정)을 목록 한 줄로 묶기 (#115, 05 연락 D01 "로고 여러 개")
// - 묶는 기준: 친구(person)와 연결된 1:1의 personId. 단톡·연결 안 된 대화는 그대로 한 줄
// - 서비스의 list()는 대화방마다 한 줄 그대로 두고(친구 서비스의 계정별 최근 활동 등), 화면 목록·알림 센터가 이 함수로 묶음
// - 누르면 대표 대화방(conversation.id)의 D03을 엶. D03이 같은 친구의 다른 대화방을 함께 불러와 계정마다 카드로 나눔

const timeOf = (s: ConversationSummary) => s.conversation.lastMessageAt;
const newestFirst = (a: ConversationSummary, b: ConversationSummary) =>
  timeOf(b).localeCompare(timeOf(a));

const PRIORITY_ORDER: Analysis["priority"][] = ["low", "normal", "high"];

/** 미룬 것 중 다시 볼 때가 가장 이른 것 (날짜 없이 보관한 것은 뒤로) */
const earliestDeferred = (items: (DeferredReply | undefined)[]) =>
  items
    .filter((d): d is DeferredReply => !!d)
    .sort((a, b) =>
      a.remindAt === b.remindAt
        ? 0
        : a.remindAt === null
        ? 1
        : b.remindAt === null
        ? -1
        : a.remindAt.localeCompare(b.remindAt)
    )[0];

/**
 * 한 친구의 대화방들을 한 줄로 합침
 * - 시간: 가장 최근 메시지 시각
 * - 요약·마지막 메시지·누를 때 열 대화방: 답장이 필요한 방 중 가장 최근 방, 없으면 가장 최근 방
 * - 답장 필요·나를 언급: 하나라도 있으면 / 태그(경조사 등 꼭 챙길 연락): 모든 방의 것을 합침 / 우선순위: 가장 높은 것
 * - 미뤄둔 답장: 다시 볼 때가 가장 이른 것 / 답장함: 모든 방에 답장했을 때만
 */
export const mergeRooms = (rooms: ConversationSummary[]): ConversationSummary => {
  if (rooms.length === 1) return rooms[0];
  const sorted = [...rooms].sort(newestFirst);
  const base = sorted.find(r => r.analysis.needsReply) ?? sorted[0];
  const priority = sorted
    .map(r => r.analysis.priority)
    .reduce((a, b) => (PRIORITY_ORDER.indexOf(b) > PRIORITY_ORDER.indexOf(a) ? b : a));
  return {
    ...base,
    conversation: {
      ...base.conversation,
      title: base.conversation.personName || base.conversation.title,
      lastMessageAt: timeOf(sorted[0]),
    },
    analysis: {
      ...base.analysis,
      needsReply: sorted.some(r => r.analysis.needsReply),
      mentionsMe: sorted.some(r => r.analysis.mentionsMe),
      tags: [...new Set(sorted.flatMap(r => r.analysis.tags))],
      priority,
      highlightedMessageIds: sorted.flatMap(r => r.analysis.highlightedMessageIds),
    },
    deferred: earliestDeferred(sorted.map(r => r.deferred)),
    replied: sorted.every(r => r.replied),
    hasTruncated: sorted.some(r => r.hasTruncated),
    rooms: sorted,
  };
};

/** 목록에서 같은 친구의 1:1 대화방을 한 줄로 묶음 (최근 순) */
export const mergeLinkedRooms = (items: ConversationSummary[]): ConversationSummary[] => {
  const byPerson = new Map<string, ConversationSummary[]>();
  const singles: ConversationSummary[] = [];
  for (const item of items) {
    const { kind, personId } = item.conversation;
    if (kind !== "direct" || !personId) {
      singles.push(item);
      continue;
    }
    byPerson.set(personId, [...(byPerson.get(personId) ?? []), item]);
  }
  return [...singles, ...[...byPerson.values()].map(mergeRooms)].sort(newestFirst);
};

const lastIncomingAt = (room: ConversationDetail) =>
  [...room.messages].reverse().find(m => m.accountId !== null)?.receivedAt ?? "";

/**
 * D03에서 답장을 보낼 대화방 (#115): 상대가 마지막으로 보낸 메시지가 있는 방.
 * 답장 후보(AI)·바로 보내기·메신저 열기 기본 앱이 이 방 기준. 같으면 최근 방(rooms는 최근 순)
 */
export const replyTargetOf = (rooms: ConversationDetail[]): ConversationDetail =>
  rooms.reduce((best, room) => (lastIncomingAt(room) > lastIncomingAt(best) ? room : best));

/** 보내기 팝업에서 고른 앱의 대화방 (그 앱 계정이 여럿이면 최근 방). 없으면 undefined → 앱 첫 화면 */
export const roomOfApp = (rooms: ConversationDetail[], app: MessengerApp) =>
  rooms.find(room => room.conversation.app === app);

/** 화면에서 쓰는 메신저 목록: 묶인 대화방의 앱 (최근 순, 같은 앱은 하나) */
export const roomAppsOf = (item: ConversationSummary) => [
  ...new Set((item.rooms ?? [item]).map(r => r.conversation.app)),
];
