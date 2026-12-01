import type { Person } from "../conversation/types";
import type { FriendInfoPatch } from "./FriendService";

/**
 * 친구 기본 정보 고치기 (06 E03·D06 [기본 정보 저장하기], #139). 기기·mock 친구 서비스가 같이 씀
 * - 이름은 비우면 그대로, 관계 설명·전화번호는 비우면 지움
 * - 생일은 "MM-DD", 태어난 해는 null이면 지움
 */
export const applyInfoPatch = (person: Person, patch: FriendInfoPatch): Person => {
  const next: Person = { ...person };
  const displayName = patch.displayName?.trim();
  if (displayName) next.displayName = displayName;
  if (patch.relation) next.relation = patch.relation;
  if (patch.memo !== undefined) next.memo = patch.memo.trim() || undefined;
  if (patch.phone !== undefined) next.phone = patch.phone.trim() || undefined;
  if (patch.birthday !== undefined) next.birthday = patch.birthday || undefined;
  if (patch.birthYear !== undefined) next.birthYear = patch.birthYear ?? undefined;
  // undefined로 남은 칸은 저장소에 남기지 않음
  (Object.keys(next) as (keyof Person)[]).forEach(key => {
    if (next[key] === undefined) delete next[key];
  });
  return next;
};
