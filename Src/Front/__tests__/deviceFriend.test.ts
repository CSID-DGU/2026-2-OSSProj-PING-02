import type { StoredNotification } from "../src/native/NotificationStore";
import {
  createDeviceConversationService,
  toConversationKey,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  accountIdOf,
  createDeviceFriendService,
  normalizePhone,
} from "../src/services/friend/deviceFriendService";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  type AiReplyRequest,
  type AiReplyService,
  type FriendService,
} from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import type { Contact } from "../src/services/contacts/ContactsService";
import type { KeyValueStorage } from "../src/services/storage/KeyValueStorage";

// 실제 친구 서비스: 기기 알림(1:1 대화를 보낸 사람) + 온보딩 09에서 고른 연락처 → 친구, 기기 저장소에 저장
// 실기기와 같은 구성(가짜 알림 원본 → 기기 대화 서비스 → 친구 서비스)으로 확인

const KAKAO = "com.kakao.talk";
const SMS = "com.samsung.android.messaging";
const INSTA = "com.instagram.android";
const MIN = 60_000;
let nextId = 1;

const row = (over: Partial<StoredNotification>): StoredNotification => ({
  id: nextId++,
  packageName: KAKAO,
  appName: "카카오톡",
  conversationId: "room-1",
  conversationTitle: "민지",
  messageId: null,
  isMention: false,
  contentType: "text",
  isPlaceholder: false,
  senderId: null,
  sender: "민지",
  text: "안녕",
  isGroupConversation: false,
  messageTime: Date.now() - 10 * MIN,
  savedAt: Date.now() - 10 * MIN,
  ...over,
});

const setup = (
  rows: StoredNotification[],
  storage: KeyValueStorage = createMemoryStorage(),
  getContacts?: () => Promise<Contact[]>
) => {
  const source: DeviceMessageSource = {
    getNotifications: async () => [...rows].reverse(),
    getConversationMessages: async (pkg, id) =>
      rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
  };
  // index.ts와 같은 순서: 대화 서비스가 친구 서비스로 personId를 찾음
  let friends: FriendService;
  const conversation = createDeviceConversationService({
    source,
    storage,
    ai: createMockAiReplyService(),
    aiReplies: createKeyValueAiReplyStore(storage),
    friendLinks: () => friends.getLinks(),
  });
  friends = createDeviceFriendService({ storage, conversation, getContacts });
  return { friends, conversation, rows, storage };
};

const names = async (friends: FriendService) =>
  (await friends.list()).map(f => `${f.person.displayName}${f.person.isFriend ? "" : "(NEW)"}`);

beforeEach(() => {
  nextId = 1;
});

