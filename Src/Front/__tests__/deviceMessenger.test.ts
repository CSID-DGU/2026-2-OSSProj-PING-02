import type { MessengerNative } from "../src/native/Messenger";
import type { StoredNotification } from "../src/native/NotificationStore";
import {
  CONVERSATION_ERROR_CODE,
  createKeyValueAiReplyStore,
  createMaskNameStore,
  createMockAiReplyService,
  getErrorCode,
  toMaskNames,
  type AiReplyRequest,
  type AiReplyService,
} from "../src/services";
import {
  createDeviceConversationService,
  toConversationKey,
} from "../src/services/conversation/deviceConversationService";
import { createDeviceMessengerService } from "../src/services/conversation/deviceMessengerService";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";

// #69 복사하고 메신저 열기 (Kotlin Messenger 모듈 위의 서비스) + AI 마스킹에 내 이름 넣기

const KAKAO = "com.kakao.talk";

/** 가짜 네이티브 모듈. installed: 열 수 있는 앱, rooms: 알림 동작이 남아 있는 대화방("패키지::id") */
const fakeNative = ({
  installed = [KAKAO, "com.instagram.android", "com.samsung.android.messaging"],
  rooms = [] as string[],
  defaultSms = null as string | null,
  failCopy = false,
  clipboard = "" as string | Error,
  replyRooms = [] as string[],
  failSend = false,
} = {}) => {
  const calls: string[] = [];
  const native: MessengerNative = {
    async copyText(text) {
      if (failCopy) throw Object.assign(new Error("x"), { code: "COPY_FAILED" });
      calls.push(`copy:${text}`);
    },
    async readText() {
      if (clipboard instanceof Error) throw clipboard;
      return clipboard;
    },
    async openApp(pkg) {
      if (!installed.includes(pkg)) {
        throw Object.assign(new Error("x"), { code: "APP_NOT_INSTALLED" });
      }
      calls.push(`app:${pkg}`);
    },
    async openConversation(pkg, id) {
      const ok = rooms.includes(`${pkg}::${id}`);
      if (ok) calls.push(`room:${pkg}::${id}`);
      return ok;
    },
    async getDefaultSmsPackage() {
      return defaultSms;
    },
    async canReply(pkg, id) {
      return replyRooms.includes(`${pkg}::${id}`);
    },
    async sendReply(pkg, id, text) {
      if (!replyRooms.includes(`${pkg}::${id}`)) {
        throw Object.assign(new Error("x"), { code: "REPLY_UNAVAILABLE" });
      }
      if (failSend) throw Object.assign(new Error("x"), { code: "SEND_FAILED" });
      calls.push(`reply:${pkg}::${id}:${text}`);
    },
  };
  return { native, calls };
};

describe("복사", () => {
  test("네이티브 클립보드로 복사한다", async () => {
    const { native, calls } = fakeNative();
    await createDeviceMessengerService(native).copyText("좋아!");
    expect(calls).toEqual(["copy:좋아!"]);
  });

  test("복사가 실패하면 COPY_FAILED", async () => {
    const { native } = fakeNative({ failCopy: true });
    const error = await createDeviceMessengerService(native).copyText("x").catch(e => e);
    expect(getErrorCode(error)).toBe(CONVERSATION_ERROR_CODE.copyFailed);
  });
});

describe("붙여넣기 (#91 클립보드 읽기)", () => {
  test("네이티브 클립보드 글자를 그대로 돌려준다", async () => {
    const { native } = fakeNative({ clipboard: "긴 메시지 전체 내용" });
    expect(await createDeviceMessengerService(native).readClipboard()).toBe(
      "긴 메시지 전체 내용"
    );
  });

  test("클립보드가 비어 있으면 빈 글자 (오류 아님)", async () => {
    const { native } = fakeNative({ clipboard: "" });
    expect(await createDeviceMessengerService(native).readClipboard()).toBe("");
  });

  test("읽기가 실패하면 PASTE_FAILED", async () => {
    const { native } = fakeNative({
      clipboard: Object.assign(new Error("x"), { code: "READ_FAILED" }),
    });
    const error = await createDeviceMessengerService(native)
      .readClipboard()
      .catch(e => e);
    expect(getErrorCode(error)).toBe(CONVERSATION_ERROR_CODE.pasteFailed);
  });
});

