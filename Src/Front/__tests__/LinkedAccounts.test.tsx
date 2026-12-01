import type { StoredNotification } from "../src/native/NotificationStore";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockMessengerService } from "../src/services/conversation/mockConversationService";
import { createDeviceConversationService } from "../src/services/conversation/deviceConversationService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  services,
  STORAGE_KEYS,
} from "../src/services";
import type { FriendLinks } from "../src/services/friend/FriendService";
import {
  closeApp,
  findText,
  pressByRole,
  renderApp,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #115 연락 D01·D03: 같은 친구의 카톡·인스타 대화방이 목록 한 줄 + 상세 계정별 카드
jest.setTimeout(15000);

const USER_ID = "mock-user-demo";
const KAKAO = "com.kakao.talk";
const IG = "com.instagram.android";
const now = Date.now();

let nextId = 1;
const row = (over: Partial<StoredNotification>): StoredNotification => ({
  id: nextId++,
  packageName: KAKAO,
  appName: "카카오톡",
  conversationId: "k1",
  conversationTitle: "친구A",
  messageId: null,
  isMention: false,
  contentType: "text",
  isPlaceholder: false,
  senderId: null,
  sender: "친구A",
  text: "안녕",
  isGroupConversation: false,
  messageTime: now - 60 * 60_000,
  savedAt: now,
  ...over,
});

const ROWS = [
  row({ text: "카톡 메시지", messageTime: now - 2 * 60 * 60_000 }),
  row({
    packageName: IG,
    appName: "Instagram",
    conversationId: "i1",
    conversationTitle: "friend.a",
    senderId: "ig:friend.a",
    text: "인스타 메시지",
    messageTime: now - 60 * 60_000,
  }),
];

const LINKS: FriendLinks = {
  persons: [{ id: "p-a", displayName: "친구A 이름", isFriend: true, frozen: false, relation: "friend" }],
  accounts: [
    { id: "name:친구A", personId: "p-a" },
    { id: "ig:friend.a", personId: "p-a" },
  ],
  analysisOff: [],
};

const seed = async () => {
  const login = await services.auth.login(MOCK_DEMO_ACCOUNT.loginId, MOCK_DEMO_ACCOUNT.password);
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  const storage = createMemoryStorage();
  services.conversation = createDeviceConversationService({
    source: {
      getNotifications: async () => [...ROWS].reverse(),
      getConversationMessages: async (pkg, id) =>
        ROWS.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
    },
    storage,
    ai: createMockAiReplyService(),
    aiReplies: createKeyValueAiReplyStore(storage),
    friendLinks: async () => LINKS,
  });
  services.messenger = createMockMessengerService();
};

const rowLabels = (root: Instance) =>
  root
    .findAll(n => n.props.accessibilityRole === "button" && typeof n.props.accessibilityLabel === "string")
    .map(n => n.props.accessibilityLabel as string)
    .filter(label => label.startsWith("친구A") || label.startsWith("friend.a"));

beforeEach(async () => {
  nextId = 1;
  await seed();
});

afterEach(async () => {
  await closeApp();
});

test("D01: 같은 친구의 카톡·인스타 대화방은 친구 이름 한 줄 + 메신저 둘", async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "연락");
  await waitUntil(() => rowLabels(root).length > 0, "연락 줄");
  const labels = [...new Set(rowLabels(root))];
  expect(labels).toHaveLength(1);
  expect(labels[0]).toMatch(/^친구A 이름, /);
  expect(labels[0]).toContain("인스타그램, 카카오톡");
});

test("D03: 계정마다 요약 카드, 원문 확인하기는 카드마다 그 계정 말풍선만", async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "연락");
  await waitUntil(() => rowLabels(root).length > 0, "연락 줄");
  await pressByRole(root, "button", "친구A 이름");

  await waitForText(root, "@friend.a");
  // 계정 이름: 인스타는 @아이디, 카톡은 보낸 사람 이름 (Frame 68), 최근 순
  expect(findText(root, "친구A").length).toBeGreaterThan(0);
  // 원문 버튼은 카드마다
  expect(
    root.findAll(n => n.props.accessibilityRole === "button" && /원문 확인하기$/.test(n.props.accessibilityLabel ?? ""))
      .map(n => n.props.accessibilityLabel)
  ).toEqual(expect.arrayContaining(["@friend.a 원문 확인하기", "친구A 원문 확인하기"]));

  await pressByRole(root, "button", "친구A 원문 확인하기");
  await waitForText(root, "카톡 메시지");
  // 인스타 카드는 펼치지 않았으니 인스타 원문 말풍선은 없음 (요약 카드 본문에는 있을 수 있어 말풍선 영역으로 확인)
  const originals = root.findAll(n => n.props.accessibilityLabel === "@friend.a 원문");
  expect(originals).toHaveLength(0);
  expect(root.findAll(n => n.props.accessibilityLabel === "친구A 원문").length).toBeGreaterThan(0);
});
