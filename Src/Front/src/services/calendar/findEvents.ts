import type { CalendarEventKind, EventSuggestion } from "./types";

// 05 연락 D03 "새 일정이 발견됐어요": 메시지에서 일정 찾기 (기기 안 규칙, 팀 확정 #80)
// TODO(AI 일정): AI 답장 응답에 일정 항목이 생기면 이 함수만 AI 결과로 바꿔 끼움
//   (입력: 대화의 메시지 / 출력: EventSuggestion[]. CalendarService.findSuggestions가 이 함수 하나만 부름)
// 규칙
// - 날짜: "11월 29일", "내일", "모레" (받은 날 기준. 지난 날짜면 다음 해)
// - 시간: "오후 1시", "오전 10시 30분", "13:00" (없으면 하루 종일)
// - 종류·이름: 결혼식·청첩장 모임(청모)·돌잔치·장례 → 경조사, 생일 → 생일, 모임·약속·회의·발표·마감·시험 등 → 그 외
//   제목은 "{보낸 사람} {이름}", 낱말이 없으면 "{보낸 사람} 약속"
// - 장소: "충무로역 4번 출구", "신라호텔 영빈관", "~에서" 앞 낱말
// 날짜가 없으면 일정이 아님
// - 같은 날짜·시간·장소는 일정 하나 (#100): 종류 낱말이 있는 첫 메시지로 제목·종류를 정하고, 장소가 없는 메시지는 장소가 같은 것으로 보지 않음

export interface MessageForEvents {
  id: string;
  conversationId: string;
  senderName: string;
  text: string;
  receivedAt: string;
}

interface KindRule {
  pattern: RegExp;
  label: string;
  kind: CalendarEventKind;
}

const KIND_RULES: KindRule[] = [
  { pattern: /결혼식|웨딩|예식/, label: "결혼식", kind: "occasion" },
  { pattern: /청첩장|청모/, label: "청모", kind: "occasion" },
  { pattern: /돌잔치/, label: "돌잔치", kind: "occasion" },
  { pattern: /장례|부고|발인|빈소/, label: "장례식", kind: "occasion" },
  { pattern: /생일|생신/, label: "생일", kind: "birthday" },
  { pattern: /회의|미팅/, label: "회의", kind: "other" },
  { pattern: /발표/, label: "발표", kind: "other" },
  { pattern: /마감|제출/, label: "마감", kind: "other" },
  { pattern: /시험/, label: "시험", kind: "other" },
  { pattern: /면접/, label: "면접", kind: "other" },
  { pattern: /스터디/, label: "스터디", kind: "other" },
  { pattern: /동창회/, label: "동창회", kind: "other" },
  { pattern: /모임/, label: "모임", kind: "other" },
  { pattern: /상담|진료|예약/, label: "예약", kind: "other" },
];

// 직접 추가한 일정의 종류 (팀 확정: 제목 낱말로)
export const eventKindOf = (title: string): CalendarEventKind =>
  KIND_RULES.find(r => r.pattern.test(title) && r.kind !== "other")?.kind ??
  "other";

const findDay = (text: string, received: Date): Date | null => {
  const base = new Date(
    received.getFullYear(),
    received.getMonth(),
    received.getDate()
  );
  const md = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (md) {
    const month = Number(md[1]) - 1;
    const day = Number(md[2]);
    if (month > 11 || day < 1 || day > 31) return null;
    const date = new Date(base.getFullYear(), month, day);
    if (date < base) date.setFullYear(date.getFullYear() + 1);
    return date;
  }
  if (/모레/.test(text)) return new Date(base.getFullYear(), base.getMonth(), base.getDate() + 2);
  if (/내일/.test(text)) return new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);
  return null;
};

const DAY_MINUTES = 24 * 60;