describe("메신저 열기", () => {
  test("알림 동작이 남아 있으면 그 대화방을 바로 연다", async () => {
    const { native, calls } = fakeNative({ rooms: [`${KAKAO}::room-1`] });
    await createDeviceMessengerService(native).openApp(
      "KAKAOTALK",
      toConversationKey(KAKAO, "room-1")
    );
    expect(calls).toEqual([`room:${KAKAO}::room-1`]);
  });

  test("대화방 동작이 없으면(앱 재시작 등) 그 알림을 보낸 앱의 첫 화면을 연다", async () => {
    const { native, calls } = fakeNative();
    // 문자 대화가 Google 메시지에서 왔으면 삼성 메시지가 아니라 그 앱을 엶
    const google = "com.google.android.apps.messaging";
    const withGoogle = fakeNative({ installed: [google] });
    await createDeviceMessengerService(withGoogle.native).openApp(
      "SMS",
      toConversationKey(google, "tel:01000000000")
    );
    expect(withGoogle.calls).toEqual([`app:${google}`]);

    await createDeviceMessengerService(native).openApp(
      "KAKAOTALK",
      toConversationKey(KAKAO, "room-9")
    );
    expect(calls).toEqual([`app:${KAKAO}`]);
  });

  test("대화방 id가 없으면(친구에게 첫마디) 연동 앱 패키지로 연다", async () => {
    const { native, calls } = fakeNative();
    await createDeviceMessengerService(native).openApp("INSTAGRAM");
    expect(calls).toEqual(["app:com.instagram.android"]);
  });

  test("기기 대화방 키가 아닌 id(mock 대화 등)는 무시하고 연동 앱으로 연다", async () => {
    const { native, calls } = fakeNative();
    await createDeviceMessengerService(native).openApp("KAKAOTALK", "mock-1");
    expect(calls).toEqual([`app:${KAKAO}`]);
  });

  test("문자는 기기의 기본 문자 앱을 먼저 쓴다", async () => {
    const google = "com.google.android.apps.messaging";
    const { native, calls } = fakeNative({ installed: [google], defaultSms: google });
    await createDeviceMessengerService(native).openApp("SMS");
    expect(calls).toEqual([`app:${google}`]);
  });

  test("기본 문자 앱을 모르면 연동 앱 패키지(삼성 메시지)로 연다", async () => {
    const { native, calls } = fakeNative();
    await createDeviceMessengerService(native).openApp("SMS");
    expect(calls).toEqual(["app:com.samsung.android.messaging"]);
  });

  test("앱이 설치되어 있지 않으면 APP_NOT_INSTALLED", async () => {
    const { native } = fakeNative({ installed: [] });
    const error = await createDeviceMessengerService(native)
      .openApp("KAKAOTALK", toConversationKey(KAKAO, "room-1"))
      .catch(e => e);
    expect(getErrorCode(error)).toBe(CONVERSATION_ERROR_CODE.appNotInstalled);
  });
});

