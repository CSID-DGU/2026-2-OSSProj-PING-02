import ReactTestRenderer from "react-test-renderer";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { MalssiatProvider } from "../src/core";
import NotificationBell from "../src/components/main/NotificationBell";
import { RELOAD_BATCH_MS } from "../src/hooks/useConversations";
import { services } from "../src/services";

// 앱바 🔔 안 읽은 점: 바뀜 알림이 몰려 와도(#191 자동 요약은 한 건마다 알림) RELOAD_BATCH_MS 안의 것은 한 번만 다시 확인
// 가짜 타이머로 진행 (실제 시간을 기다리지 않음)

const Stack = createNativeStackNavigator();

const setup = () => {
  const listeners = new Set<() => void>();
  const hasUnread = jest.fn(async () => false);
  const original = services.notifications;
  services.notifications = {
    ...original,
    hasUnread,
    onChange: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    hasUnread,
    listenerCount: () => listeners.size,
    emit: () => listeners.forEach(l => l()),
    restore: () => {
      services.notifications = original;
    },
  };
};

const render = async () => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <MalssiatProvider>
        <NavigationContainer>
          <Stack.Navigator>
            <Stack.Screen name="Home" component={NotificationBell} />
          </Stack.Navigator>
        </NavigationContainer>
      </MalssiatProvider>
    );
  });
  await ReactTestRenderer.act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
  return renderer;
};

let ctl: ReturnType<typeof setup>;

beforeEach(() => {
  jest.useFakeTimers();
  ctl = setup();
});

afterEach(() => {
  ctl.restore();
  jest.useRealTimers();
});

test("몰려 온 바뀜 알림은 묶음 시간 뒤 한 번만 다시 확인한다", async () => {
  const renderer = await render();
  expect(ctl.listenerCount()).toBe(1);
  const before = ctl.hasUnread.mock.calls.length;

  await ReactTestRenderer.act(async () => {
    for (let i = 0; i < 5; i++) ctl.emit();
  });
  // 묶음 시간 전에는 다시 확인하지 않음
  await ReactTestRenderer.act(async () => {
    await jest.advanceTimersByTimeAsync(RELOAD_BATCH_MS - 1);
  });
  expect(ctl.hasUnread.mock.calls.length - before).toBe(0);

  await ReactTestRenderer.act(async () => {
    await jest.advanceTimersByTimeAsync(1);
  });
  expect(ctl.hasUnread.mock.calls.length - before).toBe(1);

  // 다음 묶음은 다시 한 번
  await ReactTestRenderer.act(async () => {
    ctl.emit();
    await jest.advanceTimersByTimeAsync(RELOAD_BATCH_MS);
  });
  expect(ctl.hasUnread.mock.calls.length - before).toBe(2);

  await ReactTestRenderer.act(async () => renderer.unmount());
});

test("화면을 떠나면 구독과 기다리던 타이머를 정리한다", async () => {
  const renderer = await render();
  const before = ctl.hasUnread.mock.calls.length;
  await ReactTestRenderer.act(async () => ctl.emit());
  await ReactTestRenderer.act(async () => renderer.unmount());
  expect(ctl.listenerCount()).toBe(0);

  await ReactTestRenderer.act(async () => {
    await jest.advanceTimersByTimeAsync(RELOAD_BATCH_MS * 2);
  });
  expect(ctl.hasUnread.mock.calls.length - before).toBe(0);
});
