import ReactTestRenderer from "react-test-renderer";
import {
  CONVERSATION_ERROR_CODE,
  services,
  ServiceError,
  type ConversationService,
  type ReplyCandidate,
} from "../src/services";
import {
  REPLY_FILL_AFTER_MS,
  REPLY_FINISH_FALLBACK_MS,
  useReplyFlow,
  type ReplyFlow,
} from "../src/hooks/useReplyFlow";

// 05 연락 D03 답장 단계 훅 (#189 진행 막대): 0.3초 경계, 막대 완료·안전장치, 뒤로가기·직접 쓰기, 언마운트
// 시간은 가짜 타이머로, 답장 후보 요청은 테스트가 직접 끝냄
let flow!: ReplyFlow;
const Probe = ({ needsStance = false }: { needsStance?: boolean }) => {
  flow = useReplyFlow({
    conversationId: "c1",
    needsStance,
    startWithWrite: false,
  });
  return null;
};

const CANDIDATES: ReplyCandidate[] = (["short", "warm", "polite"] as const).map(
  (tone, i) => ({ id: `r${i}`, conversationId: "c1", tone, text: `답장 ${i}` })
);

type Call = {
  resolve: () => Promise<void>;
  reject: (e: Error) => Promise<void>;
};
let calls: Call[];
let original: ConversationService;

// flow.start 등은 요청이 끝날 때까지 기다리는 Promise를 돌려주므로 기다리지 않고 부름 (요청은 테스트가 끝냄)
const act = (fn: () => unknown) =>
  ReactTestRenderer.act(async () => {
    fn();
  });

const render = async (needsStance = false) => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(() => {
    r = ReactTestRenderer.create(<Probe needsStance={needsStance} />);
  });
  return r;
};

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  original = services.conversation;
  calls = [];
  services.conversation = {
    ...original,
    getReplyCandidates: () =>
      new Promise((resolve, reject) => {
        calls.push({
          resolve: () => act(() => resolve(CANDIDATES)),
          reject: (error) => act(() => reject(error)),
        });
      }),
  };
});

