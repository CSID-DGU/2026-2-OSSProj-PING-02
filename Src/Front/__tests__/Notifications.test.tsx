import ReactTestRenderer from "react-test-renderer";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import {
  createNotificationService,
  NOTIFICATION_READ_KEY,
  services,
  STORAGE_KEYS,
  type ConversationSummary,
  type FriendSummary,
} from "../src/services";
import {
  findText,
  press,
  pressBack,
  pressByRole,
  renderApp,
  waitForNoText,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// C09 알림 센터 (#61)
const NOW = new Date(2026, 10, 28, 15, 0); // 11월 28일 오후 3시
const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000).toISOString();

const summary = (
  id: string,
  {
    minutesAgo = 10,
    needsReply = true,
    replied = false,
    summaryText,
    kind = "direct",
    remindAt,
  }: {
    minutesAgo?: number;
    needsReply?: boolean;
    replied?: boolean;
    summaryText?: string;
    kind?: "direct" | "group";
    remindAt?: string | null;
  } = {}
): ConversationSummary => ({
  conversation: {
    id,
    kind,
    app: "KAKAOTALK",
    title: id === "c-group" ? "대학교 친구들" : "박지빈",
    personId: null,
    lastMessageAt: ago(minutesAgo),
  },
  lastMessage: {
    id: `${id}-m1`,
    conversationId: id,
    accountId: "a-jibin",
    senderName: "박지빈",
    text: "주말에 볼 수 있어?",
    receivedAt: ago(minutesAgo),
    truncated: false,
  },
  analysis: {
    conversationId: id,
    status: summaryText ? "done" : "pending",
    summary: summaryText,
    needsReply,
    mentionsMe: false,
    tags: [],
    priority: "normal",
    highlightedMessageIds: [],
  },
  replied,
  hasTruncated: false,
  deferred:
    remindAt === undefined
      ? undefined
      : {
          id: `${id}-d`,
          conversationId: id,
          remindAt,
          topic: "주말 약속",
          createdAt: ago(60 * 30),
        },
});

const friend = (
  id: string,
  isFriend: boolean,
  lastContactAt: string | null
): FriendSummary => ({
  person: { id, displayName: id, isFriend, frozen: false },
  accounts: [],
  lastContactAt,
  attention: false,
});

const setup = ({
  items = [] as ConversationSummary[],
  people = [] as FriendSummary[],
  failFriends = false,
} = {}) => {
  let current = items;
  let currentPeople = people;
  const changeListeners = new Set<() => void>();
  const storage = createMemoryStorage();
  const service = createNotificationService({
    conversation: {
      list: async () => current,
      onChange: listener => {
        changeListeners.add(listener);
        return () => changeListeners.delete(listener);
      },
    },
    friends: {
      list: async () => {
        if (failFriends) throw new Error("fail");
        return currentPeople;
      },
    },
    storage,
    now: () => NOW,
  });
  return {
    service,
    storage,
    setItems: (next: ConversationSummary[]) => {
      current = next;
    },
    setPeople: (next: FriendSummary[]) => {
      currentPeople = next;
    },
    emitChange: () => changeListeners.forEach(l => l()),
  };
};

