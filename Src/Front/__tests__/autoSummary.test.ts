import type { StoredNotification } from "../src/native/NotificationStore";
import {
  AUTO_SUMMARY_MAX,
  createDeviceConversationService,
  toConversationKey,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  AI_ERROR_CODE,
  createKeyValueAiReplyStore,
  NETWORK_ERROR,
  runAutoSummary,
  ServiceError,
  type AiReplyRequest,
  type AiReplyService,
  type AuthUser,
  type AutoSummaryDeps,
} from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";

// #93 새 연락 자동 요약: 앱을 열 때·백그라운드 1시간마다 쌓인 대화방을 AI로 보내 결과를 저장해 둠

const KAKAO = "com.kakao.talk";
const MIN = 60_000;
let nextId = 1;
const now = Date.now();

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
  text: "주말에 볼 수 있어?",
  isGroupConversation: false,
  messageTime: now - 10 * MIN,
  savedAt: now - 10 * MIN,
  ...over,
});

const fakeSource = (rows: StoredNotification[]) => {
  const listeners = new Set<() => void>();
  const source: DeviceMessageSource = {
    getNotifications: async () => [...rows].reverse(),
    getConversationMessages: async (pkg, id) =>
      rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
    onSaved: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { source, rows };
};

// 응답은 기다림 없이 바로 (mock AI의 0.8초 지연 없이). 형식은 지금 서버 응답(#65)과 같음
const fastReply = async (req: AiReplyRequest) => ({
  summary: `요약: ${req.text.split("\n").pop()}`,
  needsDecision: false,
  replies: (["SHORT", "WARM", "POLITE"] as const).map(tone => ({ tone, text: `${tone} 답장` })),
});

const spyAi = (fail?: (req: AiReplyRequest, index: number) => Error | null) => {
  const calls: AiReplyRequest[] = [];
  const ai: AiReplyService = {
    reply: async req => {
      calls.push(req);
      const error = fail?.(req, calls.length - 1);
      if (error) throw error;
      return fastReply(req);
    },
  };
  return { ai, calls };
};

const setup = (rows: StoredNotification[], ai: AiReplyService) => {
  const storage = createMemoryStorage();
  const { source } = fakeSource(rows);
  const service = createDeviceConversationService({
    source,
    storage,
    ai,
    aiReplies: createKeyValueAiReplyStore(storage),
  });
  return service;
};

const key = (room: string) => toConversationKey(KAKAO, room);

beforeEach(() => {
  nextId = 1;
});

describe("summarizePending (기기 연락)", () => {
  test("요약이 없는 대화방을 최근 연락부터 보내고, 대화방을 열면 기다리지 않고 요약이 있다", async () => {
    const { ai, calls } = spyAi();
    const service = setup(
      [
        row({ conversationId: "old", conversationTitle: "준호", sender: "준호", text: "생일 축하해!", messageTime: now - 50 * MIN }),
        row({ conversationId: "new", conversationTitle: "민지", sender: "민지", messageTime: now - 5 * MIN }),
      ],
      ai
    );

    const result = await service.summarizePending();

    expect(result).toEqual({ sent: 2, failed: 0, remaining: 0 });
    expect(calls).toHaveLength(2);
    // 최근 연락(민지)이 먼저. 이름은 가려서 보냄
    expect(calls[0].text).not.toContain("민지");
    const detail = await service.get(key("new"));
    expect(detail.analysis.status).toBe("done"); // 열어도 다시 보내지 않음
    expect(detail.analysis.summary).toBeTruthy();
    await service.analyze(key("new"));
    expect(calls).toHaveLength(2);
  });

  test("이미 요약한 대화방은 새 메시지가 오기 전까지 다시 보내지 않고, 새 메시지가 오면 다시 보냄", async () => {
    const { ai, calls } = spyAi();
    const rows = [row({ conversationId: "a", messageTime: now - 30 * MIN })];
    const service = setup(rows, ai);

    await service.summarizePending();
    expect(await service.summarizePending()).toEqual({ sent: 0, failed: 0, remaining: 0 });
    expect(calls).toHaveLength(1);

    rows.push(row({ conversationId: "a", text: "몇 시가 좋아?", messageTime: Date.now() + 1 }));
    expect((await service.summarizePending()).sent).toBe(1);
    expect(calls).toHaveLength(2);
  });

  test("보내지 않는 대화: 7일보다 오래된 대화, 안내 문구만 있는 대화, 기관·번호 발신자, 답장·확인한 뒤 새 메시지가 없는 대화", async () => {
    const { ai, calls } = spyAi();
    const service = setup(
      [
        row({ conversationId: "old", messageTime: now - 8 * 24 * 60 * MIN }),
        row({ conversationId: "photo", text: "사진을 보냈습니다.", isPlaceholder: true }),
        row({ conversationId: "bank", conversationTitle: "국민건강보험", sender: "국민건강보험", text: "[국민건강보험] 고지서가 발송되었습니다." }),
        row({ conversationId: "done", messageTime: now - 20 * MIN }),
      ],
      ai
    );
    await service.markReplied(key("done"));

    expect(await service.summarizePending()).toEqual({ sent: 0, failed: 0, remaining: 0 });
    expect(calls).toHaveLength(0);
  });

  test("마지막이 내 메시지(#91 from_me)인 대화는 보내지 않고, 상대가 다시 보내면 보냄", async () => {
    const { ai, calls } = spyAi();
    const rows = [
      row({ conversationId: "a", messageTime: now - 30 * MIN }),
      row({ conversationId: "a", sender: "나", fromMe: true, text: "좋아!", messageTime: now - 20 * MIN }),
    ];
    const service = setup(rows, ai);

    expect(await service.summarizePending()).toEqual({ sent: 0, failed: 0, remaining: 0 });
    expect(calls).toHaveLength(0);

    rows.push(row({ conversationId: "a", text: "몇 시가 좋아?", messageTime: now - 10 * MIN }));
    expect((await service.summarizePending()).sent).toBe(1);
  });

  test("분석을 끈 대화방(D02)과 분석을 끈 친구 계정의 1:1(06 E03)은 보내지 않고, 단톡은 보냄", async () => {
    const { ai, calls } = spyAi();
    const storage = createMemoryStorage();
    const service = createDeviceConversationService({
      source: fakeSource([
        row({ conversationId: "minji", messageTime: now - 5 * MIN }),
        row({ conversationId: "off", conversationTitle: "준호", sender: "준호", messageTime: now - 6 * MIN }),
        row({ conversationId: "group", conversationTitle: "동아리", sender: "서연", isGroupConversation: true, messageTime: now - 7 * MIN }),
      ]).source,
      storage,
      ai,
      aiReplies: createKeyValueAiReplyStore(storage),
      friendLinks: async () => ({
        persons: [{ id: "p-minji", displayName: "민지", isFriend: true, frozen: false }],
        accounts: [{ id: "name:민지", personId: "p-minji" }],
        analysisOff: ["name:민지"],
      }),
    });
    await service.setAnalysisOffIds([key("off")]);

    expect(await service.summarizePending()).toEqual({ sent: 1, failed: 0, remaining: 0 });
    expect(calls).toHaveLength(1);
    expect((await service.get(key("group"))).analysis.summary).toBeTruthy();
  });

  test(`한 번에 최대 ${AUTO_SUMMARY_MAX}개(서버 분당 한도 아래), 남은 것은 다음 차례에`, async () => {
    const { ai, calls } = spyAi();
    const rows = Array.from({ length: AUTO_SUMMARY_MAX + 2 }, (_, i) =>
      row({ conversationId: `r${i}`, conversationTitle: `친구${i}`, sender: `친구${i}`, messageTime: now - (i + 1) * MIN })
    );
    const service = setup(rows, ai);

    expect(await service.summarizePending()).toEqual({ sent: AUTO_SUMMARY_MAX, failed: 0, remaining: 2 });
    expect(await service.summarizePending()).toEqual({ sent: 2, failed: 0, remaining: 0 });
    expect(calls).toHaveLength(AUTO_SUMMARY_MAX + 2);
  });

  test("한도 초과(429)·오프라인이면 나머지를 보내지 않고 멈춤, 다른 실패는 건너뛰고 계속", async () => {
    const rows = ["a", "b", "c"].map((id, i) =>
      row({ conversationId: id, conversationTitle: id, sender: id, messageTime: now - (i + 1) * MIN })
    );

    const limited = spyAi((_, i) =>
      i === 1 ? new ServiceError(AI_ERROR_CODE.rateLimited, "한도") : null
    );
    expect(await setup(rows, limited.ai).summarizePending()).toEqual({
      sent: 1,
      failed: 0,
      remaining: 2,
      stoppedBy: "rateLimited",
    });

    const offline = spyAi(() => new ServiceError(NETWORK_ERROR, "오프라인"));
    expect(await setup(rows, offline.ai).summarizePending()).toEqual({
      sent: 0,
      failed: 0,
      remaining: 3,
      stoppedBy: "offline",
    });

    const flaky = spyAi((_, i) => (i === 0 ? new ServiceError("AI_UPSTREAM_UNAVAILABLE", "잠시") : null));
    expect(await setup(rows, flaky.ai).summarizePending()).toEqual({ sent: 2, failed: 1, remaining: 0 });
  });

  test("동시에 불러도 한 번만 돌고, 결과가 저장되면 목록 구독자에게 알림", async () => {
    const { ai, calls } = spyAi();
    const service = setup([row({ conversationId: "a" })], ai);
    const changed = jest.fn();
    const unsubscribe = service.onChange(changed);

    const [first, second] = await Promise.all([
      service.summarizePending(),
      service.summarizePending(),
    ]);
    expect(first).toEqual(second);
    expect(calls).toHaveLength(1);
    // #191: 시작할 때("요약 중" 표시) 한 번 + 한 건 끝날 때마다 한 번 (예전에는 묶음 끝에 한 번)
    expect(changed).toHaveBeenCalledTimes(2);

    unsubscribe();
  });
});

// #191 요약 중 표시: 보내는 중·이번 차례를 기다리는 대화방은 summarizing, 끝나면 빠짐
describe("요약 중 표시 (#191)", () => {
  // 테스트가 직접 끝내는 AI 응답 (시간에 기대지 않음)
  const controlledAi = () => {
    const calls: { req: AiReplyRequest; resolve: () => void; reject: (e: Error) => void }[] = [];
    const ai: AiReplyService = {
      reply: req =>
        new Promise((resolve, reject) => {
          calls.push({ req, resolve: () => resolve(fastReply(req) as never), reject });
        }),
    };
    return { ai, calls };
  };
  // 조건이 맞을 때까지 이벤트 루프를 한 바퀴씩 돌림 (서비스 안 await 개수에 기대지 않음, 실제 시간도 기다리지 않음)
  // 서비스는 AI 응답 말고는 타이머가 없어 한 바퀴(setImmediate)마다 쌓인 마이크로태스크가 모두 끝남
  const turn = () => new Promise<void>(resolve => setImmediate(resolve));
  const flush = async (until: () => boolean, what = "조건") => {
    for (let i = 0; i < 1000 && !until(); i++) await turn();
    if (!until()) throw new Error(`${what}: 맞지 않았습니다`);
  };
  // 기다릴 조건을 밖에서 볼 수 없을 때(겹친 요청이 inFlight에 붙는 것): 몇 바퀴 더
  const settle = async (turns = 20) => {
    for (let i = 0; i < turns; i++) await turn();
  };
  const summarizingOf = async (service: ReturnType<typeof setup>) =>
    Object.fromEntries((await service.list()).map(s => [s.conversation.title, !!s.summarizing]));
  const rooms = (ids: string[]) =>
    ids.map((id, i) => row({ conversationId: id, conversationTitle: id, sender: id, messageTime: now - (i + 1) * MIN }));

  test("실행 중에는 대상 모두 요약 중, 한 건 끝날 때마다 알림이 오고 그 대화방만 요약본이 되며 표시가 빠진다", async () => {
    const { ai, calls } = controlledAi();
    const service = setup(rooms(["a", "b"]), ai);
    const changed = jest.fn();
    service.onChange(changed);

    const run = service.summarizePending();
    await flush(() => calls.length === 1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(await summarizingOf(service)).toEqual({ a: true, b: true });

    calls[0].resolve();
    await flush(() => calls.length === 2);
    expect(changed).toHaveBeenCalledTimes(2);
    expect(await summarizingOf(service)).toEqual({ a: false, b: true });
    const a = (await service.list()).find(s => s.conversation.title === "a")!;
    expect(a.analysis.summary).toBeTruthy();

    calls[1].resolve();
    expect(await run).toEqual({ sent: 2, failed: 0, remaining: 0 });
    expect(changed).toHaveBeenCalledTimes(3);
    expect(await summarizingOf(service)).toEqual({ a: false, b: false });
    expect(calls).toHaveLength(2); // AI 요청 횟수는 예전과 같음
  });

  test("실패한 건은 표시가 빠지고 원문 그대로, 다음 건은 계속", async () => {
    const { ai, calls } = controlledAi();
    const service = setup(rooms(["a", "b"]), ai);

    const run = service.summarizePending();
    await flush(() => calls.length === 1);
    calls[0].reject(new ServiceError("AI_UPSTREAM_UNAVAILABLE", "잠시"));
    await flush(() => calls.length === 2);
    const a = (await service.list()).find(s => s.conversation.title === "a")!;
    expect(a.summarizing).toBeUndefined();
    expect(a.analysis.summary).toBeUndefined();
    expect(await summarizingOf(service)).toEqual({ a: false, b: true });

    calls[1].resolve();
    expect(await run).toEqual({ sent: 1, failed: 1, remaining: 0 });
  });

  test.each([
    ["rateLimited", () => new ServiceError(AI_ERROR_CODE.rateLimited, "한도")],
    ["offline", () => new ServiceError(NETWORK_ERROR, "오프라인")],
  ])("%s로 멈추면 남은 대화방 표시가 모두 빠진다", async (_, error) => {
    const { ai, calls } = controlledAi();
    const service = setup(rooms(["a", "b", "c"]), ai);
    const changed = jest.fn();
    service.onChange(changed);

    const run = service.summarizePending();
    await flush(() => calls.length === 1);
    calls[0].reject(error());
    expect((await run).remaining).toBe(3);
    expect(await summarizingOf(service)).toEqual({ a: false, b: false, c: false });
    expect(changed).toHaveBeenCalledTimes(2); // 시작 + 남은 표시를 지울 때
    expect(calls).toHaveLength(1);
  });

  test(`이번 실행에 못 들어간 ${AUTO_SUMMARY_MAX + 1}번째, 분석을 끈 대화방, 기관·번호 발신 문자는 표시가 없다`, async () => {
    const { ai, calls } = controlledAi();
    const ids = Array.from({ length: AUTO_SUMMARY_MAX + 1 }, (_, i) => `r${i}`);
    const service = setup(
      [
        ...rooms(ids),
        row({ conversationId: "off", conversationTitle: "off", sender: "off", messageTime: now - 30 * MIN }),
        row({ packageName: "com.samsung.android.messaging", appName: "메시지", conversationId: "sms-num", conversationTitle: "1588-1234", sender: "1588-1234", text: "[Web발신] 주문하신 상품이 출발했습니다", messageTime: now - 31 * MIN }),
        row({ packageName: "com.samsung.android.messaging", appName: "메시지", conversationId: "sms-bank", conversationTitle: "국민은행", sender: "국민은행", text: "고객님 내일 점검이 있습니다", messageTime: now - 32 * MIN }),
      ],
      ai
    );
    await service.setAnalysisOffIds([key("off")]);

    const run = service.summarizePending();
    await flush(() => calls.length === 1);
    const shown = (await service.list({ includeAnalysisOff: true })).filter(s => s.summarizing);
    expect(shown.map(s => s.conversation.title).sort()).toEqual(ids.slice(0, AUTO_SUMMARY_MAX).sort());

    for (let i = 0; i < AUTO_SUMMARY_MAX; i++) {
      await flush(() => calls.length === i + 1);
      calls[i].resolve();
    }
    expect((await run).remaining).toBe(1);
    expect((await service.list()).some(s => s.summarizing)).toBe(false);
  });

  test("알림 구독자가 던져도 실행은 이어 가고 표시가 비워지며, 다음 실행이 새로 돈다", async () => {
    const { ai, calls } = controlledAi();
    const rows = rooms(["a", "b"]);
    const service = setup(rows, ai);
    // 구독자 하나가 계속 던짐 (화면 쪽 오류). 다른 구독자는 그대로 알림을 받아야 함
    const other = jest.fn();
    let count = 0;
    service.onChange(() => {
      count += 1;
      throw new Error("구독자 오류 " + count);
    });
    service.onChange(other);
    const run = service.summarizePending();
    await flush(() => calls.length === 1);
    expect(await summarizingOf(service)).toEqual({ a: true, b: true });
    calls[0].resolve();
    await flush(() => calls.length === 2, "두 번째 건");
    calls[1].resolve();
    expect(await run).toEqual({ sent: 2, failed: 0, remaining: 0 });
    expect(await summarizingOf(service)).toEqual({ a: false, b: false });
    expect(other).toHaveBeenCalledTimes(3); // 시작 + 두 건

    // 다음 실행이 막히지 않음: 새 메시지가 오면 새로 보냄
    rows.push(row({ conversationId: "a", conversationTitle: "a", sender: "a", text: "하나 더", messageTime: Date.now() + 1 }));
    const next = service.summarizePending();
    await flush(() => calls.length === 3, "다음 실행");
    calls[2].resolve();
    expect((await next).sent).toBe(1);
  });

  test("대화방을 열 때(analyze) 보내는 동안 요약 중이고, 끝나면 빠진다", async () => {
    const { ai, calls } = controlledAi();
    const service = setup(rooms(["a"]), ai);

    const analyzing = service.analyze(key("a"));
    await flush(() => calls.length === 1);
    expect(await summarizingOf(service)).toEqual({ a: true });
    const detail = await service.get(key("a"));
    expect(detail.summarizing).toBe(true);
    expect(detail.sessions[0].summarizing).toBe(true);

    calls[0].resolve();
    expect((await analyzing).status).toBe("done");
    expect(await summarizingOf(service)).toEqual({ a: false });
    expect((await service.get(key("a"))).sessions[0].summarizing).toBeUndefined();
  });

  test("analyze가 실패해도 표시가 빠진다", async () => {
    const { ai, calls } = controlledAi();
    const service = setup(rooms(["a"]), ai);
    const analyzing = service.analyze(key("a"));
    await flush(() => calls.length === 1);
    calls[0].reject(new ServiceError("AI_UPSTREAM_UNAVAILABLE", "잠시"));
    expect((await analyzing).status).toBe("failed");
    expect(await summarizingOf(service)).toEqual({ a: false });
  });

  test("analyze와 자동 요약이 같은 대화방을 함께 다뤄도 요청은 한 번이고, 둘 다 끝나야 표시가 빠진다", async () => {
    const { ai, calls } = controlledAi();
    const service = setup(rooms(["a"]), ai);

    const run = service.summarizePending();
    await flush(() => calls.length === 1);
    const analyzing = service.analyze(key("a"));
    await settle();
    expect(calls).toHaveLength(1); // 같은 요청을 함께 기다림 (inFlight)
    expect(await summarizingOf(service)).toEqual({ a: true });

    calls[0].resolve();
    await Promise.all([run, analyzing]);
    expect(await summarizingOf(service)).toEqual({ a: false });
    expect(calls).toHaveLength(1);
  });
});

describe("runAutoSummary (앱 열기·백그라운드)", () => {
  const user: AuthUser = {
    id: "u1",
    loginId: "malssiat",
    name: "김민지",
  } as AuthUser;

  const deps = (over: Partial<Record<string, unknown>> = {}) => {
    let userId: string | null = (over.userId as string | null) ?? null;
    const summarizePending = jest.fn(async () => ({ sent: 1, failed: 0, remaining: 0 }));
    const restoreSession = jest.fn(async () => {
      if (over.restoreFails) throw new ServiceError(NETWORK_ERROR, "오프라인");
      return user;
    });
    const setUserName = jest.fn();
    const d: AutoSummaryDeps = {
      conversation: { summarizePending },
      auth: { restoreSession },
      tokens: {
        get: () => null,
        load: async () =>
          over.noToken ? null : { accessToken: "a", refreshToken: "r" } as never,
      },
      userStorage: {
        getUserId: () => userId,
        setUserId: id => {
          userId = id;
        },
      },
      maskNames: { setUserName },
    };
    return { d, summarizePending, restoreSession, setUserName, getUserId: () => userId };
  };

  test("앱이 켜져 있어 사용자가 정해져 있으면 세션 복구 없이 바로 보냄", async () => {
    const { d, summarizePending, restoreSession } = deps({ userId: "u1" });
    expect(await runAutoSummary(d)).toEqual({
      status: "done",
      result: { sent: 1, failed: 0, remaining: 0 },
    });
    expect(restoreSession).not.toHaveBeenCalled();
    expect(summarizePending).toHaveBeenCalledTimes(1);
  });

  test("화면 없이 깨어나면 저장된 토큰으로 세션을 복구해 사용자 저장소·마스킹 이름을 맞춘 뒤 보냄", async () => {
    const { d, summarizePending, setUserName, getUserId } = deps();
    expect((await runAutoSummary(d)).status).toBe("done");
    expect(getUserId()).toBe("u1");
    expect(setUserName).toHaveBeenCalledWith("김민지");
    expect(summarizePending).toHaveBeenCalledTimes(1);
  });

  test("로그인하지 않았거나 세션 복구에 실패하면 보내지 않음", async () => {
    const noToken = deps({ noToken: true });
    expect(await runAutoSummary(noToken.d)).toEqual({ status: "signedOut" });
    expect(noToken.summarizePending).not.toHaveBeenCalled();

    const offline = deps({ restoreFails: true });
    expect(await runAutoSummary(offline.d)).toEqual({ status: "signedOut" });
    expect(offline.summarizePending).not.toHaveBeenCalled();
    expect(offline.getUserId()).toBeNull();
  });

  test("요약 중 오류가 나도 앱을 멈추지 않음", async () => {
    const { d, summarizePending } = deps({ userId: "u1" });
    summarizePending.mockRejectedValueOnce(new Error("DB"));
    expect(await runAutoSummary(d)).toEqual({ status: "failed" });
  });
});
