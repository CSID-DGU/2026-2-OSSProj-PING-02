import type { ConversationSummary } from "../src/services";
import { accountLabelOf } from "../src/constants/contact";
import {
  mustCheckNames,
  selectDeferredToday,
  selectMustCheck,
  selectUpcomingEvent,
  summaryOf,
} from "../src/utils/home";

// 04 홈 선택 규칙 (기기 안 규칙)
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

test("꼭 챙길 연락: 광고 제외, 기관 연락은 남김, 최신순 최대 3개", () => {
  const list = [
    item("old", 300, "서류 마감이 이번주 금요일이에요"),
    item("ad", 1, "(광고) 오늘만 50% 할인! 무료거부 080-000-0000"),
    item("welfare", 10, "[Web발신] 복지관 서류 제출 안내"),
    item("new", 5, "주말에 잠깐 볼래?"),
    item("mid", 60, "내일 몇 시에 볼까?"),
  ];
  expect(selectMustCheck(list).map(i => i.conversation.id)).toEqual([
    "new",
    "welfare",
    "mid",
  ]);
});

test("꼭 챙길 연락 짧은 설명: 이름만, 앞 두 명 + 외 N명", () => {
  expect(mustCheckNames([item("박지빈", 1, "")])).toBe("박지빈");
  expect(mustCheckNames([item("박지빈", 1, ""), item("복지관", 2, "")])).toBe(
    "박지빈, 복지관"
  );
  expect(
    mustCheckNames([
      item("박지빈", 1, ""),
      item("복지관", 2, ""),
      item("하늘", 3, ""),
    ])
  ).toBe("박지빈, 복지관 외 1명");
});

test("미뤄둔 답장: 오늘(또는 지난) 다시 보기로 한 것만", () => {
  const deferred = (id: string, remindAt: string | null) =>
    item(id, 10, "…", {
      deferred: { id: `d-${id}`, conversationId: id, remindAt, topic: "", createdAt: "" },
    });
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const list = [
    deferred("today", new Date().toISOString()),
    deferred("tomorrow", tomorrow.toISOString()),
    deferred("noDate", null),
  ];
  expect(selectDeferredToday(list).map(i => i.conversation.id)).toEqual([
    "today",
  ]);
});

test("다가오는 일정: 지난 일정은 빼고 가장 가까운 것", () => {
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString();
  };
  const ev = (id: string, offset: number) => ({
    id,
    conversationId: "c",
    kind: "occasion" as const,
    title: id,
    date: day(offset),
  });
  expect(
    selectUpcomingEvent([ev("past", -2), ev("far", 10), ev("near", 1)])?.id
  ).toBe("near");
});

// 05 연락 D03 메시지 카드 계정 이름 (Figma Frame 68: "선비니" · "@alshrd" · "정통24 홍선빈")
describe("accountLabelOf", () => {
  test("인스타그램은 사용자 이름 모양의 id면 @아이디, 숫자 id·다른 앱은 보낸 사람 이름", () => {
    expect(accountLabelOf("INSTAGRAM", { accountId: "ig:alshrd", senderName: "선빈" })).toBe("@alshrd");
    expect(accountLabelOf("INSTAGRAM", { accountId: "ig:seon.bin_05", senderName: "선빈" })).toBe("@seon.bin_05");
    expect(accountLabelOf("INSTAGRAM", { accountId: "ig:17841400000000000", senderName: "선빈" })).toBe("선빈");
    expect(accountLabelOf("INSTAGRAM", { accountId: "name:선빈", senderName: "선빈" })).toBe("선빈");
    expect(accountLabelOf("KAKAOTALK", { accountId: "name:선비니", senderName: "선비니" })).toBe("선비니");
    expect(accountLabelOf("SMS", { accountId: "tel:01012345678", senderName: "정통24 홍선빈" })).toBe("정통24 홍선빈");
  });
});

// #163 기관 문자: 머리 줄("<제목: …>"·"[Web발신]") 빼고 본문부터, "<제목>"이 붙은 광고도 꼭 챙길 연락에서 뺌
test("꼭 챙길 연락: 기관 문자 미리보기는 머리 줄을 빼고 본문부터, 제목이 붙은 광고는 제외 (#163)", () => {
  const inst = item("02-1234-5678", 1, "<제목:\u200E 동국대\u200E 사업단>\u200E \n[Web발신]\n안녕하세요, 동국대학교 사업단입니다.", {
    analysis: { conversationId: "02-1234-5678", status: "done", needsReply: true, mentionsMe: false, tags: ["info"], priority: "high", highlightedMessageIds: [] },
  } as Partial<ConversationSummary>);
  const ad = item("1833-0000", 2, "<제목: 블프 안내>\n[Web발신]\n(광고) [쇼핑몰] 쿠폰이 도착했어요 무료거부 080");
  const picked = selectMustCheck([inst, ad]);
  expect(picked.map(i => i.conversation.id)).toEqual(["02-1234-5678"]);
  expect(summaryOf(picked[0])).toBe("안녕하세요, 동국대학교 사업단입니다.");
  // 머리 줄만 있으면 원래 글 그대로, 요약이 있으면 요약
  expect(summaryOf(item("x", 3, "[Web발신]"))).toBe("[Web발신]");
});
