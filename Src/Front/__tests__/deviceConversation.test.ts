import type { StoredNotification } from "../src/native/NotificationStore";
import {
  createDeviceConversationService,
  isTruncatedInNotification,
  KAKAO_TRUNCATED_LENGTH,
  toConversationKey,
  UNKNOWN_GROUP_SENDER,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  type AiReplyRequest,
  type AiReplyService,
  type SavedAiReply,
} from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import * as requestAiReplyModule from "../src/services/ai/requestAiReply";
import type { FriendLinks } from "../src/services/friend/FriendService";
import type { Person } from "../src/services/conversation/types";

// 알림 수집 모듈이 로컬 DB에 저장한 메시지로 연락 화면 데이터를 만드는 서비스 테스트

const KAKAO = "com.kakao.talk";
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
  messageTime: 1_000,
  savedAt: 1_000,
  ...over,
});

const fakeSource = (rows: StoredNotification[]): DeviceMessageSource => ({
  getNotifications: async () => [...rows].reverse(),
  getConversationMessages: async (pkg, id) =>
    rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
});

const setup = (rows: StoredNotification[], ai: AiReplyService = createMockAiReplyService()) => {
  const storage = createMemoryStorage();
  const service = createDeviceConversationService({
    source: fakeSource(rows),
    storage,
    ai,
    aiReplies: createKeyValueAiReplyStore(storage),
  });
  return service;
};

const spyAi = () => {
  const calls: AiReplyRequest[] = [];
  const base = createMockAiReplyService();
  const ai: AiReplyService = {
    reply: async req => {
      calls.push(req);
      return base.reply(req);
    },
  };
  return { ai, calls };
};

beforeEach(() => {
  nextId = 1;
});

describe("목록", () => {
  test("대화방별로 묶고 최근 대화가 먼저 온다", async () => {
    const service = setup([
      row({ conversationId: "room-1", text: "어제 연락", messageTime: 1_000 }),
      row({ conversationId: "room-2", conversationTitle: "OSS_02_PING", sender: "선빈", isGroupConversation: true, text: "회의 언제?", messageTime: 3_000 }),
      row({ conversationId: "room-1", text: "오늘 연락", messageTime: 2_000 }),
    ]);

    const list = await service.list();

    expect(list.map(i => i.conversation.title)).toEqual(["OSS_02_PING", "민지"]);
    expect(list[0].conversation.kind).toBe("group");
    expect(list[1].lastMessage.text).toBe("오늘 연락");
    expect(list[1].conversation.app).toBe("KAKAOTALK");
  });

  test("수집 대상이 아닌 앱의 알림은 목록에 넣지 않는다", async () => {
    const service = setup([row({ packageName: "com.example.shop", conversationId: "x" })]);
    expect(await service.list()).toEqual([]);
  });

  test("목록은 기기 안 규칙으로만 분석하고 AI를 부르지 않는다", async () => {
    const { ai, calls } = spyAi();
    const service = setup(
      [
        row({ conversationId: "g", isGroupConversation: true, conversationTitle: "동아리", sender: "선빈", text: "저녁 같이 먹을래?", isMention: true }),
      ],
      ai
    );

    const [item] = await service.list();

    expect(item.analysis.status).toBe("done"); // 목록 화면이 analyze를 자동으로 부르지 않게
    expect(item.analysis.mentionsMe).toBe(true);
    expect(item.analysis.tags).toContain("question");
    expect(item.analysis.needsReply).toBe(true);
    expect(item.analysis.highlightedMessageIds).toEqual([item.lastMessage.id]);
    expect(calls).toHaveLength(0); // 목록을 보는 것만으로는 서버로 아무것도 보내지 않음
  });

  test("대화방을 열면 AI를 한 번 불러 요약을 만들고, 다시 열면 저장된 요약을 쓴다", async () => {
    const { ai, calls } = spyAi();
    const service = setup([row({ text: "토요일에 저녁 먹을래?" })], ai);
    const key = toConversationKey(KAKAO, "room-1");

    const opened = await service.get(key);
    expect(opened.analysis.status).toBe("pending"); // 상세 화면이 analyze를 부르게

    const analysis = await service.analyze(key);
    expect(analysis.status).toBe("done");
    expect(analysis.summary).toBeTruthy();
    expect(calls).toHaveLength(1);
    // 결정 여부는 AI가 판단 (앱은 보내지 않음). AI 판단이 "question" 태그 → 입장 선택 화면으로
    expect(calls[0]).not.toHaveProperty("needsDecision");
    expect(analysis.tags).toContain("question");

    const reopened = await service.get(key);
    expect(reopened.analysis.status).toBe("done");
    expect(reopened.analysis.summary).toBe(analysis.summary);
    // 답장 화면(입장 선택)도 저장된 결과를 써서 추가 호출이 없음
    await service.getReplyCandidates(key, { tone: "warm", stance: "accept" });
    expect(calls).toHaveLength(1);
  });

  test("AI가 실패하면 분석 실패로 표시하고 화면은 받은 메시지를 그대로 보여 줄 수 있다", async () => {
    const ai: AiReplyService = {
      reply: async () => {
        throw new Error("UPSTREAM_UNAVAILABLE");
      },
    };
    const service = setup([row({ text: "잘 지내?" })], ai);

    const analysis = await service.analyze(toConversationKey(KAKAO, "room-1"));

    expect(analysis.status).toBe("failed");
  });

  test("기관·번호 발신자 대화는 열어도 AI로 보내지 않는다", async () => {
    const { ai, calls } = spyAi();
    const service = setup([row({ sender: "1588-0000", conversationTitle: "1588-0000", text: "배송이 완료되었습니다" })], ai);
    const key = toConversationKey(KAKAO, "room-1");

    expect((await service.get(key)).analysis.status).toBe("done");
    await service.analyze(key);
    expect(calls).toHaveLength(0);
  });

  test("기관·번호 발신자는 정보성으로 보고 답장 필요로 띄우지 않는다", async () => {
    const service = setup([row({ sender: "1588-0000", conversationTitle: "1588-0000", text: "배송이 완료되었습니다" })]);
    const [item] = await service.list();
    expect(item.analysis.tags).toContain("info");
    expect(item.analysis.needsReply).toBe(false);
  });
});