describe("알림 목록 만들기 (NotificationService)", () => {
  test("새 연락: 답장이 필요한데 아직 답장·미루지 않은 연락만, 요약이 있으면 요약을 본문으로", async () => {
    const { service } = setup({
      items: [
        summary("c-ask", { summaryText: "박지빈 님이 주말에 만날 수 있는지 물었어요." }),
        summary("c-nosummary", { minutesAgo: 30 }),
        summary("c-group", { minutesAgo: 40, kind: "group" }),
        summary("c-replied", { replied: true }),
        summary("c-noreply", { needsReply: false }),
        summary("c-deferred", { remindAt: null }),
      ],
    });
    const list = await service.list();
    expect(list.map(n => [n.kind, n.title, n.body])).toEqual([
      ["newContact", "새 연락이 도착했어요", "박지빈 님이 주말에 만날 수 있는지 물었어요."],
      ["newContact", "새 연락이 도착했어요", "박지빈 님에게서 새 연락이 왔어요."],
      ["newContact", "새 연락이 도착했어요", "대학교 친구들에 새 연락이 왔어요."],
    ]);
    expect(list[0].target).toEqual({
      screen: "conversation",
      conversationId: "c-ask",
      kind: "direct",
    });
    expect(list[2].target).toMatchObject({ kind: "group" });
    expect(list.every(n => !n.read)).toBe(true);
  });

  test("미뤄둔 답장: 다시 볼 때가 지난 것만, 그 때의 하루 중 때로 본문을 만듦", async () => {
    const evening = new Date(2026, 10, 27, 20, 0).toISOString(); // 어제 저녁 8시
    const morning = new Date(2026, 10, 28, 10, 0).toISOString(); // 오늘 오전 10시
    const later = new Date(2026, 10, 30, 10, 0).toISOString(); // 아직 안 옴
    const { service } = setup({
      items: [
        summary("c-evening", { remindAt: evening }),
        summary("c-morning", { remindAt: morning }),
        summary("c-later", { remindAt: later }),
        summary("c-nodate", { remindAt: null }),
      ],
    });
    const list = await service.list();
    expect(list.map(n => [n.kind, n.title, n.body, n.at])).toEqual([
      ["deferred", "미뤄둔 답장이 있어요", "오늘 아침에 다시 보기로 한 연락이에요.", morning],
      ["deferred", "미뤄둔 답장이 있어요", "오늘 저녁에 다시 보기로 한 연락이에요.", evening],
    ]);
  });

  test("최근 7일 안의 것만 보여 줌", async () => {
    const { service } = setup({
      items: [
        summary("c-recent", { minutesAgo: 60 * 24 * 6 }),
        summary("c-old", { minutesAgo: 60 * 24 * 8 }),
      ],
    });
    expect((await service.list()).map(n => n.target)).toEqual([
      { screen: "conversation", conversationId: "c-recent", kind: "direct" },
    ]);
  });

  test("새 친구: 아직 친구가 아닌 발신자(NEW)를 모아 하나, 새 발신자가 늘면 다시 안 읽음", async () => {
    const { service, setPeople } = setup({
      people: [
        friend("p-new1", false, ago(10)),
        friend("p-new2", false, ago(60)),
        friend("p-friend", true, ago(5)),
        friend("p-old", false, ago(60 * 24 * 10)),
      ],
    });
    const [first] = await service.list();
    expect(first).toMatchObject({
      kind: "newFriend",
      title: "새 친구를 확인해 주세요",
      body: "새로운 발신자 2명을 발견했어요.",
      at: ago(10),
      target: { screen: "friends" },
    });

    await service.markRead(first.id);
    expect((await service.list())[0].read).toBe(true);
    expect(await service.hasUnread()).toBe(false);

    setPeople([
      friend("p-new1", false, ago(10)),
      friend("p-new2", false, ago(60)),
      friend("p-new3", false, ago(3)),
    ]);
    const [next] = await service.list();
    expect(next.body).toBe("새로운 발신자 3명을 발견했어요.");
    expect(next.read).toBe(false);
  });

  test("친구 정보를 못 읽어도 연락 알림은 보여 줌", async () => {
    const { service } = setup({ items: [summary("c-ask")], failFriends: true });
    expect((await service.list()).map(n => n.kind)).toEqual(["newContact"]);
  });

  test("읽음: 누른 알림만, 저장소 한 칸에 남고 새 메시지가 오면 새 알림", async () => {
    const { service, storage, setItems } = setup({
      items: [summary("c-a"), summary("c-b", { minutesAgo: 20 })],
    });
    const changed = jest.fn();
    const unsubscribe = service.onChange(changed);

    const [a] = await service.list();
    await service.markRead(a.id);
    expect(changed).toHaveBeenCalledTimes(1);
    expect((await service.list()).map(n => n.read)).toEqual([true, false]);
    expect(JSON.parse((await storage.getItem(NOTIFICATION_READ_KEY))!)).toEqual([a.id]);
    expect(await service.hasUnread()).toBe(true);

    // 같은 알림을 다시 눌러도 기록이 늘지 않음
    await service.markRead(a.id);
    expect(changed).toHaveBeenCalledTimes(1);

    // 같은 대화에 새 메시지 → 새 알림(안 읽음)
    const updated = summary("c-a", { minutesAgo: 1 });
    updated.lastMessage = { ...updated.lastMessage, id: "c-a-m2" };
    setItems([updated, summary("c-b", { minutesAgo: 20 })]);
    expect((await service.list()).map(n => n.read)).toEqual([false, false]);

    unsubscribe();
    await service.markRead("other");
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test("새 연락이 쌓이면(연락 onChange) 알림 쪽에도 알려 줌", async () => {
    const { service, emitChange } = setup();
    const changed = jest.fn();
    const unsubscribe = service.onChange(changed);
    emitChange();
    expect(changed).toHaveBeenCalledTimes(1);
    unsubscribe();
    emitChange();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test("읽음 기록이 깨져 있으면 모두 안 읽음으로", async () => {
    const { service, storage } = setup({ items: [summary("c-a")] });
    await storage.setItem(NOTIFICATION_READ_KEY, "{broken");
    expect((await service.list())[0].read).toBe(false);
  });
});

// 화면: 로그인 + 온보딩 완료 상태에서 시작 (mock 연락 데이터)
const USER_ID = "mock-user-demo";

const seedSignedIn = async () => {
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
};

const bell = (root: Instance) =>
  root
    .findAll(
      n =>
        n.props.accessibilityRole === "button" &&
        n.props.accessibilityLabel === "알림" &&
        typeof n.props.onPress === "function"
    )
    .at(-1);

const selectedTab = (root: Instance) =>
  root
    .findAll(
      n =>
        n.props.accessibilityRole === "tab" &&
        typeof n.type === "string" &&
        n.props.accessibilityState?.selected
    )
    .map(n => n.props.accessibilityLabel);

const MINJI = "민지가 이번 주말에 만날 수 있는지 물었어요.";

describe("C09 알림 센터 화면", () => {
  beforeEach(async () => {
    await seedSignedIn();
    // 앞 테스트의 읽음 기록이 남지 않게
    await services.userStorage.removeItem(NOTIFICATION_READ_KEY);
  });

  test("앱바 🔔: 안 읽은 알림이 있으면 점, 누르면 알림 센터(탭 안)", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await waitUntil(
      () => bell(root)?.props.accessibilityValue?.text === "안 읽은 알림 있음",
      "🔔 점"
    );

    await pressByRole(root, "button", "알림");
    // 홈 카드에도 친구 이름이 나와서(#172) 알림 센터 글자로 기다림
    await waitForText(root, "새 연락이 도착했어요");
    expect(findText(root, MINJI).length).toBeGreaterThan(0);
    expect(selectedTab(root)).toEqual(["홈"]);
    // 알림 센터 안에서는 🔔를 숨김
    expect(findText(root, "알림").length).toBeGreaterThan(0);

    await pressBack();
    await waitForNoText(root, "새 연락이 도착했어요");
  });

  test("카드를 누르면 그 알림만 읽음이 되고 연락 상세로, 돌아오면 흰 카드", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await pressByRole(root, "button", "알림");
    await waitForText(root, "새 연락이 도착했어요");

    // 알림 센터 카드만 (#172부터 홈 카드에도 같은 요약이 나옴)
    const card = () =>
      root
        .findAll(
          n =>
            n.props.accessibilityRole === "button" &&
            typeof n.props.onPress === "function" &&
            findText(n, MINJI).length > 0 &&
            findText(n, "새 연락이 도착했어요").length > 0
        )
        .at(-1)!;
    expect(card().props.accessibilityValue).toEqual({ text: "안 읽음" });
    const unreadBefore = root.findAll(
      n => n.props.accessibilityValue?.text === "안 읽음" && typeof n.type === "string"
    ).length;

    await ReactTestRenderer.act(async () => card().props.onPress());
    // 연락 상세(#77 D03, 앱바 제목은 "연락")
    await waitForText(root, "최근 연락");

    await pressBack();
    await waitForText(root, "새 연락이 도착했어요");
    await waitUntil(
      () => card().props.accessibilityValue === undefined,
      "읽음 카드"
    );
    const unreadAfter = root.findAll(
      n => n.props.accessibilityValue?.text === "안 읽음" && typeof n.type === "string"
    ).length;
    expect(unreadAfter).toBe(unreadBefore - 1);
  });

  test("새 친구 카드를 누르면 친구 탭의 NEW 탭으로 (#79)", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await pressByRole(root, "button", "알림");
    await waitUntil(
      () => root.findAll(n => typeof n.props.children === "string" && n.props.children.startsWith("새로운 발신자")).length > 0,
      "새 친구 알림"
    );
    const text = root.find(
      n => typeof n.type === "string" && typeof n.props.children === "string" && n.props.children.startsWith("새로운 발신자")
    ).props.children as string;
    await press(root, text);
    await waitUntil(() => selectedTab(root).includes("NEW"), "NEW 탭");
    expect(selectedTab(root)).toEqual(expect.arrayContaining(["친구", "NEW"]));
  });

  test("모두 읽으면 🔔 점이 사라짐", async () => {
    const all = await services.notifications.list();
    await ReactTestRenderer.act(async () => {
      for (const item of all) await services.notifications.markRead(item.id);
    });
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await waitUntil(() => !!bell(root), "🔔");
    // 확인이 끝날 시간을 줌
    await ReactTestRenderer.act(() => new Promise(r => setTimeout(r, 300)));
    expect(bell(root)!.props.accessibilityValue).toBeUndefined();
  });
});
