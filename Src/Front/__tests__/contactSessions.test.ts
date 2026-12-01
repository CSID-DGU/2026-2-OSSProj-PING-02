import type { StoredNotification } from "../src/native/NotificationStore";
import {
  createDeviceConversationService,
  splitSessions,
  toConversationKey,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  type AiReplyRequest,
  type AiReplyService,
  type SavedAiReply,
} from "../src/services";
import { createMockReminderService } from "../src/services/reminder/ReminderService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";

// #143 D03 세션: AI가 한 번에 요약한 메시지 묶음마다 카드 + 답장하기, 세션마다 끝내기·미루기,
// 앱에서 보낸 내 답장은 다음 요약의 참고 메시지로만

const KAKAO = "com.kakao.talk";
const KEY = toConversationKey(KAKAO, "room-1");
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

const setup = (rows: StoredNotification[]) => {
  const calls: AiReplyRequest[] = [];
  const base = createMockAiReplyService();
  const ai: AiReplyService = {
    reply: async req => {
      calls.push(req);
      return base.reply(req);
    },
  };
  const storage = createMemoryStorage();
  const reminders = createMockReminderService();
  const aiReplies = createKeyValueAiReplyStore(storage);
  const service = createDeviceConversationService({
    source: fakeSource(rows),
    storage,
    ai,
    aiReplies,
    reminders,
  });
  return { service, calls, reminders, aiReplies };
};

// 저장된 AI 결과(지금 시각)보다 앞선 메시지로 세션을 만들고, 뒤에 온 메시지는 새 세션
const HOUR = 60 * 60_000;
const t0 = Date.now() - 5 * HOUR;

/** 앞서 (1시간 묶음으로) 받아 둔 요약 하나: lastMessageTime까지 봄 */
const earlierSummary = (lastMessageTime: number): SavedAiReply => ({
  id: `saved-${lastMessageTime}`,
  conversationId: KEY,
  createdAt: lastMessageTime + 60_000,
  lastMessageTime,
  relation: "FRIEND",
  needsDecision: false,
  summary: "토요일에 놀러 오라고 했어요",
  replies: [
    { tone: "SHORT", text: "좋아!" },
    { tone: "WARM", text: "불러줘서 고마워, 갈게!" },
    { tone: "POLITE", text: "초대해 줘서 고마워요" },
  ],
});

/** 첫 세션(앞서 요약함) 2개 메시지 + 둘째 세션(대화방을 열어 요약) 1개 메시지 */
const twoSessions = async () => {
  const rows = [
    row({ text: "토요일에 놀러 올래?", messageTime: t0 }),
    row({ text: "답 천천히 줘", messageTime: t0 + 1_000 }),
    row({ text: "그리고 과제 마감 언제야?", messageTime: t0 + 2 * HOUR }),
  ];
  const ctx = setup(rows);
  await ctx.aiReplies.save(earlierSummary(t0 + 1_000));
  await ctx.service.analyze(KEY);
  return { ...ctx, rows };
};

beforeEach(() => {
  nextId = 1;
});

describe("세션 나누기 (splitSessions)", () => {
  const rows = [1, 2, 3, 4, 5].map(i => row({ text: `m${i}`, messageTime: i * 1_000 }));
  const texts = (segments: ReturnType<typeof splitSessions>) =>
    segments.map(s => s.rows.map(r => r.text));

  test("경계(요약이 본 마지막 시각) 사이가 세션 하나, 마지막 경계 뒤는 요약 전 세션", () => {
    const segments = splitSessions(rows, [2_000, 4_000]);
    expect(texts(segments)).toEqual([["m1", "m2"], ["m3", "m4"], ["m5"]]);
    expect(segments.map(s => s.until)).toEqual([2_000, 4_000, undefined]);
  });

  test("경계가 없으면 전부 한 세션, 같은 경계가 겹쳐도 한 번만", () => {
    expect(texts(splitSessions(rows, []))).toEqual([["m1", "m2", "m3", "m4", "m5"]]);
    expect(texts(splitSessions(rows, [3_000, 3_000]))).toEqual([["m1", "m2", "m3"], ["m4", "m5"]]);
  });

  test("상대 메시지가 없는 묶음(내 메시지뿐)은 세션이 아님", () => {
    const withMine = [...rows, row({ fromMe: true, sender: "나", text: "응", messageTime: 6_000 })];
    expect(texts(splitSessions(withMine, [5_000]))).toEqual([["m1", "m2", "m3", "m4", "m5"]]);
  });
});

