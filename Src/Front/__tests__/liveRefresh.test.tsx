import ReactTestRenderer from "react-test-renderer";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import { NOTIFICATION_READ_KEY } from "../src/services/notification/NotificationService";
import {
  services,
  STORAGE_KEYS,
  type CalendarEvent,
  type ConversationService,
} from "../src/services";
import {
  comeBackToApp,
  findText,
  pressByRole,
  renderApp,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #136 앱을 켜 둔 채 새 메시지가 오면 친구 목록·친구 상세·알림 센터·홈 다가오는 일정도 바로 반영
// (예전에는 화면에 다시 들어와야(재접속) 바뀜. 연락 목록·상세는 #71에서 이미 됨)
const USER_ID = "mock-user-demo";
jest.setTimeout(20000);

// 새 메시지 저장 신호를 테스트에서 보낼 수 있는 연락 서비스
let emitConversations: () => void = () => {};
const controllableConversations = (): ConversationService => {
  const base = createMockConversationService({ latency: 10 });
  const listeners = new Set<() => void>();
  emitConversations = () => listeners.forEach(l => l());
  return {
    ...base,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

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
  await services.userStorage.removeItem(NOTIFICATION_READ_KEY);
  services.conversation = controllableConversations();
  services.messenger = createMockMessengerService();
  services.friends = createMockFriendService({ latency: 10 });
});

afterEach(() => jest.restoreAllMocks());

// 새 메시지 저장 신호 (화면은 0.5초 안의 신호를 묶어 한 번 다시 읽음)
const newMessage = async () => {
  await ReactTestRenderer.act(async () => emitConversations());
};

const has = (root: Instance, text: string) => findText(root, text).length > 0;

const openApp = async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  return root;
};

// 처음엔 그 사람을 빼고 돌려주다가 show()하면 넣는 친구 목록 (새 메시지로 NEW가 생긴 것처럼)
const hideFriendUntilShown = (name: string) => {
  let hidden = true;
  const original = services.friends.list.bind(services.friends);
  jest.spyOn(services.friends, "list").mockImplementation(async () => {
    const all = await original();
    return hidden ? all.filter(f => f.person.displayName !== name) : all;
  });
  return () => {
    hidden = false;
  };
};


// 친구 줄(접근성 이름에 메신저 이름이 들어감)이 보일 때까지. #172부터 홈 카드에도 같은 이름이 나와서 이름만으로 기다리면 홈 카드를 누름
const waitForFriendRow = (root: Instance, name: string) =>
  waitUntil(
    () =>
      root.findAll(
        n =>
          n.props.accessibilityRole === "button" &&
          typeof n.props.accessibilityLabel === "string" &&
          n.props.accessibilityLabel.startsWith(`${name}, `) &&
          /카카오톡|인스타그램|문자/.test(n.props.accessibilityLabel)
      ).length > 0,
    `친구 줄 ${name}`
  );

describe("#136 06 친구 목록", () => {
  test("보는 동안 새 메시지가 저장되면 다시 읽음", async () => {
    const show = hideFriendUntilShown("유영서");
    const root = await openApp();
    await pressByRole(root, "tab", "친구");
    await waitForText(root, "민지");
    expect(has(root, "유영서")).toBe(false);

    show();
    await newMessage();
    await waitForText(root, "유영서");
  });

  test("앱이 뒤에 있다가 앞으로 오면 다시 읽음", async () => {
    const show = hideFriendUntilShown("유영서");
    const root = await openApp();
    await pressByRole(root, "tab", "친구");
    await waitForText(root, "민지");

    show();
    await comeBackToApp();
    await waitForText(root, "유영서");
  });
});

describe("#136 06 친구 상세", () => {
  test("보는 동안 새 메시지가 저장되면 다시 읽음 (친구 줄 이름)", async () => {
    const root = await openApp();
    await pressByRole(root, "tab", "친구");
    await waitForFriendRow(root, "민지");
    await pressByRole(root, "button", "민지");
    await waitForText(root, "관계 설명");

    const original = services.friends.get.bind(services.friends);
    jest.spyOn(services.friends, "get").mockImplementation(async id => {
      const detail = await original(id);
      return { ...detail, person: { ...detail.person, displayName: "민지 (새 이름)" } };
    });
    await newMessage();
    await waitForText(root, "민지 (새 이름)");
  });
});

describe("#136 C09 알림 센터", () => {
  test("보는 동안 알림이 바뀌면(notifications.onChange) 다시 읽음", async () => {
    let empty = true;
    const listeners = new Set<() => void>();
    const original = services.notifications.list.bind(services.notifications);
    jest
      .spyOn(services.notifications, "list")
      .mockImplementation(async () => (empty ? [] : original()));
    jest.spyOn(services.notifications, "onChange").mockImplementation(listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    });

    const root = await openApp();
    await pressByRole(root, "button", "알림");
    await waitUntil(() => !has(root, "새 연락이 도착했어요"), "빈 알림 센터");

    empty = false;
    await ReactTestRenderer.act(async () => listeners.forEach(l => l()));
    await waitForText(root, "새 연락이 도착했어요");
  });
});

describe("#136 04 홈 다가오는 일정", () => {
  test("보는 동안 새 메시지가 저장되면 다시 읽음", async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(12, 0, 0, 0);
    const event: CalendarEvent = {
      id: "e-live",
      title: "새로 잡힌 모임",
      date: tomorrow.toISOString(),
      allDay: false,
      people: [],
      kind: "other",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    let events: CalendarEvent[] = [];
    jest.spyOn(services.calendar, "list").mockImplementation(async () => events);

    const root = await openApp();
    expect(has(root, "새로 잡힌 모임")).toBe(false);

    events = [event];
    await newMessage();
    await waitForText(root, "새로 잡힌 모임");
  });
});