afterEach(() => {
  services.conversation = original;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const kinds = () => flow.step.kind;

describe("useReplyFlow 진행 막대 (#189)", () => {
  test(`${
    REPLY_FILL_AFTER_MS - 1
  }ms에 온 결과는 채우기 없이 바로 말투로`, async () => {
    await render();
    await act(() => flow.start());
    await advance(REPLY_FILL_AFTER_MS - 1);
    await calls[0].resolve();
    expect(kinds()).toBe("tone");
  });

  test(`${
    REPLY_FILL_AFTER_MS + 1
  }ms에 온 결과는 채우는 중 → 막대 완료(finishLoading)로 말투`, async () => {
    await render();
    await act(() => flow.start());
    await advance(REPLY_FILL_AFTER_MS + 1);
    await calls[0].resolve();
    expect(flow.step).toMatchObject({ kind: "loading", finishing: true });
    await act(() => flow.finishLoading());
    expect(kinds()).toBe("tone");
    // 이미 넘어간 뒤 다시 불러도 아무 일 없음
    await act(() => flow.finishLoading());
    expect(kinds()).toBe("tone");
  });

  test("막대가 완료를 알리지 않으면 안전장치 1초 뒤 스스로 넘어간다", async () => {
    await render();
    await act(() => flow.start());
    await advance(500);
    await calls[0].resolve();
    await advance(REPLY_FINISH_FALLBACK_MS - 1);
    expect(flow.step).toMatchObject({ kind: "loading", finishing: true });
    await advance(1);
    expect(kinds()).toBe("tone");
  });

  test("입장 갈래도 같다: 입장을 고르고 늦게 온 결과는 채운 뒤 말투", async () => {
    await render(true);
    await act(() => flow.start());
    expect(kinds()).toBe("stance");
    await act(() => flow.chooseStance("accept"));
    await advance(500);
    await calls[0].resolve();
    expect(flow.step).toMatchObject({
      kind: "loading",
      finishing: true,
      stance: "accept",
    });
    await act(() => flow.finishLoading());
    expect(flow.step).toMatchObject({ kind: "tone", stance: "accept" });
  });

  test("채우는 중 뒤로가기(불러오는 단계를 꺼냄)면 결과를 버린다", async () => {
    await render();
    await act(() => flow.start());
    await advance(500);
    await calls[0].resolve();
    await act(() => {
      flow.back();
    });
    expect(kinds()).toBe("start");
    await act(() => flow.finishLoading());
    await advance(5000);
    expect(kinds()).toBe("start");
  });

  test("실패하면 failed, 다시 시도하면 새 요청", async () => {
    await render();
    await act(() => flow.start());
    await advance(500);
    await calls[0].reject(new Error("AI 실패"));
    expect(kinds()).toBe("failed");
    await act(() => flow.retry());
    expect(kinds()).toBe("loading");
    await advance(500);
    await calls[1].resolve();
    await act(() => flow.finishLoading());
    expect(kinds()).toBe("tone");
  });

  test("갈래 엇갈림(입장 → 입장 없음)은 채우기 없이 바로 다시 불러옴", async () => {
    await render(true);
    await act(() => flow.start());
    await act(() => flow.chooseStance("accept"));
    await advance(500);
    await calls[0].reject(
      new ServiceError(CONVERSATION_ERROR_CODE.replyStepMismatch, "엇갈림")
    );
    expect(flow.step).toMatchObject({ kind: "loading", stance: undefined });
    expect(calls.length).toBe(2);
    await calls[1].resolve();
    expect(kinds()).toBe("tone");
    // 입장 단계는 빠져서 뒤로가면 시작
    await act(() => {
      flow.back();
    });
    expect(kinds()).toBe("start");
  });

  describe("기다리다 직접 쓰기로 간 경우 (검토 1번)", () => {
    test("(a) 직접 쓰기 → 결과 도착 → 1초 안에 뒤로가기 → 막대를 채운 뒤 말투", async () => {
      await render();
      await act(() => flow.start());
      await advance(500);
      await act(() => flow.writeMyself());
      await calls[0].resolve();
      // 쓰던 글은 그대로
      expect(flow.step).toMatchObject({ kind: "edit", source: "write" });
      await advance(500);
      await act(() => {
        flow.back();
      });
      // 드러난 불러오는 단계는 채우는 중 → 막대가 다 차면 말투
      expect(flow.step).toMatchObject({ kind: "loading", finishing: true });
      await act(() => flow.finishLoading());
      expect(kinds()).toBe("tone");
    });

    test("(a') 안전장치가 먼저 넘겼으면 뒤로가기하면 말투", async () => {
      await render();
      await act(() => flow.start());
      await advance(500);
      await act(() => flow.writeMyself());
      await calls[0].resolve();
      await advance(REPLY_FINISH_FALLBACK_MS);
      expect(kinds()).toBe("edit");
      await act(() => {
        flow.back();
      });
      expect(kinds()).toBe("tone");
    });

    test("(b) 결과 전에 직접 쓰기 → 뒤로가기 → 막대가 보이고, 결과가 오면 넘어감", async () => {
      await render();
      await act(() => flow.start());
      await act(() => flow.writeMyself());
      await act(() => {
        flow.back();
      });
      expect(flow.step).toMatchObject({ kind: "loading" });
      expect(flow.step).not.toMatchObject({ finishing: true });
      await advance(500);
      await calls[0].resolve();
      expect(flow.step).toMatchObject({ kind: "loading", finishing: true });
      await advance(REPLY_FINISH_FALLBACK_MS);
      expect(kinds()).toBe("tone");
    });
  });

  describe("언마운트 (검토 4번)", () => {
    test("기다리는 중에 화면을 떠난 뒤 결과가 와도 타이머를 새로 걸지 않는다", async () => {
      const r = await render();
      await act(() => flow.start());
      await advance(500);
      await act(() => r.unmount());
      const setTimeoutSpy = jest.spyOn(globalThis, "setTimeout");
      await calls[0].resolve();
      expect(setTimeoutSpy).not.toHaveBeenCalledWith(
        expect.any(Function),
        REPLY_FINISH_FALLBACK_MS
      );
    });

    test("채우는 중에 화면을 떠나면 안전장치 타이머를 지운다", async () => {
      const r = await render();
      await act(() => flow.start());
      await advance(500);
      const clearSpy = jest.spyOn(globalThis, "clearTimeout");
      await calls[0].resolve();
      const before = clearSpy.mock.calls.length;
      await act(() => r.unmount());
      expect(clearSpy.mock.calls.length).toBeGreaterThan(before);
      // 남은 안전장치가 불려도 아무 일 없음 (오류 없음)
      await advance(REPLY_FINISH_FALLBACK_MS * 2);
    });
  });
});
