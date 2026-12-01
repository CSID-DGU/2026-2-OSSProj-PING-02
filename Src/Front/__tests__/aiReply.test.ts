import {
  AI_ERROR_CODE,
  AI_STANCES,
  AI_TONES,
  createMockAiReplyService,
  NETWORK_ERROR,
  TIMEOUT_ERROR,
  classifyNeedsDecision,
  classifyRelation,
  relationFromNote,
  createHttpAiReplyService,
  createKeyValueAiReplyStore,
  maskConversation,
  parseAiReplyResponse,
  requestAiReply,
  ServiceError,
  toLines,
  AI_MAX_CONTEXT_CHARS,
  AI_MAX_INPUT_CHARS,
  type AiReplyRequest,
  type AiReplyService,
} from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";

const relationOf = (senderName: string, texts: string[] = []) =>
  classifyRelation({ senderName, texts }).value;
const decisionOf = (...texts: string[]) => classifyNeedsDecision(texts).value;

describe("relation 규칙", () => {
  test("기관·번호 발신자·광고 문자는 INSTITUTION", () => {
    expect(relationOf("1588-0000")).toBe("INSTITUTION");
    expect(relationOf("국민건강보험공단")).toBe("INSTITUTION");
    expect(relationOf("민수", ["[Web발신] 고객님 택배가 도착했습니다"])).toBe(
      "INSTITUTION"
    );
  });

  test("호칭·직함이나 존댓말을 쓰는 상대는 SUPERIOR", () => {
    expect(relationOf("김팀장님", ["내일 보고서 줘"])).toBe("SUPERIOR");
    expect(relationOf("박교수")).toBe("SUPERIOR");
    expect(relationOf("지은", ["안녕하세요", "내일 시간 괜찮으세요?"])).toBe(
      "SUPERIOR"
    );
  });

  test("그 밖에는 FRIEND", () => {
    expect(relationOf("민수", ["야 뭐해", "밥 먹었어?"])).toBe("FRIEND");
  });
});

// #102 말투 결정 순서: 기관 → 관계 칩 직장 → 내 말투 → 상대 호칭·존댓말 → 반말
describe("말투 결정 순서 (#102)", () => {
  const classify = (input: Parameters<typeof classifyRelation>[0]) =>
    classifyRelation(input);

  test("1. 기관은 직장 칩·내 존댓말보다 먼저 INSTITUTION", () => {
    expect(
      classify({ relation: "work", senderName: "1588-0000", texts: [], myTexts: ["네 알겠습니다"] }).value
    ).toBe("INSTITUTION");
    expect(
      classify({ relation: "work", senderName: "민수", texts: ["[Web발신] 인증번호 1234"] }).value
    ).toBe("INSTITUTION");
  });

  test("2. 관계 칩이 직장이면 내가 반말을 써도 SUPERIOR", () => {
    const result = classify({
      relation: "work",
      senderName: "민수",
      texts: ["야 뭐해"],
      myTexts: ["응 나 집이야", "밥 먹었어?"],
    });
    expect(result).toEqual({ value: "SUPERIOR", reason: "관계 칩 직장" });
  });

  test("직장이 아닌 칩은 말투를 정하지 않는다", () => {
    expect(classify({ relation: "family", senderName: "엄마", texts: ["밥 먹었니"] }).value).toBe("FRIEND");
    expect(classify({ relation: "friend", senderName: "지은", texts: ["안녕하세요"] }).value).toBe("SUPERIOR");
  });

  test("3. 내가 보낸 메시지 말투를 따른다 (존댓말이 절반 넘으면 SUPERIOR)", () => {
    expect(
      classify({ senderName: "민수", texts: ["야 뭐해"], myTexts: ["안녕하세요", "내일 뵐게요"] }).value
    ).toBe("SUPERIOR");
    // 절반이면 넘지 않으므로 반말
    expect(
      classify({ senderName: "민수", texts: [], myTexts: ["네 알겠어요", "그래 내일 봐"] }).value
    ).toBe("FRIEND");
  });

  test("3. 내 반말이 상대 호칭·상대 존댓말보다 먼저다", () => {
    expect(
      classify({ senderName: "서연 선배", texts: ["내일 시간 괜찮으세요?"], myTexts: ["응 괜찮아"] })
    ).toEqual({ value: "FRIEND", reason: "내가 반말을 씀" });
  });

  test("한글 음절이 없는 내 메시지(ㅋㅋ·이모티콘·링크)만 있으면 4·5단계로", () => {
    const mine = ["ㅋㅋㅋ", "👍", "https://example.com/a"];
    expect(classify({ senderName: "박팀장님", texts: ["보고서 줘"], myTexts: mine })).toEqual({
      value: "SUPERIOR",
      reason: "호칭·직함",
    });
    expect(classify({ senderName: "지은", texts: ["안녕하세요"], myTexts: mine })).toEqual({
      value: "SUPERIOR",
      reason: "상대가 존댓말을 씀",
    });
    expect(classify({ senderName: "민수", texts: ["야 뭐해"], myTexts: mine })).toEqual({
      value: "FRIEND",
      reason: "기본값(반말)",
    });
  });

  test("4·5. 내 메시지가 없으면 상대 호칭·존댓말, 아니면 반말", () => {
    expect(classify({ senderName: "박교수", texts: [] }).value).toBe("SUPERIOR");
    expect(classify({ senderName: "민수", texts: ["밥 먹었어?"] }).value).toBe("FRIEND");
  });
});