describe("답장 상태", () => {
  test("답장한 뒤 새 메시지가 오면 다시 답장 필요가 된다", async () => {
    const rows = [row({ text: "잘 지내?", messageTime: 1_000 })];
    const service = setup(rows);
    const key = toConversationKey(KAKAO, "room-1");

    await service.markReplied(key);
    expect((await service.get(key)).analysis.needsReply).toBe(false);

    rows.push(row({ text: "바빠?", messageTime: Date.now() + 60_000 }));
    expect((await service.get(key)).analysis.needsReply).toBe(true);
  });
});

describe("AI 답장 후보", () => {
  test("안내 문구(사진·미리보기 꺼짐)는 AI로 보내지 않는다", async () => {
    const { ai, calls } = spyAi();
    const service = setup(
      [
        row({ text: "새로운 메시지가 있습니다.", isPlaceholder: true, messageTime: 1_000 }),
        row({ text: "사진을 보냈습니다.", isPlaceholder: true, contentType: "image", messageTime: 2_000 }),
        row({ text: "오늘 날씨 진짜 좋다", messageTime: 3_000 }),
      ],
      ai
    );

    const candidates = await service.getReplyCandidates(toConversationKey(KAKAO, "room-1"), { tone: "warm" });

    expect(calls).toHaveLength(1);
    expect(calls[0].text).not.toContain("새로운 메시지가 있습니다");
    expect(calls[0].text).not.toContain("사진을 보냈습니다");
    expect(calls[0].text).toContain("오늘 날씨 진짜 좋다");
    expect(calls[0].text).not.toContain("민지"); // 보낸 사람 이름은 가려서 보냄
    expect(candidates.map(c => c.tone)).toEqual(["warm", "short", "polite"]);
  });

  test("입장 3개를 동시에 요청해도 AI는 한 번만 부르고, 이후에는 저장된 결과를 쓴다", async () => {
    const { ai, calls } = spyAi();
    const service = setup([row({ text: "토요일에 놀러 올래?" })], ai);
    const key = toConversationKey(KAKAO, "room-1");

    const [accept, hold, decline] = await Promise.all(
      (["accept", "hold", "decline"] as const).map(stance =>
        service.getReplyCandidates(key, { tone: "warm", stance })
      )
    );
    await service.getReplyCandidates(key, { tone: "short", stance: "accept" });

    expect(calls).toHaveLength(1);
    expect(accept[0].stance).toBe("accept");
    expect(new Set([accept[0].text, hold[0].text, decline[0].text]).size).toBe(3);
    // 한 번 받은 9개에서 입장마다 말투 3개 (고른 말투가 먼저)
    for (const list of [accept, hold, decline]) {
      expect(list.map(c => c.tone)).toEqual(["warm", "short", "polite"]);
      expect(new Set(list.map(c => c.text)).size).toBe(3);
    }
  });

  test("AI가 결정이 필요 없다고 판단하면 기기 규칙이 질문으로 봤어도 말투 화면으로 간다", async () => {
    const ai: AiReplyService = {
      reply: async () => ({
        summary: "민지가 저녁 이야기를 했어요.",
        needsDecision: false,
        replies: [
          { tone: "SHORT", text: "그렇구나!" },
          { tone: "WARM", text: "알려줘서 고마워!" },
          { tone: "POLITE", text: "응, 알겠어" },
        ],
      }),
    };
    const service = setup([row({ text: "어제 저녁 먹을래? 했던 거 기억나?" })], ai);
    const key = toConversationKey(KAKAO, "room-1");

    expect((await service.get(key)).analysis.tags).toContain("question"); // 기기 규칙
    const analysis = await service.analyze(key);
    expect(analysis.tags).not.toContain("question"); // AI 판단을 따름
    expect((await service.list())[0].analysis.tags).not.toContain("question");

    const tones = await service.getReplyCandidates(key, { tone: "short" });
    expect(tones.map(c => c.text)).toEqual(["그렇구나!", "알려줘서 고마워!", "응, 알겠어"]);
    // 입장 선택 화면으로 잘못 들어가면 갈래가 다르다고 알림 (화면이 말투 선택으로 바꿔 감)
    await expect(
      service.getReplyCandidates(key, { tone: "short", stance: "accept" })
    ).rejects.toMatchObject({ code: "REPLY_STEP_MISMATCH" });
  });

  test("AI 분석 전에 기기 규칙으로 입장 화면에 들어가도, 다시 불러 같은 오류만 반복되지 않고 갈래가 다르다고 알린다", async () => {
    const { ai, calls } = spyAi();
    // AI는 결정이 필요 없다고 판단 (말투 3개)
    const noDecision: AiReplyService = { reply: req => ai.reply({ ...req, needsDecision: false }) };
    const service = setup([row({ text: "이번 주말에 같이 갈래?" })], noDecision);
    const key = toConversationKey(KAKAO, "room-1");

    // 기기 규칙은 질문으로 봄 → 입장 화면(09-A)으로 들어갔다고 가정
    expect((await service.get(key)).analysis.tags).toContain("question");
    for (let i = 0; i < 2; i++) {
      await expect(
        service.getReplyCandidates(key, { tone: "short", stance: "accept" })
      ).rejects.toMatchObject({ code: "REPLY_STEP_MISMATCH" });
    }
    // 결과는 한 번만 받아 저장하고, 말투 화면에서는 그 결과로 후보를 보여 줌
    const tones = await service.getReplyCandidates(key, { tone: "short" });
    expect(tones).toHaveLength(3);
    expect(calls).toHaveLength(1);
  });

  test("AI가 결정이 필요하다고 판단하면 기기 규칙에 단서가 없어도 입장 선택 화면으로 간다", async () => {
    const base = createMockAiReplyService();
    const ai: AiReplyService = { reply: req => base.reply({ ...req, needsDecision: true }) };
    const service = setup([row({ text: "이번 주말 어떻게 생각해" })], ai);
    const key = toConversationKey(KAKAO, "room-1");

    expect((await service.get(key)).analysis.tags).not.toContain("question");
    const analysis = await service.analyze(key);
    expect(analysis.tags).toContain("question");

    // 말투 선택 화면으로 잘못 들어가면 갈래가 다르다고 알림 (화면이 입장 선택으로 바꿔 감)
    await expect(
      service.getReplyCandidates(key, { tone: "short" })
    ).rejects.toMatchObject({ code: "REPLY_STEP_MISMATCH" });
    const accept = await service.getReplyCandidates(key, { tone: "short", stance: "accept" });
    expect(accept.map(c => c.stance)).toEqual(["accept", "accept", "accept"]);
  });

  test("AI가 만든 요약은 그 뒤 목록·상세에 쓰인다", async () => {
    const service = setup([row({ text: "다음 주에 밥 먹자" })]);
    const key = toConversationKey(KAKAO, "room-1");

    expect((await service.get(key)).analysis.summary).toBeUndefined();
    await service.getReplyCandidates(key, { tone: "warm", stance: "accept" });
    expect((await service.get(key)).analysis.summary).toBeTruthy();
  });

  test("예전 형식으로 저장된 AI 결과는 쓰지 않고 다시 받는다 (#81)", async () => {
    const { ai, calls } = spyAi();
    const storage = createMemoryStorage();
    const aiReplies = createKeyValueAiReplyStore(storage);
    const key = toConversationKey(KAKAO, "room-1");
    // #65 전 형식: replies[{ label, text }] (마지막 메시지보다 뒤에 만든 결과라 예전에는 그대로 썼음)
    await aiReplies.save({
      id: "old",
      conversationId: key,
      createdAt: 5_000,
      relation: "FRIEND",
      needsDecision: false,
      summary: "예전 요약",
      replies: [
        { label: "짧게", text: "응" },
        { label: "다정하게", text: "고마워" },
        { label: "공손하게", text: "감사해" },
      ],
    } as unknown as SavedAiReply);
    const service = createDeviceConversationService({
      source: fakeSource([row({ text: "잘 지내지?" })]),
      storage,
      ai,
      aiReplies,
    });

    // 예전 결과는 없는 것으로 봄 → 상세는 다시 분석 대기, 요약도 예전 것을 쓰지 않음
    const detail = await service.get(key);
    expect(detail.analysis.status).toBe("pending");
    expect(detail.analysis.summary).toBeUndefined();

    const tones = await service.getReplyCandidates(key, { tone: "short" });
    expect(tones).toHaveLength(3);
    expect(calls).toHaveLength(1);
  });

  test("내용 없는 알림만 있는 대화는 AI로 보내지 않고 안내한다", async () => {
    const { ai, calls } = spyAi();
    const service = setup([row({ text: "새로운 메시지가 있습니다.", isPlaceholder: true })], ai);

    await expect(
      service.getReplyCandidates(toConversationKey(KAKAO, "room-1"), { tone: "warm" })
    ).rejects.toMatchObject({ code: "ANALYSIS_FAILED" });
    expect(calls).toHaveLength(0);
  });
});

