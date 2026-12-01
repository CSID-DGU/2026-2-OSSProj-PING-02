import type { StoredNotification } from "../src/native/NotificationStore";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import {
  createDeviceConversationService,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import {
  createDeviceFriendService,
  formatPhone,
} from "../src/services/friend/deviceFriendService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  services,
  STORAGE_KEYS,
  type FriendService,
} from "../src/services";
import {
  closeApp,
  findText,
  press,
  pressByRole,
  renderApp,
  type,
  waitForText,
  type Instance,
} from "../test-utils/app";

// #133 친구 화면 보완: D03 ✏️ → D06 친구 설정, 전화번호(문자 계정 번호), 친구 0명 → 연락처 불러오기
jest.setTimeout(15000);

const KAKAO = "com.kakao.talk";
const SMS = "com.samsung.android.messaging";
const MIN = 60_000;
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
  messageTime: Date.now() - 10 * MIN,
  savedAt: Date.now() - 10 * MIN,
  ...over,
});

const smsRow = (over: Partial<StoredNotification> = {}) =>
  row({
    packageName: SMS,
    appName: "메시지",
    conversationId: "s1",
    conversationTitle: "친구B",
    sender: "친구B",
    senderId: "tel:+821012345678",
    ...over,
  });

const setupFriends = (rows: StoredNotification[]) => {
  const storage = createMemoryStorage();
  const source: DeviceMessageSource = {
    getNotifications: async () => [...rows].reverse(),
    getConversationMessages: async (pkg, id) =>
      rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
  };
  let friends: FriendService;
  const conversation = createDeviceConversationService({
    source,
    storage,
    ai: createMockAiReplyService(),
    aiReplies: createKeyValueAiReplyStore(storage),
    friendLinks: () => friends.getLinks(),
  });
  friends = createDeviceFriendService({ storage, conversation });
  return friends;
};

const byName = async (friends: FriendService, name: string) => {
  const found = (await friends.list()).find(f => f.person.displayName === name);
  if (!found) throw new Error(`${name} 없음`);
  return friends.get(found.person.id);
};

beforeEach(() => {
  nextId = 1;
});

describe("전화번호: 연락처 번호가 없으면 문자 계정 번호 (#133)", () => {
  test.each([
    ["01012345678", "010-1234-5678"],
    ["0101234567", "010-123-4567"],
    ["0212345678", "02-1234-5678"],
    ["021234567", "02-123-4567"],
    ["15881234", "15881234"],
  ])("%s → %s", (digits, shown) => {
    expect(formatPhone(digits)).toBe(shown);
  });

  test("문자 알림으로 생긴 NEW: 문자 계정 번호가 목록·상세에 보임", async () => {
    const friends = setupFriends([smsRow()]);
    const detail = await byName(friends, "친구B");
    expect(detail.person.phone).toBe("010-1234-5678");
    const [summary] = await friends.list();
    expect(summary.person.phone).toBe("010-1234-5678");
  });

  test("카톡 NEW에 문자 NEW를 합치면 합친 친구에 번호가 보임", async () => {
    const friends = setupFriends([row({}), smsRow()]);
    const kakao = await byName(friends, "친구A");
    expect(kakao.person.phone).toBeUndefined();
    const sms = await byName(friends, "친구B");
    await friends.addFriend(kakao.person.id);
    await friends.connectTo(sms.person.id, kakao.person.id);
    expect((await friends.get(kakao.person.id)).person.phone).toBe("010-1234-5678");
  });

  test("연락처에서 온 번호가 있으면 그 번호 그대로", async () => {
    const friends = setupFriends([]);
    await friends.importContacts([{ id: "c1", name: "친구C", phone: "010 9999 8888" }]);
    const detail = await byName(friends, "친구C");
    expect(detail.person.phone).toBe("010 9999 8888");
  });

  test("카톡만 있는 친구는 번호 없음", async () => {
    const friends = setupFriends([row({})]);
    expect((await byName(friends, "친구A")).person.phone).toBeUndefined();
  });
});