// #104 관계 설명(친구 memo·대화방 설명)에 적은 "존댓말"/"반말"
describe("관계 설명 말투 (#104)", () => {
  test("관계 설명에 존댓말이 있으면 SUPERIOR, 반말이 있으면 FRIEND", () => {
    expect(
      classifyRelation({ relation: "family", relationNote: "엄마, 존댓말로", senderName: "엄마", texts: ["밥 먹었니"] })
    ).toEqual({ value: "SUPERIOR", reason: "관계 설명 존댓말" });
    expect(
      classifyRelation({ relationNote: "편하게 반말하는 사이", senderName: "지은", texts: ["안녕하세요"] })
    ).toEqual({ value: "FRIEND", reason: "관계 설명 반말" });
  });

  test("둘 다 있으면 나중에 나온 것, 키워드가 없으면 다음 단계로", () => {
    expect(relationFromNote("예전엔 존댓말, 지금은 반말")).toBe("FRIEND");
    expect(relationFromNote("반말은 안 되고 존댓말")).toBe("SUPERIOR");
    expect(relationFromNote("대학교 친구")).toBeUndefined();
    expect(relationFromNote(undefined)).toBeUndefined();
    expect(
      classifyRelation({ relationNote: "대학교 친구", senderName: "민수", texts: ["야 뭐해"] }).value
    ).toBe("FRIEND");
  });

  test("순서: 기관 > 관계 설명 > 직장 칩 > 내 말투", () => {
    // 기관이 관계 설명보다 먼저
    expect(
      classifyRelation({ relationNote: "반말", senderName: "1588-0000", texts: [] }).value
    ).toBe("INSTITUTION");
    // 관계 설명이 직장 칩보다 먼저
    expect(
      classifyRelation({ relation: "work", relationNote: "동기라 반말", senderName: "민수", texts: [] })
    ).toEqual({ value: "FRIEND", reason: "관계 설명 반말" });
    // 관계 설명이 내 말투보다 먼저
    expect(
      classifyRelation({ relationNote: "존댓말", senderName: "엄마", texts: [], myTexts: ["응 알았어"] }).value
    ).toBe("SUPERIOR");
    expect(
      classifyRelation({ relationNote: "반말", senderName: "민수", texts: [], myTexts: ["네 알겠습니다"] }).value
    ).toBe("FRIEND");
  });
});

describe("needsDecision 규칙", () => {
  test("초대·부탁·제안이면 true", () => {
    expect(decisionOf("이번 주 금요일에 저녁 먹을래?")).toBe(true);
    expect(decisionOf("다음 주에 집들이 와!")).toBe(true);
    expect(decisionOf("내일 시간 돼?")).toBe(true);
    expect(decisionOf("이것 좀 도와줄 수 있어?")).toBe(true);
    expect(decisionOf("주말에 영화 보자")).toBe(true);
    expect(decisionOf("내일 몇 시에 만날까?")).toBe(true);
    expect(decisionOf("결혼식 참석 여부 회신 부탁드립니다")).toBe(true);
  });

  test("안부·정보·고마움이면 false", () => {
    expect(decisionOf("오늘 날씨 좋다")).toBe(false);
    expect(decisionOf("어제 도와줘서 고마워")).toBe(false);
    expect(decisionOf("그래? 몰랐네")).toBe(false);
    expect(decisionOf("걔가 뭐래?")).toBe(false);
    expect(decisionOf("남자 친구랑 과자 먹는 중")).toBe(false);
  });

  test("직접 지정하면 그 값을 쓴다", () => {
    expect(classifyNeedsDecision(["오늘 날씨 좋다"], true).value).toBe(true);
  });
});