describe("내가 보낸 메시지 (#91 from_me)", () => {
  const IG = "com.instagram.android";
  const igRow = (over: Partial<StoredNotification>) =>
    row({ packageName: IG, appName: "Instagram", conversationId: "t1", ...over });

  test("내 메시지는 보낸 사람이 나(null)이고, 방 이름은 상대 이름", async () => {
    const service = setup([
      igRow({ conversationTitle: "", sender: "친구1", senderId: "ig:111", text: "토요일 어때?", messageTime: 1_000 }),
      igRow({ conversationTitle: "", sender: "my.insta.id", fromMe: true, text: "좋아!", messageTime: 2_000 }),
    ]);
    const detail = await service.get(toConversationKey(IG, "t1"));
    expect(detail.conversation.title).toBe("친구1"); // 예전에는 "my.insta.id" (내가 나에게)
    expect(detail.messages.map(m => m.accountId)).toEqual(["ig:111", null]);
  });

  test("방 이름은 이름이 있는 가장 최근 행에서 (내 메시지 행 이름이 비어도)", async () => {
    const service = setup([
      igRow({ conversationTitle: "친구1", sender: "친구1", senderId: "ig:111", messageTime: 1_000 }),
      igRow({ conversationTitle: "", sender: "my.insta.id", fromMe: true, messageTime: 2_000 }),
    ]);
    const [item] = await service.list();
    expect(item.conversation.title).toBe("친구1");
  });

  test("마지막이 내 메시지면 답장한 것으로 보고 답장 필요로 표시하지 않는다", async () => {
    const service = setup([
      row({ text: "토요일에 볼래?", messageTime: 1_000 }),
      row({ sender: "나", fromMe: true, text: "좋아!", messageTime: 2_000 }),
    ]);
    const [item] = await service.list();
    expect(item.analysis.needsReply).toBe(false);
    expect(item.analysis.tags).not.toContain("question");
  });

  test("내 메시지 뒤에 상대가 다시 보내면 다시 답장 필요", async () => {
    const service = setup([
      row({ text: "토요일에 볼래?", messageTime: 1_000 }),
      row({ sender: "나", fromMe: true, text: "좋아!", messageTime: 2_000 }),
      row({ text: "몇 시가 좋아?", messageTime: 3_000 }),
    ]);
    const [item] = await service.list();
    expect(item.analysis.needsReply).toBe(true);
  });

  test("AI에는 내 메시지를 보낸 사람 '나'로 보낸다 (내 아이디를 보내지 않음)", async () => {
    const { ai, calls } = spyAi();
    const service = setup(
      [
        igRow({ conversationTitle: "친구1", sender: "친구1", senderId: "ig:111", text: "토요일 어때?", messageTime: 1_000 }),
        igRow({ conversationTitle: "친구1", sender: "my.insta.id", fromMe: true, text: "좋아!", messageTime: 2_000 }),
        igRow({ conversationTitle: "친구1", sender: "친구1", senderId: "ig:111", text: "몇 시?", messageTime: 3_000 }),
      ],
      ai
    );
    await service.analyze(toConversationKey(IG, "t1"));
    expect(calls).toHaveLength(1);
    expect(calls[0].text).not.toContain("my.insta.id");
  });
});

