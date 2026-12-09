import ReactTestRenderer from "react-test-renderer";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockConversationService } from "../src/services/conversation/mockConversationService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import {
  services,
  STORAGE_KEYS,
  type Analysis,
  type ConversationDetail,
  type ConversationService,
  type ConversationSummary,
} from "../src/services";
import {
  SUMMARY_FAILED_NOTE,
  SUMMARY_PENDING_NOTE,
  SUMMARY_RETRY_LABEL,
} from "../src/constants/contact";
import { selectMustCheck } from "../src/utils/home";
import { RELOAD_BATCH_MS } from "../src/hooks/useConversations";
import {
  findText,
  press,
  pressByRole,
  renderApp,
  waitForNoText,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #191 AI 요약 생성 중 표시: 원문을 가리지 않고 그 위에 "AI가 요약을 준비하고 있어요"
// 목록·홈은 서비스의 summarizing, 상세(D03)는 대화방 분석 상태(pending·failed) 기준
// 시간에 기대지 않게: AI 결과는 테스트가 직접 끝내고, 화면은 글자가 나타날 때까지 기다림

const USER_ID = "mock-user-demo";
const SUMMARY = "예린이 스터디 회비를 보냈는지 물었어요.";
const ORIGINAL = "이번 달 스터디 회비 보냈어? 나 이번 주에 정리하려고!";

jest.setTimeout(15000);

/** summarizing·요약 결과·analyze 결과를 테스트가 정하고, 바뀜 알림을 직접 보내는 연락 서비스 */
const controllable = () => {
  const base = createMockConversationService({ latency: 0 });
  const listeners = new Set<() => void>();
  const summarizing = new Set<string>();
  const summaries = new Map<string, string>();
  const analyzeCalls: { id: string; resolve: (a: Analysis) => void; reject: (e: Error) => void }[] = [];
  const calls = { list: 0, get: 0 };

  const patch = <T extends ConversationSummary>(item: T): T => {
    const id = item.conversation.id;
    const summary = summaries.get(id);
    if (summary) return { ...item, analysis: { ...item.analysis, status: "done", summary } };
    return summarizing.has(id) ? { ...item, summarizing: true } : item;
  };

  const service: ConversationService = {
    ...base,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // 기기 서비스처럼 목록은 pending을 주지 않음 (pending이면 목록 화면이 analyze를 부름) → 요약 중 여부는 summarizing만
    async list(options) {
      calls.list += 1;
      return (await base.list(options))
        .map(i => (i.analysis.status === "pending" ? { ...i, analysis: { ...i.analysis, status: "done" as const } } : i))
        .map(patch);
    },
    async get(id) {
      calls.get += 1;
      const detail = patch(await base.get(id)) as ConversationDetail;
      return {
        ...detail,
        sessions: detail.sessions.map(s => ({ ...s, analysis: detail.analysis })),
      };
    },
    analyze: id =>
      new Promise<Analysis>((resolve, reject) => {
        analyzeCalls.push({ id, resolve, reject });
      }),
  };
  return {
    service,
    summarizing,
    summaries,
    analyzeCalls,
    calls,
    listenerCount: () => listeners.size,
    emit: () => listeners.forEach(l => l()),
  };
};

let ctl: ReturnType<typeof controllable>;

const start = async () => {
  const login = await services.auth.login(MOCK_DEMO_ACCOUNT.loginId, MOCK_DEMO_ACCOUNT.password);
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  services.friends = createMockFriendService({ latency: 0 });
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  return root;
};

const openContacts = async (root: Instance) => {
  await pressByRole(root, "tab", "연락");
  await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
};

const notes = (root: Instance) => findText(root, SUMMARY_PENDING_NOTE);

/**
 * 바뀜 알림을 보내고, 화면이 RELOAD_BATCH_MS 묶음 뒤 다시 읽어 조건이 맞을 때까지 가짜 타이머로 진행 (실제 시간을 기다리지 않음)
 * 서비스 mock의 delay(0)·저장소도 타이머라 조건이 맞을 때까지 조금씩 더 진행
 */
const emitAndReload = async (check: () => boolean, what: string) => {
  jest.useFakeTimers();
  try {
    await ReactTestRenderer.act(async () => ctl.emit());
    await ReactTestRenderer.act(async () => {
      await jest.advanceTimersByTimeAsync(RELOAD_BATCH_MS);
    });
    for (let i = 0; i < 100 && !check(); i++) {
      await ReactTestRenderer.act(async () => {
        await jest.advanceTimersByTimeAsync(10);
      });
    }
    if (!check()) throw new Error(`${what}: 다시 읽은 뒤에도 되지 않았습니다`);
  } finally {
    jest.useRealTimers();
  }
};

beforeEach(() => {
  ctl = controllable();
  services.conversation = ctl.service;
});

describe("연락 목록 (D01)", () => {
  test("요약 중인 대화방은 안내 줄과 원문이 함께 보이고, 바뀜 알림 뒤 요약본이 되면 안내가 사라진다", async () => {
    ctl.summarizing.add("yerin");
    const root = await start();
    await openContacts(root);
    await waitForText(root, SUMMARY_PENDING_NOTE);
    // 요약 중이 아닌 다른 줄에는 안내가 없음 (안내는 한 줄만)
    expect(notes(root)).toHaveLength(1);
    expect(findText(root, ORIGINAL).length).toBeGreaterThan(0);
    // 접근성 이름에도 안내
    expect(
      root.findAll(n => typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.includes(`${SUMMARY_PENDING_NOTE}, ${ORIGINAL}`))
        .length
    ).toBeGreaterThan(0);

    ctl.summarizing.delete("yerin");
    ctl.summaries.set("yerin", SUMMARY);
    await waitUntil(() => ctl.listenerCount() > 0, "바뀜 구독");
    await emitAndReload(
      () => findText(root, SUMMARY).length > 0 && notes(root).length === 0,
      "요약본으로 바뀌고 안내가 사라짐"
    );
  });

  test("요약 중이 아니면 안내 줄이 없다 (분석을 끈 대화방 포함)", async () => {
    const root = await start();
    await openContacts(root);
    expect(notes(root)).toHaveLength(0);
  });
});

describe("홈 오늘 챙길 연락 카드", () => {
  test("요약 중인 카드는 안내 1줄 + 원문 1줄, 요약이 오면 요약 2줄로", async () => {
    // 홈 카드에 나오는 첫 대화방을 요약 전·요약 중으로
    const first = selectMustCheck(await createMockConversationService({ latency: 0 }).list())[0];
    const id = first.conversation.id;
    const baseList = ctl.service.list;
    ctl.service.list = async options =>
      (await baseList(options)).map(item =>
        item.conversation.id === id && !ctl.summaries.has(id)
          ? { ...item, analysis: { ...item.analysis, summary: undefined } }
          : item
      );
    ctl.summarizing.add(id);

    const root = await start();
    await waitForText(root, SUMMARY_PENDING_NOTE);
    const card = root.find(
      n =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith(`${first.conversation.title}, ${SUMMARY_PENDING_NOTE}`)
    );
    const lines = card.findAll(n => typeof n.props.numberOfLines === "number" && n.props.numberOfLines === 1 && typeof n.props.children === "string");
    expect(lines.map(n => n.props.children)).toContain(SUMMARY_PENDING_NOTE);

    ctl.summarizing.delete(id);
    ctl.summaries.set(id, SUMMARY);
    await waitUntil(() => ctl.listenerCount() > 0, "바뀜 구독");
    await emitAndReload(
      () => findText(root, SUMMARY).length > 0 && notes(root).length === 0,
      "요약본으로 바뀌고 안내가 사라짐"
    );
  });
});

describe("연락 상세 (D03)", () => {
  const openYerin = async () => {
    const root = await start();
    await openContacts(root);
    await press(root, "예린");
    await waitForText(root, "답장하기");
    return root;
  };

  test("대화방을 열어 요약을 보내는 중이면 원문 위에 안내 (예전 \"정리하는 중이에요…\" 대신)", async () => {
    const root = await openYerin();
    await waitForText(root, SUMMARY_PENDING_NOTE);
    expect(findText(root, ORIGINAL).length).toBeGreaterThan(0);
    expect(findText(root, "정리하는 중이에요…")).toHaveLength(0);
    await waitUntil(() => ctl.analyzeCalls.length === 1, "analyze 요청");
  });

  test("요청이 실패하면 실패 줄과 다시 시도, 누르면 다시 보내고 성공하면 요약본", async () => {
    const root = await openYerin();
    await waitUntil(() => ctl.analyzeCalls.length === 1, "analyze 요청");
    const failed = (await ctl.service.list()).find(i => i.conversation.id === "yerin")!.analysis;
    await ReactTestRenderer.act(async () => ctl.analyzeCalls[0].resolve({ ...failed, status: "failed" }));
    await waitForText(root, SUMMARY_FAILED_NOTE);
    expect(findText(root, SUMMARY_PENDING_NOTE)).toHaveLength(0);
    expect(findText(root, ORIGINAL).length).toBeGreaterThan(0);

    // 다시 불러와도(새 메시지 알림 등) 실패 표시가 남음 (아무것도 보내지 않는데 "준비하고 있어요"가 되지 않게)
    const before = ctl.calls.get;
    await emitAndReload(() => ctl.calls.get > before, "상세를 다시 읽음");
    expect(findText(root, SUMMARY_FAILED_NOTE).length).toBeGreaterThan(0);
    expect(ctl.analyzeCalls).toHaveLength(1);

    await pressByRole(root, "button", `${SUMMARY_FAILED_NOTE}. ${SUMMARY_RETRY_LABEL}`);
    await waitForText(root, SUMMARY_PENDING_NOTE);
    await waitUntil(() => ctl.analyzeCalls.length === 2, "다시 보냄");

    ctl.summaries.set("yerin", SUMMARY);
    await ReactTestRenderer.act(async () =>
      ctl.analyzeCalls[1].resolve({ ...failed, status: "done", summary: SUMMARY })
    );
    await waitForText(root, SUMMARY);
    await waitForNoText(root, SUMMARY_PENDING_NOTE);
    expect(findText(root, SUMMARY_FAILED_NOTE)).toHaveLength(0);
  });

  test("요청이 던져도(reject) 실패로 보이고 다시 시도할 수 있다", async () => {
    const root = await openYerin();
    await waitUntil(() => ctl.analyzeCalls.length === 1, "analyze 요청");
    await ReactTestRenderer.act(async () => ctl.analyzeCalls[0].reject(new Error("연결 끊김")));
    await waitForText(root, SUMMARY_FAILED_NOTE);
    expect(findText(root, SUMMARY_PENDING_NOTE)).toHaveLength(0);
    await pressByRole(root, "button", `${SUMMARY_FAILED_NOTE}. ${SUMMARY_RETRY_LABEL}`);
    await waitUntil(() => ctl.analyzeCalls.length === 2, "다시 보냄");
  });
});