describe("실제 친구 서비스", () => {
  test("예시 친구 없이 시작하고, 1:1 대화를 보낸 사람만 NEW로 (단톡·기관 발신자는 빼고) 최근 연락순", async () => {
    const { friends } = setup([]);
    expect(await friends.list()).toEqual([]);

    const { friends: withMessages } = setup([
      row({ conversationId: "room-1", sender: "민지", messageTime: Date.now() - 5 * MIN }),
      row({
        packageName: INSTA,
        appName: "Instagram",
        conversationId: "dm-1",
        conversationTitle: "선빈",
        sender: "선빈",
        senderId: "ig:seonbinihong05",
        messageTime: Date.now() - 1 * MIN,
      }),
      row({ conversationId: "group-1", conversationTitle: "OSS_02_PING", sender: "예린", isGroupConversation: true }),
      row({ conversationId: "bank", conversationTitle: "국민은행", sender: "국민은행", text: "입금 안내" }),
    ]);
    expect(await names(withMessages)).toEqual(["선빈(NEW)", "민지(NEW)"]);
    const [seonbin] = await withMessages.list();
    expect(seonbin.accounts[0]).toMatchObject({
      id: "INSTAGRAM:ig:seonbinihong05",
      app: "INSTAGRAM",
      senderName: "선빈",
      handle: "seonbinihong05",
    });
  });

  test("고른 연락처는 친구 + 문자 계정이 되고, 그 번호의 문자 알림은 같은 친구로 이어진다 (+82도 같은 번호)", async () => {
    const { friends } = setup([
      row({
        packageName: SMS,
        appName: "메시지",
        conversationId: "sms-1",
        conversationTitle: "김민지",
        sender: "김민지",
        senderId: "tel:+821012345678",
        text: "주말에 볼래?",
      }),
    ]);
    await friends.importContacts([
      { id: "c1", name: "김민지", phone: "010-1234-5678" },
      { id: "c2", name: "이준호", phone: "010-9999-0000" },
    ]);
    const list = await friends.list();
    expect(list.map(f => f.person.displayName).sort()).toEqual(["김민지", "이준호"]);
    const minji = list.find(f => f.person.displayName === "김민지")!;
    expect(minji.person.isFriend).toBe(true);
    expect(minji.accounts.map(a => a.id)).toEqual(["SMS:tel:01012345678"]);
    // 문자 알림이 와 있어서 마지막 연락·답장 필요(빨간 점)가 보임
    expect(minji.lastContactAt).not.toBeNull();
    expect(minji.attention).toBe(true);
    expect(minji.lastTopic).toBe("주말에 볼래?");
  });

  test("문자로 먼저 NEW가 된 번호를 연락처로 가져오면 그 NEW가 친구가 된다 (중복으로 만들지 않음)", async () => {
    // 번호만 있는 발신자는 기관·번호 발신자로 보고 친구로 만들지 않아서, 휴대폰 연락처 이름으로 온 문자
    const { friends } = setup([
      row({
        packageName: SMS,
        conversationId: "sms-1",
        conversationTitle: "민지폰",
        sender: "민지폰",
        senderId: "tel:01012345678",
      }),
    ]);
    expect(await names(friends)).toEqual(["민지폰(NEW)"]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    expect(await names(friends)).toEqual(["김민지"]);
  });

  test("한 번 가져온 연락처는 지워도 다시 가져오지 않고, 지운 NEW는 새 메시지가 와야 다시 생긴다", async () => {
    const { friends, rows } = setup([row({ conversationId: "room-1", sender: "민지" })]);
    await friends.importContacts([{ id: "c2", name: "이준호", phone: "010-9999-0000" }]);
    const junho = (await friends.list()).find(f => f.person.displayName === "이준호")!;
    const minji = (await friends.list()).find(f => f.person.displayName === "민지")!;
    await friends.remove(junho.person.id);
    await friends.remove(minji.person.id);
    await friends.importContacts([{ id: "c2", name: "이준호", phone: "010-9999-0000" }]);
    expect(await names(friends)).toEqual([]);

    rows.push(row({ conversationId: "room-1", sender: "민지", text: "다시 연락", messageTime: Date.now() + 1000 }));
    expect(await names(friends)).toEqual(["민지(NEW)"]);
  });

  test("기기 저장소에 남아서 앱을 다시 켜도 친구로 추가·관계·합치기가 그대로", async () => {
    const storage = createMemoryStorage();
    const messages = [
      row({ conversationId: "room-1", sender: "민지" }),
      row({
        packageName: INSTA,
        conversationId: "dm-1",
        conversationTitle: "minji_daily",
        sender: "minji_daily",
        senderId: "ig:minji_daily",
      }),
    ];
    const first = setup(messages, storage).friends;
    const list = await first.list();
    const kakao = list.find(f => f.person.displayName === "민지")!;
    const insta = list.find(f => f.person.displayName === "minji_daily")!;
    await first.addFriend(kakao.person.id);
    await first.updateInfo(kakao.person.id, { relation: "friend", memo: "대학교 친구" });
    await first.connectTo(insta.person.id, kakao.person.id);

    // 같은 저장소로 서비스를 새로 만듦 = 앱을 다시 켬
    const again = setup(messages, storage).friends;
    const [minji] = await again.list();
    expect(minji.person).toMatchObject({ displayName: "민지", isFriend: true, relation: "friend", memo: "대학교 친구" });
    expect(minji.accounts.map(a => a.app).sort()).toEqual(["INSTAGRAM", "KAKAOTALK"]);
    // 합쳐서 없어진 친구 id는 합쳐진 친구로 기록됨 (#140, 예전 id로 저장된 일정 인원을 따라감)
    expect((await again.getLinks()).mergedInto).toEqual({ [insta.person.id]: kakao.person.id });
  });

  test("연락 상세의 personId가 그 보낸 사람의 친구 (단톡은 없음)", async () => {
    const { friends, conversation } = setup([
      row({ conversationId: "room-1", sender: "민지" }),
      row({ conversationId: "group-1", conversationTitle: "동아리", sender: "민지", isGroupConversation: true }),
    ]);
    const [minji] = await friends.list();
    const direct = await conversation.get(toConversationKey(KAKAO, "room-1"));
    expect(direct.conversation.personId).toBe(minji.person.id);
    const group = await conversation.get(toConversationKey(KAKAO, "group-1"));
    expect(group.conversation.personId).toBeNull();
  });

  test("상세: 최근 대화·원문 개수·다음 자동 삭제 날짜", async () => {
    const { friends } = setup([
      row({ conversationId: "room-1", sender: "민지", text: "첫 메시지", messageTime: Date.now() - 2 * 24 * 60 * MIN }),
      row({ conversationId: "room-1", sender: "민지", text: "두 번째", messageTime: Date.now() - 5 * MIN }),
    ]);
    const [minji] = await friends.list();
    const detail = await friends.get(minji.person.id);
    expect(detail.lastConversation).toMatchObject({
      conversationId: toConversationKey(KAKAO, "room-1"),
      topic: "두 번째",
    });
    expect(detail.rawStats.recentCount).toBe(2);
    expect(detail.rawStats.nextDeleteAt).not.toBeNull();
    expect(detail.rawStats.lastDeletedAt).toBeNull();
  });

  test("저장된 원문 (#151): 계정마다 보관 기간 안 원문을 보낸 시각 순으로, 개수 합 = rawStats.recentCount", async () => {
    const { friends } = setup([
      row({ conversationId: "room-1", sender: "민지", text: "오래된 메시지", messageTime: Date.now() - 40 * 24 * 60 * MIN }),
      row({ conversationId: "room-1", sender: "민지", text: "첫 메시지", messageTime: Date.now() - 2 * 24 * 60 * MIN }),
      row({ conversationId: "room-1", sender: "민지", text: "두 번째", messageTime: Date.now() - 5 * MIN }),
      row({
        packageName: INSTA,
        conversationId: "dm-1",
        conversationTitle: "minji_daily",
        sender: "minji_daily",
        senderId: "ig:minji_daily",
        text: "인스타 메시지",
        messageTime: Date.now() - 10 * MIN,
      }),
      // 단톡에서 보낸 메시지는 원문 관리 범위가 아님
      row({ conversationId: "group-1", conversationTitle: "동아리", sender: "민지", isGroupConversation: true, text: "단톡" }),
    ]);
    const list = await friends.list();
    const kakao = list.find(f => f.person.displayName === "민지")!;
    const insta = list.find(f => f.person.displayName === "minji_daily")!;
    await friends.addFriend(kakao.person.id);
    await friends.connectTo(insta.person.id, kakao.person.id);

    const groups = await friends.getRawMessages(kakao.person.id);
    const { rawStats } = await friends.get(kakao.person.id);
    expect(groups.map(g => g.account.app).sort()).toEqual(["INSTAGRAM", "KAKAOTALK"]);
    expect(groups.find(g => g.account.app === "KAKAOTALK")!.messages.map(m => m.text)).toEqual([
      "첫 메시지",
      "두 번째",
    ]);
    expect(groups.find(g => g.account.app === "INSTAGRAM")!.messages.map(m => m.text)).toEqual([
      "인스타 메시지",
    ]);
    expect(groups.reduce((n, g) => n + g.messages.length, 0)).toBe(rawStats.recentCount);
    expect(rawStats.recentCount).toBe(3);
  });
});

describe("AI 마스킹: 친구 이름·별명·대화방 이름·보낸 사람·전화번호", () => {
  // index.ts와 같은 구성 + 서버로 가는 요청을 가로챔
  const setupWithAi = (rows: StoredNotification[]) => {
    const storage = createMemoryStorage();
    const sent: AiReplyRequest[] = [];
    const base = createMockAiReplyService();
    const ai: AiReplyService = {
      reply: async req => {
        sent.push(req);
        return base.reply(req);
      },
    };
    const source: DeviceMessageSource = {
      getNotifications: async () => [...rows].reverse(),
      getConversationMessages: async (pkg, id) =>
        rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
    };
    let friends: FriendService;
    const conversation = createDeviceConversationService({
      source,
      storage,
      ai,
      aiReplies: createKeyValueAiReplyStore(storage),
      // 사용자 본인(김선빈) + 친구 이름
      getMaskNames: async () => ["김선빈", "선빈", ...(await friends.getMaskNames())],
      friendLinks: () => friends.getLinks(),
    });
    friends = createDeviceFriendService({ storage, conversation });
    return { friends, conversation, sent };
  };

  test("친구 이름이 들어간 메시지 → 서버로 보내는 본문에 이름·아이디·번호가 없고, 답장에서는 되돌아온다", async () => {
    const { friends, conversation, sent } = setupWithAi([
      // 인스타 NEW (아이디 seonbinihong05, 표시 이름 하늘이)
      row({
        packageName: INSTA,
        conversationId: "dm-1",
        conversationTitle: "하늘이",
        sender: "하늘이",
        senderId: "ig:seonbinihong05",
        text: "안녕",
      }),
      // 단톡방: 보낸 사람 예린, 내용에 친구(연락처 김민지 → "민지"), 인스타 아이디, 방 이름, 전화번호, 내 이름
      row({
        conversationId: "group-1",
        conversationTitle: "도현이네 모임",
        sender: "예린",
        isGroupConversation: true,
        isMention: true,
        text: "선빈아 민지가 그러는데 seonbinihong05 계정이 하늘이 거래. 도현이네 모임 연락은 010-1234-5678로 줘",
      }),
    ]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1111-2222" }]);
    await friends.list();

    const key = toConversationKey(KAKAO, "group-1");
    const candidates = await conversation
      .getReplyCandidates(key, { tone: "short" })
      .catch(() => []);
    expect(sent).toHaveLength(1);
    const body = JSON.stringify(sent[0]);
    for (const secret of [
      "민지",
      "김민지",
      "예린",
      "하늘이",
      "seonbinihong05",
      "도현이네 모임",
      "선빈",
      "010-1234-5678",
      "01012345678",
    ]) {
      expect(body).not.toContain(secret);
    }
    expect(sent[0].text).toMatch(/\[이름\d+\]/);
    expect(sent[0].text).toContain("[전화번호1]");
    // 기기에 저장된 결과(요약·답장)는 원래 이름으로 되돌아옴 (자리표시가 남지 않음)
    const { analysis } = await conversation.get(key);
    expect(analysis.summary).toBeTruthy();
    const saved = JSON.stringify([candidates, analysis.summary]);
    expect(saved).not.toMatch(/\[이름\d+\]/);
  });

  test("친구 이름 목록: 성 뺀 이름·계정 이름·인스타 아이디 포함", async () => {
    const { friends } = setupWithAi([
      row({
        packageName: INSTA,
        conversationId: "dm-1",
        conversationTitle: "하늘이",
        sender: "하늘이",
        senderId: "ig:seonbinihong05",
      }),
    ]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1111-2222" }]);
    await friends.list();
    expect((await friends.getMaskNames()).sort()).toEqual(
      ["김민지", "민지", "하늘이", "늘이", "seonbinihong05"].sort()
    );
  });
});

describe("친구 분석 끄기 (C8)", () => {
  const setupOff = (rows: StoredNotification[]) => {
    const storage = createMemoryStorage();
    const sent: AiReplyRequest[] = [];
    const base = createMockAiReplyService();
    const ai: AiReplyService = {
      reply: async req => {
        sent.push(req);
        return base.reply(req);
      },
    };
    const source: DeviceMessageSource = {
      getNotifications: async () => [...rows].reverse(),
      getConversationMessages: async (pkg, id) =>
        rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
    };
    let friends: FriendService;
    const conversation = createDeviceConversationService({
      source,
      storage,
      ai,
      aiReplies: createKeyValueAiReplyStore(storage),
      getMaskNames: async () => friends.getMaskNames(),
      friendLinks: () => friends.getLinks(),
    });
    friends = createDeviceFriendService({ storage, conversation });
    return { friends, conversation, sent };
  };

  // #79 #86 리뷰(팀 결정): 계정 분석을 끄면 그 1:1은 연락 목록에서 빠짐 (D02 분석 대화방 관리에서는 보임)
  test("끈 친구의 1:1 대화: 목록에서 빠지고(D02에서는 보임) 답장 필요·빨간 점이 없고, AI를 부르지 않는다", async () => {
    const { friends, conversation, sent } = setupOff([
      row({ conversationId: "room-1", sender: "민지", text: "이번 주말에 만날 수 있어?" }),
    ]);
    const [minji] = await friends.list();
    expect(minji.attention).toBe(true);
    const key = toConversationKey(KAKAO, "room-1");
    expect((await conversation.list())[0].analysis.needsReply).toBe(true);

    await friends.setAnalysis(minji.person.id, minji.accounts.map(a => a.id), false);

    expect(await conversation.list()).toHaveLength(0);
    const [item] = await conversation.list({ includeAnalysisOff: true });
    expect(item.lastMessage.text).toBe("이번 주말에 만날 수 있어?");
    expect(item.analysis).toMatchObject({ needsReply: false, tags: [] });
    // D02: 그 줄은 체크 해제·누를 수 없음 표시
    expect(item.accountAnalysisOff).toBe(true);
    expect((await friends.list())[0].attention).toBe(false);
    // 상세를 열어도 AI 요청(pending)이 없고, 답장 후보·긴 메시지 요약도 보내지 않음
    expect((await conversation.get(key)).analysis.status).toBe("done");
    await expect(conversation.getReplyCandidates(key, { tone: "short" })).rejects.toMatchObject({
      code: "ANALYSIS_OFF",
    });
    await expect(conversation.summarizePasted(key, "긴 메시지")).rejects.toMatchObject({
      code: "ANALYSIS_OFF",
    });
    expect(sent).toHaveLength(0);

    // 다시 켜면 원래대로
    await friends.setAnalysis(minji.person.id, minji.accounts.map(a => a.id), true);
    expect((await conversation.list())[0].analysis.needsReply).toBe(true);
  });

  test("단톡방: 끈 친구가 보낸 메시지만 AI로 보내는 본문에서 빠진다", async () => {
    const { friends, conversation, sent } = setupOff([
      // 1:1 대화로 민지·준호를 친구 계정으로 만듦
      row({ conversationId: "room-1", sender: "민지", text: "안녕" }),
      row({ conversationId: "room-2", conversationTitle: "준호", sender: "준호", text: "안녕" }),
      row({ conversationId: "group-1", conversationTitle: "동아리", sender: "민지", isGroupConversation: true, isMention: true, text: "비밀 이야기야" }),
      row({ conversationId: "group-1", conversationTitle: "동아리", sender: "준호", isGroupConversation: true, isMention: true, text: "회의는 내일 3시" }),
    ]);
    const minji = (await friends.list()).find(f => f.person.displayName === "민지")!;
    await friends.setAnalysis(minji.person.id, minji.accounts.map(a => a.id), false);

    await conversation
      .getReplyCandidates(toConversationKey(KAKAO, "group-1"), { tone: "short" })
      .catch(() => []);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("회의는 내일 3시");
    expect(sent[0].text).not.toContain("비밀 이야기야");
  });

  test("자동 요약: 단톡에 끈 친구 메시지만 있으면 보내지 않고, 다른 사람 메시지가 있으면 그것만 보낸다", async () => {
    const rows = [
      row({ conversationId: "room-1", sender: "민지", text: "안녕", messageTime: Date.now() - 60_000 }),
      row({ conversationId: "group-1", conversationTitle: "동아리", sender: "민지", isGroupConversation: true, isMention: true, text: "비밀 이야기야", messageTime: Date.now() - 50_000 }),
    ];
    const { friends, conversation, sent } = setupOff(rows);
    const minji = (await friends.list()).find(f => f.person.displayName === "민지")!;
    await friends.setAnalysis(minji.person.id, minji.accounts.map(a => a.id), false);

    expect(await conversation.summarizePending()).toEqual({ sent: 0, failed: 0, remaining: 0 });
    expect(sent).toHaveLength(0);

    rows.push(row({ conversationId: "group-1", conversationTitle: "동아리", sender: "준호", isGroupConversation: true, isMention: true, text: "회의는 내일 3시", messageTime: Date.now() - 40_000 }));
    expect((await conversation.summarizePending()).sent).toBe(1);
    expect(sent[0].text).toContain("회의는 내일 3시");
    expect(sent[0].text).not.toContain("비밀 이야기야");
  });
});

describe("번호·계정 id", () => {
  test.each([
    ["010-1234-5678", "01012345678"],
    ["+82 10-1234-5678", "01012345678"],
    ["821012345678", "01012345678"],
    ["02-123-4567", "021234567"],
  ])("%s → %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  test("문자 tel id는 번호 모양을 맞추고, 그 밖은 앱 + id 그대로", () => {
    expect(accountIdOf("SMS", "tel:+821012345678")).toBe("SMS:tel:01012345678");
    expect(accountIdOf("KAKAOTALK", "name:민지")).toBe("KAKAOTALK:name:민지");
    expect(accountIdOf("INSTAGRAM", "ig:abc")).toBe("INSTAGRAM:ig:abc");
  });
});

// #139 연락처를 다시 불러올 때 빈 전화번호 채우기
describe("연락처 다시 불러오기 전화번호 (#139)", () => {
  const phoneOfName = async (friends: FriendService, name: string) =>
    (await friends.list()).filter(f => f.person.displayName === name).map(f => f.person.phone);

  test("번호 없이 가져온 연락처에 나중에 번호가 생기면 그 친구에 채우고 문자 계정도 이어 줌 (중복 없음)", async () => {
    const { friends } = setup([]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "" }]);
    expect(await phoneOfName(friends, "김민지")).toEqual([undefined]);

    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    const [minji] = (await friends.list()).filter(f => f.person.displayName === "김민지");
    expect(minji.person.phone).toBe("010-1234-5678");
    expect(minji.accounts.map(a => a.id)).toEqual(["SMS:tel:01012345678"]);
  });

  test("#139 전에 가져온 연락처(연락처 → 친구 기록 없음)도 그때 만든 친구를 찾아 채움", async () => {
    const storage = createMemoryStorage();
    await storage.setItem(
      "malssiat.friends",
      JSON.stringify({
        persons: [{ id: "p-1", displayName: "김민지", isFriend: true, frozen: false }],
        accounts: [],
        importedContactIds: ["c1"],
        analysisOff: [],
        sameNameDismissed: [],
        contacted: {},
        removedAccounts: {},
        nextId: 2,
      })
    );
    const { friends } = setup([], storage);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    expect(await phoneOfName(friends, "김민지")).toEqual(["010-1234-5678"]);
  });

  test("이미 있는 번호는 덮어쓰지 않음", async () => {
    const { friends } = setup([]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "" }]);
    const [{ person }] = await friends.list();
    await friends.updateInfo(person.id, { phone: "010-0000-0000" });
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    expect(await phoneOfName(friends, "김민지")).toEqual(["010-0000-0000"]);
  });

  test("메신저 알림으로 생긴 친구와 이름만 같은 새 연락처는 합치지 않음 (온보딩 10 규칙)", async () => {
    const { friends } = setup([row({ conversationId: "room-1", sender: "민지" })]);
    const [kakao] = await friends.list();
    await friends.addFriend(kakao.person.id);
    await friends.importContacts([{ id: "c9", name: "민지", phone: "010-1234-5678" }]);
    const minjis = (await friends.list()).filter(f => f.person.displayName === "민지");
    expect(minjis).toHaveLength(2);
    expect(minjis.find(f => f.person.id === kakao.person.id)?.person.phone).toBeUndefined();
  });

  test("기본 정보 저장: 전화번호·생일(해는 선택)을 고치고 지울 수 있음", async () => {
    const { friends } = setup([]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    const [{ person }] = await friends.list();
    await friends.updateInfo(person.id, { birthday: "05-18", birthYear: 2001 });
    expect((await friends.get(person.id)).person).toMatchObject({ birthday: "05-18", birthYear: 2001 });
    await friends.updateInfo(person.id, { phone: "", birthYear: null });
    const after = (await friends.get(person.id)).person;
    expect(after.birthYear).toBeUndefined();
    expect(after.birthday).toBe("05-18");
    // 연락처 번호를 지워도 문자 계정 번호가 있으면 그 번호가 보임 (#133)
    expect(after.phone).toBe("010-1234-5678");
  });
});