describe("단톡 보낸 사람 (#107)", () => {
  const groupRow = (over: Partial<StoredNotification>) =>
    row({ conversationId: "g", conversationTitle: "동아리", isGroupConversation: true, ...over });

  test("메시지마다 보낸 사람 이름이 화면용 메시지에 그대로 간다", async () => {
    const service = setup([
      groupRow({ sender: "참여자A", text: "회의 언제 해?", messageTime: 1_000 }),
      groupRow({ sender: "참여자B", text: "금요일 어때?", messageTime: 2_000 }),
      groupRow({ sender: "나", fromMe: true, text: "좋아", messageTime: 3_000 }),
    ]);
    const detail = await service.get(toConversationKey(KAKAO, "g"));
    expect(detail.messages.map(m => [m.accountId, m.senderName])).toEqual([
      ["name:참여자A", "참여자A"],
      ["name:참여자B", "참여자B"],
      [null, "나"],
    ]);
  });

  test("AI 요청에서 보낸 사람 이름이 빈 단톡 줄은 임시 이름으로 채운다 (': 내용'이 되지 않게)", async () => {
    const { ai, calls } = spyAi();
    const service = setup(
      [
        groupRow({ sender: "참여자A", text: "회의 언제 해?", messageTime: 1_000 }),
        groupRow({ sender: "", text: "금요일 어때?", messageTime: 2_000 }),
      ],
      ai
    );
    await service.analyze(toConversationKey(KAKAO, "g"));
    expect(calls).toHaveLength(1);
    const lines = calls[0].text.split("\n");
    expect(lines).toHaveLength(2);
    // 임시 이름도 보낸 사람 이름처럼 가려져 자리표시로 감 (줄 앞은 시각, #108)
    lines.forEach(line => expect(line).toMatch(/^\([^)]+\) \[이름\d+\]: /));
  });
});

describe("새 메시지만 AI로 보내기 (#108)", () => {
  const key = toConversationKey(KAKAO, "room-1");
  // 저장된 결과의 시각(지금)보다 앞·뒤 메시지 (뒤에 온 메시지가 있으면 결과를 다시 받음)
  const before = Date.now() - 60_000;
  const after = Date.now() + 60_000;

  const setupSpy = (rows: StoredNotification[]) => {
    const { ai, calls } = spyAi();
    const storage = createMemoryStorage();
    const aiReplies = createKeyValueAiReplyStore(storage);
    const service = createDeviceConversationService({ source: fakeSource(rows), storage, ai, aiReplies });
    return { service, calls, aiReplies };
  };

  test("처음엔 최근 대화를, 그 뒤엔 이전 요약 뒤에 온 메시지만 보낸다", async () => {
    // 마지막이 내 메시지면 답장한 세션이라 요약하지 않으므로(#143) 상대 메시지로 끝나게
    const rows = [
      row({ text: "토요일에 놀러 올래?", messageTime: before }),
      row({ sender: "나", fromMe: true, text: "생각해 볼게", messageTime: before + 1 }),
      row({ text: "천천히 알려줘", messageTime: before + 2 }),
    ];
    const { service, calls } = setupSpy(rows);

    await service.analyze(key);
    expect(calls[0].text).toContain("놀러 올래");
    expect(calls[0].text).toContain("생각해 볼게");

    rows.push(row({ text: "일요일도 괜찮아", messageTime: after + 1 }));
    expect((await service.get(key)).analysis.status).toBe("pending");
    await service.analyze(key);

    expect(calls).toHaveLength(2);
    expect(calls[1].text.split("\n")).toHaveLength(1);
    expect(calls[1].text).toContain("일요일도 괜찮아");
    expect(calls[1].text).not.toContain("놀러 올래");
  });

  test("단톡도 이전 요약 뒤의 여러 사람 메시지만 보낸다", async () => {
    const groupRow = (over: Partial<StoredNotification>) =>
      row({ conversationId: "g", conversationTitle: "동아리", isGroupConversation: true, ...over });
    const rows = [groupRow({ sender: "참여자A", text: "회식 장소 어디야?", messageTime: before })];
    const { service, calls } = setupSpy(rows);
    const group = toConversationKey(KAKAO, "g");

    await service.analyze(group);
    rows.push(
      groupRow({ sender: "참여자B", text: "과제 마감 언제지?", messageTime: after }),
      groupRow({ sender: "참여자C", text: "금요일이야", messageTime: after + 1 })
    );
    await service.analyze(group);

    const lines = calls[1].text.split("\n");
    expect(lines).toHaveLength(2);
    expect(calls[1].text).not.toContain("회식");
    // 앞 대화는 참고 메시지로 (#116). 참고·메시지를 함께 가려 보낸 사람마다 다른 자리표시
    expect(calls[1].context).toMatch(/\[이름1\]: 회식 장소/);
    expect(lines[0]).toMatch(/\[이름2\]: 과제 마감/);
    expect(lines[1]).toMatch(/\[이름3\]: 금요일이야/);
    expect(calls[1].conversationType).toBe("GROUP");
  });

  test("새 메시지 없이 말투만 바뀌어 다시 받을 때는 같은 새 메시지를 다시 보낸다", async () => {
    const rows = [row({ text: "토요일에 놀러 올래?", messageTime: before })];
    const { service, calls } = setupSpy(rows);

    await service.analyze(key);
    rows.push(row({ text: "일요일도 괜찮아", messageTime: after }));
    await service.analyze(key);
    await service.saveRelation(key, { relation: "work", note: "" });
    await service.analyze(key);

    expect(calls.map(c => c.relation)).toEqual(["FRIEND", "FRIEND", "SUPERIOR"]);
    expect(calls[2].text).toBe(calls[1].text);
  });

  test("새 메시지가 안내 문구뿐이면 예전처럼 최근 대화를 보낸다", async () => {
    const rows = [row({ text: "토요일에 놀러 올래?", messageTime: before })];
    const { service, calls } = setupSpy(rows);

    await service.analyze(key);
    rows.push(row({ text: "사진을 보냈습니다.", isPlaceholder: true, contentType: "image", messageTime: after }));
    await service.analyze(key);

    expect(calls).toHaveLength(2);
    expect(calls[1].text).toContain("놀러 올래");
    expect(calls[1].text).not.toContain("사진을 보냈습니다");
  });

  test("기준 시각이 없는 예전 결과(#108 전)만 있으면 최근 대화를 보낸다", async () => {
    const base = Date.now() - 60_000;
    const rows = [row({ text: "토요일에 놀러 올래?", messageTime: base })];
    const { service, calls, aiReplies } = setupSpy(rows);
    await aiReplies.save({
      id: "old",
      conversationId: key,
      createdAt: base + 1,
      relation: "FRIEND",
      needsDecision: false,
      summary: "예전 요약",
      replies: [],
    });
    rows.push(row({ text: "일요일도 괜찮아", messageTime: base + 2 }));

    await service.analyze(key);

    expect(calls[0].text).toContain("놀러 올래");
    expect(calls[0].text).toContain("일요일도 괜찮아");
  });
});

