import { Text } from "react-native";
import ReactTestRenderer from "react-test-renderer";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { MalssiatProvider } from "../src/core";
import { Toast, ToastProvider } from "../src/core/ui/toast";
import ReplyEdit from "../src/pages/contact/ReplyEdit";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import {
  createMockConversationService,
  createMockMessengerService,
} from "../src/services/conversation/mockConversationService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import { createDeviceFriendService } from "../src/services/friend/deviceFriendService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import { services, STORAGE_KEYS, type ConversationService } from "../src/services";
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

// #113 프론트 점검: 실패 안내·오류 토스트 아이콘·바로 보내기 뒤 처리·새 친구 확인 이동·친구 저장소 쓰기
const USER_ID = "mock-user-demo";
jest.setTimeout(20000);

const seed = async () => {
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  await services.storage.removeItem(`${STORAGE_KEYS.homeHelp}.${USER_ID}`);
  services.conversation = createMockConversationService({ latency: 50 });
  services.messenger = createMockMessengerService();
  services.friends = createMockFriendService({ latency: 50 });
};

beforeEach(seed);
afterEach(() => jest.restoreAllMocks());

// 지금 떠 있는 토스트의 아이콘 ("success" | "error" | "none")
const toastIcon = (root: Instance, message: string) =>
  root.findAll(n => n.type === Toast && n.props.message === message).at(-1)
    ?.props.icon;

const waitForToast = async (root: Instance, message: string) => {
  await waitUntil(() => toastIcon(root, message) !== undefined, `토스트 "${message}"`);
  return toastIcon(root, message);
};

const SAVE_FAILED = "저장하지 못했어요. 다시 시도해 주세요";
const LOAD_FAILED = "잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요";

const openFriends = async () => {
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "친구");
  await waitForText(root, "NEW");
  return root;
};

const openNew = async (root: Instance, name: string) => {
  await waitForText(root, name);
  const row = root
    .findAll(
      n =>
        typeof n.props.onPress === "function" &&
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith(`${name}, NEW`)
    )
    .at(-1);
  if (!row) throw new Error(`${name} NEW 줄이 없습니다`);
  await pressByRole(root, "button", row.props.accessibilityLabel);
  await waitForText(root, "새 친구 추가하기");
};

const tabSelected = (root: Instance, label: string) =>
  root.findAll(
    n =>
      n.props.accessibilityRole === "tab" &&
      n.props.accessibilityLabel === label &&
      n.props.accessibilityState?.selected === true
  ).length > 0;

describe("#113 친구 화면 실패 안내", () => {
  test("하트·별 저장이 실패하면 오류 토스트, 표시는 그대로", async () => {
    const root = await openFriends();
    await waitForText(root, "준호");
    jest
      .spyOn(services.friends, "setFavorite")
      .mockRejectedValue(new Error("저장 실패"));
    await pressByRole(root, "checkbox", "준호 중요한 친구로 표시");
    expect(await waitForToast(root, SAVE_FAILED)).toBe("error");
  });

  test("NEW: 새 친구 추가가 실패하면 오류 토스트, E02에 남는다", async () => {
    const root = await openFriends();
    await openNew(root, "유영서");
    jest
      .spyOn(services.friends, "addFriend")
      .mockRejectedValue(new Error("저장 실패"));
    await press(root, "새 친구 추가하기");
    expect(await waitForToast(root, SAVE_FAILED)).toBe("error");
    expect(findText(root, "새 친구 추가하기").length).toBeGreaterThan(0);
  });

  test("NEW: 연결할 친구 목록을 못 읽으면 시트를 열지 않고 오류 토스트", async () => {
    const root = await openFriends();
    await openNew(root, "유영서");
    jest
      .spyOn(services.friends, "list")
      .mockRejectedValue(new Error("불러오기 실패"));
    await press(root, "다른 친구에게 연결하기");
    expect(await waitForToast(root, LOAD_FAILED)).toBe("error");
    expect(findText(root, "기존 친구에게 연결").length).toBe(0);
  });
});

describe("#113 실패 토스트 아이콘", () => {
  test("D02 분석 대화방 저장이 실패하면 초록 체크가 아니라 오류 아이콘", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘의 도움 수준");
    await pressByRole(root, "tab", "연락");
    await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
    await pressByRole(root, "button", "분석 대화방 관리");
    await waitForText(root, "변경 사항 저장하기");
    jest
      .spyOn(services.conversation, "setAnalysisOffIds")
      .mockRejectedValue(new Error("저장 실패"));
    await pressByRole(root, "checkbox", "하늘");
    await press(root, "변경 사항 저장하기");
    expect(await waitForToast(root, SAVE_FAILED)).toBe("error");
  });
});