// #158 연락처에 저장된 사람은 문자 알림에 번호 대신 이름만 옴 → 계정 id "SMS:name:이름"
describe("이름으로 온 문자 계정의 전화번호 (#158)", () => {
  const smsRow = (sender: string) =>
    row({ packageName: SMS, appName: "메시지", conversationId: `sms-${sender}`, conversationTitle: sender, sender });

  test("기기 연락처에 그 이름이 한 명이면 그 번호를 보여 줌 (저장은 하지 않음)", async () => {
    const getContacts = jest.fn(async (): Promise<Contact[]> => [
      { id: "c1", name: "김민지", phone: "+82 10-1234-5678" },
    ]);
    const { friends, storage } = setup([smsRow("김민지")], createMemoryStorage(), getContacts);
    const [minji] = await friends.list();
    expect(minji.accounts.map(a => a.id)).toEqual(["SMS:name:김민지"]);
    expect(minji.person.phone).toBe("010-1234-5678");
    expect((await friends.get(minji.person.id)).person.phone).toBe("010-1234-5678");
    expect(await storage.getItem("malssiat.friends")).not.toContain("010");
    // 1분 안에는 연락처를 다시 읽지 않음
    expect(getContacts).toHaveBeenCalledTimes(1);
  });

  test("이름이 같은 연락처가 둘이거나, 연락처를 못 읽으면 번호 없음", async () => {
    const twins = setup([smsRow("김민지")], createMemoryStorage(), async () => [
      { id: "c1", name: "김민지", phone: "010-1111-1111" },
      { id: "c2", name: "김민지", phone: "010-2222-2222" },
    ]);
    expect((await twins.friends.list())[0].person.phone).toBeUndefined();

    const denied = setup([smsRow("김민지")], createMemoryStorage(), async () => {
      throw new Error("E_PERMISSION");
    });
    expect((await denied.friends.list())[0].person.phone).toBeUndefined();
  });

  test("예전에 저장된 이름 앞뒤의 방향 표시 문자(U+2068/U+2069)는 지우고 연락처 이름과 비교 (#158 후속)", async () => {
    // #42 전 문자 알림: 이름이 "\u2068김민지\u2069" 그대로 저장돼 계정 id도 "SMS:name:\u2068김민지\u2069"
    const getContacts = async (): Promise<Contact[]> => [
      { id: "c1", name: "김민지 ", phone: "010-1234-5678" },
      { id: "c2", name: "\u200E박준호\u200F", phone: "010-2222-3333" },
    ];
    const { friends } = setup(
      [smsRow("\u2068김민지\u2069"), smsRow("박준호\uFEFF")],
      createMemoryStorage(),
      getContacts
    );
    const list = await friends.list();
    const minji = list.find(f => f.accounts.some(a => a.id === "SMS:name:\u2068김민지\u2069"));
    expect(minji?.person.phone).toBe("010-1234-5678");
    // 연락처 쪽 이름에 붙어 있어도 같게
    const junho = list.find(f => f.accounts.some(a => a.id.includes("박준호")));
    expect(junho?.person.phone).toBe("010-2222-3333");
  });

  test("보이지 않는 문자만 다른 같은 이름 연락처가 둘이면 번호 없음", async () => {
    const { friends } = setup([smsRow("김민지")], createMemoryStorage(), async () => [
      { id: "c1", name: "김민지", phone: "010-1111-1111" },
      { id: "c2", name: "\u2068김민지\u2069", phone: "010-2222-2222" },
    ]);
    expect((await friends.list())[0].person.phone).toBeUndefined();
  });

  test("번호로 온 문자 계정·카카오톡 이름 계정만 있으면 연락처를 읽지 않음", async () => {
    const getContacts = jest.fn(async (): Promise<Contact[]> => []);
    const { friends } = setup(
      [
        row({ conversationId: "room-1", sender: "민지" }),
        row({ packageName: SMS, appName: "메시지", conversationId: "sms-1", conversationTitle: "준호", sender: "준호", senderId: "tel:01099998888" }),
      ],
      createMemoryStorage(),
      getContacts
    );
    const list = await friends.list();
    expect(list.find(f => f.person.displayName === "준호")?.person.phone).toBe("010-9999-8888");
    expect(getContacts).not.toHaveBeenCalled();
  });
});