describe("바로 답장 (#91 알림 RemoteInput)", () => {
  const room = toConversationKey(KAKAO, "room-1");

  test("알림 답장 동작이 남아 있는 대화방만 바로 답장할 수 있다", async () => {
    const { native } = fakeNative({ replyRooms: [`${KAKAO}::room-1`] });
    const service = createDeviceMessengerService(native);
    expect(await service.canReplyDirectly(room)).toBe(true);
    expect(await service.canReplyDirectly(toConversationKey(KAKAO, "room-2"))).toBe(false);
    // mock 대화 id 등 기기 대화방 키가 아니면 네이티브에 묻지 않고 false
    expect(await service.canReplyDirectly("mock-1")).toBe(false);
  });

  test("확인 여부를 묻다 실패하면 false (메신저 열기 팝업으로)", async () => {
    const { native } = fakeNative();
    native.canReply = async () => {
      throw new Error("x");
    };
    expect(await createDeviceMessengerService(native).canReplyDirectly(room)).toBe(false);
  });

  test("그 대화방 알림의 답장 동작으로 글자를 보낸다", async () => {
    const { native, calls } = fakeNative({ replyRooms: [`${KAKAO}::room-1`] });
    await createDeviceMessengerService(native).sendReply(room, "이번 주말은 어려워");
    expect(calls).toEqual([`reply:${KAKAO}::room-1:이번 주말은 어려워`]);
  });

  test("알림이 사라졌으면 REPLY_UNAVAILABLE", async () => {
    const { native, calls } = fakeNative();
    const error = await createDeviceMessengerService(native)
      .sendReply(room, "좋아")
      .catch(e => e);
    expect(getErrorCode(error)).toBe(CONVERSATION_ERROR_CODE.replyUnavailable);
    expect(calls).toEqual([]);
  });

  test("기기 대화방이 아니면 보내지 않고 REPLY_UNAVAILABLE", async () => {
    const { native, calls } = fakeNative({ replyRooms: [`${KAKAO}::room-1`] });
    const error = await createDeviceMessengerService(native)
      .sendReply("mock-1", "좋아")
      .catch(e => e);
    expect(getErrorCode(error)).toBe(CONVERSATION_ERROR_CODE.replyUnavailable);
    expect(calls).toEqual([]);
  });

  test("그 밖의 실패는 SEND_FAILED", async () => {
    const { native } = fakeNative({
      replyRooms: [`${KAKAO}::room-1`],
      failSend: true,
    });
    const error = await createDeviceMessengerService(native)
      .sendReply(room, "좋아")
      .catch(e => e);
    expect(getErrorCode(error)).toBe(CONVERSATION_ERROR_CODE.sendFailed);
  });
});

describe("AI 마스킹에 내 이름 넣기", () => {
  test.each([
    ["권민재", ["권민재", "민재"]],
    ["남궁민수", ["남궁민수", "민수"]],
    ["이산", ["이산"]],
    ["  김지은 ", ["김지은", "지은"]],
    ["Alex", ["Alex"]],
    ["", []],
  ])("%s → %j", (name, expected) => {
    expect(toMaskNames(name)).toEqual(expected);
  });

  test("로그인하면 이름이 들어가고 로그아웃하면 비워진다", () => {
    const store = createMaskNameStore();
    store.setUserName("권민재");
    expect(store.get()).toEqual(["권민재", "민재"]);
    store.setUserName(null);
    expect(store.get()).toEqual([]);
  });

  test("본문에 나온 내 이름은 AI로 보내기 전에 가려진다", async () => {
    const sent: AiReplyRequest[] = [];
    const base = createMockAiReplyService();
    const ai: AiReplyService = {
      reply: async req => {
        sent.push(req);
        return base.reply(req);
      },
    };
    const names = createMaskNameStore();
    names.setUserName("권민재");
    const row: StoredNotification = {
      id: 1,
      packageName: KAKAO,
      appName: "카카오톡",
      conversationId: "room-1",
      conversationTitle: "지은",
      messageId: null,
      isMention: false,
      contentType: "text",
      isPlaceholder: false,
      senderId: null,
      sender: "지은",
      text: "민재야 권민재 맞지? 토요일에 저녁 먹을래?",
      isGroupConversation: false,
      messageTime: 1_000,
      savedAt: 1_000,
    };
    const storage = createMemoryStorage();
    const service = createDeviceConversationService({
      source: {
        getNotifications: async () => [row],
        getConversationMessages: async () => [row],
      },
      storage,
      ai,
      aiReplies: createKeyValueAiReplyStore(storage),
      getMaskNames: async () => names.get(),
    });

    await service.analyze(toConversationKey(KAKAO, "room-1"));

    expect(sent).toHaveLength(1);
    expect(sent[0].text).not.toContain("민재");
    expect(sent[0].text).not.toContain("지은");
    expect(sent[0].text).toMatch(/\[이름\d+\]/);
  });
});