describe("참고 메시지·단톡 구분 (#116)", () => {
  const key = toConversationKey(KAKAO, "room-1");
  const before = Date.now() - 60_000;
  const after = Date.now() + 60_000;

  const setupSpy = (rows: StoredNotification[]) => {
    const { ai, calls } = spyAi();
    const storage = createMemoryStorage();
    const service = createDeviceConversationService({
      source: fakeSource(rows),
      storage,
      ai,
      aiReplies: createKeyValueAiReplyStore(storage),
    });
    return { service, calls };
  };

  test("처음 요약은 참고 메시지 없이, 1:1은 대화 종류를 보내지 않는다", async () => {
    const { service, calls } = setupSpy([row({ text: "토요일에 놀러 올래?", messageTime: before })]);
    await service.analyze(key);
    expect(calls[0]).not.toHaveProperty("context");
    expect(calls[0]).not.toHaveProperty("conversationType");
  });

  test("새 메시지 바로 앞의 메시지 3개를 참고 메시지로 보낸다 (내 메시지 포함, 안내 문구 제외)", async () => {
    const rows = [
      row({ text: "첫 번째", messageTime: before }),
      row({ text: "두 번째", messageTime: before + 1 }),
      row({ sender: "나", fromMe: true, text: "세 번째", messageTime: before + 2 }),
      row({ text: "사진을 보냈습니다.", isPlaceholder: true, contentType: "image", messageTime: before + 3 }),
      row({ text: "네 번째", messageTime: before + 4 }),
    ];
    const { service, calls } = setupSpy(rows);
    await service.analyze(key);

    rows.push(row({ text: "ㅇㅇ 좋아", messageTime: after }));
    await service.analyze(key);

    const context = calls[1].context!.split("\n");
    expect(context).toHaveLength(3);
    expect(context[0]).toContain("두 번째");
    expect(context[1]).toContain("나: 세 번째");
    expect(context[2]).toContain("네 번째");
    expect(calls[1].context).not.toContain("사진을 보냈습니다");
    // 참고와 메시지에서 같은 사람은 같은 자리표시
    expect(context[0]).toMatch(/\[이름1\]: 두 번째/);
    expect(calls[1].text).toMatch(/\[이름1\]: ㅇㅇ 좋아$/);
    expect(calls[1].text).not.toContain("번째");
  });

  test("붙여 넣은 글 요약도 단톡이면 대화 종류를 보낸다", async () => {
    const group = toConversationKey(KAKAO, "g");
    const { service, calls } = setupSpy([
      row({ conversationId: "g", conversationTitle: "동아리", isGroupConversation: true, sender: "참여자A", text: "가".repeat(KAKAO_TRUNCATED_LENGTH) }),
    ]);
    await service.summarizePasted(group, "이번 주 회의는 금요일 7시");
    expect(calls[0].conversationType).toBe("GROUP");
  });
});

// #162 카카오톡 잘린 메시지 판별 (실기기 2026-12-02: 1:1 사람 500자, 1:1 채널 200자, 단톡 500자에서 잘림, UTF-16)
describe("잘린 메시지 판별 (카카오톡)", () => {
  const long = (n: number) => "가".repeat(n);

  test.each([
    ["500자(1:1 사람·단톡에서 잘리는 길이)", { text: long(KAKAO_TRUNCATED_LENGTH) }, true],
    ["끝 공백이 잘려 498자", { text: long(498) }, true],
    ["495자", { text: long(495) }, true],
    ["494자", { text: long(494) }, false],
    ["실기기 302자는 끝까지 옴", { text: long(302) }, false],
    ["예전 기준 104자는 잘림이 아님", { text: long(104) }, false],
    ["1:1 200자(채널에서 잘리는 길이)", { text: long(200) }, true],
    ["1:1 198자", { text: long(198) }, true],
    ["1:1 196자는 끝까지 옴", { text: long(196) }, false],
    ["1:1 201자", { text: long(201) }, false],
    ["단톡 200자는 잘림이 아님 (단톡 198자가 끝까지 옴)", { text: long(200), isGroupConversation: true }, false],
    ["단톡 500자", { text: long(500), isGroupConversation: true }, true],
    // 길이는 UTF-16 (카카오톡이 자르는 단위): 이모지 하나가 2
    ["이모지 포함 UTF-16 200", { text: `${long(198)}😀` }, true],
    ["짧은데 끝이 말줄임표 한 글자(…)", { text: "내일 얘기하자…" }, false],
    ["끝 …도 길이가 아니면 잘림이 아님", { text: `${long(150)}…` }, false],
    ["사용자가 쓴 ...는 잘림이 아님", { text: "그래..." }, false],
    ["내 메시지", { text: long(150), fromMe: true }, false],
    ["안내 문구", { text: long(150), isPlaceholder: true }, false],
    ["사진", { text: long(150), contentType: "image" as const }, false],
    ["카카오톡이 아닌 앱", { text: long(150), packageName: "com.instagram.android" }, false],
  ])("%s → %s", (_, over, expected) => {
    expect(isTruncatedInNotification(row(over))).toBe(expected);
  });

  test("목록·상세의 메시지에 잘림 표시, D04 목록은 최근 순", async () => {
    const service = setup([
      row({ conversationId: "room-1", text: long(500), messageTime: 1_000 }),
      row({ conversationId: "room-2", conversationTitle: "하늘", sender: "하늘", text: long(200), messageTime: 2_000 }),
      row({ conversationId: "room-2", conversationTitle: "하늘", sender: "하늘", text: "짧은 말", messageTime: 3_000 }),
    ]);
    const detail = await service.get(toConversationKey(KAKAO, "room-1"));
    expect(detail.messages[0].truncated).toBe(true);

    const items = await service.listTruncated();
    expect(items.map(i => i.conversation.title)).toEqual(["하늘", "민지"]);
    expect(await service.listTruncated(toConversationKey(KAKAO, "room-1"))).toHaveLength(1);
  });

  test("분석을 끈 대화방은 D04 전체 목록에서 빠진다", async () => {
    const service = setup([row({ text: long(500) })]);
    await service.setAnalysisOffIds([toConversationKey(KAKAO, "room-1")]);
    expect(await service.listTruncated()).toEqual([]);
  });

  test("붙여넣기로 보완하면 그 메시지는 더 이상 잘린 메시지가 아니다", async () => {
    const service = setup([
      row({ text: long(500), messageTime: 1_000 }),
      row({ text: long(200), messageTime: 2_000 }),
    ]);
    const key = toConversationKey(KAKAO, "room-1");
    const [first, second] = (await service.get(key)).messages;
    await service.summarizePasted(key, "메신저에서 복사한 전체 내용", first.id);

    const after = await service.get(key);
    expect(after.messages.find(m => m.id === first.id)?.truncated).toBe(false);
    expect(after.messages.find(m => m.id === second.id)?.truncated).toBe(true);

    // messageId 없이 보완하면 그 대화의 잘린 메시지 전부
    await service.summarizePasted(key, "전체 내용");
    expect(await service.listTruncated(key)).toEqual([]);
  });
});

