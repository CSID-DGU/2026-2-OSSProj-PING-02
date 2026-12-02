import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockConversationService } from "../src/services/conversation/mockConversationService";
import { services, STORAGE_KEYS, type ConversationSummary } from "../src/services";
import { isImportantInstitutionMessage } from "../src/services/ai/institutionKeywords";
import { isMustCheckItem, selectMustCheck, selectMustCheckAll } from "../src/utils/home";
import { filterConversations } from "../src/constants/contact";
import {
  press,
  pressByRole,
  renderApp,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #174 홈 "오늘 챙길 연락" 카드 = 연락 탭 "꼭 챙길 연락" 탭 = 모드 화면 "꼭 챙길 연락 N개" (같은 규칙 isMustCheckItem)
// 기관 문자(#166)도 세 곳에 같이 잡힘
const USER_ID = "mock-user-demo";
jest.setTimeout(30000);

const INSTITUTION_TITLE = "마음구청";
// 개인 안내 + 내일 시각 + 할 일(지참) + [기관명] → 챙길 기관 문자, 답장 필요 아님
const INSTITUTION_TEXT = "[마음구청] 내일 오후 2시 청년 상담 예약이 확정되었습니다. 신분증을 지참해 주세요.";

const institutionItem = (base: ConversationSummary): ConversationSummary => {
  const at = new Date(Date.now() - 5 * 60_000).toISOString();
  const id = "institution-sms";
  return {
    ...base,
    conversation: { ...base.conversation, id, app: "SMS", kind: "direct", title: INSTITUTION_TITLE, personId: null, favorite: false, relation: "etc", lastMessageAt: at },
    lastMessage: { ...base.lastMessage, id: `${id}-m`, conversationId: id, accountId: null, senderName: INSTITUTION_TITLE, text: INSTITUTION_TEXT, receivedAt: at, truncated: false },
    analysis: { ...base.analysis, conversationId: id, status: "done", needsReply: false, mentionsMe: false, tags: ["info"], priority: "normal", highlightedMessageIds: [], summary: undefined },
    replied: false,
    deferred: undefined,
    hasTruncated: false,
  };
};

beforeEach(async () => {
  const login = await services.auth.login(MOCK_DEMO_ACCOUNT.loginId, MOCK_DEMO_ACCOUNT.password);
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  await services.storage.removeItem(`${STORAGE_KEYS.homeHelp}.${USER_ID}`);
  // 예시 대화 중 꼭 챙길 연락은 민지(별/하트 친구) 하나만 남기고 + 기관 문자 → 2개 (홈 카드 3개 안이라 수가 같아야 함)
  const base = createMockConversationService({ latency: 20 });
  services.conversation = {
    ...base,
    list: async () => {
      const items = await base.list();
      const now = Date.now();
      const kept = items.filter(i => i.conversation.title === "민지" || !isMustCheckItem(i, now));
      return [institutionItem(items[0]), ...kept];
    },
  };
});

// 홈 "오늘 챙길 연락" 카드 제목
const homeCardTitles = (root: Instance, titles: string[]) =>
  root
    .findAll(
      n =>
        typeof n.type === "string" &&
        n.props.accessibilityRole === "button" &&
        titles.some(t => String(n.props.accessibilityLabel ?? "").startsWith(`${t}, `))
    )
    .map(n => String(n.props.accessibilityLabel).split(", ")[0]);

// 연락 탭 목록 줄 이름
const rowNames = (root: Instance) =>
  root
    .findAll(n => typeof n.type === "string" && n.props.accessibilityHint === "눌러서 자세히 봐요")
    .map(n => String(n.props.accessibilityLabel).split(", ")[0]);

test("기관 문자 규칙: 답장 필요가 아니어도 챙길 기관 문자면 꼭 챙길 연락 (#166·#174)", async () => {
  expect(isImportantInstitutionMessage(INSTITUTION_TEXT)).toBe(true);
  const items = await services.conversation.list();
  const all = selectMustCheckAll(items).map(i => i.conversation.title);
  expect(all).toEqual([INSTITUTION_TITLE, "민지"]);
  // 탭 목록·홈 카드·숫자가 모두 같은 목록
  expect(filterConversations(items, "mustCare", "all").map(i => i.conversation.title).sort()).toEqual([...all].sort());
  expect(selectMustCheck(items).map(i => i.conversation.title)).toEqual(all);
});

test("기관 문자가 홈 카드·모드 화면 숫자·연락 탭 '꼭 챙길 연락'에 같이 잡힘, 카드 수 = 숫자 (#174)", async () => {
  const root = await renderApp();
  await waitForText(root, "오늘 챙길 연락");
  const titles = [INSTITUTION_TITLE, "민지"];
  await waitUntil(() => homeCardTitles(root, titles).length === 2, "홈 카드 2개");
  expect(homeCardTitles(root, titles)).toEqual(titles);

  // 모드 화면: 꼭 챙길 연락 2개 (= 홈 카드 수)
  await pressByRole(root, "button", "상태 바꾸기");
  await waitForText(root, "오늘은 어느 정도 도움이 필요하세요?");
  await press(root, "이대로 시작");
  await waitForText(root, "꼭 챙길 연락 2개");
  await pressByRole(
    root,
    "radio",
    root
      .findAll(n => n.props.accessibilityRole === "radio" && /^꼭 챙길 연락 2개/.test(n.props.accessibilityLabel ?? ""))
      .at(-1)!.props.accessibilityLabel
  );
  await press(root, "추천 답장 수정하기");

  // 연락 탭 "꼭 챙길 연락": 같은 두 대화
  await waitUntil(() => rowNames(root).includes(INSTITUTION_TITLE), "연락 탭에 기관 문자");
  await waitUntil(() => rowNames(root).length === 2, "꼭 챙길 연락 2줄");
  expect([...rowNames(root)].sort()).toEqual([...titles].sort());
});

// 연락 탭(D01) 안에서 선택된 탭
const selectedContactTab = (root: Instance) =>
  root
    .findAll(
      n =>
        typeof n.type === "string" &&
        n.props.accessibilityRole === "tab" &&
        n.props.accessibilityState?.selected &&
        ["전체", "꼭 챙길 연락", "미뤄둔 답장"].includes(n.props.accessibilityLabel)
    )
    .map(n => n.props.accessibilityLabel);

test("홈 '오늘 챙길 연락'의 전체 보기 → 연락 탭 '꼭 챙길 연락' 탭이 선택된 채로 (#174)", async () => {
  const root = await renderApp();
  await waitForText(root, "오늘 챙길 연락");
  await pressByRole(root, "button", "전체 보기");
  await waitUntil(() => selectedContactTab(root).length > 0, "연락 탭 열림");
  expect(selectedContactTab(root)).toEqual(["꼭 챙길 연락"]);
  await waitUntil(() => rowNames(root).length === 2, "꼭 챙길 연락 2줄");
  expect([...rowNames(root)].sort()).toEqual([INSTITUTION_TITLE, "민지"].sort());
});
