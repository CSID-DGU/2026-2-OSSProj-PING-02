import ReactTestRenderer from "react-test-renderer";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import { services, STORAGE_KEYS } from "../src/services";
import {
  findText,
  press,
  pressByRole,
  renderApp,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #170 쌓이는 두 목록만 비우기: 미뤄둔 답장 탭(미룸 해제)·D04 장문(붙여넣기 안 하고 넘기기)
// 왼쪽 밀기/길게 누르기 → 쓰레기통 → 5초 되돌리기. 최근 연락(전체 탭) 줄에는 없음
// (손가락으로 미는 동작은 실기기에서 확인, 여기서는 길게 누르기·스크린리더 동작으로)
const USER_ID = "mock-user-demo";
jest.setTimeout(15000);

beforeEach(async () => {
  const login = await services.auth.login(MOCK_DEMO_ACCOUNT.loginId, MOCK_DEMO_ACCOUNT.password);
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  services.conversation = createMockConversationService({ latency: 20 });
  services.messenger = createMockMessengerService();
  services.friends = createMockFriendService({ latency: 20 });
});

const openContacts = async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "연락");
  // 홈 "오늘 챙길 연락"에도 민지가 보여서(#172) 연락 탭에만 있는 장문 안내로 기다림
  await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
  await waitUntil(() => findText(root, "민지").length > 0, "민지 줄");
  return root;
};

// 이름이 title인 스와이프 줄 (길게 누르기를 받는 줄)
const rowOf = (root: Instance, title: string) =>
  root
    .findAll(
      n =>
        typeof n.props.onLongPress === "function" &&
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith(`${title},`)
    )
    .at(-1);

// 그 줄(또는 카드) 옆 쓰레기통 버튼
const trashNear = (node: Instance | undefined) => {
  let wrap: Instance | null = node ?? null;
  for (let i = 0; wrap && i < 10; i += 1) {
    const found = wrap.findAll(
      n => n.props.accessibilityLabel === "목록에서 치우기" && typeof n.props.onPress === "function"
    );
    if (found.length > 0) return found[0];
    wrap = wrap.parent;
  }
  return undefined;
};

const act = (fn: () => void) => ReactTestRenderer.act(async () => fn());
const tomorrow = () => new Date(Date.now() + 24 * 60 * 60_000).toISOString();

test("최근 연락(전체 탭) 줄에는 스와이프·쓰레기통이 없음", async () => {
  const root = await openContacts();
  expect(rowOf(root, "민지")).toBeUndefined();
  expect(root.findAll(n => n.props.accessibilityLabel === "목록에서 치우기")).toHaveLength(0);
});

test("미뤄둔 답장: 쓰레기통 → 미룸이 풀려 탭에서 빠지고 전체에는 남음, 되돌리면 다시 미룸", async () => {
  await services.conversation.deferReply("minji", tomorrow());
  const root = await openContacts();
  await pressByRole(root, "tab", "미뤄둔 답장");
  await waitUntil(() => !!rowOf(root, "민지"), "미뤄둔 답장의 민지");
  expect(trashNear(rowOf(root, "민지"))?.props.disabled).toBe(true);

  await act(() => rowOf(root, "민지")!.props.onLongPress());
  await waitUntil(() => trashNear(rowOf(root, "민지"))?.props.disabled === false, "쓰레기통 열림");
  await act(() => trashNear(rowOf(root, "민지"))!.props.onPress());
  await waitForText(root, "미뤄둔 답장에서 뺐어요");
  await waitUntil(() => !rowOf(root, "민지"), "민지 빠짐");
  expect((await services.conversation.list()).find(i => i.conversation.id === "minji")?.deferred).toBeFalsy();

  await press(root, "되돌리기");
  await waitUntil(() => !!rowOf(root, "민지"), "민지 다시");
  expect((await services.conversation.list()).find(i => i.conversation.id === "minji")?.deferred).toBeTruthy();
});

test("미뤄둔 답장: 한 줄을 열면 다른 줄은 닫히고, 스크린리더 동작으로 바로 뺌", async () => {
  await services.conversation.deferReply("minji", tomorrow());
  await services.conversation.deferReply("haneul", tomorrow());
  const root = await openContacts();
  await pressByRole(root, "tab", "미뤄둔 답장");
  await waitUntil(() => !!rowOf(root, "민지") && !!rowOf(root, "하늘"), "두 줄");
  await act(() => rowOf(root, "민지")!.props.onLongPress());
  await waitUntil(() => trashNear(rowOf(root, "민지"))?.props.disabled === false, "민지 열림");
  await act(() => rowOf(root, "하늘")!.props.onLongPress());
  await waitUntil(() => trashNear(rowOf(root, "하늘"))?.props.disabled === false, "하늘 열림");
  expect(trashNear(rowOf(root, "민지"))?.props.disabled).toBe(true);

  const row = rowOf(root, "민지")!;
  expect(row.props.accessibilityActions).toEqual([{ name: "dismiss", label: "목록에서 치우기" }]);
  await act(() => row.props.onAccessibilityAction({ nativeEvent: { actionName: "dismiss" } }));
  await waitUntil(() => !rowOf(root, "민지"), "민지 빠짐");
});

test("D04 장문: 확인된 내용 카드 쓰레기통 → 붙여넣지 않고 다음 건, 되돌리면 그 건으로", async () => {
  const root = await openContacts();
  await press(root, "인식에 실패한 장문 메시지가 있어요");
  await waitForText(root, "보완 시작하기");
  await press(root, "보완 시작하기");
  await waitForText(root, "확인된 내용");
  const title = () =>
    root.findAll(n => typeof n.props.children === "string" && n.props.children.startsWith("인식에 실패한 장문 메시지 "))
      .map(n => n.props.children as string)
      .at(-1);
  const first = title();
  expect(first).toContain("1번째 건");
  const card = () => root.findAll(n => typeof n.props.onLongPress === "function").at(-1);

  await act(() => card()!.props.onLongPress());
  await waitUntil(() => trashNear(card())?.props.disabled === false, "카드 쓰레기통 열림");
  await act(() => trashNear(card())!.props.onPress());
  await waitForText(root, "이 장문은 붙여넣지 않고 넘겼어요");
  await waitUntil(() => !!title()?.includes("2번째 건"), "다음 건");

  await press(root, "되돌리기");
  await waitUntil(() => !!title()?.includes("1번째 건"), "되돌린 건");
});