// #86 리뷰: 관계·별/하트는 친구 정보(person) 기준, 계정 분석을 끄면 그 계정의 1:1만 빠짐
describe("친구 정보와 연결", () => {
  const person = (over: Partial<Person> = {}): Person => ({
    id: "p-minji",
    displayName: "민지",
    isFriend: true,
    frozen: false,
    relation: "family",
    favorite: true,
    memo: "대학교 친구",
    ...over,
  });

  const setupLinked = (rows: StoredNotification[], links: FriendLinks) => {
    const storage = createMemoryStorage();
    return createDeviceConversationService({
      source: fakeSource(rows),
      storage,
      ai: createMockAiReplyService(),
      aiReplies: createKeyValueAiReplyStore(storage),
      friendLinks: async () => links,
    });
  };

  test("친구 계정과 연결된 1:1은 person의 관계·별/하트·관계 설명을 쓴다", async () => {
    const service = setupLinked([row({})], {
      persons: [person()],
      accounts: [{ id: "name:민지", personId: "p-minji" }],
      analysisOff: [],
    });
    const [item] = await service.list();
    expect(item.conversation).toMatchObject({
      personId: "p-minji",
      relation: "family",
      favorite: true,
      relationNote: "대학교 친구",
    });
  });

  test("연결이 없는 대화·단톡은 대화방 단위로 저장한 관계를 쓴다", async () => {
    const service = setupLinked(
      [
        row({}),
        row({ conversationId: "g", isGroupConversation: true, conversationTitle: "동아리", sender: "민지" }),
      ],
      // 민지 계정이 친구와 연결돼 있어도 단톡은 대화방 관계
      { persons: [person()], accounts: [{ id: "name:민지", personId: "p-minji" }], analysisOff: [] }
    );
    const group = toConversationKey(KAKAO, "g");
    await service.saveRelation(group, { relation: "work", note: "동아리 운영진" });
    const detail = await service.get(group);
    expect(detail.conversation).toMatchObject({ relation: "work", relationNote: "동아리 운영진" });
    expect(detail.conversation.favorite).toBeUndefined();
  });

  test("계정 분석을 끄면 그 계정의 1:1만 목록에서 빠진다", async () => {
    const service = setupLinked(
      [
        row({}),
        row({ conversationId: "g", isGroupConversation: true, conversationTitle: "동아리", sender: "민지" }),
      ],
      { persons: [person()], accounts: [{ id: "name:민지", personId: "p-minji" }], analysisOff: ["name:민지"] }
    );
    expect((await service.list()).map(i => i.conversation.title)).toEqual(["동아리"]);
    expect(await service.list({ includeAnalysisOff: true })).toHaveLength(2);
  });

  test("D04 잘린 메시지 전체 목록도 분석을 끈 친구 계정의 1:1은 빼고, 연결된 친구의 관계를 쓴다", async () => {
    const long = "가".repeat(KAKAO_TRUNCATED_LENGTH);
    const rows = [
      row({ text: long }),
      row({ conversationId: "g", isGroupConversation: true, conversationTitle: "동아리", sender: "민지", text: long }),
    ];
    const on = setupLinked(rows, { persons: [person()], accounts: [{ id: "name:민지", personId: "p-minji" }], analysisOff: [] });
    const direct = (await on.listTruncated()).find(i => i.conversation.kind === "direct");
    expect(direct?.conversation).toMatchObject({ personId: "p-minji", relation: "family", favorite: true });

    const off = setupLinked(rows, { persons: [person()], accounts: [{ id: "name:민지", personId: "p-minji" }], analysisOff: ["name:민지"] });
    expect((await off.listTruncated()).map(i => i.conversation.title)).toEqual(["동아리"]);
    // 그 대화만 볼 때(D03 안내)는 그대로
    expect(await off.listTruncated(toConversationKey(KAKAO, "room-1"))).toHaveLength(1);
  });
});

// 쓰기마다 Keystore 작업이 들어서(StrongBox 기기는 0.2초쯤) 바뀐 게 없으면 쓰지 않음
describe("저장 횟수", () => {
  test("대화 상태가 그대로면(미룬 게 없는데 취소 등) 대화 상태 칸에 쓰지 않는다", async () => {
    const base = createMemoryStorage();
    const writes: string[] = [];
    const storage = {
      ...base,
      setItem: async (key: string, value: string) => {
        writes.push(key);
        await base.setItem(key, value);
      },
    };
    const service = createDeviceConversationService({
      source: fakeSource([row({})]),
      storage,
      ai: createMockAiReplyService(),
      aiReplies: createKeyValueAiReplyStore(storage),
    });
    const id = toConversationKey(KAKAO, "room-1");
    const stateWrites = () =>
      writes.filter(k => k === "malssiat.deviceConversationState").length;

    // 미룬 게 없는데 미룬 것 취소 → 바뀐 게 없으니 쓰지 않음
    await service.cancelDeferred(id);
    expect(stateWrites()).toBe(0);

    await service.deferReply(id, "2026-12-01T00:00:00.000Z");
    expect(stateWrites()).toBe(1);
    await service.cancelDeferred(id);
    expect(stateWrites()).toBe(2);
    await service.cancelDeferred(id);
    expect(stateWrites()).toBe(2);

    await service.markReplied(id);
    expect(stateWrites()).toBe(3);
  });
});

