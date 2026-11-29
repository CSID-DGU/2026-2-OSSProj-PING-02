import type { RemindersNative } from "../src/native/Reminders";
import type { StoredNotification } from "../src/native/NotificationStore";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockConversationService } from "../src/services/conversation/mockConversationService";
import {
  createDeviceConversationService,
  toConversationKey,
} from "../src/services/conversation/deviceConversationService";
import {
  createDeviceReminderService,
  createMockReminderService,
  type ReminderPermission,
} from "../src/services/reminder/ReminderService";
import {
  createDevicePermissionService,
  POST_NOTIFICATIONS,
} from "../src/services/permission/devicePermissionService";
import { createMockPermissionService } from "../src/services/permission/mockPermissionService";
import type { PermissionStatus } from "../src/services/permission/PermissionService";
import {
  createReminderLaunchQueue,
  parseReminderUrl,
  reminderLaunch,
  startReminderLaunchCapture,
  type LinkingApi,
} from "../src/services/reminder/reminderLaunch";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  services,
  STORAGE_KEYS,
} from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import { findText, renderApp, waitForText, waitUntil } from "../test-utils/app";

// #91 나중에 답하기 알림: 예약·취소, 권한 팝업, 알림을 눌렀을 때 대화 상세로

jest.setTimeout(15000);

const KAKAO = "com.kakao.talk";
const ROOM = toConversationKey(KAKAO, "room-1");
const AT = "2026-11-29T00:00:00.000Z";

const fakeNative = (fail = false) => {
  const calls: string[] = [];
  const native: RemindersNative = {
    async schedule(key, at) {
      if (fail) throw Object.assign(new Error("x"), { code: "SCHEDULE_FAILED" });
      calls.push(`schedule:${key}@${at}`);
    },
    async cancel(key) {
      calls.push(`cancel:${key}`);
    },
  };
  return { native, calls };
};

// services.permission 대신 (앱 알림 상태만 정해 둠)
const fakePermission = (status: PermissionStatus = "denied") => {
  const requests: string[] = [];
  const api: ReminderPermission = {
    checkAll: async () => ({ notificationListener: "granted", contacts: "granted", postNotifications: status }),
    request: async key => {
      requests.push(key);
      return { status: "denied", openedSettings: false };
    },
  };
  return { api, requests };
};

const isDevice = (id: string) => id.includes("::");