describe("maskConversation", () => {
  test("보낸 사람: 내용 줄로 이어 붙여 가린다", () => {
    const masked = maskConversation(
      [
        { sender: "김민수", text: "내 번호 010-1234-5678" },
        { sender: "김민수", text: "저장해줘" },
      ],
      ["김민수"]
    );
    expect(masked.text).toBe("[이름1]: 내 번호 [전화번호1]\n[이름1]: 저장해줘");
  });

  test("상한을 넘으면 오래된 메시지부터 빼고, 하나만 남으면 앞부분을 잘라 다시 가린다", () => {
    const old = { sender: "민수", text: "가".repeat(80) };
    const latest = { sender: "민수", text: "나".repeat(30) + " 010-1234-5678" };
    const masked = maskConversation([old, latest], ["민수"], 60);
    expect(masked.text.startsWith("[이름1]: 나")).toBe(true);
    expect(masked.text.length).toBeLessThanOrEqual(60);

    const long = maskConversation(
      [{ sender: "민수", text: "다".repeat(200) + " 끝 010-1234-5678" }],
      ["민수"],
      60
    );
    expect(long.text.length).toBeLessThanOrEqual(60);
    expect(long.text).toContain("[전화번호1]");
    expect(long.text).not.toContain("010");
  });
});

// #108 메시지 시각 (기기 시간대 기준이라 로컬 시각으로 만듦)
describe("메시지 시각 (#108)", () => {
  const at = (month: number, day: number, hour: number, minute: number) =>
    new Date(2026, month - 1, day, hour, minute).getTime();

  test("첫 줄과 날짜가 바뀐 줄은 날짜까지, 같은 날은 시각만 붙인다", () => {
    expect(
      toLines([
        { sender: "민수", text: "금요일에 밥 먹을래?", time: at(11, 30, 23, 50) },
        { sender: "지은", text: "난 좋아", time: at(12, 1, 9, 5) },
        { sender: "나", text: "그럼 7시?", time: at(12, 1, 14, 40), fromMe: true },
      ])
    ).toEqual([
      "(11/30 23:50) 민수: 금요일에 밥 먹을래?",
      "(12/1 09:05) 지은: 난 좋아",
      "(14:40) 나: 그럼 7시?",
    ]);
  });

  test("시각이 없으면 예전처럼 보낸 사람: 내용만", () => {
    expect(toLines([{ sender: "민수", text: "뭐해?" }])).toEqual(["민수: 뭐해?"]);
  });

  test("시각은 가리지 않고, 앞 줄을 빼도 남은 첫 줄에 날짜가 붙는다", () => {
    const masked = maskConversation(
      [
        { sender: "민수", text: "가".repeat(80), time: at(12, 1, 9, 0) },
        { sender: "민수", text: "내 번호 010-1234-5678", time: at(12, 1, 9, 30) },
      ],
      ["민수"],
      60
    );
    expect(masked.text).toBe("(12/1 09:30) [이름1]: 내 번호 [전화번호1]");
  });
});