describe("D03 세션 카드 (get().sessions)", () => {
  test("요약 단위마다 세션, 최근 순, 원문·요약은 그 세션 것만", async () => {
    const { service } = await twoSessions();
    const { sessions } = await service.get(KEY);

    expect(sessions.map(s => s.messages.map(m => m.text))).toEqual([
      ["그리고 과제 마감 언제야?"],
      ["토요일에 놀러 올래?", "답 천천히 줘"],
    ]);
    sessions.forEach(s => expect(s.analysis.status).toBe("done"));
    expect(sessions[0].analysis.summary).toBeTruthy();
    expect(sessions[1].analysis.summary).toBe("토요일에 놀러 오라고 했어요");
  });

  test("세션 하나를 답장함 → 그 카드만 빠지고 목록은 아직 답장 필요", async () => {
    const { service } = await twoSessions();
    const [newest, older] = (await service.get(KEY)).sessions;

    await service.markReplied(KEY, older.id);

    expect((await service.get(KEY)).sessions.map(s => s.id)).toEqual([newest.id]);
    const [item] = await service.list();
    expect(item.analysis.needsReply).toBe(true);
    expect(item.replied).toBe(false);
  });

  test("이번에는 답장하지 않기(확인함)로 남은 세션을 모두 끝내면 답장 필요가 풀린다", async () => {
    const { service } = await twoSessions();
    for (const s of (await service.get(KEY)).sessions) {
      await service.markChecked(KEY, s.id);
    }

    expect((await service.get(KEY)).sessions).toEqual([]);
    const [item] = await service.list();
    expect(item.analysis.needsReply).toBe(false);
    expect(item.replied).toBe(true);
  });

  test("세션 없이 답장함(예전 기록·단톡)은 지금까지 온 연락 전부를 끝낸다", async () => {
    const { service } = await twoSessions();
    await service.markReplied(KEY);
    expect((await service.get(KEY)).sessions).toEqual([]);
  });

  test("끝낸 세션 뒤에 온 메시지는 새 세션이고, AI에는 새 메시지만 + 앞 대화는 참고로", async () => {
    const rows = [row({ text: "밥 먹자", messageTime: t0 })];
    const { service, calls } = setup(rows);
    // 요약하기 전에 끝냄 (자동 요약 전에 "이번에는 답장하지 않기")
    const [first] = (await service.get(KEY)).sessions;
    await service.markChecked(KEY, first.id);

    rows.push(row({ text: "알겠어 ㅜㅜ", messageTime: t0 + HOUR }));
    const { sessions } = await service.get(KEY);
    expect(sessions.map(s => s.messages.map(m => m.text))).toEqual([["알겠어 ㅜㅜ"]]);

    await service.analyze(KEY);
    expect(calls).toHaveLength(1);
    expect(calls[0].text).toContain("알겠어");
    expect(calls[0].text).not.toContain("밥 먹자");
    expect(calls[0].context).toContain("밥 먹자");
  });

  test("앞 세션의 답장 후보는 그 세션 요약 때 받은 것을 다시 씀 (AI를 다시 부르지 않음)", async () => {
    const { service, calls } = await twoSessions();
    const [, older] = (await service.get(KEY)).sessions;

    const candidates = await service.getReplyCandidates(KEY, {
      tone: "short",
      sessionId: older.id,
    });

    expect(candidates.map(c => c.text)).toEqual([
      "좋아!",
      "불러줘서 고마워, 갈게!",
      "초대해 줘서 고마워요",
    ]);
    // 둘째 세션을 열 때 한 번만 보냄
    expect(calls).toHaveLength(1);
  });
});

describe("세션마다 나중에 답하기", () => {
  test("고른 세션만 미루고, 알림은 대화방마다 가장 이른 시각 하나", async () => {
    const { service, reminders } = await twoSessions();
    const [newest, older] = (await service.get(KEY)).sessions;
    const later = new Date(Date.now() + 2 * 24 * HOUR).toISOString();
    const sooner = new Date(Date.now() + 24 * HOUR).toISOString();

    await service.deferReply(KEY, later, newest.id);
    await service.deferReply(KEY, sooner, older.id);

    const detail = await service.get(KEY);
    expect(detail.sessions.map(s => s.deferred?.remindAt)).toEqual([later, sooner]);
    expect(detail.deferred?.remindAt).toBe(sooner);
    expect(reminders.scheduled.get(KEY)).toBe(sooner);

    // 앞 세션을 끝내면 남은 세션 시각으로 다시 예약, 모두 끝내면 지움
    await service.markReplied(KEY, older.id);
    expect(reminders.scheduled.get(KEY)).toBe(later);
    await service.cancelDeferred(KEY, newest.id);
    expect(reminders.scheduled.has(KEY)).toBe(false);
    expect((await service.get(KEY)).sessions[0].deferred).toBeUndefined();
  });
});