describe("알림 예약 서비스", () => {
  test("대화 키와 시각(ms)만 네이티브에 넘긴다", async () => {
    const { native, calls } = fakeNative();
    const service = createDeviceReminderService(native, fakePermission("granted").api, isDevice);
    await service.schedule(ROOM, AT);
    expect(calls).toEqual([`schedule:${ROOM}@${Date.parse(AT)}`]);
  });

  test("앱 알림 권한이 꺼져 있으면(denied) 처음 미룰 때 시스템 팝업을 띄우고, 거절해도 예약은 한다", async () => {
    const { native, calls } = fakeNative();
    const permission = fakePermission("denied");
    await createDeviceReminderService(native, permission.api, isDevice).schedule(ROOM, AT);
    expect(permission.requests).toEqual(["postNotifications"]);
    expect(calls).toHaveLength(1);
  });

  test("권한이 이미 있거나(granted) 다시 묻지 않음(blocked)이면 묻지 않는다", async () => {
    for (const status of ["granted", "blocked"] as const) {
      const permission = fakePermission(status);
      const { native, calls } = fakeNative();
      await createDeviceReminderService(native, permission.api, isDevice).schedule(ROOM, AT);
      expect(permission.requests).toEqual([]);
      expect(calls).toHaveLength(1);
    }
  });

  // 팀 결정 "다시 묻기": 온보딩 06-1과 같은 permission 서비스라 "다시 묻지 않음"을 한 곳에서 기억
  describe("온보딩 06-1과 같은 권한 서비스 (#88·#91)", () => {
    const androidPermission = (results: string[]) => {
      const calls: string[] = [];
      let granted = false;
      return {
        calls,
        api: {
          check: async () => granted,
          request: async (p: string) => {
            calls.push(`request:${p}`);
            const result = results.shift() ?? "never_ask_again";
            granted = result === "granted";
            return result;
          },
          openSettings: async () => {},
        },
      };
    };

    test("온보딩에서 거절했으면 처음 미룰 때 한 번 더 묻고, 다시 묻지 않음이 되면 그 뒤로는 묻지 않는다", async () => {
      const android = androidPermission(["denied", "never_ask_again"]);
      const permission = createDevicePermissionService(android.api, createMockPermissionService("allow"));
      const reminders = createDeviceReminderService(fakeNative().native, permission, isDevice);

      // 온보딩 06-1에서 거절
      expect((await permission.request("postNotifications")).status).toBe("denied");
      // 처음 미룰 때 한 번 더 → 다시 묻지 않음
      await reminders.schedule(ROOM, AT);
      expect(android.calls).toEqual([`request:${POST_NOTIFICATIONS}`, `request:${POST_NOTIFICATIONS}`]);
      expect((await permission.checkAll()).postNotifications).toBe("blocked");
      // 그 뒤로는 팝업 없음
      await reminders.schedule(ROOM, AT);
      expect(android.calls).toHaveLength(2);
    });

    test("온보딩에서 허용했거나 Android 12 이하면 미룰 때 묻지 않는다", async () => {
      const allowed = androidPermission(["granted"]);
      const permission = createDevicePermissionService(allowed.api, createMockPermissionService("allow"));
      await permission.request("postNotifications");
      await createDeviceReminderService(fakeNative().native, permission, isDevice).schedule(ROOM, AT);
      expect(allowed.calls).toHaveLength(1);

      const old = androidPermission([]);
      const oldPermission = createDevicePermissionService(old.api, createMockPermissionService("allow"), undefined, 32);
      await createDeviceReminderService(fakeNative().native, oldPermission, isDevice).schedule(ROOM, AT);
      expect(old.calls).toEqual([]);
    });
  });

  test("기기 대화방이 아니면(mock 대화 등) 예약·취소하지 않는다", async () => {
    const { native, calls } = fakeNative();
    const permission = fakePermission();
    const service = createDeviceReminderService(native, permission.api, isDevice);
    await service.schedule("minji", AT);
    await service.cancel("minji");
    expect(calls).toEqual([]);
    expect(permission.requests).toEqual([]);
  });

  test("취소는 그 대화 키로", async () => {
    const { native, calls } = fakeNative();
    await createDeviceReminderService(native, fakePermission().api, isDevice).cancel(ROOM);
    expect(calls).toEqual([`cancel:${ROOM}`]);
  });
});

describe("연락 상태와 예약 맞추기 (deviceConversationService)", () => {
  const row: StoredNotification = {
    id: 1,
    packageName: KAKAO,
    appName: "카카오톡",
    conversationId: "room-1",
    conversationTitle: "민지",
    messageId: null,
    isMention: false,
    contentType: "text",
    isPlaceholder: false,
    senderId: null,
    sender: "민지",
    text: "토요일에 볼래?",
    isGroupConversation: false,
    messageTime: 1_000,
    savedAt: 1_000,
  };

  const setup = (reminders = createMockReminderService()) => {
    const storage = createMemoryStorage();
    const service = createDeviceConversationService({
      source: {
        getNotifications: async () => [row],
        getConversationMessages: async () => [row],
      },
      storage,
      ai: createMockAiReplyService(),
      aiReplies: createKeyValueAiReplyStore(storage),
      reminders,
    });
    return { service, reminders };
  };

  test("미루면 예약하고, 다시 미루면 시각이 바뀐다", async () => {
    const { service, reminders } = setup();
    await service.deferReply(ROOM, AT);
    expect(reminders.scheduled.get(ROOM)).toBe(AT);
    await service.deferReply(ROOM, "2026-12-01T00:00:00.000Z");
    expect(reminders.scheduled.get(ROOM)).toBe("2026-12-01T00:00:00.000Z");
  });

  test.each([
    ["답장함", "markReplied"],
    ["확인함", "markChecked"],
    ["미룬 것 취소", "cancelDeferred"],
  ] as const)("%s이면 예약을 지운다", async (_, method) => {
    const { service, reminders } = setup();
    await service.deferReply(ROOM, AT);
    await service[method](ROOM);
    expect(reminders.scheduled.has(ROOM)).toBe(false);
  });

  test("날짜 없이 보관하면 예약하지 않고 예전 예약을 지운다", async () => {
    const { service, reminders } = setup();
    await service.deferReply(ROOM, AT);
    await service.deferReply(ROOM, null);
    expect(reminders.scheduled.has(ROOM)).toBe(false);
  });

  test("예약이 실패해도 미루기는 저장된다", async () => {
    const reminders = createMockReminderService();
    reminders.schedule = async () => {
      throw new Error("x");
    };
    const { service } = setup(reminders);
    const item = await service.deferReply(ROOM, AT);
    expect(item.remindAt).toBe(AT);
    const [summary] = await service.list();
    expect(summary.deferred?.remindAt).toBe(AT);
  });
});

