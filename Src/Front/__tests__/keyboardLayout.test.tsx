import { act } from "react";
import { DeviceEventEmitter, KeyboardAvoidingView, ScrollView, TextInput } from "react-native";
import { scrollTargetFor } from "../src/hooks/useScrollToFocusedInput";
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

// #158 입력칸을 누르면 키보드 위로 자동 스크롤 (KAV가 본문을 줄인 뒤 입력칸이 키보드 뒤에 남던 문제)
describe("#158 입력칸 자동 스크롤", () => {
  test("가려진 입력칸만 아래 여백 48까지 보이게, 이미 보이면 그대로", () => {
    // 스크롤 영역: 화면 y 100 ~ 400 (높이 300)
    const scroll = { y: 100, height: 300 };
    expect(scrollTargetFor({ y: 200, height: 40 }, scroll, 500)).toBeNull();
    // 입력칸 화면 y 380 (내용 안 y 600): 600 + 40 + 48 - 300 = 388
    expect(scrollTargetFor({ y: 380, height: 40 }, scroll, 600)).toBe(388);
    // 영역보다 큰 입력칸은 위쪽을 맞춤
    expect(scrollTargetFor({ y: 380, height: 400 }, scroll, 600)).toBe(600);
  });

  // 입력칸이 든 가장 가까운 ScrollView
  const scrollOf = (input: Instance | undefined) => {
    for (let n: Instance | null = input?.parent ?? null; n; n = n.parent) {
      if (n.type === ScrollView) return n;
    }
    return null;
  };

  test("설정 H05: 키보드가 올라오면 포커스된 입력칸이 가려졌을 때 그 위치로 스크롤", async () => {
    const root = await openApp();
    await pressByRole(root, "tab", "설정");
    await waitForText(root, "내 계정");
    await press(root, "내 상황과 답장 기준");
    const input = await waitForInput(root, "답장에 사용해도 되는 내 상황");
    const scrollNode = scrollOf(input);
    expect(typeof scrollNode?.props.onLayout).toBe("function");
    const scroll = scrollNode!.instance as {
      getNativeScrollRef: () => unknown;
      getInnerViewRef: () => unknown;
      scrollTo: (o: { y: number; animated?: boolean }) => void;
    };
    const scrollTo = jest.spyOn(scroll, "scrollTo").mockImplementation(() => {});
    jest.spyOn(scroll, "getInnerViewRef").mockReturnValue({});
    jest.spyOn(scroll, "getNativeScrollRef").mockReturnValue({
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 100, 360, 300),
    });
    const focused = jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 380, 320, 40),
      measureLayout: (_rel: unknown, ok: (x: number, y: number) => void) => ok(0, 600),
    } as never);

    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidShow", {
        endCoordinates: { screenX: 0, screenY: 500, width: 360, height: 300 },
      });
      await new Promise<void>(r => setTimeout(r, 120));
    });
    expect(scrollTo).toHaveBeenCalledWith({ y: 388, animated: true });
    focused.mockRestore();
  });

  test("회원가입(AuthLayout): 입력칸이 가려지면 칸 아래 안내 문구까지 보이게 스크롤 (#162)", async () => {
    services.tokens.set(null);
    const root = await renderApp();
    await press(root, "시작하기");
    await press(root, "회원가입");
    const input = await waitForInput(root, "아이디");
    const scrollNode = scrollOf(input);
    expect(typeof scrollNode?.props.onLayout).toBe("function");
    const scroll = scrollNode!.instance as {
      getNativeScrollRef: () => unknown;
      getInnerViewRef: () => unknown;
      scrollTo: (o: { y: number; animated?: boolean }) => void;
    };
    const scrollTo = jest.spyOn(scroll, "scrollTo").mockImplementation(() => {});
    jest.spyOn(scroll, "getInnerViewRef").mockReturnValue({});
    jest.spyOn(scroll, "getNativeScrollRef").mockReturnValue({
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 100, 360, 300),
    });
    const focused = jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 360, 320, 52),
      measureLayout: (_rel: unknown, ok: (x: number, y: number) => void) => ok(0, 700),
    } as never);

    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidShow", {
        endCoordinates: { screenX: 0, screenY: 500, width: 360, height: 300 },
      });
      await new Promise<void>(r => setTimeout(r, 120));
    });
    // 700 + 52 + 48 - 300 = 500 (입력칸 아래 여백 48에 안내 문구가 들어감)
    expect(scrollTo).toHaveBeenCalledWith({ y: 500, animated: true });
    focused.mockRestore();
  });
});
