import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  services,
  type Conversation,
  type ConversationDetail,
} from "@services";
import { useAppForeground } from "./useAppForeground";
import { useAuthNavigation } from "./useAuthNavigation";
import { RELOAD_BATCH_MS } from "./useConversations";

export type ConversationDetailState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; detail: ConversationDetail };

// 08 연락 상세·09 답장 후보 화면 공통: 대화 하나를 불러오고,
// 분석 중(pending)이면 분석을 요청함
// 화면이 보이는 동안 새 메시지가 저장되거나 앱이 앞으로 오면 로딩 없이 다시 불러옴 (#100, 목록 #71과 같은 방식)
// → 관련 일정 탭도 새 메시지로 일정을 다시 찾음
export const useConversationDetail = (conversationId: string) => {
  const [state, setState] = useState<ConversationDetailState>({
    status: "loading",
  });
  const loadedOnce = useRef(false);
  const analyzing = useRef(false);
  const focused = useRef(false);
  // 여러 번 겹쳐 불렀을 때 늦게 끝난 옛 결과가 새 결과를 덮지 않게
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const seq = ++latestLoad.current;
    if (!loadedOnce.current) setState({ status: "loading" });
    try {
      const detail = await services.conversation.get(conversationId);
      if (seq !== latestLoad.current) return;
      loadedOnce.current = true;
      setState({ status: "ready", detail });
    } catch {
      if (seq !== latestLoad.current) return;
      if (!loadedOnce.current) setState({ status: "error" });
    }
  }, [conversationId]);

  // 다른 화면(11 나중에 답하기 등)에서 돌아오면 다시 불러옴
  // 보이는 동안 새 메시지 저장 이벤트는 RELOAD_BATCH_MS 안의 것을 한 번으로 묶음
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      load();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const unsubscribe = services.conversation.onChange(() => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = undefined;
          load();
        }, RELOAD_BATCH_MS);
      });
      return () => {
        focused.current = false;
        unsubscribe();
        if (timer) clearTimeout(timer);
      };
    }, [load])
  );

  useAppForeground(() => {
    if (focused.current) load();
  });

  const retry = useCallback(() => {
    loadedOnce.current = false;
    load();
  }, [load]);

  // 가장 최근 세션이 아직 요약 전(pending)이면 대화방을 연 김에 분석 요청 → 끝나면 다시 불러와 세션 카드에 반영 (#143)
  // 같은 마지막 메시지로는 한 번만 (다시 불러와도 pending이면 그대로 두어 요청이 반복되지 않게)
  const pendingFor =
    state.status === "ready" && state.detail.analysis.status === "pending"
      ? state.detail.lastMessage.id
      : null;
  const analyzedFor = useRef<string | null>(null);
  // #191 요청이 실패한 마지막 메시지. 다시 불러와도(get은 다시 pending) "준비하고 있어요" 대신 실패로 보이게
  const [failedFor, setFailedFor] = useState<string | null>(null);
  // "다시 시도"를 누를 때마다 늘려서 같은 마지막 메시지로도 요청을 다시 보냄
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!pendingFor || analyzing.current || analyzedFor.current === pendingFor) return;
    analyzing.current = true;
    analyzedFor.current = pendingFor;
    services.conversation
      .analyze(conversationId)
      .then(analysis => {
        setFailedFor(analysis.status === "failed" ? pendingFor : null);
        setState(prev =>
          prev.status === "ready"
            ? { status: "ready", detail: { ...prev.detail, analysis } }
            : prev
        );
        // 세션 카드의 요약은 get()이 다시 나눠 줌
        if (analysis.status === "done") load();
      })
      // 요청 자체가 던져도 실패로 보여 다시 시도할 수 있게 (#191)
      .catch(() => setFailedFor(pendingFor))
      .finally(() => {
        analyzing.current = false;
      });
  }, [pendingFor, conversationId, load, attempt]);

  // #191 요약 "다시 시도": 실패 표시를 풀어 다시 "준비하고 있어요"로 두고 analyze를 한 번 더 부름
  // (실패로 끝난 요청만. 이미 결과가 있으면 analyze가 그 결과를 그대로 돌려줌)
  const retryAnalyze = useCallback(() => {
    if (analyzing.current) return;
    analyzedFor.current = null;
    setFailedFor(null);
    setState(prev =>
      prev.status === "ready" && prev.detail.analysis.status === "failed"
        ? {
            status: "ready",
            detail: { ...prev.detail, analysis: { ...prev.detail.analysis, status: "pending" } },
          }
        : prev
    );
    setAttempt(a => a + 1);
  }, []);

  // 실패한 뒤 다시 불러온 상세(get은 다시 pending)도 실패로 보여 줌. 같은 마지막 메시지일 때만
  const shown: ConversationDetailState =
    state.status === "ready" &&
    failedFor !== null &&
    state.detail.analysis.status === "pending" &&
    state.detail.lastMessage.id === failedFor
      ? {
          status: "ready",
          detail: { ...state.detail, analysis: { ...state.detail.analysis, status: "failed" } },
        }
      : state;

  return { state: shown, retry, reload: load, retryAnalyze };
};

// 연락을 눌렀을 때: 1:1·단톡 모두 05 연락 D03 상세 (단톡은 D05 모양)
export const useOpenConversation = () => {
  const navigation = useAuthNavigation();
  return useCallback(
    (conversation: Conversation) =>
      navigation.navigate("ConversationDetail", {
        conversationId: conversation.id,
      }),
    [navigation]
  );
};
