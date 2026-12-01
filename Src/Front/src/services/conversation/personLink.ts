import type { FriendLinks } from "../friend/FriendService";
import type { Conversation, FriendRelation } from "./types";

// 대화 ↔ 친구(person) 연결 (#86 리뷰, 팀 결정)
// - 1:1만 친구와 연결: 상대 계정(메시지의 accountId)이 속한 친구 → 없으면 대화에 적힌 personId
// - 연결된 1:1은 관계·별/하트·관계 설명을 person 값으로 (저장도 FriendService)
// - 연결이 없는 대화(단톡·기관·아직 연결 안 된 기기 대화)는 대화방 단위로 저장한 관계를 씀
// - 분석: 상대 계정이 켜져 있고 대화방(D02)도 켜져 있을 때만. 계정 분석을 끄면 그 계정의 1:1만 빠짐 (단톡은 그대로)

export interface RoomRelation {
  relation: FriendRelation;
  note: string;
}

export interface LinkedConversation {
  conversation: Conversation;
  // 상대 계정의 분석이 꺼져 있음 → 목록·분석에서 뺌
  accountAnalysisOff: boolean;
}

export const linkConversation = (
  base: Conversation,
  accountIds: (string | null)[],
  links: FriendLinks,
  room?: RoomRelation
): LinkedConversation => {
  const roomValues = (): Conversation => ({
    ...base,
    ...(room && { relation: room.relation, relationNote: room.note }),
  });
  if (base.kind !== "direct") {
    return { conversation: roomValues(), accountAnalysisOff: false };
  }
  const ids = new Set(accountIds.filter((id): id is string => !!id));
  const accountAnalysisOff = links.analysisOff.some(id => ids.has(id));
  const personId =
    links.accounts.find(a => ids.has(a.id) && a.personId)?.personId ??
    base.personId;
  const person = personId
    ? links.persons.find(p => p.id === personId)
    : undefined;
  if (!person) {
    return { conversation: roomValues(), accountAnalysisOff };
  }
  return {
    conversation: {
      ...base,
      personId: person.id,
      relation: person.relation,
      favorite: !!person.favorite,
      relationNote: person.memo,
      personName: person.displayName,
    },
    accountAnalysisOff,
  };
};
