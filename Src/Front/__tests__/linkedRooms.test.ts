import type { StoredNotification } from "../src/native/NotificationStore";
import {
  createDeviceConversationService,
  toConversationKey,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  mergeLinkedRooms,
  replyTargetOf,
  roomAppsOf,
  roomOfApp,
} from "../src/services/conversation/linkedRooms";
import { createKeyValueAiReplyStore, createMockAiReplyService } from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import type { FriendLinks } from "../src/services/friend/FriendService";
import type { ReminderService } from "../src/services/reminder/ReminderService";

// #115 같은 친구의 여러 1:1 대화방(메신저·계정)을 목록 한 줄로 묶고, D03에서 계정마다 나누기

const KAKAO = "com.kakao.talk";
const IG = "com.instagram.android";
const KAKAO_ROOM = toConversationKey(KAKAO, "k1");
const IG_ROOM = toConversationKey(IG, "i1");
const OTHER_ROOM = toConversationKey(KAKAO, "k2");
const GROUP_ROOM = toConversationKey(KAKAO, "g");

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
const igRow = (over: Partial<StoredNotification>) =>
  row({
    packageName: IG,
    appName: "Instagram",
    conversationId: "i1",
    conversationTitle: "friend.a",
    sender: "친구A",
    senderId: "ig:friend.a",
    ...over,
  });

const LINKS: FriendLinks = {
  persons: [{ id: "p-a", displayName: "친구A 이름", isFriend: true, frozen: false, relation: "friend" }],
  accounts: [
    { id: "name:친구A", personId: "p-a" },
    { id: "ig:friend.a", personId: "p-a" },
  ],
  analysisOff: [],
};

// 친구A: 카톡(1시) + 인스타(2시), 연결 안 된 친구B 카톡(3시), 단톡(4시, 친구A도 있음)
const ROWS = () => [
  row({ text: "이번 주 시간 돼?", messageTime: 1_000 }),
  igRow({ text: "사진 봤어?", messageTime: 2_000 }),
  row({ conversationId: "k2", conversationTitle: "친구B", sender: "친구B", text: "잘 지내?", messageTime: 3_000 }),
  row({ conversationId: "g", conversationTitle: "동아리", isGroupConversation: true, text: "회의 언제?", messageTime: 4_000 }),
];

const fakeSource = (rows: StoredNotification[]): DeviceMessageSource => ({
  getNotifications: async () => [...rows].reverse(),
  getConversationMessages: async (pkg, id) =>
    rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
});

const fakeReminders = () => {
  const scheduled = new Map<string, string>();
  const reminders: ReminderService = {
    schedule: async (key, at) => {
      scheduled.set(key, at);
    },
    cancel: async key => {
      scheduled.delete(key);
    },
  };
  return { reminders, scheduled };
};

const setup = (rows = ROWS(), links = LINKS) => {
  const storage = createMemoryStorage();
  const { reminders, scheduled } = fakeReminders();
  const service = createDeviceConversationService({
    source: fakeSource(rows),
    storage,
    ai: createMockAiReplyService(),
    aiReplies: createKeyValueAiReplyStore(storage),
    friendLinks: async () => links,
    reminders,
  });
  return { service, scheduled };
};

beforeEach(() => {
  nextId = 1;
});

describe("목록 한 줄로 묶기 (mergeLinkedRooms)", () => {
  test("서비스 list()는 대화방마다 한 줄 그대로, 화면 목록은 같은 친구의 1:1을 한 줄로", async () => {
    const { service } = setup();
    const rooms = await service.list();
    expect(rooms).toHaveLength(4);

    const merged = mergeLinkedRooms(rooms);
    expect(merged.map(i => i.conversation.title)).toEqual(["동아리", "친구B", "친구A 이름"]);
    const friend = merged[2];
    // 시간은 가장 최근 방, 로고는 최근 순
    expect(friend.conversation.lastMessageAt).toBe(new Date(2_000).toISOString());
    expect(roomAppsOf(friend)).toEqual(["INSTAGRAM", "KAKAOTALK"]);
    expect(friend.rooms?.map(r => r.conversation.id)).toEqual([IG_ROOM, KAKAO_ROOM]);
    // 단톡·연결 안 된 대화는 그대로 (rooms 없음)
    expect(merged[0].rooms).toBeUndefined();
    expect(merged[1].rooms).toBeUndefined();
  });

  test("요약·누를 방은 답장이 필요한 방 중 최근 방, 답장 필요·태그는 합침", async () => {
    const { service } = setup([
      row({ text: "다음 달 결혼해! 청첩장 보낼게", messageTime: 1_000 }),
      igRow({ text: "좋아", messageTime: 2_000 }),
    ]);
    // 카톡 방만 답장이 필요한 상황 (인스타는 이미 답장함)
    const rooms = await service.list();
    const kakao = rooms.find(r => r.conversation.id === KAKAO_ROOM)!;
    const ig = rooms.find(r => r.conversation.id === IG_ROOM)!;
    const [friend] = mergeLinkedRooms([
      { ...kakao, analysis: { ...kakao.analysis, needsReply: true, tags: ["occasion"] } },
      { ...ig, analysis: { ...ig.analysis, needsReply: false, tags: [] } },
    ]);
    expect(friend.conversation.id).toBe(KAKAO_ROOM);
    expect(friend.lastMessage.text).toBe("다음 달 결혼해! 청첩장 보낼게");
    expect(friend.analysis.needsReply).toBe(true);
    expect(friend.analysis.tags).toContain("occasion");
    // 시간은 그래도 가장 최근 방
    expect(friend.conversation.lastMessageAt).toBe(new Date(2_000).toISOString());
  });

  test("미뤄둔 답장은 다시 볼 때가 가장 이른 것, 답장함은 모든 방에 답장했을 때만", async () => {
    const { service } = setup();
    const rooms = await service.list();
    const [a, b] = rooms.filter(r => r.conversation.personId === "p-a");
    const [friend] = mergeLinkedRooms([
      { ...a, replied: true, deferred: { id: "d1", conversationId: a.conversation.id, remindAt: "2026-12-05T00:00:00.000Z", topic: "", createdAt: "" } },
      { ...b, replied: false, deferred: { id: "d2", conversationId: b.conversation.id, remindAt: "2026-12-03T00:00:00.000Z", topic: "", createdAt: "" } },
    ]);
    expect(friend.deferred?.id).toBe("d2");
    expect(friend.replied).toBe(false);
  });
});

