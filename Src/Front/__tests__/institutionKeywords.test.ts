import type { ConversationSummary } from "../src/services";
import {
  isImportantInstitutionMessage,
  scoreInstitutionMessage,
} from "../src/services/ai/institutionKeywords";
import { selectMustCheck } from "../src/utils/home";

// #166 기관(번호 발신자) 문자 중 챙길 것: 기기 안 점수 (A 상황 표현·B 할 일·C 날짜시간·D 맨 앞 [기관명], 2점 이상)
describe("기관 문자 챙길 것 판단 (#166)", () => {
  test.each([
    // 이슈 예시
    ["청년수당 선정 (A·B·C·D)", "[서울시] 귀하는 청년수당 대상자로 선정되셨습니다. 12월 10일까지 서류를 제출하시기 바랍니다"],
    ["면접 일정 회신 (A·B)", "○○ 인사 담당자입니다. 면접 가능하신 일정 회신 부탁드립니다"],
    ["알바 대타 (A 시급·대타 + C 내일)", "내일 대타 가능하세요? 시급 동일합니다"],
    // 상황별
    ["면접 안내", "[OO기업] 홍길동님, 1차 면접 일정 안내드립니다. 12월 5일(목) 오후 2시 본사 3층. 참석 여부 회신 부탁드립니다."],
    ["고용센터 상담 예약", "[강남고용센터] 국민취업지원제도 상담 예약이 12/4(수) 10:00로 확정되었습니다. 신분증을 지참해 방문해 주세요."],
    ["구청 서류 보완", "[강남구청] 청년월세 지원 신청 서류 보완이 필요합니다. 12/10까지 제출해 주세요."],
    ["회사 급여명세", "[(주)말씨앗 인사팀] 11월 급여명세서가 발송되었습니다. 사내 메일을 확인해 주세요."],
    ["띄어쓰기 없이", "[OO기업] 서류합격을 축하드립니다."],
    ["080이 다른 번호 속에 있음", "[OO기업] 면접 장소 문의는 02-1080-1234로 연락 주세요."],
    ["기관 안내의 혜택은 챙김", "[OO구청] 청년수당 혜택 안내: 12월 15일까지 신청하세요."],
    ["강남고용센터 테스트 문자 (실기기)", "[강남고용센터] 홍길동님, 12월 5일(목) 오후 2시 국민취업지원제도 상담이 예약되었습니다. 신분증을 지참해 방문해 주세요."],
    ["호칭 있는 개인 모집 결과", "[OO기업] 홍길동님 모집 서류 합격을 축하드립니다. 12월 10일 면접 일정 회신 부탁드립니다."],
    ["개인 호칭이 있으면 링크가 있어도 단체 안내 아님", "[OO구청] 홍길동님, 서류 보완이 필요합니다. 12/10까지 https://example.com 에서 제출"],
    ["제목·[Web발신] 머리 줄 뒤의 기관명", "<제목: 안내>\n[Web발신]\n[고용노동부] 실업인정일 안내"],
  ])("챙김: %s", (_, text) => {
    expect(isImportantInstitutionMessage(text)).toBe(true);
  });

  test.each([
    // 이슈 예시
    ["출고 안내", "주문하신 상품이 출고되었습니다"],
    ["인증번호", "[Web발신] 인증번호 [123456]"],
    // 뺄 것이 점수보다 우선
    ["인증번호가 챙길 말보다 우선", "[잡코리아] 면접 지원을 위한 본인확인 인증번호 482910"],
    ["카드 결제(승인 + 금액)", "[KB국민카드] 홍*동님 12,000원 일시불 승인 12/02 14:00 스타벅스"],
    ["카드 결제", "[신한카드] 결제 완료 35,000원"],
    ["택배", "[CJ대한통운] 고객님의 택배가 12월 3일 도착 예정입니다. 방문 수령 가능"],
    ["광고", "(광고)[OO학원] 겨울방학 특강 신청 마감 임박! 무료거부 080-123-4567"],
    ["080 수신거부 번호", "[OO학원] 겨울방학 특강 신청 12월 5일 마감! 거부 080-123-4567"],
    ["추천 공고", "[사람인] 홍길동님을 위한 추천 공고가 도착했어요"],
    ["추천 채용공고 (사이에 채용)", "[사람인] 12월 2일 추천 채용공고가 도착했어요. 지금 지원하세요"],
    ["할인 혜택", "[OO마트] 회원 혜택 안내 일정 확인하세요"],
    // 점수 모자람
    ["고객센터·상담원 꼬리말만 (D 1점)", "[OO통신] 요금 안내입니다. 문의: 고객센터 114, 상담원 연결 9번"],
    ["기관명만 (D 1점)", "[OO은행] 안녕하세요. 좋은 하루 보내세요."],
    ["영문 OT가 단어 속에만 (NOTICE)", "NOTICE 안녕하세요"],
    ["오늘 인사는 날짜로 안 셈", "[OO은행] 오늘도 좋은 하루 보내세요."],
    // 단체 안내는 제외 (실기기: 학교 공지·교육 과정 모집)
    ["학우 여러분 공지", "[OO대 교수학습센터] 학우 여러분, 공모전 작품 제출은 12/10까지, 결과 발표는 12/20입니다"],
    ["호칭 없이 링크로 신청받는 모집", "<제목: OO사업단>\n[Web발신]\n교육 과정 참여자 신청 12월 9일까지 https://example.com"],
    ["구청 단체 안내도 제외", "[OO구청] 청년 여러분, 청년수당 신청이 시작됐어요."],
    // 모집 안내 보강 (실기기 동국대 취업팀 문자 앞부분 그대로)
    ["모집중 프로그램 안내 (실기기 문자)", "[동국대 취업팀] 모집중 취업프로그램 안내 ■동문선배랜선멘토링"],
    ["모집 안내 본문의 선배님은 개인 호칭이 아님", "[동국대 취업팀] 모집중 취업프로그램 안내 ■동문선배랜선멘토링 동문 선배님과 함께하는 진로 상담 12월 9일까지 신청"],
    ["본문 중간의 ○○님도 개인 호칭이 아님", "[OO사업단] 겨울 프로그램 모집 안내 강사 김OO님의 특강 12월 9일 신청"],
    ["호칭 없이 모집", "[OO센터] 겨울방학 상담 프로그램 참가 신청 12월 9일까지, 선정 결과는 개별 안내 (모집)"],
  ])("뺌: %s", (_, text) => {
    expect(isImportantInstitutionMessage(text)).toBe(false);
  });

  test("항목별 점수", () => {
    expect(scoreInstitutionMessage("[서울시] 귀하는 청년수당 대상자로 선정되셨습니다. 12월 10일까지 서류를 제출하시기 바랍니다")).toMatchObject({
      situation: true, todo: true, dateTime: true, leadingBracket: true, score: 4, skipped: false,
    });
    expect(scoreInstitutionMessage("[Web발신] 인증번호 [123456]")).toMatchObject({ skipped: true });
    expect(scoreInstitutionMessage("오전 10시 30분")).toMatchObject({ dateTime: true, score: 1 });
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