// 그 날 0시부터의 분 (없으면 null). 다음 날로 넘어가면 1440 이상 → 부르는 쪽이 날짜를 넘김
// "밤 12시"·"저녁 12시"는 자정(다음 날 0시), "오후 12시"는 정오
// "밤 1시"~"밤 5시"는 다음 날 새벽 1~5시, "밤 6시"~"밤 11시"는 그날 저녁 18~23시 (팀 확정)
const findMinutes = (text: string): number | null => {
  const ko = text.match(/(오전|오후|아침|저녁|밤)\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*반)?/);
  if (ko) {
    const period = ko[1];
    const raw = Number(ko[2]);
    let hour = raw % 12;
    if (period === "오후" || period === "저녁" || period === "밤") hour += 12;
    if ((period === "밤" || period === "저녁") && raw === 12) hour = 24;
    if (period === "밤" && raw >= 1 && raw <= 5) hour = 24 + raw;
    const minute = ko[3] ? Number(ko[3]) : /반/.test(ko[0]) ? 30 : 0;
    return hour * 60 + minute;
  }
  const hm = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (hm && Number(hm[1]) < 24 && Number(hm[2]) < 60) {
    return Number(hm[1]) * 60 + Number(hm[2]);
  }
  const plain = text.match(/(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?/);
  if (plain && Number(plain[1]) <= 24) {
    // "24시"도 자정(다음 날 0시)
    return Number(plain[1]) * 60 + (plain[2] ? Number(plain[2]) : 0);
  }
  return null;
};

const PLACE_PATTERN =
  /([가-힣A-Za-z0-9]+(?:역|홀|예식장|웨딩홀|컨벤션|호텔|카페|식당|센터|학교|병원)(?:\s*[가-힣0-9]+(?:번\s*출구|관|층|호))?)/;

const findPlace = (text: string): string | undefined => {
  const named = text.match(PLACE_PATTERN);
  if (named) return named[1].trim();
  const at = text.match(/([가-힣A-Za-z0-9]{2,})\s*에서/);
  return at ? at[1] : undefined;
};

const findOne = (m: MessageForEvents) => {
  const received = new Date(m.receivedAt);
  const day = findDay(m.text, received);
  if (!day) return null;
  const minutes = findMinutes(m.text);
  const rule = KIND_RULES.find(r => r.pattern.test(m.text));
  const date = new Date(day);
  if (minutes !== null && minutes >= DAY_MINUTES) {
    // 자정을 넘김 ("내일 밤 12시" = 모레 0시)
    date.setDate(date.getDate() + Math.floor(minutes / DAY_MINUTES));
  }
  const inDay = minutes === null ? 0 : minutes % DAY_MINUTES;
  date.setHours(Math.floor(inDay / 60), inDay % 60, 0, 0);
  const suggestion: EventSuggestion = {
    key: m.id,
    messageIds: [m.id],
    title: `${m.senderName} ${rule?.label ?? "약속"}`,
    date: date.toISOString(),
    allDay: minutes === null,
    place: findPlace(m.text),
    kind: rule?.kind ?? "other",
    source: { conversationId: m.conversationId, messageId: m.id },
  };
  return { suggestion, hasKind: rule !== undefined };
};

// 같은 일정인지 (날짜·시간·장소). 저장된 일정과 비교할 때도 씀 (#100)
export const sameEventKey = (e: {
  date: string;
  allDay?: boolean;
  place?: string;
}) =>
  JSON.stringify([
    new Date(e.date).toISOString(),
    e.allDay ?? false,
    e.place?.trim() || null,
  ]);

export const findEventsInMessages = (
  messages: MessageForEvents[]
): EventSuggestion[] => {
  const groups = new Map<
    string,
    { suggestion: EventSuggestion; hasKind: boolean }
  >();
  for (const m of messages) {
    const found = findOne(m);
    if (!found) continue;
    const key = sameEventKey(found.suggestion);
    const group = groups.get(key);
    if (!group) {
      groups.set(key, found);
      continue;
    }
    const messageIds = [...group.suggestion.messageIds, m.id];
    // 앞 메시지에 종류 낱말이 없고 이 메시지에 있으면 이 메시지 내용으로 (key는 처음 것 그대로)
    group.suggestion =
      !group.hasKind && found.hasKind
        ? { ...found.suggestion, key: group.suggestion.key, messageIds }
        : { ...group.suggestion, messageIds };
    group.hasKind = group.hasKind || found.hasKind;
  }
  return [...groups.values()].map(g => g.suggestion);
};
