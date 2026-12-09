import ReactTestRenderer from "react-test-renderer";
import { StyleSheet } from "react-native";
import { MalssiatProvider } from "../src/core";
import SummaryBlock, { joinSentences } from "../src/components/contact/SummaryBlock";
import type { ConversationDetail, Message, MessengerApp } from "../src/services";
import { summaryNoteOf, summaryOf } from "../src/pages/contact/ConversationDetail";
import { SUMMARY_FAILED_NOTE, SUMMARY_PENDING_NOTE } from "../src/constants/contact";
import { findText, pressByRole, type Instance } from "../test-utils/app";

// 05 연락 원문 확인하기 말풍선: 단톡은 말풍선 위에 보낸 사람 이름 (D05 원문 시안 12/1, #107), 1:1은 그대로

let nextId = 1;
const msg = (accountId: string | null, senderName: string, text: string): Message => ({
  id: String(nextId++),
  conversationId: "c",
  accountId,
  senderName,
  text,
  receivedAt: "2026-12-01T00:00:00.000Z",
  truncated: false,
});

const open = async (messages: Message[], { group = false, app = "KAKAOTALK" as MessengerApp } = {}) => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <MalssiatProvider>
        <SummaryBlock
          title="전체 대화"
          titleSize="sub"
          cardTitle="방"
          body="요약"
          app={app}
          receivedAt="2026-12-01T00:00:00.000Z"
          messages={messages}
          group={group}
        />
      </MalssiatProvider>
    );
  });
  await pressByRole(renderer.root, "button", "전체 대화 원문 확인하기");
  return renderer.root;
};

// 말풍선 글자를 감싼 줄(BubbleRow)의 방향
const rowDirection = (root: Instance, text: string) => {
  let node: Instance | null = findText(root, text)[0];
  while (node) {
    const style = StyleSheet.flatten(node.props.style);
    if (style?.flexDirection) return style.flexDirection;
    node = node.parent;
  }
  return undefined;
};

beforeEach(() => {
  nextId = 1;
});

test("단톡: 보낸 사람 이름은 말풍선 위에, 같은 사람이 이어 보내면 첫 말풍선에만", async () => {
  const root = await open(
    [
      msg("name:참여자A", "참여자A", "첫 메시지"),
      msg("name:참여자A", "참여자A", "이어서 보낸 메시지"),
      msg("name:참여자B", "참여자B", "다른 사람 메시지"),
      msg("name:참여자A", "참여자A", "다시 A"),
    ],
    { group: true }
  );
  expect(findText(root, "참여자A")).toHaveLength(2);
  expect(findText(root, "참여자B")).toHaveLength(1);
  expect(rowDirection(root, "첫 메시지")).toBe("row");
});

test("단톡: 내 메시지는 이름 '나'(이어 보내면 첫 말풍선만)이고 같은 왼쪽 말풍선", async () => {
  const root = await open(
    [
      msg("name:참여자A", "참여자A", "토요일 어때?"),
      msg(null, "내이름", "좋아"),
      msg(null, "내이름", "몇 시?"),
    ],
    { group: true }
  );
  expect(findText(root, "내이름")).toHaveLength(0);
  expect(findText(root, "나")).toHaveLength(1);
  expect(rowDirection(root, "좋아")).toBe("row");
});

test("단톡: 이름이 빈 메시지(미리보기 '표시 안 함')는 이름 줄을 생략한다", async () => {
  const root = await open(
    [msg("name:", "", "새로운 메시지가 있습니다."), msg("name:참여자A", "참여자A", "안녕")],
    { group: true }
  );
  expect(findText(root, "새로운 메시지가 있습니다.")).toHaveLength(1);
  expect(findText(root, "참여자A")).toHaveLength(1);
});

test("단톡 인스타: 이름 줄은 계정 이름(@아이디)", async () => {
  const root = await open([msg("ig:some.user", "표시이름", "안녕")], {
    group: true,
    app: "INSTAGRAM",
  });
  expect(findText(root, "@some.user")).toHaveLength(1);
  expect(findText(root, "표시이름")).toHaveLength(0);
});

