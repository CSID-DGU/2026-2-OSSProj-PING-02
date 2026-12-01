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

// #170 연락 목록(D01)·미뤄둔 답장 탭: 왼쪽 밀기/길게 누르기 → 쓰레기통 → 목록에서 치움 + 5초 되돌리기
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
  await waitUntil(() => !!rowOf(root, "민지"), "민지 줄");
  return root;
};

// 이름이 title인 연락 줄 (길게 누르기를 받는 줄)
const rowOf = (root: Instance, title: string) =>
  root
    .findAll(
      n =>
        typeof n.props.onLongPress === "function" &&
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith(`${title},`)
    )
    .at(-1);

// 줄 안이 아니라 그 줄 옆(같은 칸)의 쓰레기통 버튼
const trashOf = (root: Instance, title: string) => {
  const row = rowOf(root, title);
  let wrap: Instance | null = row ?? null;
  for (let i = 0; wrap && i < 8; i += 1) {
    const found = wrap.findAll(
      n => n.props.accessibilityLabel === "목록에서 치우기" && typeof n.props.onPress === "function"
    );
    if (found.length > 0) return found[0];
    wrap = wrap.parent;
  }
  return undefined;
};

const act = (fn: () => void) => ReactTestRenderer.act(async () => fn());

test("길게 누르면 쓰레기통이 열리고, 누르면 목록에서 치움 → 되돌리기로 다시 보임", async () => {
  const root = await openContacts();
  expect(trashOf(root, "민지")?.props.disabled).toBe(true);
  await act(() => rowOf(root, "민지")!.props.onLongPress());
  const trash = trashOf(root, "민지")!;
  expect(trash.props.disabled).toBe(false);
  expect(trash.props.accessibilityRole).toBe("button");

  await act(() => trash.props.onPress());
  await waitUntil(() => !rowOf(root, "민지"), "민지 줄 빠짐");
  await waitForText(root, "목록에서 치웠어요");
  expect(findText(root, "되돌리기")).toHaveLength(1);

  await press(root, "되돌리기");
  await waitUntil(() => !!rowOf(root, "민지"), "민지 줄 다시");
});

test("한 줄을 열면 다른 줄은 닫히고, 열린 줄을 누르면 대화로 가지 않고 닫힘", async () => {
  const root = await openContacts();
  await act(() => rowOf(root, "민지")!.props.onLongPress());
  await waitUntil(() => trashOf(root, "민지")?.props.disabled === false, "민지 열림");
  const other = root
    .findAll(n => typeof n.props.onLongPress === "function" && typeof n.props.accessibilityLabel === "string")
    .map(n => n.props.accessibilityLabel.split(",")[0])
    .find(t => t !== "민지")!;
  await act(() => rowOf(root, other)!.props.onLongPress());
  await waitUntil(() => trashOf(root, other)?.props.disabled === false, "다른 줄 열림");
  expect(trashOf(root, "민지")?.props.disabled).toBe(true);

  await act(() => rowOf(root, other)!.props.onPress());
  await waitUntil(() => trashOf(root, other)?.props.disabled === true, "다시 닫힘");
  expect(rowOf(root, other)).toBeTruthy();
});

test("스크린리더: 줄의 \"목록에서 치우기\" 동작으로 바로 치움", async () => {
  const root = await openContacts();
  const row = rowOf(root, "민지")!;
  expect(row.props.accessibilityActions).toEqual([{ name: "dismiss", label: "목록에서 치우기" }]);
  await act(() => row.props.onAccessibilityAction({ nativeEvent: { actionName: "dismiss" } }));
  await waitUntil(() => !rowOf(root, "민지"), "민지 줄 빠짐");
});