describe("앱에서 보낸 내 답장 (참고 메시지로만)", () => {
  test("알림에 잡히지 않은 내 답장을 다음 요약의 참고 메시지에 '나'로 넣음", async () => {
    const rows = [row({ text: "밥 먹자", messageTime: t0 })];
    const { service, calls } = setup(rows);
    await service.analyze(KEY);
    const [first] = (await service.get(KEY)).sessions;
    await service.recordSentReply(KEY, "미안 이번엔 어려워");
    await service.markReplied(KEY, first.id);

    rows.push(row({ text: "알겠어 ㅜㅜ", messageTime: Date.now() + 1_000 }));
    // 화면 원문에는 보이지 않음
    expect((await service.get(KEY)).sessions[0].messages.map(m => m.text)).toEqual(["알겠어 ㅜㅜ"]);
    await service.analyze(KEY);

    expect(calls[1].text).not.toContain("미안 이번엔 어려워");
    expect(calls[1].context).toMatch(/나: 미안 이번엔 어려워/);
  });

  test("아직 보내지 않았어요면 지우고, 메신저가 알림으로 다시 보내 준 답장은 한 줄로", async () => {
    const rows = [row({ text: "밥 먹자", messageTime: t0 })];
    const { service, calls } = setup(rows);
    await service.analyze(KEY);
    await service.recordSentReply(KEY, "보낼까 말까");
    await service.forgetSentReply(KEY);
    await service.recordSentReply(KEY, "미안 이번엔 어려워");
    const sentAt = Date.now();
    rows.push(
      row({ sender: "나", fromMe: true, text: "미안 이번엔 어려워", messageTime: sentAt }),
      row({ text: "알겠어 ㅜㅜ", messageTime: sentAt + 1_000 })
    );

    await service.analyze(KEY);

    // 알림에 잡힌 내 답장은 새 메시지로 이미 가므로 남겨 둔 답장을 참고에 또 넣지 않음
    const sentText = `${calls[1].text}\n${calls[1].context ?? ""}`;
    expect(sentText).not.toContain("보낼까 말까");
    expect(sentText.match(/미안 이번엔 어려워/g)).toHaveLength(1);
  });

  test("원문 지금 삭제와 함께 지움", async () => {
    const rows = [row({ text: "밥 먹자", messageTime: t0 })];
    const { service, calls } = setup(rows);
    await service.analyze(KEY);
    await service.recordSentReply(KEY, "미안 이번엔 어려워");
    await service.clearSentReplies();
    rows.push(row({ text: "알겠어 ㅜㅜ", messageTime: Date.now() + 1_000 }));

    await service.analyze(KEY);

    expect(calls[1].context ?? "").not.toContain("미안");
  });
});

describe("장문 안내는 끝나지 않은 세션 기준 (D01·D03·D04)", () => {
  const LONG = "가".repeat(120);

  test("장문 뒤에 짧은 메시지가 와도 남고, 그 세션을 끝내면 사라짐", async () => {
    const rows = [
      row({ text: LONG, messageTime: t0 }),
      row({ text: "답 줘", messageTime: t0 + 1_000 }),
    ];
    const { service } = setup(rows);

    const [item] = await service.list();
    expect(item.lastMessage.truncated).toBe(false);
    expect(item.hasTruncated).toBe(true);
    expect(await service.listTruncated()).toHaveLength(1);

    const [session] = (await service.get(KEY)).sessions;
    await service.markChecked(KEY, session.id);

    expect((await service.list())[0].hasTruncated).toBe(false);
    expect((await service.get(KEY)).hasTruncated).toBe(false);
    expect(await service.listTruncated()).toEqual([]);
    expect(await service.listTruncated(KEY)).toEqual([]);
  });

  test("내가 보낸 장문은 안내하지 않음", async () => {
    const rows = [
      row({ text: "밥 먹자", messageTime: t0 }),
      row({ sender: "나", fromMe: true, text: LONG, messageTime: t0 + 1_000 }),
      row({ text: "ㅇㅋ", messageTime: t0 + 2_000 }),
    ];
    const { service } = setup(rows);
    expect((await service.list())[0].hasTruncated).toBe(false);
  });
});
