import type { ConversationSummary } from "../src/services";
import { isImportantInstitutionMessage } from "../src/services/ai/institutionKeywords";
import { selectMustCheck } from "../src/utils/home";

// #166 기관(번호 발신자) 문자 중 챙길 것: 기기 안 키워드로만
describe("기관 문자 챙길 것 판단 (#166)", () => {
  test.each([
    ["면접 안내", "[OO기업] 홍길동님, 1차 면접 일정 안내드립니다. 12월 5일(목) 오후 2시 본사 3층. 참석 여부 회신 부탁드립니다."],
    ["고용센터 상담 예약", "[강남고용센터] 국민취업지원제도 상담 예약이 12/4(수) 10:00로 확정되었습니다. 신분증을 지참해 방문해 주세요."],
    ["구청 서류 보완", "[강남구청] 청년월세 지원 신청 서류 보완이 필요합니다. 12/10까지 제출해 주세요."],
    ["회사 급여명세", "[(주)말씨앗 인사팀] 11월 급여명세서가 발송되었습니다. 사내 메일을 확인해 주세요."],
    ["띄어쓰기 없이", "[OO기업] 서류합격을 축하드립니다."],
    ["080이 다른 번호 속에 있음", "면접 장소 문의는 02-1080-1234로 연락 주세요."],
    ["기관 안내의 혜택은 챙김", "[OO구청] 청년수당 혜택 안내: 12월 15일까지 신청하세요."],
  ])("챙김: %s", (_, text) => {
    expect(isImportantInstitutionMessage(text)).toBe(true);
  });

  test.each([
    ["인증번호", "[Web발신] [말씨앗] 인증번호 [123456]를 입력해 주세요."],
    ["인증번호가 챙길 말보다 우선", "[잡코리아] 면접 지원을 위한 본인확인 인증번호 482910"],
    ["카드 결제(승인 + 금액)", "[KB국민카드] 홍*동님 12,000원 일시불 승인 스타벅스"],
    ["카드 결제", "[신한카드] 결제 완료 35,000원"],
    ["택배", "[CJ대한통운] 고객님의 택배가 오늘 도착 예정입니다. 방문 수령 가능"],
    ["광고", "(광고)[OO학원] 겨울방학 특강 신청 마감 임박! 무료거부 080-123-4567"],
    ["080 수신거부 번호만", "[OO학원] 겨울방학 특강 신청 마감 임박! 거부 080-123-4567"],
    ["추천 공고", "[사람인] 홍길동님을 위한 추천 공고가 도착했어요"],
    ["추천 채용공고 (사이에 채용)", "[사람인] 홍길동님을 위한 추천 채용공고가 도착했어요. 지금 지원하세요"],
    ["할인 혜택", "[OO마트] 회원 혜택 안내 일정 확인하세요"],
    ["고객센터·상담원 꼬리말만", "[OO통신] 요금 안내입니다. 문의: 고객센터 114, 상담원 연결 9번"],
    ["아무 키워드 없음", "[OO은행] 안녕하세요. 좋은 하루 보내세요."],
  ])("뺌: %s", (_, text) => {
    expect(isImportantInstitutionMessage(text)).toBe(false);
  });
});

describe("홈 오늘 챙길 연락에 기관 문자 (#166)", () => {
  const inst = (id: string, text: string, extra: Partial<ConversationSummary> = {}): ConversationSummary => ({
    conversation: { id, app: "SMS", kind: "direct", title: id, personId: null, lastMessageAt: new Date().toISOString() },
    lastMessage: { id: `${id}-m`, conversationId: id, accountId: null, senderName: id, text, receivedAt: new Date().toISOString(), truncated: false },
    // 기관 문자는 답장 필요가 아니고 우선순위가 낮음 (기기 분석 그대로)
    analysis: { conversationId: id, status: "done", needsReply: false, mentionsMe: false, tags: ["info"], priority: "low", highlightedMessageIds: [] },
    replied: false,
    deferred: false,
    ...extra,
  }) as ConversationSummary;

  test("챙길 키워드가 있는 기관 문자만 들어가고, 확인·미룬 것은 빠짐", () => {
    const picked = selectMustCheck([
      inst("1350", "[고용센터] 상담 예약 안내드립니다. 12/4 10:00"),
      inst("1588-0000", "[OO카드] 결제 승인 12,000원"),
      inst("02-000-0000", "[OO구청] 서류 보완이 필요합니다", { replied: true }),
    ]);
    expect(picked.map(i => i.conversation.id)).toEqual(["1350"]);
  });
});
