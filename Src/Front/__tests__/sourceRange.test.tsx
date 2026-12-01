import type { StoredNotification } from "../src/native/NotificationStore";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import {
  createDeviceConversationService,
  sourceRowsOf,
  toConversationKey,
} from "../src/services/conversation/deviceConversationService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  services,
  sourceMessagesOf,
  STORAGE_KEYS,
  type SavedAiReply,
} from "../src/services";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import type { FriendLinks } from "../src/services/friend/FriendService";
import {
  closeApp,
  findText,
  pressByRole,
  renderApp,
  waitForText,
  type Instance,
} from "../test-utils/app";

// #120 "원문 확인하기" 범위: 요약 카드가 본 메시지(이전 요약 뒤 ~ 이번 요약) + 그 요약 뒤 새로 온 메시지
jest.setTimeout(15000);

const KAKAO = "com.kakao.talk";
const IG = "com.instagram.android";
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
  messageTime: 1_000,
  savedAt: 1_000,
  ...over,
});

/** messageTime이 1000·2000·…인 메시지 n개 (본문 "m1"·"m2"…) */
const rowsAt = (n: number, over: Partial<StoredNotification> = {}) =>
  Array.from({ length: n }, (_, i) => row({ text: `m${i + 1}`, messageTime: (i + 1) * 1_000, ...over }));

// 저장소는 30일이 지난 결과를 지우므로 만든 시각은 지금 기준 (늦게 본 요약일수록 나중에 만든 것)
const NOW = Date.now();
const savedAt = (conversationId: string, lastMessageTime: number | undefined): SavedAiReply => ({
  id: `s-${conversationId}-${lastMessageTime}`,
  conversationId,
  createdAt: NOW - 60_000 + (lastMessageTime ?? 0),
  ...(lastMessageTime === undefined ? {} : { lastMessageTime }),
  relation: "FRIEND",
  needsDecision: false,
  summary: "요약",
  replies: [],
});

beforeEach(() => {
  nextId = 1;
});

describe("범위 정하기 (sourceRowsOf)", () => {
  const texts = (rows: StoredNotification[]) => rows.map(r => r.text);

  test("이전 요약 뒤 ~ 이번 요약 + 그 뒤 새 메시지", () => {
    const rows = rowsAt(6);
    // 이전 요약은 2초까지, 이번 요약은 4초까지 봄 → 3·4초 + 아직 요약 안 된 5·6초
    expect(texts(sourceRowsOf(rows, 4_000, 2_000))).toEqual(["m3", "m4", "m5", "m6"]);
  });

  test("처음 요약(이전 기준 없음)이면 이번 요약까지의 최근 20개 + 그 뒤 새 메시지", () => {
    const rows = rowsAt(25);
    // m3 ~ m22 (이번 요약이 본 최근 20개) + m23 ~ m25 (새 메시지)
    expect(texts(sourceRowsOf(rows, 22_000))).toEqual(
      Array.from({ length: 23 }, (_, i) => `m${i + 3}`)
    );
  });

  test("요약 기준이 없으면(요약 전·#108 전 결과) 최근 20개", () => {
    expect(texts(sourceRowsOf(rowsAt(25)))).toEqual(texts(rowsAt(25)).slice(-20));
  });

  test("이번 범위에 글 메시지가 없으면(안내 문구뿐) #108처럼 최근 20개로", () => {
    const rows = [
      ...rowsAt(3),
      row({ text: "사진을 보냈습니다.", isPlaceholder: true, messageTime: 4_000 }),
    ];
    expect(texts(sourceRowsOf(rows, 4_000, 3_000))).toEqual(["m1", "m2", "m3", "사진을 보냈습니다."]);
  });

  test("범위 안의 안내 문구·내 메시지도 원문에는 그대로", () => {
    const rows = [
      ...rowsAt(2),
      row({ text: "사진을 보냈습니다.", isPlaceholder: true, messageTime: 3_000 }),
      row({ sender: "나", fromMe: true, text: "응", messageTime: 4_000 }),
    ];
    expect(texts(sourceRowsOf(rows, 4_000, 1_000))).toEqual(["m2", "사진을 보냈습니다.", "응"]);
  });
});