// #116 참고 메시지(context)
describe("참고 메시지 마스킹 (#116)", () => {
  test("참고와 메시지를 함께 가려 같은 사람은 같은 자리표시를 받고, 둘로 나눠 돌려준다", () => {
    const masked = maskConversation(
      [{ sender: "지은", text: "민수 너도 와?" }],
      ["민수", "지은"],
      AI_MAX_INPUT_CHARS,
      {
        context: [
          { sender: "민수", text: "주말에 모일까?" },
          { sender: "지은", text: "토요일 좋아 010-1234-5678" },
        ],
      }
    );
    expect(masked.context).toBe("[이름1]: 주말에 모일까?\n[이름2]: 토요일 좋아 [전화번호1]");
    expect(masked.text).toBe("[이름2]: [이름1] 너도 와?");
    expect(masked.mapping["[이름1]"]).toBe("민수");
    expect(masked.mapping["[전화번호1]"]).toBe("010-1234-5678");
  });

  test("참고가 상한을 넘으면 오래된 줄부터 빼고, 다 넘으면 참고 없이 보낸다", () => {
    const context = [
      { sender: "민수", text: "가".repeat(30) },
      { sender: "민수", text: "짧은 말" },
    ];
    const trimmed = maskConversation([{ sender: "민수", text: "좋아" }], ["민수"], 100, {
      context,
      contextLimit: 20,
    });
    expect(trimmed.context).toBe("[이름1]: 짧은 말");

    const none = maskConversation([{ sender: "민수", text: "좋아" }], ["민수"], 100, {
      context: [{ sender: "민수", text: "가".repeat(30) }],
      contextLimit: 20,
    });
    expect(none).not.toHaveProperty("context");
    expect(none.text).toBe("[이름1]: 좋아");
  });

  test("메시지 상한은 참고와 따로 센다", () => {
    expect(AI_MAX_INPUT_CHARS).toBe(2000);
    expect(AI_MAX_CONTEXT_CHARS).toBe(500);
    const masked = maskConversation(
      [
        { sender: "민수", text: "가".repeat(40) },
        { sender: "민수", text: "나".repeat(40) },
      ],
      ["민수"],
      60,
      { context: [{ sender: "민수", text: "다".repeat(40) }] }
    );
    expect(masked.text).toBe(`[이름1]: ${"나".repeat(40)}`);
    expect(masked.context).toBe(`[이름1]: ${"다".repeat(40)}`);
  });
});