// #102 말투: 관계 칩·내 말투를 AI 요청에 반영하고, 말투가 바뀌면 저장된 결과를 다시 받음
describe("답장 말투 (#102)", () => {
  const minji: Person = {
    id: "p-minji",
    displayName: "민지",
    isFriend: true,
    frozen: false,
    relation: "work",
  };

  const setupSpy = (rows: StoredNotification[], links?: FriendLinks) => {
    const { ai, calls } = spyAi();
    const storage = createMemoryStorage();
    const service = createDeviceConversationService({
      source: fakeSource(rows),
      storage,
      ai,
      aiReplies: createKeyValueAiReplyStore(storage),
      ...(links && { friendLinks: async () => links }),
    });
    return { service, calls };
  };
  const key = toConversationKey(KAKAO, "room-1");

  test("친구와 연결된 1:1은 친구 정보의 관계 칩(직장)으로 존댓말을 보낸다", async () => {
    const { service, calls } = setupSpy(
      [row({ text: "내일 뭐해?" }), row({ sender: "나", fromMe: true, text: "나 집", messageTime: 2_000 }), row({ text: "그래", messageTime: 3_000 })],
      { persons: [minji], accounts: [{ id: "name:민지", personId: "p-minji" }], analysisOff: [] }
    );
    await service.analyze(key);
    expect(calls).toHaveLength(1);
    expect(calls[0].relation).toBe("SUPERIOR");
  });

  test("관계 칩이 없으면 내가 그 대화에서 쓴 말투를 따른다", async () => {
    const { service, calls } = setupSpy([
      row({ sender: "서연 선배", conversationTitle: "서연 선배", text: "내일 시간 괜찮아?" }),
      row({ sender: "나", fromMe: true, text: "응 괜찮아", messageTime: 2_000 }),
      row({ sender: "서연 선배", conversationTitle: "서연 선배", text: "그럼 세 시", messageTime: 3_000 }),
    ]);
    await service.analyze(key);
    // 상대 호칭(선배)보다 내 반말이 먼저
    expect(calls[0].relation).toBe("FRIEND");
  });

  test("관계 칩을 바꿔 말투가 달라지면 저장된 결과를 쓰지 않고 다시 받는다", async () => {
    const rows = [row({ text: "토요일에 뭐해?" })];
    const { service, calls } = setupSpy(rows);

    await service.analyze(key);
    expect(calls.map(c => c.relation)).toEqual(["FRIEND"]);

    // 말투가 그대로인 관계 칩(가족)이면 다시 받지 않음
    await service.saveRelation(key, { relation: "family", note: "" });
    expect((await service.get(key)).analysis.status).toBe("done");

    await service.saveRelation(key, { relation: "work", note: "" });
    const reopened = await service.get(key);
    // 요약은 예전 것을 그대로 보여 주고, 상세를 열면 다시 받게 함
    expect(reopened.analysis.summary).toBeTruthy();
    expect(reopened.analysis.status).toBe("pending");
    await service.analyze(key);
    expect(calls.map(c => c.relation)).toEqual(["FRIEND", "SUPERIOR"]);

    // 다시 받은 결과를 그 뒤에 씀 (추가 호출 없음)
    expect((await service.get(key)).analysis.status).toBe("done");
    await service.analyze(key);
    expect(calls).toHaveLength(2);
  });

  test("말투가 바뀐 대화방은 자동 요약 대상이 된다", async () => {
    const { service, calls } = setupSpy([row({ text: "잘 지내?", messageTime: Date.now() - 60_000 })]);
    expect((await service.summarizePending()).sent).toBe(1);
    expect((await service.summarizePending()).sent).toBe(0);

    await service.saveRelation(key, { relation: "work", note: "" });
    expect((await service.summarizePending()).sent).toBe(1);
    expect(calls.map(c => c.relation)).toEqual(["FRIEND", "SUPERIOR"]);
  });

  test("친구와 연결된 1:1은 친구 memo의 존댓말로 보낸다 (#104)", async () => {
    const mom: Person = { ...minji, relation: "family", memo: "엄마, 존댓말" };
    const { service, calls } = setupSpy([row({ text: "밥 먹었니" })], {
      persons: [mom],
      accounts: [{ id: "name:민지", personId: "p-minji" }],
      analysisOff: [],
    });
    await service.analyze(key);
    expect(calls.map(c => c.relation)).toEqual(["SUPERIOR"]);
  });

  test("관계 설명을 바꿔 말투가 달라지면 다시 받고, 말투가 같으면 다시 받지 않는다 (#104)", async () => {
    const { service, calls } = setupSpy([row({ text: "밥 먹었니" })]);
    await service.analyze(key);
    expect(calls.map(c => c.relation)).toEqual(["FRIEND"]);

    // 키워드 없는 설명은 말투가 그대로라 다시 받지 않음
    await service.saveRelation(key, { relation: "family", note: "엄마" });
    expect((await service.get(key)).analysis.status).toBe("done");

    await service.saveRelation(key, { relation: "family", note: "엄마, 존댓말" });
    expect((await service.get(key)).analysis.status).toBe("pending");
    await service.analyze(key);
    expect(calls.map(c => c.relation)).toEqual(["FRIEND", "SUPERIOR"]);
    expect((await service.get(key)).analysis.status).toBe("done");

    // 설명이 직장 칩보다 먼저: 직장으로 바꿔도 "반말"이면 반말 (처음 받은 반말 결과를 다시 씀)
    await service.saveRelation(key, { relation: "work", note: "동기라 반말" });
    expect((await service.get(key)).analysis.status).toBe("done");
    await service.analyze(key);
    expect(calls.map(c => c.relation)).toEqual(["FRIEND", "SUPERIOR"]);
  });

  test("붙여 넣은 글 요약도 관계 설명 말투로 받는다 (#104)", async () => {
    const { service, calls } = setupSpy([row({ text: "가".repeat(KAKAO_TRUNCATED_LENGTH) })]);
    await service.saveRelation(key, { relation: "family", note: "존댓말" });
    await service.summarizePasted(key, "전체 공지입니다");
    expect(calls[0].relation).toBe("SUPERIOR");
    expect(calls).toHaveLength(1);
  });

  test("붙여 넣은 글 요약은 그 대화의 말투로 받고, 대화방 요약 결과로는 남기지 않는다 (#142)", async () => {
    const { service, calls } = setupSpy([
      row({ text: "안녕하세요 공지 확인 부탁" }),
      row({ sender: "나", fromMe: true, text: "응 볼게", messageTime: 2_000 }),
      row({ text: "가".repeat(KAKAO_TRUNCATED_LENGTH), messageTime: 3_000 }),
    ]);
    await service.summarizePasted(key, "안녕하세요 전체 공지입니다");
    expect(calls[0].relation).toBe("FRIEND");
    // 대화방을 열면 그 대화방 요약은 따로 받음 (붙여 넣은 글 요약이 "전체 대화" 요약을 대신하지 않음)
    expect((await service.get(key)).analysis.status).toBe("pending");
    expect(calls).toHaveLength(1);
  });
});

