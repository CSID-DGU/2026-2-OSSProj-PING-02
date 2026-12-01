import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import {
  services,
  STORAGE_KEYS,
  type PermissionService,
  type PermissionStatus,
} from "../src/services";
import {
  comeBackToApp,
  findText,
  press,
  pressByRole,
  renderApp,
  waitForNoText,
  waitForText,
  type Instance,
} from "../test-utils/app";

// #119 05 연락 D01: 알림 접근 권한이 꺼져 있으면 빈 상태 대신 권한 안내 + 설정으로 가는 버튼,
// 설정에서 돌아오면 다시 확인해서 켜졌으면 목록
const USER_ID = "mock-user-demo";
jest.setTimeout(20000);

const OFF_TITLE = "알림 접근 권한이 꺼져 있어요";
const CONSEQUENCE = "꺼 두면 대화 정리와 답장 제안을 쓸 수 없어요.";
// 연락 탭 빈 상태 설명 (홈 빈 상태와 제목이 같아 설명으로 구분)
const EMPTY_BODY = "선택한 앱에 새 알림이 오면 여기에 조용히 모아 둘게요.";

// 알림 접근만 다루는 가짜 권한 서비스. 실기기처럼 요청하면 설정 화면만 열고(상태는 그대로),
// 사용자가 설정에서 켰는지는 set으로 정함
const fakePermission = (initial: PermissionStatus, { failCheck = false } = {}) => {
  let status = initial;
  const api: PermissionService = {
    async checkAll() {
      if (failCheck) throw new Error("확인 실패");
      return { notificationListener: status, postNotifications: "granted", contacts: "granted" };
    },
    async request() {
      return { status, openedSettings: true };
    },
    async openSettings() {},
  };
  return {
    api,
    set: (next: PermissionStatus) => {
      status = next;
    },
  };
};

const seed = async ({ empty = false } = {}) => {
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  services.conversation = createMockConversationService({ latency: 50, empty });
  services.messenger = createMockMessengerService();
  services.friends = createMockFriendService({ latency: 50 });
};

const realPermission = services.permission;
afterEach(() => {
  services.permission = realPermission;
});

const openContacts = async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "연락");
  return root;
};

const has = (root: Instance, text: string) => findText(root, text).length > 0;

describe("#119 연락 탭 알림 접근 권한 안내", () => {
  test("꺼져 있고 연락이 없으면 빈 상태 대신 권한 안내와 허용 버튼", async () => {
    await seed({ empty: true });
    services.permission = fakePermission("denied").api;
    const root = await openContacts();
    await waitForText(root, OFF_TITLE);
    expect(has(root, CONSEQUENCE)).toBe(true);
    expect(has(root, "알림 접근 허용하기")).toBe(true);
    expect(has(root, EMPTY_BODY)).toBe(false);
  });

  test("허용하기 → 설정에 다녀와 켜졌으면 안내가 사라지고 연락 목록", async () => {
    await seed();
    const permission = fakePermission("denied");
    services.permission = permission.api;
    const root = await openContacts();
    await waitForText(root, OFF_TITLE);
    await press(root, "알림 접근 허용하기");
    // 설정으로 보낸 뒤: 온보딩 04와 같은 안내
    await waitForText(root, "설정에서 돌아오면 바로 확인할게요");
    permission.set("granted");
    await comeBackToApp();
    await waitForNoText(root, "설정에서 돌아오면 바로 확인할게요");
    expect(has(root, OFF_TITLE)).toBe(false);
    expect(has(root, "민지")).toBe(true);
  });

  test("설정에서 켜지 않고 돌아오면 아직 꺼져 있다는 안내와 설정 다시 열기", async () => {
    await seed({ empty: true });
    services.permission = fakePermission("denied").api;
    const root = await openContacts();
    await waitForText(root, OFF_TITLE);
    await press(root, "알림 접근 허용하기");
    await waitForText(root, "설정에서 돌아오면 바로 확인할게요");
    await comeBackToApp();
    await waitForText(root, "아직 꺼져 있어요");
    expect(has(root, "설정 다시 열기")).toBe(true);
    expect(has(root, EMPTY_BODY)).toBe(false);
  });

  test("켜져 있으면 안내 없이 평소 빈 상태", async () => {
    await seed({ empty: true });
    services.permission = fakePermission("granted").api;
    const root = await openContacts();
    await waitForText(root, EMPTY_BODY);
    expect(has(root, OFF_TITLE)).toBe(false);
  });

  test("권한 상태를 못 읽으면 다시 확인하기", async () => {
    await seed({ empty: true });
    services.permission = fakePermission("denied", { failCheck: true }).api;
    const root = await openContacts();
    await waitForText(root, "권한 상태를 확인하지 못했어요");
    expect(has(root, "다시 확인하기")).toBe(true);
    expect(has(root, EMPTY_BODY)).toBe(false);
  });
});
