import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useToast } from "@core/ui/toast";
import ReplyConfirmDialog from "@components/contact/ReplyConfirmDialog";
import {
  DEFAULT_DEFER_OPTION,
  deferRemindAt,
  formatDeferAt,
} from "@constants/contact";
import { useAppForeground } from "@hooks/useAppForeground";
import { services } from "@services";
import { useSession } from "./SessionProvider";

// 05 연락 "답장을 보내셨나요?" (Figma Frame 66, 팀 확정)
// - 보내기 팝업에서 "메신저 열기"를 누르면 그 대화를 기억해 두고,
//   앱이 다시 앞으로 오면(어느 화면이든) 한 번 물어봄
// - 앱을 완전히 껐다 켜도 물어봄: 사용자별 기기 저장소(userStorage)에 저장 (다른 계정에는 보이지 않음)
// - 마지막으로 연 대화 하나만 기억 (다른 대화에서 다시 열면 바뀜)
// - 보냈어요 → 답장함 + 토스트 / 아직 보내지 않았어요 → 미뤄둔 답장(내일 오전 9시) + 토스트 / X → 닫기만
// - D03 세션 카드(#143)에서 열었으면 그 세션만 답장함·미룸. 아직 보내지 않았으면 남겨 둔 내 답장도 지움
// - 바로 보내기는 보내자마자 답장함이라 묻지 않음 (ConversationDetail)
const PENDING_KEY = "malssiat.pendingReplyConfirm";

interface Pending {
  conversationId: string;
  // 답장한 D03 세션 (#143). 없으면 대화방 전체 (예전 기록·단톡)
  sessionId?: string;
  // 메신저를 연 시각 (나중에 너무 오래된 것은 묻지 않을 때 쓸 수 있게 남겨 둠)
  openedAt: string;
}

interface ReplyConfirmContextValue {
  /** 메신저를 열기 직전에 부름. 앱에 돌아오면 이 대화에 대해 물어봄 */
  remember: (conversationId: string, sessionId?: string) => Promise<void>;
}

const ReplyConfirmContext = createContext<ReplyConfirmContextValue | null>(null);

const parse = (raw: string | null): Pending | null => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Pending>;
    return typeof value.conversationId === "string"
      ? {
          conversationId: value.conversationId,
          ...(typeof value.sessionId === "string" && { sessionId: value.sessionId }),
          openedAt: String(value.openedAt ?? ""),
        }
      : null;
  } catch {
    return null;
  }
};

export const ReplyConfirmProvider = ({ children }: { children: ReactNode }) => {
  const toast = useToast();
  const { session } = useSession();
  const userId = session.status === "signedIn" ? session.user.id : null;
  // 기억해 둔 대화 (저장소보다 먼저 바뀌므로 앱이 바로 뒤로 가도 놓치지 않음)
  const pending = useRef<Pending | null>(null);
  const [asking, setAsking] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  // 로그인한 사용자가 바뀌면(앱 시작 포함) 그 사용자가 남겨 둔 질문을 불러와 바로 물어봄
  useEffect(() => {
    pending.current = null;
    setAsking(null);
    if (!userId) return;
    let alive = true;
    services.userStorage
      .getItem(PENDING_KEY)
      .then(raw => {
        const saved = parse(raw);
        if (!alive || !saved || pending.current) return;
        pending.current = saved;
        setAsking(saved);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId]);

  useAppForeground(() => {
    if (pending.current) setAsking(pending.current);
  });

  const remember = useCallback(async (conversationId: string, sessionId?: string) => {
    const next: Pending = {
      conversationId,
      ...(sessionId && { sessionId }),
      openedAt: new Date().toISOString(),
    };
    pending.current = next;
    await services.userStorage
      .setItem(PENDING_KEY, JSON.stringify(next))
      .catch(() => {});
  }, []);

  const forget = () => {
    pending.current = null;
    setAsking(null);
    services.userStorage.removeItem(PENDING_KEY).catch(() => {});
  };

  // 저장에 실패하면 팝업을 그대로 두어 다시 누를 수 있게
  const answer = async (save: (pending: Pending) => Promise<string>) => {
    if (!asking || busy) return;
    setBusy(true);
    try {
      const message = await save(asking);
      forget();
      toast.show(message);
    } catch {
      toast.show("잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요", { icon: "error" });
    } finally {
      setBusy(false);
    }
  };

  // TODO(Figma 문구 확인): 토스트 문구 (시안 없음, 팀 확정)
  const sent = () =>
    answer(async ({ conversationId, sessionId }) => {
      await services.conversation.markReplied(conversationId, sessionId);
      return "답장한 것으로 표시했어요";
    });

  // 나중에 답하기 시트의 기본값(내일 오전 9시)으로 바로 저장 (팀 확정)
  const notYet = () =>
    answer(async ({ conversationId, sessionId }) => {
      const remindAt = deferRemindAt(DEFAULT_DEFER_OPTION, new Date());
      // 메신저를 열 때 남겨 둔 내 답장은 보내지 않았으니 지움 (#143)
      await services.conversation.forgetSentReply(conversationId).catch(() => {});
      await services.conversation.deferReply(
        conversationId,
        remindAt.toISOString(),
        sessionId
      );
      return `${formatDeferAt(remindAt, DEFAULT_DEFER_OPTION)}에 다시 알려드릴게요`;
    });

  const value = useMemo(() => ({ remember }), [remember]);

  return (
    <ReplyConfirmContext.Provider value={value}>
      {children}
      <ReplyConfirmDialog
        visible={!!asking}
        busy={busy}
        onSent={sent}
        onNotYet={notYet}
        onClose={forget}
      />
    </ReplyConfirmContext.Provider>
  );
};

export const useReplyConfirm = () => {
  const ctx = useContext(ReplyConfirmContext);
  if (!ctx) throw new Error("useReplyConfirm은 ReplyConfirmProvider 안에서 써야 해요");
  return ctx;
};