// #142 D04 붙여넣기·잘린 메시지 안내
describe("D04 붙여넣기 (#142)", () => {
  const LONG = "가".repeat(KAKAO_TRUNCATED_LENGTH);
  const roomKey = toConversationKey(KAKAO, "room-1");

  // limit을 지키는 출처 (실기기처럼 최근 limit개만)
  const limitedSource = (rows: StoredNotification[]): DeviceMessageSource => ({
    getNotifications: async ({ limit = 100 }) => [...rows].reverse().slice(0, limit),
    getConversationMessages: async (pkg, id, limit = 100) =>
      rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse().slice(0, limit),
  });

  const setupWith = (rows: StoredNotification[]) => {
    const { ai, calls } = spyAi();
    const storage = createMemoryStorage();
    const aiReplies = createKeyValueAiReplyStore(storage);
    const service = createDeviceConversationService({
      source: limitedSource(rows),
      storage,
      ai,
      aiReplies,
    });
    return { service, calls, aiReplies };
  };

  test("상세 200개보다 오래된 잘린 메시지도 messageId로 찾아 보완한다", async () => {
    const old = row({ text: LONG, messageTime: 1 });
    const rows = [
      old,
      ...Array.from({ length: 250 }, (_, i) => row({ text: `짧은 말 ${i}`, messageTime: 10 + i })),
    ];
    const { service } = setupWith(rows);
    await service.summarizePasted(roomKey, "전체 내용", String(old.id));
    expect(await service.listTruncated()).toEqual([]);
  });

  test("찾은 잘린 메시지가 0건이면 AI를 부르지 않고 오류", async () => {
    const short = row({ text: "짧은 말" });
    const { service, calls } = setupWith([short]);
    await expect(service.summarizePasted(roomKey, "전체 내용", String(short.id))).rejects.toThrow();
    await expect(service.summarizePasted(roomKey, "전체 내용", "없는-id")).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  test("보낸 사람은 그 메시지의 보낸 사람, 단톡에서 이름이 빈 메시지는 임시 이름 (#107)", async () => {
    const target = row({
      conversationId: "g",
      conversationTitle: "동아리",
      isGroupConversation: true,
      sender: "",
      text: LONG,
      messageTime: 1,
    });
    const { service, calls } = setupWith([
      target,
      row({ conversationId: "g", conversationTitle: "동아리", isGroupConversation: true, sender: "참여자B", text: "마지막 말", messageTime: 2 }),
    ]);
    // 보낸 이름은 가린 뒤 보내져서 가리기 전 요청을 봄
    const request = jest.spyOn(requestAiReplyModule, "requestAiReply");
    await service.summarizePasted(toConversationKey(KAKAO, "g"), "이번 주 회의는 금요일", String(target.id));
    expect(request.mock.calls[0][0].messages).toEqual([
      { sender: UNKNOWN_GROUP_SENDER, text: "이번 주 회의는 금요일" },
    ]);
    expect(calls).toHaveLength(1);
    request.mockRestore();
  });

  test("붙여 넣은 요약은 그 메시지에만 남고 대화방 AI 결과(전체 대화 요약)는 바꾸지 않는다", async () => {
    const target = row({ text: LONG, messageTime: 1 });
    const { service, aiReplies } = setupWith([target, row({ text: "마지막 말", messageTime: 2 })]);
    const summary = await service.summarizePasted(roomKey, "전체 내용", String(target.id));
    expect(await aiReplies.listByConversation(roomKey)).toEqual([]);
    const detail = await service.get(roomKey);
    expect(detail.messages.find(m => m.id === String(target.id))).toMatchObject({
      truncated: false,
      pastedSummary: summary,
    });
    expect(detail.analysis.summary).not.toBe(summary);
  });

  test("D01 안내: 마지막 메시지가 아니어도 보완하지 않은 잘린 메시지가 있으면 hasTruncated", async () => {
    const target = row({ text: LONG, messageTime: 1 });
    const { service } = setupWith([target, row({ text: "마지막 말", messageTime: 2 })]);
    const [item] = await service.list();
    expect(item.lastMessage.truncated).toBe(false);
    expect(item.hasTruncated).toBe(true);
    await service.summarizePasted(roomKey, "전체 내용", String(target.id));
    expect((await service.list())[0].hasTruncated).toBe(false);
  });
});

// #170 D04 "붙여넣기 안 하고 넘기기": "!"·D04에서 빠지고 연락 목록·원문은 그대로
describe("잘린 메시지 넘기기 (#170)", () => {
  const long = "가".repeat(500);

  test("넘기면 \"!\"·D04 목록에서 빠지고, 연락 목록·원문은 그대로, 되돌리면 다시 보임", async () => {
    const rows = [row({ conversationId: "room-1", sender: "민지", text: long, messageTime: 1_000 })];
    const service = setup(rows);
    const key = toConversationKey(KAKAO, "room-1");
    const [item] = await service.listTruncated();
    await service.skipTruncated(key, item.message.id);

    expect(await service.listTruncated()).toEqual([]);
    const [summary] = await service.list();
    expect(summary.conversation.title).toBe("민지");
    expect(summary.hasTruncated).toBe(false);
    expect((await service.get(key)).messages[0].text).toBe(long);

    await service.undoSkipTruncated(key, item.message.id);
    expect(await service.listTruncated()).toHaveLength(1);
    expect((await service.list())[0].hasTruncated).toBe(true);
  });

  test("넘긴 뒤 새로 잘린 메시지가 오면 다시 \"!\"", async () => {
    const rows = [row({ conversationId: "room-1", sender: "민지", text: long, messageTime: 1_000 })];
    const service = setup(rows);
    const key = toConversationKey(KAKAO, "room-1");
    const [item] = await service.listTruncated();
    await service.skipTruncated(key, item.message.id);
    rows.push(row({ conversationId: "room-1", sender: "민지", text: long, messageTime: 5_000 }));
    expect((await service.list())[0].hasTruncated).toBe(true);
    expect(await service.listTruncated()).toHaveLength(1);
  });
});
