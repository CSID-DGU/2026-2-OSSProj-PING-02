import { useCallback, useEffect, useRef, useState } from "react";
import {
  CONVERSATION_ERROR_CODE,
  getErrorCode,
  services,
  type ReplyCandidate,
  type ReplyStance,
  type ReplyTone,
} from "@services";

// 05 연락 D03 "답장하기" 구역의 단계 (한 화면 안에서 바뀜, 뒤로가기는 한 단계씩)
// 시작 → (결정·질문이 있으면) 입장 → 말투 → 완성 답장 후보 → 수정 / 직접 쓰기
// - 미완료(loading): 답장을 아직 준비 중 → "아직 말씨가 답장을 준비하고 있어요." + 직접 답장 쓰기
//   진행 막대(#189): 요청을 보낸 지 0.3초가 넘어 결과가 오면 finishing으로 표시 → 막대를 끝까지 채운 뒤(onDone)
//   finishLoading으로 결과 단계로. 0.3초 안에 온 결과(저장된 결과 재사용 등)는 바로 넘어감 (깜박임 방지)
// - 실패(failed): 같은 그림 + 다시 시도하기 / 직접 답장 쓰기
// - 도움 수준 "직접 쓰기"면 처음부터 직접 쓰기 (디자이너 확인)
export type ReplyFlowStep =
  | { kind: "start" }
  | { kind: "stance"; selected?: ReplyStance }
  | { kind: "loading"; id: number; stance?: ReplyStance; finishing?: boolean }
  | { kind: "failed"; stance?: ReplyStance }
  | {
      kind: "tone";
      stance?: ReplyStance;
      candidates: ReplyCandidate[];
      selected?: ReplyTone;
    }
  | {
      kind: "candidates";
      stance?: ReplyStance;
      tone: ReplyTone;
      candidates: ReplyCandidate[];
      selectedIndex: number;
    }
  | { kind: "edit"; source: "candidate" | "write"; text: string };

// 이보다 늦게 온 결과만 막대를 채운 뒤 넘어감
export const REPLY_FILL_AFTER_MS = 300;
// 막대가 onDone을 못 부를 때(막대가 화면에 없을 때 등) 스스로 넘어가는 시간
export const REPLY_FINISH_FALLBACK_MS = 1000;

interface Options {
  conversationId: string;
  // D03 세션 카드(#143): 그 세션의 요약으로 받은 답장 후보. 없으면 가장 최근 세션
  sessionId?: string;
  // 결정·질문이 있는 메시지면 말투 전에 입장 먼저 (디자이너 확인)
  needsStance: boolean;
  startWithWrite: boolean;
}

