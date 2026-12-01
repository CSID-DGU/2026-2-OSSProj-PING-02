import { KeyboardAvoidingView } from "react-native";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import { services, STORAGE_KEYS } from "../src/services";
import {
  press,
  pressByRole,
  renderApp,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #132 edge-to-edge라 adjustResize만으로는 입력칸이 키보드 위로 안 밀림
// → 탭 안 화면 틀(TabScreen·SettingsLayout)도 AuthLayout처럼 KeyboardAvoidingView(padding) 안에 입력칸이 있어야 함
const USER_ID = "mock-user-demo";
jest.setTimeout(20000);

beforeEach(async () => {
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  services.conversation = createMockConversationService({ latency: 50 });
  services.messenger = createMockMessengerService();
  services.friends = createMockFriendService({ latency: 20 });
});

const openApp = async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  return root;
};

// 라벨이 label인 입력칸 (맨 위 화면 것)
const inputOf = (root: Instance, label: string) =>
  root
    .findAll(
      n =>
        typeof n.type === "string" &&
        n.props.accessibilityLabel === label &&
        typeof n.props.onChangeText === "function"
    )
    .at(-1);

// 입력칸을 감싼 KeyboardAvoidingView(padding)가 있는지
const avoidsKeyboard = (input: Instance | undefined) => {
  for (let n: Instance | null = input?.parent ?? null; n; n = n.parent) {
    if (n.type === KeyboardAvoidingView) return n.props.behavior === "padding";
  }
  return false;
};

const waitForInput = async (root: Instance, label: string) => {
  await waitUntil(() => !!inputOf(root, label), `입력칸 "${label}"`);
  return inputOf(root, label);
};

describe("#132 키보드가 입력칸을 가리지 않게", () => {
  test("설정 H05 내 상황과 답장 기준 (SettingsLayout)", async () => {
    const root = await openApp();
    await pressByRole(root, "tab", "설정");
    await waitForText(root, "내 계정");
    await press(root, "내 상황과 답장 기준");
    expect(avoidsKeyboard(await waitForInput(root, "답장에 사용해도 되는 내 상황"))).toBe(true);
  });

  test("05 연락 D03 관계 설명 (TabScreen)", async () => {
    const root = await openApp();
    await pressByRole(root, "tab", "연락");
    await waitForText(root, "민지");
    await pressByRole(root, "button", "민지");
    await waitForText(root, "최근 연락");
    await pressByRole(root, "tab", "관계");
    expect(avoidsKeyboard(await waitForInput(root, "관계 설명"))).toBe(true);
  });

  test("06 친구 상세 기본 정보 관계 설명 (TabScreen)", async () => {
    const root = await openApp();
    await pressByRole(root, "tab", "친구");
    await waitForText(root, "민지");
    await pressByRole(root, "button", "민지");
    expect(avoidsKeyboard(await waitForInput(root, "관계 설명"))).toBe(true);
  });
});
