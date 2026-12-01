import ReactTestRenderer from "react-test-renderer";
import { Toast } from "../src/core/ui/toast";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockContactsService } from "../src/services/contacts/ContactsService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import { friendContactIds } from "../src/services/friend/contactMatch";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import {
  services,
  STORAGE_KEYS,
  type FriendSummary,
  type PermissionService,
  type PermissionStatus,
} from "../src/services";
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

// #125 08 설정 H03 연락처 불러오기: 온보딩 07(권한)·08(불러오는 중)·09(선택)를 설정에서 다시 씀
// mock 연락처 42명 중 c1(010-1234-5678)·c2(010-2345-6789)는 mock 친구 민지·김서연 선배의 번호
const USER_ID = "mock-user-demo";
jest.setTimeout(20000);

const fakePermission = (contacts: PermissionStatus) => {
  let status = contacts;
  const api: PermissionService = {
    async checkAll() {
      return { notificationListener: "granted", postNotifications: "granted", contacts: status };
    },
    async request() {
      status = "granted";
      return { status, openedSettings: false };
    },
    async openSettings() {
      status = "granted";
    },
  };
  return api;
};

const realPermission = services.permission;
const realContacts = services.contacts;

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
  services.contacts = createMockContactsService(6);
  services.permission = fakePermission("granted");
});

afterEach(() => {
  services.permission = realPermission;
  services.contacts = realContacts;
  jest.restoreAllMocks();
});

const openContactsImport = async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "설정");
  await waitForText(root, "내 계정");
  await press(root, "연락처 불러오기");
  return root;
};

// 연락처 줄의 체크 상태 (이름으로)
const checked = (root: Instance, name: string) =>
  root
    .findAll(
      n =>
        n.props.accessibilityRole === "checkbox" &&
        typeof n.props.onPress === "function" &&
        String(n.props.accessibilityLabel).startsWith(`${name}, `)
    )
    .at(-1)?.props.accessibilityState?.checked;

const pressRow = async (root: Instance, name: string) => {
  const row = root
    .findAll(
      n =>
        n.props.accessibilityRole === "checkbox" &&
        typeof n.props.onPress === "function" &&
        String(n.props.accessibilityLabel).startsWith(`${name}, `)
    )
    .at(-1)!;
  await ReactTestRenderer.act(async () => row.props.onPress());
};

const toastIcon = (root: Instance, message: string) =>
  root.findAll(n => n.type === Toast && n.props.message === message).at(-1)?.props.icon;

describe("#125 설정 H03 연락처 불러오기", () => {
  test("권한이 있으면 바로 09: 이미 친구인 연락처만 선택돼 있고 새 연락처는 고르지 않은 채", async () => {
    const root = await openContactsImport();
    await waitForText(root, "친구로 추가할 연락처를\n선택해요");
    expect(checked(root, "김민지")).toBe(true);
    expect(checked(root, "박준호")).toBe(true);
    expect(checked(root, "어수빈")).toBe(false);
    expect(findText(root, "2명 친구로 저장하기").length).toBe(1);
    // 설정에서는 건너뛰기 없음, 설명은 설정용
    expect(findText(root, "건너뛰기").length).toBe(0);
    expect(
      findText(root, "이미 친구인 연락처는 선택돼 있어요. 새로 추가할\n연락처를 골라 주세요").length
    ).toBe(1);
  });

  test("새 연락처를 골라 저장하면 친구로 들어가고 토스트와 함께 설정으로", async () => {
    const root = await openContactsImport();
    await waitForText(root, "친구로 추가할 연락처를\n선택해요");
    await pressRow(root, "어수빈");
    await press(root, "3명 친구로 저장하기");
    await waitForText(root, "저장했어요");
    await waitForNoText(root, "3명 친구로 저장하기");
    expect(findText(root, "내 계정").length).toBeGreaterThan(0);
    const names = (await services.friends.list()).map(f => f.person.displayName);
    expect(names).toContain("어수빈");
  });

  test("친구로 넣지 못하면 오류 토스트, 화면에 남는다", async () => {
    const root = await openContactsImport();
    await waitForText(root, "친구로 추가할 연락처를\n선택해요");
    jest
      .spyOn(services.friends, "importContacts")
      .mockRejectedValue(new Error("저장 실패"));
    await pressRow(root, "어수빈");
    await press(root, "3명 친구로 저장하기");
    await waitUntil(
      () => toastIcon(root, "저장하지 못했어요. 다시 시도해주세요.") === "error",
      "오류 토스트"
    );
    expect(findText(root, "3명 친구로 저장하기").length).toBe(1);
  });

  test("권한이 없으면 07부터: 허용하면 설정 탭 안의 09로", async () => {
    services.permission = fakePermission("denied");
    const root = await openContactsImport();
    await waitForText(root, "연락처로 친구 목록을\n만들어볼까요?");
    await press(root, "연락처 가져오기");
    await waitForText(root, "친구로 추가할 연락처를\n선택해요");
    expect(checked(root, "김민지")).toBe(true);
  });
});

describe("#125 이미 친구인 연락처 찾기", () => {
  const friend = (
    id: string,
    { isFriend = true, phone, sms }: { isFriend?: boolean; phone?: string; sms?: string }
  ): FriendSummary =>
    ({
      person: { id, displayName: id, isFriend, frozen: false, ...(phone ? { phone } : {}) },
      accounts: sms ? [{ id: `SMS:tel:${sms}`, personId: id, app: "SMS", senderName: id }] : [],
    }) as unknown as FriendSummary;

  test("번호(+82·하이픈 차이 무시)·문자 계정으로 찾고, NEW는 친구가 아님, 번호 없는 연락처는 예전 선택으로", () => {
    const contacts = [
      { id: "a", name: "가", phone: "+82 10-1111-2222" },
      { id: "b", name: "나", phone: "010-3333-4444" },
      { id: "c", name: "다", phone: "010-5555-6666" },
      { id: "d", name: "라", phone: "" },
      { id: "e", name: "마", phone: "" },
    ];
    const ids = friendContactIds(
      contacts,
      [
        friend("p1", { phone: "010-1111-2222" }),
        friend("p2", { sms: "01033334444" }),
        friend("p3", { isFriend: false, phone: "010-5555-6666" }),
      ],
      new Set(["d"])
    );
    expect([...ids].sort()).toEqual(["a", "b", "d"]);
  });
});