describe("#113 홈 새 친구 확인", () => {
  test("친구 탭에서 다른 탭을 보고 있었어도 NEW 탭으로 연다", async () => {
    const root = await openFriends();
    await pressByRole(root, "tab", "가족");
    await waitUntil(() => tabSelected(root, "가족"), "가족 탭");
    await pressByRole(root, "tab", "홈");
    await waitForText(root, "새 친구 확인");
    await pressByRole(root, "button", "새 친구 확인");
    await waitUntil(() => tabSelected(root, "NEW"), "NEW 탭 선택");
    expect(tabSelected(root, "가족")).toBe(false);
  });
});

// 10 답장 다듬기(대화 답장): 지금은 첫마디로만 열리지만 대화 답장 경로도 남아 있어 화면만 따로 띄워 확인
describe("#113 답장 다듬기 바로 보내기", () => {
  const Stack = createNativeStackNavigator();
  const ListScreen = () => <Text>목록 화면</Text>;

  const renderReplyEdit = async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <MalssiatProvider>
          <ToastProvider>
            <NavigationContainer
              initialState={{
                index: 1,
                routes: [
                  { name: "List" },
                  {
                    name: "ReplyEdit",
                    params: { conversationId: "minji", text: "다음에 보자!" },
                  },
                ],
              }}
            >
              <Stack.Navigator>
                <Stack.Screen name="List" component={ListScreen} />
                <Stack.Screen name="ReplyEdit" component={ReplyEdit as never} />
              </Stack.Navigator>
            </NavigationContainer>
          </ToastProvider>
        </MalssiatProvider>
      );
    });
    const root = renderer.root;
    await waitForText(root, "답장 내용");
    return { root, renderer };
  };

  test("보낸 뒤 답장함 표시만 실패해도 보낸 것으로 보고 목록으로 (오류로 보여 두 번 보내지 않게)", async () => {
    const sendReply = jest.spyOn(services.messenger, "sendReply");
    jest
      .spyOn(services.conversation, "markReplied")
      .mockRejectedValue(new Error("저장 실패"));
    const { root, renderer } = await renderReplyEdit();
    await press(root, "확인하고 보내기");
    await waitForText(root, "이 답장을 보낼까요?");
    await press(root, "보내기");
    // 아래 목록 화면은 늘 그려져 있어서, 답장 다듬기 화면이 내려갔는지로 확인
    await waitForNoText(root, "답장 내용");
    expect(sendReply).toHaveBeenCalledTimes(1);
    expect(
      findText(root, "잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요.").length
    ).toBe(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test("바로 답장 확인만 실패하면 화면은 열리고 복사하기로", async () => {
    jest
      .spyOn(services.messenger, "canReplyDirectly")
      .mockRejectedValue(new Error("확인 실패"));
    const { root, renderer } = await renderReplyEdit();
    expect(findText(root, "확인하고 보내기").length).toBe(0);
    expect(
      findText(root, "알림이 남아 있지 않아 여기서 바로 보낼 수는 없어요.").length
    ).toBe(1);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});

describe("#113 친구 저장소 쓰기", () => {
  test("바뀐 게 없으면 저장소에 다시 쓰지 않는다 (목록 읽기·같은 연락처 다시 가져오기)", async () => {
    const storage = createMemoryStorage();
    const conversation = {
      list: async () => [],
      get: async () => {
        throw new Error("없음");
      },
    } as unknown as Pick<ConversationService, "list" | "get">;
    const friends = createDeviceFriendService({ storage, conversation });
    const contacts = [{ id: "c1", name: "연락처 친구", phone: "010-1234-5678" }];
    await friends.importContacts(contacts);

    const setItem = jest.spyOn(storage, "setItem");
    await friends.list();
    await friends.list();
    await friends.importContacts(contacts);
    expect(setItem).not.toHaveBeenCalled();

    // 바뀌면 씀
    await friends.importContacts([...contacts, { id: "c2", name: "새 연락처", phone: "010-9876-5432" }]);
    expect(setItem).toHaveBeenCalledTimes(1);
  });
});