describe("requestAiReply", () => {
  const makeDeps = () => {
    const sent: AiReplyRequest[] = [];
    const ai: AiReplyService = {
      async reply(request) {
        sent.push(request);
        return {
          summary: "[이름1]가 금요일 저녁을 제안했어요.",
          needsDecision: true,
          replies: [
            { stance: "ACCEPT", tone: "SHORT", text: "[이름1]아 좋아! [주소1]로 갈게" },
            { stance: "HOLD", tone: "SHORT", text: "일정 보고 알려줄게" },
            { stance: "DECLINE", tone: "SHORT", text: "이번엔 어려워 미안" },
          ],
        };
      },
    };
    // 결과 시각(now: 1000)이 보관 기간 안에 들도록 저장소 시계도 맞춤
    const store = createKeyValueAiReplyStore(createMemoryStorage(), {
      now: () => 1000,
    });
    return { sent, ai, store };
  };

  test("가린 문장만 보내고, 되돌린 결과를 로컬에 저장한다", async () => {
    const { sent, ai, store } = makeDeps();
    const saved = await requestAiReply(
      {
        conversationId: "room-1",
        names: ["김지은"],
        messages: [
          { sender: "지은", text: "이번 주 금요일에 저녁 먹을래?" },
          {
            sender: "지은",
            text: "서울특별시 마포구 월드컵로 212로 와. 내 번호 010-1234-5678",
          },
        ],
      },
      { ai, store, now: () => 1000, createId: () => "r1" }
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      text: "[이름1]: 이번 주 금요일에 저녁 먹을래?\n[이름1]: [주소1]로 와. 내 번호 [전화번호1]",
      relation: "FRIEND",
    });
    // 결정 여부는 AI가 판단하므로 보내지 않음
    expect(sent[0]).not.toHaveProperty("needsDecision");
    // 원문 개인정보는 서버로 가지 않음
    expect(sent[0].text).not.toMatch(/지은|010|월드컵로/);

    expect(saved).toEqual({
      id: "r1",
      conversationId: "room-1",
      createdAt: 1000,
      relation: "FRIEND",
      needsDecision: true,
      summary: "지은이 금요일 저녁을 제안했어요.",
      replies: [
        {
          stance: "ACCEPT",
          tone: "SHORT",
          text: "지은아 좋아! 서울특별시 마포구 월드컵로 212로 갈게",
        },
        { stance: "HOLD", tone: "SHORT", text: "일정 보고 알려줄게" },
        { stance: "DECLINE", tone: "SHORT", text: "이번엔 어려워 미안" },
      ],
    });
    expect(await store.listByConversation("room-1")).toEqual([saved]);
  });

  test("참고 메시지·대화 종류를 보내고, 참고에만 있던 이름도 되돌린다 (#116)", async () => {
    const sent: AiReplyRequest[] = [];
    const ai: AiReplyService = {
      async reply(request) {
        sent.push(request);
        return {
          summary: "[이름2]가 [이름1]의 모임에 갈 수 있는지 물었어요.",
          needsDecision: false,
          replies: [
            { tone: "SHORT", text: "응 갈게" },
            { tone: "WARM", text: "[이름1]이 말한 날 좋아!" },
            { tone: "POLITE", text: "응, 갈 수 있어" },
          ],
        };
      },
    };
    const store = createKeyValueAiReplyStore(createMemoryStorage(), { now: () => 1000 });
    const saved = await requestAiReply(
      {
        conversationId: "g",
        names: [],
        context: [{ sender: "민수", text: "주말에 모일까?" }],
        messages: [{ sender: "지은", text: "너도 올 수 있어?" }],
        conversationType: "GROUP",
      },
      { ai, store, now: () => 1000 }
    );
    expect(sent[0]).toEqual({
      text: "[이름2]: 너도 올 수 있어?",
      context: "[이름1]: 주말에 모일까?",
      conversationType: "GROUP",
      relation: "FRIEND",
    });
    expect(saved.summary).toBe("지은이 민수의 모임에 갈 수 있는지 물었어요.");
    expect(saved.replies[1].text).toBe("민수가 말한 날 좋아!");
  });

  test("이번에 본 마지막 메시지 시각을 결과와 함께 저장한다 (#108)", async () => {
    const { ai, store } = makeDeps();
    const saved = await requestAiReply(
      {
        conversationId: "room-6",
        names: [],
        messages: [{ sender: "민수", text: "뭐해?", time: 900 }],
        lastMessageTime: 900,
      },
      { ai, store, now: () => 1000 }
    );
    expect(saved.lastMessageTime).toBe(900);
  });

  test("앱이 결정 여부를 정해 넘긴 경우만 needsDecision을 보낸다", async () => {
    const { sent, ai, store } = makeDeps();
    await requestAiReply(
      {
        conversationId: "room-5",
        names: [],
        messages: [{ sender: "민수", text: "뭐해?" }],
        needsDecision: false,
      },
      { ai, store }
    );
    expect(sent[0].needsDecision).toBe(false);
  });

  test("내 메시지는 관계 판단에서 빼고, 기관 발신자 이름은 가리지 않는다", async () => {
    const { sent, ai, store } = makeDeps();
    await requestAiReply(
      {
        conversationId: "room-2",
        names: [],
        messages: [
          { sender: "나", text: "내일 같이 밥 먹을래?", fromMe: true },
          { sender: "국민건강보험", text: "[Web발신] 건강검진 대상자입니다" },
        ],
      },
      { ai, store }
    );
    expect(sent[0].relation).toBe("INSTITUTION");
    expect(sent[0].text).toContain("국민건강보험: [Web발신]");
  });

  test("관계 칩과 내 메시지 말투로 서버에 보낼 relation을 정한다 (#102)", async () => {
    const { sent, ai, store } = makeDeps();
    // 상대가 존댓말을 써도 내가 반말로 답해 왔으면 반말
    const saved = await requestAiReply(
      {
        conversationId: "room-6",
        names: [],
        messages: [
          { sender: "지은", text: "내일 시간 괜찮으세요?" },
          { sender: "나", text: "응 괜찮아", fromMe: true },
          { sender: "지은", text: "그럼 세 시에 봬요" },
        ],
      },
      { ai, store }
    );
    expect(sent[0].relation).toBe("FRIEND");
    expect(saved.relation).toBe("FRIEND");
    // 관계 칩이 직장이면 내 반말보다 먼저 존댓말
    await requestAiReply(
      {
        conversationId: "room-6",
        names: [],
        relation: "work",
        messages: [
          { sender: "지은", text: "내일 시간 괜찮으세요?" },
          { sender: "나", text: "응 괜찮아", fromMe: true },
        ],
      },
      { ai, store }
    );
    expect(sent[1].relation).toBe("SUPERIOR");
  });

  test("관계 설명을 넘기면 그 말투를 서버에 보낸다 (#104)", async () => {
    const { sent, ai, store } = makeDeps();
    const saved = await requestAiReply(
      {
        conversationId: "room-8",
        names: [],
        relation: "family",
        relationNote: "엄마라 존댓말",
        messages: [{ sender: "엄마", text: "밥 먹었니" }],
      },
      { ai, store }
    );
    expect(sent[0].relation).toBe("SUPERIOR");
    expect(saved.relation).toBe("SUPERIOR");
    // 관계 설명은 서버로 보내지 않음 (말투 값만)
    expect(JSON.stringify(sent[0])).not.toContain("엄마라");
  });

  test("단톡도 그 단톡에서 내가 쓴 말투를 따른다", async () => {
    const { sent, ai, store } = makeDeps();
    await requestAiReply(
      {
        conversationId: "group-1",
        names: [],
        messages: [
          { sender: "민수", text: "다들 뭐해" },
          { sender: "나", text: "저는 집이에요", fromMe: true },
          { sender: "지은", text: "나 학교" },
        ],
      },
      { ai, store }
    );
    expect(sent[0].relation).toBe("SUPERIOR");
  });

  test("relationMessages를 주면 보낸 글이 아니라 그 메시지로 말투를 정한다", async () => {
    const { sent, ai, store } = makeDeps();
    await requestAiReply(
      {
        conversationId: "room-7",
        names: [],
        messages: [{ sender: "민수", text: "안녕하세요 긴 글입니다" }],
        relationMessages: [
          { sender: "민수", text: "안녕하세요" },
          { sender: "나", text: "응 왜", fromMe: true },
        ],
      },
      { ai, store }
    );
    expect(sent[0].relation).toBe("FRIEND");
    expect(sent[0].text).toContain("긴 글");
  });

  test("오프라인이면 서버를 부르지 않는다", async () => {
    const { sent, ai, store } = makeDeps();
    await expect(
      requestAiReply(
        {
          conversationId: "room-3",
          names: [],
          messages: [{ sender: "민수", text: "뭐해?" }],
        },
        { ai, store, network: { getConnectionType: async () => "none" } }
      )
    ).rejects.toBeInstanceOf(ServiceError);
    expect(sent).toHaveLength(0);
  });

  test("서버 오류는 저장하지 않고 그대로 올려 보낸다", async () => {
    const store = createKeyValueAiReplyStore(createMemoryStorage());
    const ai: AiReplyService = {
      reply: async () => {
        throw new ServiceError(
          AI_ERROR_CODE.upstreamTimeout,
          "다시 시도해 주세요"
        );
      },
    };
    await expect(
      requestAiReply(
        {
          conversationId: "room-4",
          names: [],
          messages: [{ sender: "민수", text: "뭐해?" }],
        },
        { ai, store }
      )
    ).rejects.toMatchObject({ code: AI_ERROR_CODE.upstreamTimeout });
    expect(await store.listByConversation("room-4")).toEqual([]);
  });
});