test("1:1: 이름 줄 없이 지금처럼 모두 왼쪽", async () => {
  const root = await open([msg("name:상대", "상대", "잘 지내?"), msg(null, "내이름", "응")]);
  expect(findText(root, "상대")).toHaveLength(0);
  expect(findText(root, "나")).toHaveLength(0);
  expect(rowDirection(root, "응")).toBe("row");
});

// #142 D04에서 보완한 잘린 메시지
describe("보완한 잘린 메시지 (#142)", () => {
  test("잘린 메시지는 말풍선 끝에 …, 보완하면 …이 사라지고 바로 아래에 보완한 내용 한 줄", async () => {
    const cut = { ...msg("name:민지", "민지", "앞부분만 온 긴 메시지"), truncated: true };
    const done = {
      ...msg("name:민지", "민지", "보완한 긴 메시지"),
      pastedSummary: "주말에 성수에서 밥 먹자고 했어요",
    };
    const root = await open([cut, done]);
    expect(findText(root, "앞부분만 온 긴 메시지…")).toHaveLength(1);
    expect(findText(root, "보완한 긴 메시지")).toHaveLength(1);
    const line = findText(root, "보완한 내용 · 주말에 성수에서 밥 먹자고 했어요");
    expect(line).toHaveLength(1);
    expect(line[0].props.numberOfLines).toBe(1);
    // 보완하지 않은 메시지 아래에는 없음
    expect(root.findAll(n => typeof n.props.children === "string" && n.props.children.startsWith("보완한 내용")).filter(n => typeof n.type === "string")).toHaveLength(1);
  });

  test("잘린 글이 마침표·말줄임표로 끝나도 …은 하나만 (#158, \"....\" 겹침 방지)", async () => {
    const root = await open([
      { ...msg("name:민지", "민지", "오늘 고마웠어."), truncated: true },
      { ...msg("name:민지", "민지", "그리고 있잖아..."), truncated: true },
      { ...msg("name:민지", "민지", "음…"), truncated: true },
    ]);
    expect(findText(root, "오늘 고마웠어…")).toHaveLength(1);
    expect(findText(root, "그리고 있잖아…")).toHaveLength(1);
    expect(findText(root, "음…")).toHaveLength(1);
    expect(root.findAll(n => typeof n.type === "string" && typeof n.props.children === "string" && /[.…]{2,}$/.test(n.props.children))).toHaveLength(0);
  });
});

describe("요약 카드 본문 (#142)", () => {
  const detail = (messages: Message[], summary = "AI 요약") =>
    ({
      conversation: { id: "c", app: "KAKAOTALK", kind: "direct", title: "민지", personId: null, lastMessageAt: "" },
      lastMessage: messages[messages.length - 1],
      analysis: { conversationId: "c", status: "done", summary, needsReply: false, mentionsMe: false, tags: [], priority: "low", highlightedMessageIds: [] },
      replied: false,
      messages,
      events: [],
    }) as unknown as ConversationDetail;

  test("카드 범위의 마지막 메시지를 보완했으면 그 요약, 아니면 대화방 AI 요약", () => {
    const pasted = { ...msg("name:민지", "민지", "긴 메시지"), pastedSummary: "보완 요약" };
    const later = msg("name:민지", "민지", "그 뒤 메시지");
    expect(summaryOf(detail([later, pasted]))).toBe("보완 요약");
    expect(summaryOf(detail([pasted, later]))).toBe("AI 요약");
    // 카드가 본 범위(#120) 밖의 마지막 메시지는 보지 않음
    expect(
      summaryOf({ ...detail([pasted, later]), sourceMessageIds: [pasted.id] } as ConversationDetail)
    ).toBe("보완 요약");
  });
});

