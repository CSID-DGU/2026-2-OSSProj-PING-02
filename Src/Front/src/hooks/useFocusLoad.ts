import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useAppForeground } from "./useAppForeground";
import type { LoadState } from "./useLoad";

/** 바뀜 알림 구독: 바뀔 때마다 listener를 부르고, 구독을 끊는 함수를 돌려줌 (예: services.conversation.onChange) */
export type ChangeSubscribe = (listener: () => void) => () => void;

/** 바뀜 알림이 몰려 올 때(단톡 등) 이 시간 안의 것은 한 번만 다시 읽음 (useConversations의 RELOAD_BATCH_MS와 같음) */
const RELOAD_BATCH_MS = 500;

// 화면에 올 때마다 다시 불러오기 (다른 화면에서 바꾼 내용 반영)
// 처음에만 로딩 화면, 다시 불러올 때는 이전 내용을 그대로 보여 줌
// load는 useCallback으로 감싸서 넘김
// 화면이 보이는 동안에는 (#136, 재접속해야 반영되던 문제)
// - 앱이 뒤에 있다가 앞으로 오면 다시 읽음 (그 사이 저장된 새 메시지 반영)
// - subscribe를 주면 바뀜 알림이 올 때 다시 읽음 (새 메시지 저장·읽음 표시 등). subscribe도 useCallback·모듈 함수로
export const useFocusLoad = <T>(
  load: () => Promise<T>,
  { subscribe }: { subscribe?: ChangeSubscribe } = {}
) => {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const loadedOnce = useRef(false);
  const focused = useRef(false);
  // 여러 번 겹쳐 불렀을 때 늦게 끝난 옛 결과가 새 결과를 덮지 않게
  const latestLoad = useRef(0);

  const run = useCallback(async () => {
    const seq = ++latestLoad.current;
    if (!loadedOnce.current) setState({ status: "loading" });
    try {
      const data = await load();
      if (seq !== latestLoad.current) return;
      loadedOnce.current = true;
      setState({ status: "ready", data });
    } catch {
      if (seq !== latestLoad.current) return;
      if (!loadedOnce.current) setState({ status: "error" });
    }
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      run();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const unsubscribe = subscribe?.(() => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = undefined;
          run();
        }, RELOAD_BATCH_MS);
      });
      return () => {
        focused.current = false;
        unsubscribe?.();
        if (timer) clearTimeout(timer);
      };
    }, [run, subscribe])
  );

  useAppForeground(() => {
    if (focused.current) run();
  });

  const retry = useCallback(() => {
    loadedOnce.current = false;
    run();
  }, [run]);

  return { state, retry, reload: run };
};