describe("createHttpAiReplyService", () => {
  const ok = {
    summary: "요약",
    needsDecision: false,
    replies: [
      { tone: "SHORT", text: "응" },
      { tone: "WARM", text: "고마워" },
      { tone: "POLITE", text: "감사합니다" },
    ],
  };
  const rawResponse = (status: number, text: string) =>
    ({
      status,
      ok: status >= 200 && status < 300,
      json: async () => JSON.parse(text),
      text: async () => text,
    } as Response);
  const jsonResponse = (status: number, body: unknown) =>
    rawResponse(status, JSON.stringify(body));
  const request: AiReplyRequest = {
    text: "[이름1]: 뭐해?",
    relation: "FRIEND",
  };

  test("401이면 토큰을 한 번 갱신하고 다시 보낸다", async () => {
    const calls: Array<{ url: string; auth?: string; body: string }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      calls.push({ url, auth: headers.Authorization, body: String(init.body) });
      return calls.length === 1 ? jsonResponse(401, {}) : jsonResponse(200, ok);
    }) as unknown as typeof fetch;

    const refreshAccessToken = jest.fn(async () => "new");
    const service = createHttpAiReplyService({
      baseUrl: "https://api.test/v1",
      getAccessToken: async () => "old",
      refreshAccessToken,
      fetchImpl,
    });
    await expect(service.reply(request)).resolves.toEqual(ok);
    // 401을 받은 요청이 보낸 토큰을 넘김 → 그사이 이미 갱신됐으면 다시 갱신하지 않을 수 있음 (#81)
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(refreshAccessToken).toHaveBeenCalledWith("old");
    expect(calls.map((c) => [c.url, c.auth])).toEqual([
      ["https://api.test/v1/ai/reply", "Bearer old"],
      ["https://api.test/v1/ai/reply", "Bearer new"],
    ]);
    expect(JSON.parse(calls[0].body)).toEqual(request);
  });

  test("서버 에러 형식을 ServiceError로 바꾼다", async () => {
    const fetchImpl = (async () =>
      jsonResponse(400, {
        error: { code: "UNMASKED_CONTENT", message: "개인정보가 남아 있어요" },
      })) as unknown as typeof fetch;
    const service = createHttpAiReplyService({
      baseUrl: "https://api.test/v1",
      getAccessToken: async () => "t",
      fetchImpl,
    });
    await expect(service.reply(request)).rejects.toMatchObject({
      code: AI_ERROR_CODE.unmaskedContent,
      message: "개인정보가 남아 있어요",
    });
  });

  test("서버에 닿지 못하면 NETWORK_ERROR, 시간 제한이 지나면 TIMEOUT_ERROR", async () => {
    const offline = createHttpAiReplyService({
      baseUrl: "https://api.test/v1",
      getAccessToken: async () => "t",
      fetchImpl: (async () => {
        throw new TypeError("Network request failed");
      }) as unknown as typeof fetch,
    });
    await expect(offline.reply(request)).rejects.toMatchObject({
      code: NETWORK_ERROR,
    });

    const slow = createHttpAiReplyService({
      baseUrl: "https://api.test/v1",
      getAccessToken: async () => "t",
      timeoutMs: 10,
      fetchImpl: ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        })) as unknown as typeof fetch,
    });
    await expect(slow.reply(request)).rejects.toMatchObject({
      code: TIMEOUT_ERROR,
    });
  });

  const nine = AI_STANCES.flatMap((stance) =>
    AI_TONES.map((tone) => ({ stance, tone, text: `${stance}-${tone}` }))
  );

  test("9개 응답은 입장·말투가 다 있으면 순서가 섞여도 받는다", async () => {
    const body = { summary: "요약", needsDecision: true, replies: [...nine].reverse() };
    const service = createHttpAiReplyService({
      baseUrl: "https://api.test/v1",
      getAccessToken: async () => "t",
      fetchImpl: (async () => jsonResponse(200, body)) as unknown as typeof fetch,
    });
    const res = await service.reply(request);
    expect(res.replies).toHaveLength(9);
    expect(res.needsDecision).toBe(true);
  });

  test.each<[string, string]>([
    [
      "예전 형식(label, needsDecision 없음)",
      JSON.stringify({
        summary: "요약",
        replies: [
          { label: "짧게", text: "응" },
          { label: "다정하게", text: "고마워" },
          { label: "공손하게", text: "감사합니다" },
        ],
      }),
    ],
    ["결정 필요인데 3개뿐", JSON.stringify({ ...ok, needsDecision: true, replies: nine.slice(0, 3) })],
    [
      "입장·말투 조합이 겹침",
      JSON.stringify({ ...ok, needsDecision: true, replies: [...nine.slice(0, 8), nine[0]] }),
    ],
    [
      "결정 불필요인데 입장이 있음",
      JSON.stringify({ ...ok, replies: ok.replies.map((r) => ({ ...r, stance: "ACCEPT" })) }),
    ],
    ["정해지지 않은 말투", JSON.stringify({ ...ok, replies: [...ok.replies.slice(0, 2), { tone: "LOUD", text: "야" }] })],
    ["빈 답장", JSON.stringify({ ...ok, replies: [...ok.replies.slice(0, 2), { tone: "POLITE", text: " " }] })],
    ["요약 없음", JSON.stringify({ ...ok, summary: "" })],
    ["JSON이 아님", "<html>bad gateway</html>"],
  ])("형식이 틀린 응답은 AI_RESPONSE_INVALID로 바꾸고 저장하지 않는다: %s", async (_name, text) => {
    const service = createHttpAiReplyService({
      baseUrl: "https://api.test/v1",
      getAccessToken: async () => "t",
      fetchImpl: (async () => rawResponse(200, text)) as unknown as typeof fetch,
    });
    const store = createKeyValueAiReplyStore(createMemoryStorage());
    const error = await requestAiReply(
      { conversationId: "room-x", names: [], messages: [{ sender: "민수", text: "뭐해?" }] },
      { ai: service, store }
    ).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: AI_ERROR_CODE.responseInvalid });
    // 오류 메시지에 응답 본문을 넣지 않음
    expect((error as Error).message).not.toContain("bad gateway");
    expect(await store.listByConversation("room-x")).toEqual([]);
  });
});