export const useReplyFlow = ({
  conversationId,
  sessionId,
  needsStance,
  startWithWrite,
}: Options) => {
  const [history, setHistory] = useState<ReplyFlowStep[]>(() => [
    startWithWrite
      ? { kind: "edit", source: "write", text: "" }
      : { kind: "start" },
  ]);
  const request = useRef(0);
  const step = history[history.length - 1];

  // 도움 수준은 저장소에서 늦게 읽혀서, 아직 시작 단계면 그때 직접 쓰기로 바꿈
  useEffect(() => {
    if (!startWithWrite) return;
    setHistory(h =>
      h.length === 1 && h[0].kind === "start"
        ? [{ kind: "edit", source: "write", text: "" }]
        : h
    );
  }, [startWithWrite]);

  const push = useCallback(
    (next: ReplyFlowStep) => setHistory(h => [...h, next]),
    []
  );
  const replace = useCallback(
    (next: ReplyFlowStep) => setHistory(h => [...h.slice(0, -1), next]),
    []
  );

  // 결과가 왔지만 막대를 채우는 중인 결과 (요청 번호가 지금 것일 때만 씀)
  const pending = useRef<{ id: number; next: ReplyFlowStep } | null>(null);
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearFallback = () => {
    if (fallback.current) clearTimeout(fallback.current);
    fallback.current = null;
  };
  // 화면을 떠나면 불러오던 결과·채우는 중인 결과·안전장치를 모두 버림
  useEffect(
    () => () => {
      request.current += 1;
      pending.current = null;
      clearFallback();
    },
    []
  );

  // 요청 id의 불러오는 단계를 결과로 바꿈. 그 단계가 없어졌으면(뒤로가기) 아무것도 안 함
  // (맨 위가 아니어도 그 자리를 바꿈: 기다리다 직접 쓰기로 간 경우 쓰던 글을 덮지 않게)
  const settle = useCallback(
    (id: number, next: ReplyFlowStep | ((s: Extract<ReplyFlowStep, { kind: "loading" }>) => ReplyFlowStep)) =>
      setHistory(h =>
        h.map(s =>
          s.kind === "loading" && s.id === id
            ? typeof next === "function"
              ? next(s)
              : next
            : s
        )
      ),
    []
  );

  // 막대를 다 채웠을 때(ReplySection의 onDone) 또는 안전장치 시간이 지났을 때
  const finishLoading = useCallback(() => {
    clearFallback();
    const done = pending.current;
    pending.current = null;
    if (!done || done.id !== request.current) return;
    settle(done.id, done.next);
  }, [settle]);

  // 말투 단계에서 쓸 답장 후보를 불러옴 (불러오는 동안 미완료 모양)
  // 서비스는 고른 말투가 먼저인 3개(짧게·다정하게·공손하게)를 줌
  // mode: push(새 단계) / replace(맨 위를 바꿈, 다시 시도) / 숫자(그 요청의 불러오는 단계를 새 요청으로)
  const loadTones = useCallback(
    async (stance: ReplyStance | undefined, mode: "push" | "replace" | number) => {
      const id = ++request.current;
      const startedAt = Date.now();
      pending.current = null;
      clearFallback();
      const loading: ReplyFlowStep = { kind: "loading", id, stance };
      if (mode === "push") push(loading);
      else if (mode === "replace") replace(loading);
      else settle(mode, loading);
      try {
        const candidates = await services.conversation.getReplyCandidates(
          conversationId,
          { tone: "short", stance, ...(sessionId && { sessionId }) }
        );
        if (id !== request.current) return;
        if (candidates.length === 0) throw new Error("empty");
        const next: ReplyFlowStep = { kind: "tone", stance, candidates };
        if (Date.now() - startedAt < REPLY_FILL_AFTER_MS) {
          settle(id, next);
          return;
        }
        // 막대를 끝까지 채운 뒤 넘어감
        pending.current = { id, next };
        settle(id, s => ({ ...s, finishing: true }));
        fallback.current = setTimeout(finishLoading, REPLY_FINISH_FALLBACK_MS);
      } catch (error) {
        if (id !== request.current) return;
        // 화면 갈래(입장 먼저 / 말투 바로)와 AI의 결정 판단이 엇갈림 (#81) → 맞는 갈래로 바꿔 감
        if (getErrorCode(error) === CONVERSATION_ERROR_CODE.replyStepMismatch) {
          if (stance) {
            // 입장이 필요 없는 메시지 → 입장 단계를 빼고 입장 없이 말투로 (뒤로가기는 시작으로)
            setHistory(h => h.filter(s => s.kind !== "stance"));
            loadTones(undefined, id);
          } else {
            // 수락·보류·거절을 정해야 하는 메시지 → 불러오던 자리를 입장 고르기로
            settle(id, { kind: "stance" });
          }
          return;
        }
        settle(id, { kind: "failed", stance });
      }
    },
    [conversationId, sessionId, push, replace, settle, finishLoading]
  );

  const start = () =>
    needsStance ? push({ kind: "stance" }) : loadTones(undefined, "push");

  const chooseStance = (stance: ReplyStance) => {
    replace({ kind: "stance", selected: stance });
    loadTones(stance, "push");
  };

  const retry = () => {
    if (step.kind === "failed") loadTones(step.stance, "replace");
  };

  const chooseTone = (tone: ReplyTone) => {
    if (step.kind !== "tone") return;
    const chosen = step.candidates.filter(c => c.tone === tone);
    const others = step.candidates.filter(c => c.tone !== tone);
    replace({ ...step, selected: tone });
    push({
      kind: "candidates",
      stance: step.stance,
      tone,
      candidates: [...chosen, ...others],
      selectedIndex: 0,
    });
  };

  const selectCandidate = (index: number) => {
    if (step.kind === "candidates") replace({ ...step, selectedIndex: index });
  };

  const editSelected = () => {
    if (step.kind !== "candidates") return;
    push({
      kind: "edit",
      source: "candidate",
      text: step.candidates[step.selectedIndex].text,
    });
  };

  const writeMyself = () => push({ kind: "edit", source: "write", text: "" });

  const setText = (text: string) => {
    if (step.kind === "edit") replace({ ...step, text });
  };

  // 앱바 ←·안드로이드 뒤로가기: 한 단계 앞으로. 첫 단계면 false (화면을 나감)
  // 불러오는 단계를 꺼낼 때만 불러오던 후보(채우는 중인 결과 포함)를 버림.
  // 기다리다 간 직접 쓰기 등을 꺼낼 때는 요청을 그대로 둬서, 드러난 불러오는 단계가 결과를 받아 넘어감
  const back = () => {
    if (history.length <= 1) return false;
    if (step.kind === "loading") {
      request.current += 1;
      pending.current = null;
      clearFallback();
    }
    setHistory(h => h.slice(0, -1));
    return true;
  };

  return {
    step,
    canGoBack: history.length > 1,
    start,
    chooseStance,
    retry,
    finishLoading,
    chooseTone,
    selectCandidate,
    editSelected,
    writeMyself,
    setText,
    back,
  };
};

export type ReplyFlow = ReturnType<typeof useReplyFlow>;
