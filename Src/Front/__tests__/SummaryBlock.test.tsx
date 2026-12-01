import ReactTestRenderer from "react-test-renderer";
import { StyleSheet } from "react-native";
import { MalssiatProvider } from "../src/core";
import SummaryBlock from "../src/components/contact/SummaryBlock";
import type { Message, MessengerApp } from "../src/services";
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