describe("D03 계정마다 나누기", () => {
  test("같은 친구의 다른 1:1 대화방을 함께 불러온다 (최근 순)", async () => {
    const { service } = setup();
    const detail = await service.get(KAKAO_ROOM);
    expect(detail.conversation.id).toBe(KAKAO_ROOM);
    expect(detail.rooms?.map(r => r.conversation.id)).toEqual([IG_ROOM, KAKAO_ROOM]);
    expect(detail.rooms?.map(r => r.messages.map(m => m.text))).toEqual([["사진 봤어?"], ["이번 주 시간 돼?"]]);
  });

  test("단톡·연결 안 된 대화·분석을 끈 계정·분석을 끈 대화방은 묶지 않는다", async () => {
    const { service } = setup();
    expect((await service.get(GROUP_ROOM)).rooms).toBeUndefined();
    expect((await service.get(OTHER_ROOM)).rooms).toBeUndefined();

    const igOff = setup(ROWS(), { ...LINKS, analysisOff: ["ig:friend.a"] }).service;
    expect((await igOff.get(KAKAO_ROOM)).rooms).toBeUndefined();

    const roomOff = setup().service;
    await roomOff.setAnalysisOffIds([IG_ROOM]);
    expect((await roomOff.get(KAKAO_ROOM)).rooms).toBeUndefined();
  });

  test("답장할 방은 상대가 마지막으로 보낸 방, 메신저를 고르면 그 메신저의 방", async () => {
    const { service } = setup([
      row({ text: "이번 주 시간 돼?", messageTime: 1_000 }),
      igRow({ text: "사진 봤어?", messageTime: 2_000 }),
      // 인스타는 마지막이 내 메시지 → 상대가 마지막으로 보낸 건 인스타 2시 > 카톡 1시
      igRow({ sender: "나", senderId: null, fromMe: true, text: "응!", messageTime: 3_000 }),
    ]);
    const detail = await service.get(KAKAO_ROOM);
    const rooms = detail.rooms!;
    expect(replyTargetOf(rooms).conversation.id).toBe(IG_ROOM);
    expect(roomOfApp(rooms, "KAKAOTALK")?.conversation.id).toBe(KAKAO_ROOM);
    expect(roomOfApp(rooms, "SMS")).toBeUndefined();
  });
});

describe("답장함·확인함·미루기는 같은 친구의 모든 방에 (팀 확정)", () => {
  test("한 방에서 답장하면 같은 친구의 모든 방이 답장함, 다른 친구·단톡은 그대로", async () => {
    const { service } = setup();
    await service.markReplied(KAKAO_ROOM);
    const rooms = await service.list();
    const byId = (id: string) => rooms.find(r => r.conversation.id === id)!;
    expect(byId(KAKAO_ROOM).replied).toBe(true);
    expect(byId(IG_ROOM).replied).toBe(true);
    expect(byId(IG_ROOM).analysis.needsReply).toBe(false);
    expect(byId(OTHER_ROOM).replied).toBe(false);
    expect(byId(GROUP_ROOM).replied).toBe(false);
  });

  test("확인함도 같은 친구의 모든 방에", async () => {
    const { service } = setup();
    await service.markChecked(IG_ROOM);
    const rooms = await service.list();
    expect(rooms.find(r => r.conversation.id === KAKAO_ROOM)!.analysis.needsReply).toBe(false);
    expect(rooms.find(r => r.conversation.id === OTHER_ROOM)!.analysis.needsReply).toBe(true);
  });

  test("미루면 모든 방이 미룬 상태, 알림은 미룬 방 하나만 / 취소하면 모두 풀림", async () => {
    const { service, scheduled } = setup();
    const at = "2026-12-05T00:00:00.000Z";
    await service.deferReply(KAKAO_ROOM, at);
    let rooms = await service.list();
    expect(rooms.find(r => r.conversation.id === KAKAO_ROOM)!.deferred?.remindAt).toBe(at);
    expect(rooms.find(r => r.conversation.id === IG_ROOM)!.deferred?.remindAt).toBe(at);
    expect(rooms.find(r => r.conversation.id === OTHER_ROOM)!.deferred).toBeUndefined();
    expect([...scheduled.keys()]).toEqual([KAKAO_ROOM]);
    // 목록·알림 센터에서는 한 줄이라 미뤄둔 답장도 하나
    expect(mergeLinkedRooms(rooms).filter(i => i.deferred)).toHaveLength(1);

    await service.cancelDeferred(IG_ROOM);
    rooms = await service.list();
    expect(rooms.filter(r => r.deferred)).toHaveLength(0);
    expect(scheduled.size).toBe(0);
  });
});
