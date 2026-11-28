import type { FriendLinks } from "./FriendService";

// 연락 서비스가 친구 정보(관계·별/하트·분석 끈 계정)를 읽는 곳 (#86 리뷰)
// services/index.ts가 지금의 services.friends로 연결함 (테스트가 services.friends를 바꿔도 따라감)
// 친구 정보를 못 읽으면 연락 목록은 그대로 보여 줌 (관계 없이)

export type FriendLinksSource = () => Promise<FriendLinks>;

export const EMPTY_FRIEND_LINKS: FriendLinks = {
  persons: [],
  accounts: [],
  analysisOff: [],
};

let source: FriendLinksSource = async () => EMPTY_FRIEND_LINKS;

export const setFriendLinksSource = (next: FriendLinksSource) => {
  source = next;
};

export const loadFriendLinks: FriendLinksSource = () =>
  source().catch(() => EMPTY_FRIEND_LINKS);