// #169 상대 메시지 없이 내 메시지만 있는 대화 (실기기: 인스타 바로가기 이름이 내 아이디라 내 아이디 이름의 대화로 보였음)
describe("내 메시지만 있는 대화 (#169)", () => {
  const mine = (over: Partial<StoredNotification>) =>
    row({ fromMe: true, senderId: null, sender: "나", ...over });

  test("친구가 아니면 연락 목록과 친구 NEW에 없음 (예전에 저장된 알림도)", async () => {
    const { friends, conversation } = setup([
      mine({ packageName: INSTA, appName: "Instagram", conversationId: "ig-self", conversationTitle: "test_user", text: "보냈어" }),
      row({ conversationId: "room-1", sender: "민지", text: "안녕" }),
    ]);
    expect((await conversation.list()).map(i => i.conversation.title)).toEqual(["민지"]);
    expect(await names(friends)).toEqual(["민지(NEW)"]);
  });

  test("상대 메시지가 하나라도 있으면 그대로", async () => {
    const { conversation } = setup([
      row({ conversationId: "room-1", sender: "민지", text: "안녕", messageTime: Date.now() - 20 * MIN }),
      mine({ conversationId: "room-1", conversationTitle: "민지", text: "응", messageTime: Date.now() - 5 * MIN }),
    ]);
    expect((await conversation.list()).map(i => i.conversation.title)).toEqual(["민지"]);
  });

  test("등록된 친구의 대화는 내 메시지만 있어도 남김 (먼저 보내고 답을 기다리는 경우)", async () => {
    const { friends, conversation } = setup([
      mine({ conversationId: "room-9", conversationTitle: "김민지", text: "잘 지내?" }),
    ]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    expect((await conversation.list()).map(i => i.conversation.title)).toEqual(["김민지"]);
  });

  test("친구가 아닌 NEW와 이름이 같아도 내 메시지만 있으면 뺌", async () => {
    const rows = [row({ conversationId: "room-1", sender: "민지", text: "안녕", messageTime: Date.now() - 30 * MIN })];
    const { conversation } = setup(rows);
    await conversation.list();
    rows.push(mine({ conversationId: "room-2", conversationTitle: "민지", text: "다른 방", messageTime: Date.now() - 5 * MIN }));
    expect((await conversation.list()).map(i => i.conversation.id)).toEqual([
      expect.stringContaining("room-1"),
    ]);
  });
});