describe("기기 서비스 get()의 sourceMessageIds", () => {
  const setup = async (rows: StoredNotification[], saved: SavedAiReply[], links?: FriendLinks) => {
    const storage = createMemoryStorage();
    const aiReplies = createKeyValueAiReplyStore(storage);
    for (const s of saved) await aiReplies.save(s);
    return createDeviceConversationService({
      source: {
        getNotifications: async () => [...rows].reverse(),
        getConversationMessages: async (pkg, id) =>
          rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
      },
      storage,
      ai: createMockAiReplyService(),
      aiReplies,
      ...(links && { friendLinks: async () => links }),
    });
  };
  const KEY = toConversationKey(KAKAO, "k1");

  test("저장된 요약 두 개로 범위를 잡음 (말투만 바꿔 다시 받은 같은 범위 결과는 건너뜀)", async () => {
    const service = await setup(rowsAt(6), [
      savedAt(KEY, 2_000),
      savedAt(KEY, 4_000),
      // 말투를 바꿔 같은 범위로 다시 받은 결과 (가장 최근)
      { ...savedAt(KEY, 4_000), id: "again", createdAt: NOW - 1_000 },
    ]);
    const detail = await service.get(KEY);
    expect(sourceMessagesOf(detail).map(m => m.text)).toEqual(["m3", "m4", "m5", "m6"]);
    // 메시지 전체는 그대로 (관련 일정·잘린 메시지 안내는 전체로)
    expect(detail.messages).toHaveLength(6);
  });

  test("붙여 넣은 글 요약·#108 전 결과(lastMessageTime 없음)는 기준으로 쓰지 않음", async () => {
    const service = await setup(rowsAt(25), [savedAt(KEY, undefined)]);
    const detail = await service.get(KEY);
    expect(sourceMessagesOf(detail).map(m => m.text)).toEqual(
      Array.from({ length: 20 }, (_, i) => `m${i + 6}`)
    );
  });

  test("#115 계정별 카드도 대화방마다 자기 요약 기준으로", async () => {
    const IG_KEY = toConversationKey(IG, "i1");
    const rows = [
      ...rowsAt(4),
      ...rowsAt(3, {
        packageName: IG,
        appName: "Instagram",
        conversationId: "i1",
        senderId: "ig:friend.a",
      }).map((r, i) => ({ ...r, text: `ig${i + 1}`, messageTime: 10_000 + i * 1_000 })),
    ];
    const links: FriendLinks = {
      persons: [{ id: "p-a", displayName: "친구A 이름", isFriend: true, frozen: false }],
      accounts: [
        { id: "name:친구A", personId: "p-a" },
        { id: "ig:friend.a", personId: "p-a" },
      ],
      analysisOff: [],
    };
    const service = await setup(
      rows,
      [savedAt(KEY, 2_000), savedAt(KEY, 3_000), savedAt(IG_KEY, 10_000)],
      links
    );
    const detail = await service.get(KEY);
    const byId = Object.fromEntries(
      (detail.rooms ?? []).map(r => [r.conversation.id, sourceMessagesOf(r).map(m => m.text)])
    );
    expect(byId[KEY]).toEqual(["m3", "m4"]);
    // 인스타는 처음 요약(10초까지 최근 20개) + 그 뒤 새 메시지
    expect(byId[IG_KEY]).toEqual(["ig1", "ig2", "ig3"]);
  });
});

describe("화면: 원문 확인하기는 범위 안의 메시지만", () => {
  const USER_ID = "mock-user-demo";
  const TEAM_TITLE = "2026 봄학기 오픈소스 프로젝트 PING 운영진 방";

  const openDetail = async (title: string, sourceIds: Record<string, string[]>) => {
    const login = await services.auth.login(MOCK_DEMO_ACCOUNT.loginId, MOCK_DEMO_ACCOUNT.password);
    services.tokens.set(login.tokens);
    await services.storage.setItem(
      `${STORAGE_KEYS.onboarding}.${USER_ID}`,
      JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
    );
    const base = createMockConversationService({ latency: 10 });
    // mock 대화에 서비스가 범위를 준 것처럼 (기기 서비스는 위 테스트에서 확인)
    services.conversation = {
      ...base,
      async get(id) {
        const detail = await base.get(id);
        return sourceIds[id] ? { ...detail, sourceMessageIds: sourceIds[id] } : detail;
      },
    };
    services.messenger = createMockMessengerService();
    services.friends = createMockFriendService({ latency: 10 });
    const root = await renderApp();
    await waitForText(root, "오늘의 도움 수준");
    await pressByRole(root, "tab", "연락");
    await waitForText(root, title);
    await pressByRole(root, "button", title);
    return root;
  };

  const bubbles = (root: Instance, area: string) =>
    root
      .findAll(n => n.props.accessibilityLabel === `${area} 원문`)
      .flatMap(n => n.findAll(c => typeof c.type === "string" && typeof c.props.children === "string"))
      .map(c => c.props.children as string);

  afterEach(async () => {
    await closeApp();
  });

  test("D05 전체 대화: 요약이 본 범위 + 새 메시지만, 나를 언급한 내용 원문도 같은 범위로", async () => {
    // 첫 메시지(회의 시간 공지)는 이전 요약에서 이미 본 것
    const root = await openDetail(TEAM_TITLE, { team: ["team-m2", "team-m3"] });
    await waitForText(root, "전체 대화");
    await pressByRole(root, "button", "전체 대화 원문 확인하기");
    expect(bubbles(root, "전체 대화")).toEqual(
      expect.arrayContaining(["네 좋아요!", "@말씨 다음 주 발표 자료 금요일까지 올려줄 수 있어?"])
    );
    expect(bubbles(root, "전체 대화")).not.toContain("이번 주 회의는 목요일 저녁 8시로 할게요");

    await pressByRole(root, "button", "나를 언급한 내용 원문 확인하기");
    expect(bubbles(root, "나를 언급한 내용")).toContain(
      "@말씨 다음 주 발표 자료 금요일까지 올려줄 수 있어?"
    );
  });

  test("범위 밖 언급은 원문에서만 빠지고, 카드 본문·답장 필요는 그대로", async () => {
    const root = await openDetail(TEAM_TITLE, { team: ["team-m2"] });
    await waitForText(root, "나를 언급한 내용");
    expect(findText(root, "직접 질문 건").length).toBe(1);
    // 원문에 보일 언급이 없으면 원문 버튼이 없음 (SummaryBlock: messages가 비면 버튼 없음)
    expect(
      root.findAll(n => n.props.accessibilityLabel === "나를 언급한 내용 원문 확인하기" && n.props.onPress)
    ).toHaveLength(0);
  });
});