describe("createMockAiReplyService", () => {
  const mock = createMockAiReplyService();

  test("결정이 필요한 메시지면 입장 3 × 말투 3 = 9개", async () => {
    const res = await mock.reply({
      text: "[이름1]: 이번 주 금요일에 저녁 먹을래?",
      relation: "FRIEND",
    });
    expect(res.needsDecision).toBe(true);
    expect(res.replies).toHaveLength(9);
    expect(res.replies.map((r) => `${r.stance}-${r.tone}`)).toEqual(
      AI_STANCES.flatMap((st) => AI_TONES.map((t) => `${st}-${t}`))
    );
  });

  test("안부 인사면 입장 없이 말투 3개", async () => {
    const res = await mock.reply({
      text: "[이름1]: 잘 지내지? 오랜만이야",
      relation: "FRIEND",
    });
    expect(res.needsDecision).toBe(false);
    expect(res.replies.map((r) => [r.stance, r.tone])).toEqual([
      [undefined, "SHORT"],
      [undefined, "WARM"],
      [undefined, "POLITE"],
    ]);
  });

  test("mock 응답도 서버 응답과 같은 형식 검사를 통과한다", async () => {
    for (const text of ["[이름1]: 이번 주 금요일에 저녁 먹을래?", "[이름1]: 잘 지내지?"]) {
      const res = await mock.reply({ text, relation: "SUPERIOR" });
      expect(parseAiReplyResponse(res)).toEqual(res);
    }
  });
});

