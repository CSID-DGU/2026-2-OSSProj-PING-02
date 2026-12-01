import type { Contact } from "../contacts/ContactsService";
import type { FriendSummary } from "./FriendService";
import { normalizePhone } from "./deviceFriendService";

/**
 * 설정 H03 연락처 불러오기(#125): 기기 연락처 중 이미 친구인 것의 id.
 * - 번호가 있으면 친구(isFriend)의 전화번호나 문자 계정 번호와 같은지 ("+82 10-…"·"010-…"를 같은 번호로)
 *   → 친구 화면에서 지운 사람(NEW로 돌아간 사람 포함)은 친구가 아니므로 빠짐
 * - 번호가 없는 연락처는 번호로 찾을 수 없어, 예전에 고른 연락처(savedIds)면 친구로 봄
 */
export const friendContactIds = (
  contacts: Contact[],
  friends: FriendSummary[],
  savedIds: ReadonlySet<string> = new Set()
): Set<string> => {
  const phones = new Set<string>();
  for (const { person, accounts } of friends) {
    if (!person.isFriend) continue;
    if (person.phone) phones.add(normalizePhone(person.phone));
    for (const account of accounts) {
      // 문자 계정 id: "SMS:tel:01012345678"
      const tel = account.app === "SMS" ? account.id.split("tel:")[1] : undefined;
      if (tel) phones.add(normalizePhone(tel));
    }
  }
  phones.delete("");
  return new Set(
    contacts
      .filter(c => {
        const phone = normalizePhone(c.phone ?? "");
        return phone ? phones.has(phone) : savedIds.has(c.id);
      })
      .map(c => c.id)
  );
};