describe("화면", () => {
  const USER_ID = "mock-user-demo";

  const start = async ({ emptyFriends = false } = {}) => {
    const login = await services.auth.login(MOCK_DEMO_ACCOUNT.loginId, MOCK_DEMO_ACCOUNT.password);
    services.tokens.set(login.tokens);
    await services.storage.setItem(
      `${STORAGE_KEYS.onboarding}.${USER_ID}`,
      JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
    );
    services.conversation = createMockConversationService({ latency: 10 });
    services.messenger = createMockMessengerService();
    services.friends = createMockFriendService({ latency: 10, empty: emptyFriends });
    const root = await renderApp();
    await waitForText(root, "오늘의 도움 수준");
    return root;
  };

  const openConversation = async (root: Instance, title: string) => {
    await pressByRole(root, "tab", "연락");
    await waitForText(root, title);
    await pressByRole(root, "button", title);
    await waitForText(root, "최근 연락");
  };

  const editButtons = (root: Instance) =>
    root.findAll(
      n =>
        n.props.accessibilityRole === "button" &&
        n.props.accessibilityLabel === "친구 설정" &&
        typeof n.props.onPress === "function"
    );

  afterEach(async () => {
    await closeApp();
  });

  test("D03 ✏️ → D06 친구 설정: 앱바 '친구 설정' + 프로필 카드 + 기본 정보 (검색창·6개 탭 없음)", async () => {
    const root = await start();
    await openConversation(root, "민지");
    expect(editButtons(root)).toHaveLength(1);
    await pressByRole(root, "button", "친구 설정");

    await waitForText(root, "기본 정보");
    expect(findText(root, "친구 설정").length).toBeGreaterThan(0);
    expect(findText(root, "연결 계정").length).toBeGreaterThan(0);
    expect(findText(root, "원문 관리").length).toBeGreaterThan(0);
    // 친구 상세(E03)의 검색창·6개 탭은 없음
    expect(root.findAll(n => n.props.testID === "friend-detail-top")).toHaveLength(0);
    // D06 안의 프로필 카드에는 ✏️ 없음 (아래에 깔린 D03의 ✏️ 하나만)
    expect(editButtons(root)).toHaveLength(1);
  });

  test("단톡·친구와 연결 안 된 대화는 ✏️ 없음", async () => {
    const root = await start();
    await openConversation(root, "대학교 친구들");
    expect(editButtons(root)).toHaveLength(0);
    await pressByRole(root, "button", "뒤로 가기");

    await waitForText(root, "마음숲 상담센터");
    await pressByRole(root, "button", "마음숲 상담센터");
    await waitForText(root, "최근 연락");
    expect(editButtons(root)).toHaveLength(0);
  });

  test("친구 0명 (#137 시안): 문구 + 캐릭터 + [연락처 연동하기] → H03 연락처 불러오기", async () => {
    const root = await start({ emptyFriends: true });
    await pressByRole(root, "tab", "친구");
    await waitForText(root, "아직 친구가 없어요.\n연락처를 연동해볼까요?");
    // 예전 안내 상자·텍스트 버튼은 없음
    expect(findText(root, "연락처에서 친구 불러오기")).toHaveLength(0);
    expect(findText(root, "아직 친구가 없어요")).toHaveLength(0);
    await press(root, "연락처 연동하기");
    await waitForText(root, "연락처로 친구 목록을\n만들어볼까요?");
  });

  test("친구 0명이어도 검색창이 보이고, 검색하면 결과 없음 안내", async () => {
    const root = await start({ emptyFriends: true });
    await pressByRole(root, "tab", "친구");
    await waitForText(root, "아직 친구가 없어요.\n연락처를 연동해볼까요?");
    await type(root, "친구 이름 검색", "민지");
    await waitForText(root, "‘민지’ 친구를 찾지 못했어요");
    expect(findText(root, "연락처 연동하기")).toHaveLength(0);
  });

  test("E05 첫마디 친구 고르기의 친구 0명은 연동 버튼 없이 예전 안내", async () => {
    const root = await start({ emptyFriends: true });
    // 홈 "지금 확인하면 좋은 것" 카드가 그려질 때까지
    await waitForText(root, "오랜만에 안부 전하기");
    await pressByRole(root, "button", "오랜만에 안부 전하기");
    await waitForText(root, "아직 친구가 없어요");
    expect(findText(root, "연락처 연동하기")).toHaveLength(0);
  });
});