describe("AI 결과 개수·전체 삭제 (#60 설정 H07)", () => {
  test("요약이 있는 대화·답장 후보가 있는 대화를 세고, 모두 지운다", async () => {
    const store = createKeyValueAiReplyStore(createMemoryStorage());
    const base = { relation: "FRIEND" as const, needsDecision: false, summary: "요약", createdAt: Date.now() };
    await store.save({ ...base, id: "a", conversationId: "c1", replies: [{ tone: "SHORT" as const, text: "응" }] });
    await store.save({ ...base, id: "b", conversationId: "c1", replies: [] });
    await store.save({ ...base, id: "c", conversationId: "c2", replies: [] });

    expect(await store.stats()).toEqual({ summaries: 2, replies: 1 });
    expect(await store.clearAll()).toBe(3);
    expect(await store.stats()).toEqual({ summaries: 0, replies: 0 });
    expect(await store.listByConversation("c1")).toEqual([]);
  });
});

describe("수집 원문 보관 주기 mock (#60)", () => {
  const DAY = 24 * 60 * 60 * 1000;
  test("가입일부터 30일마다 전체 삭제, 지금 삭제하면 그때부터 다시 센다", async () => {
    const { createMockRawMessageService } = require("../src/services/rawMessages/RawMessageService");
    let now = 100 * DAY;
    const raw = createMockRawMessageService({ count: 5, now: () => now });
    await raw.startCycle(now - 10 * DAY);
    expect(await raw.getInfo()).toMatchObject({
      count: 5,
      lastFullDeleteAt: null,
      nextFullDeleteAt: now + 20 * DAY,
    });

    now += 21 * DAY; // 가입일 + 31일
    expect(await raw.getInfo()).toMatchObject({
      count: 0,
      lastFullDeleteAt: 120 * DAY,
      nextFullDeleteAt: 150 * DAY,
    });

    expect(await raw.deleteAllNow()).toBe(0);
    expect(await raw.getInfo()).toMatchObject({
      lastFullDeleteAt: now,
      nextFullDeleteAt: now + 30 * DAY,
    });
    // 지운 뒤에는 가입일을 다시 알려 줘도 바뀌지 않음
    await raw.startCycle(now - 50 * DAY);
    expect((await raw.getInfo()).cycleStartAt).toBe(now);
  });
});
