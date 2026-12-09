import { startOfDay } from "@core/ui/calendar";
import { isAdMessage, stripMessageHeader } from "@services/ai/classifyMessage";
import { isImportantInstitutionMessage } from "@services/ai/institutionKeywords";
import type { ConversationSummary } from "@services";

// 04 홈·도움 수준 화면이 같이 쓰는 선택 규칙 (모두 기기 안 규칙, AI 호출 없음)

export const MUST_CHECK_MAX = 3;

// 꼭 챙길 연락: 아직 답하지 않음·미루지 않음, 광고 제외, 최신순 최대 3개
// (기관 연락은 광고가 아니면 남김. Figma 디자이너 댓글: 최신순, 광고가 들어가지 않게)
// - 답장 필요 + (중요(경조사·마감 말) 또는 직장·별/하트 친구의 최근 3일 연락) (#172)
// - 기관(번호 발신자·기관 이름, "info") 문자는 답장 필요가 아니어도 챙길 점수가 되면 (#166, 기기 안 키워드만, AI로 안 보냄)
export const MUST_CHECK_RELATION_DAYS = 3;
const DAY_MS = 24 * 60 * 60_000;

const isImportantPerson = (i: ConversationSummary, now: number) =>
  (!!i.conversation.favorite || i.conversation.relation === "work") &&
  Date.parse(i.conversation.lastMessageAt) >= now - MUST_CHECK_RELATION_DAYS * DAY_MS;

const isMustCheck = (i: ConversationSummary, now: number) =>
  (i.analysis.needsReply && (i.analysis.priority === "high" || isImportantPerson(i, now))) ||
  (i.analysis.tags.includes("info") && isImportantInstitutionMessage(i.lastMessage.text));

// 한 대화가 "꼭 챙길 연락"인지 (#174: 홈 "오늘 챙길 연락" 카드·연락 탭 "꼭 챙길 연락" 탭·모드 화면 "꼭 챙길 연락 N개"가 모두 이 규칙)
export const isMustCheckItem = (i: ConversationSummary, now: number = Date.now()) =>
  i.analysis.status === "done" &&
  isMustCheck(i, now) &&
  !i.replied &&
  !i.deferred &&
  !isAdMessage(i.lastMessage.text);

// 꼭 챙길 연락 전체, 최신순 (탭·숫자)
export const selectMustCheckAll = (items: ConversationSummary[], now: number = Date.now()) =>
  items
    .filter(i => isMustCheckItem(i, now))
    .sort((a, b) =>
      b.conversation.lastMessageAt.localeCompare(a.conversation.lastMessageAt)
    );

// 홈 "오늘 챙길 연락" 카드: 그중 최신 3개 (더 있으면 "전체 보기"로 연락 탭 "꼭 챙길 연락")
export const selectMustCheck = (items: ConversationSummary[], now: number = Date.now()) =>
  selectMustCheckAll(items, now).slice(0, MUST_CHECK_MAX);

// C03~C05 "꼭 챙길 연락 N개" 아래 짧은 설명: 이름만, 앞 두 명 + "외 N명" (팀 확정)
// 예: "박지빈, 복지관" / "마음숲 상담센터, 김서연 선배 외 1명"
export const mustCheckNames = (items: ConversationSummary[]) => {
  const names = items.map(i => i.conversation.title);
  const head = names.slice(0, 2).join(", ");
  return names.length > 2 ? `${head} 외 ${names.length - 2}명` : head;
};

// 카드에 보여 줄 요약: 저장된 요약이 있으면 요약, 없으면 마지막 메시지
// (AI는 대화방을 열 때만 부르므로 목록에서는 요약이 없을 수 있음)
// 기관 문자는 AI로 보내지 않아 요약이 없음 → "<제목: …>"·"[Web발신]" 머리 줄을 빼고 본문부터 (#163)
export const summaryOf = (item: ConversationSummary) =>
  item.analysis.summary ?? stripMessageHeader(item.lastMessage.text);

// #191 요약을 만드는 중인 카드 (자동 요약 차례·보내는 중). 이미 요약이 있으면 아님
export const summarizingOf = (item: ConversationSummary) =>
  !item.analysis.summary && (!!item.summarizing || item.analysis.status === "pending");

// 미뤄둔 답장 중 오늘(또는 이미 지난) 다시 보기로 한 것
export const selectDeferredToday = (
  items: ConversationSummary[],
  now = new Date()
) => {
  const end = startOfDay(now).getTime() + 24 * 60 * 60 * 1000;
  return items.filter(
    i =>
      i.deferred?.remindAt && new Date(i.deferred.remindAt).getTime() < end
  );
};

// 단체방 요약 카드: 요약이 있는 가장 최근 단체방 하나
export const selectGroupSummary = (items: ConversationSummary[]) =>
  items
    .filter(
      i =>
        i.conversation.kind === "group" &&
        i.analysis.status === "done" &&
        !!i.analysis.summary
    )
    .sort((a, b) =>
      b.conversation.lastMessageAt.localeCompare(a.conversation.lastMessageAt)
    )[0];

// 다가오는 일정: 오늘 이후 가장 가까운 일정 하나
export const selectUpcomingEvent = <T extends { date: string }>(
  events: T[],
  now = new Date()
): T | undefined =>
  events
    .filter(e => new Date(e.date).getTime() >= startOfDay(now).getTime())
    .sort((a, b) => a.date.localeCompare(b.date))[0];
