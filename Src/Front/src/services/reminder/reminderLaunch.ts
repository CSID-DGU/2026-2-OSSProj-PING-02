// 나중에 답하기 알림을 눌렀을 때 그 대화 상세(D03)로 가기 (#91, 팀 확정)
// Kotlin ReminderReceiver가 MainActivity를 malssiat://reminder?conversationId=… 로 염
// - 앱 시작 때(getInitialURL)와 앱이 켜져 있을 때(url 이벤트) 모두 받아서 "가야 할 대화"로 맡겨 둠
// - 로그인·온보딩 중이면 기다렸다가, 메인 탭(MainTabs)이 열리면 useReminderLaunch가 꺼내서 이동
//   (대화가 없어졌으면 연락 목록으로)

const SCHEME = "malssiat://reminder";

/** 알림 주소에서 대화 키를 꺼냄. 다른 주소면 null */
export const parseReminderUrl = (url: string | null | undefined): string | null => {
  if (!url || !url.startsWith(SCHEME)) return null;
  const query = url.slice(SCHEME.length).replace(/^\/?\?/, "");
  for (const part of query.split("&")) {
    const [name, value = ""] = part.split("=");
    if (name !== "conversationId") continue;
    try {
      const id = decodeURIComponent(value.replace(/\+/g, " "));
      return id || null;
    } catch {
      return null;
    }
  }
  return null;
};

type Listener = () => void;

export const createReminderLaunchQueue = () => {
  let pending: string | null = null;
  const listeners = new Set<Listener>();
  return {
    /** 알림 주소를 받음. 나중에 답하기 주소가 아니면 무시 */
    push(url: string | null | undefined) {
      const id = parseReminderUrl(url);
      if (!id) return;
      pending = id;
      listeners.forEach(l => l());
    },
    /** 가야 할 대화를 꺼냄 (한 번만) */
    take(): string | null {
      const id = pending;
      pending = null;
      return id;
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

export const reminderLaunch = createReminderLaunchQueue();

/** RN Linking에서 쓰는 부분만 (테스트에서 가짜로 바꿀 수 있게) */
export interface LinkingApi {
  getInitialURL(): Promise<string | null | undefined>;
  addEventListener(
    type: "url",
    handler: (event: { url: string }) => void
  ): { remove(): void };
}

/**
 * 알림 주소 받기 시작 (App에서 한 번). 정리 함수를 돌려줌.
 * getInitialURL은 앱이 살아 있는 동안 같은 값을 계속 돌려줘서, 처음 한 번만 씀
 */
const initialHandled = new WeakSet<LinkingApi>();
export const startReminderLaunchCapture = (
  linking: LinkingApi,
  queue = reminderLaunch
) => {
  if (!initialHandled.has(linking)) {
    initialHandled.add(linking);
    linking
      .getInitialURL()
      .then(url => queue.push(url))
      .catch(() => {});
  }
  const sub = linking.addEventListener("url", ({ url }) => queue.push(url));
  return () => sub.remove();
};