describe("알림을 눌렀을 때 주소", () => {
  test("대화 키를 꺼낸다 (Kotlin Uri.Builder 인코딩)", () => {
    expect(
      parseReminderUrl("malssiat://reminder?conversationId=com.kakao.talk%3A%3Aroom-1")
    ).toBe("com.kakao.talk::room-1");
    expect(
      parseReminderUrl(
        "malssiat://reminder?conversationId=com.google.android.apps.messaging%3A%3Atel%3A%2B8210%201234"
      )
    ).toBe("com.google.android.apps.messaging::tel:+8210 1234");
  });

  test("다른 주소는 무시한다", () => {
    expect(parseReminderUrl(null)).toBeNull();
    expect(parseReminderUrl("https://example.com?conversationId=x")).toBeNull();
    expect(parseReminderUrl("malssiat://reminder")).toBeNull();
    expect(parseReminderUrl("malssiat://reminder?conversationId=%E0%A4%A")).toBeNull();
  });

  test("앱 시작 주소는 한 번만, 켜져 있을 때 주소는 올 때마다 받는다", async () => {
    let handler: ((e: { url: string }) => void) | undefined;
    const linking: LinkingApi = {
      getInitialURL: async () => "malssiat://reminder?conversationId=a%3A%3A1",
      addEventListener: (_, h) => {
        handler = h;
        return { remove: () => (handler = undefined) };
      },
    };
    const queue = createReminderLaunchQueue();
    const stop = startReminderLaunchCapture(linking, queue);
    await Promise.resolve();
    expect(queue.take()).toBe("a::1");
    expect(queue.take()).toBeNull();

    stop();
    startReminderLaunchCapture(linking, queue)();
    await Promise.resolve();
    expect(queue.take()).toBeNull(); // 시작 주소를 다시 쓰지 않음

    const stop2 = startReminderLaunchCapture(linking, queue);
    handler?.({ url: "malssiat://reminder?conversationId=b%3A%3A2" });
    expect(queue.take()).toBe("b::2");
    stop2();
  });
});

describe("알림을 누르면 그 대화 상세로 (앱 화면)", () => {
  const USER_ID = "mock-user-demo";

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
    services.conversation = createMockConversationService({ latency: 10 });
  };

  test("알림으로 앱을 열면 로그인 복구 뒤 그 대화 상세(D03)가 열린다", async () => {
    await seed();
    reminderLaunch.push("malssiat://reminder?conversationId=minji");
    const root = await renderApp();
    await waitForText(root, "010-1234-5678");
    expect(findText(root, "최근 연락").length).toBeGreaterThan(0);
  });

  test("대화가 없어졌으면 연락 목록으로", async () => {
    await seed();
    reminderLaunch.push("malssiat://reminder?conversationId=gone");
    const root = await renderApp();
    await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
  });

  test("앱이 켜져 있을 때 눌러도 이동한다", async () => {
    await seed();
    const root = await renderApp();
    await waitForText(root, "오늘의 도움 수준");
    reminderLaunch.push("malssiat://reminder?conversationId=minji");
    await waitUntil(
      () => findText(root, "010-1234-5678").length > 0,
      "대화 상세 표시"
    );
  });
});