// #162 카드 접근성 라벨: 요약이 마침표로 끝나도 ".." 없이
test("접근성 라벨은 문장부호로 끝난 조각 뒤에 마침표를 또 붙이지 않음 (#162)", () => {
  expect(joinSentences(["요약", "민지", "상대가 테스트 메시지를 보냈어요.", "방금", "카카오톡"])).toBe(
    "요약. 민지. 상대가 테스트 메시지를 보냈어요. 방금. 카카오톡"
  );
  expect(joinSentences(["요약", "괜찮아?", "", null, "어제"])).toBe("요약. 괜찮아? 어제");
  expect(joinSentences(["요약", "그래서…", "어제"])).toBe("요약. 그래서… 어제");
});

// #191 요약 안내: 만드는 중은 카드 안 본문 위(원문 그대로), 실패는 카드 위 + 다시 시도
describe("요약 안내 (#191)", () => {
  const render = async (note: "pending" | "failed", onRetry?: () => void) => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <MalssiatProvider>
          <SummaryBlock
            title="요약"
            titleSize="section"
            cardTitle="민지"
            body="원문 메시지"
            app="KAKAOTALK"
            receivedAt="2026-12-01T00:00:00.000Z"
            messages={[]}
            note={note}
            onRetry={onRetry}
          />
        </MalssiatProvider>
      );
    });
    return renderer.root;
  };

  test("만드는 중: 안내와 원문이 함께 보이고 카드 접근성 이름에도 안내", async () => {
    const root = await render("pending");
    expect(findText(root, SUMMARY_PENDING_NOTE)).toHaveLength(1);
    expect(findText(root, "원문 메시지")).toHaveLength(1);
    const card = root.find(n => n.props.accessible === true && typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.startsWith("요약. 민지"));
    expect(card.props.accessibilityLabel).toContain(`${SUMMARY_PENDING_NOTE}. 원문 메시지`);
  });

  test("실패: 실패 줄과 다시 시도 버튼(카드 밖이라 따로 누를 수 있음), 원문은 그대로", async () => {
    const onRetry = jest.fn();
    const root = await render("failed", onRetry);
    expect(findText(root, SUMMARY_FAILED_NOTE)).toHaveLength(1);
    expect(findText(root, "원문 메시지")).toHaveLength(1);
    await pressByRole(root, "button", `${SUMMARY_FAILED_NOTE}. 다시 시도`);
    expect(onRetry).toHaveBeenCalledTimes(1);
    // 실패 문구는 버튼 한 곳에서만 읽음: 글자는 숨기고 카드 라벨에도 넣지 않음
    expect(findText(root, SUMMARY_FAILED_NOTE)[0].props.importantForAccessibility).toBe("no");
    const card = root.find(n => n.props.accessible === true && typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.startsWith("요약. 민지"));
    expect(card.props.accessibilityLabel).not.toContain(SUMMARY_FAILED_NOTE);
  });

  test("단톡 카드 본문과 안내: 만드는 중이어도 원문, 실패·만드는 중·요약 중을 구분", () => {
    const base = {
      conversation: { id: "g", app: "KAKAOTALK", kind: "group", title: "동아리", personId: null, lastMessageAt: "" },
      lastMessage: msg("name:서연", "서연", "회의는 내일 3시"),
      analysis: { conversationId: "g", status: "pending", needsReply: false, mentionsMe: false, tags: [], priority: "low", highlightedMessageIds: [] },
      replied: false,
      messages: [],
      events: [],
    } as unknown as ConversationDetail;
    expect(summaryOf(base)).toBe("회의는 내일 3시");
    expect(summaryNoteOf(base)).toBe("pending");
    expect(summaryNoteOf({ ...base, analysis: { ...base.analysis, status: "failed" } })).toBe("failed");
    expect(summaryNoteOf({ ...base, analysis: { ...base.analysis, status: "done" }, summarizing: true })).toBe("pending");
    expect(summaryNoteOf({ ...base, analysis: { ...base.analysis, status: "done", summary: "요약" } })).toBeUndefined();
  });
});
