import type { AuthService, AuthUser } from "../auth/AuthService";
import type { TokenStore } from "../auth/tokenStore";
import type { MaskNameStore } from "../ai/maskNames";
import type { UserScopedStorage } from "../storage/userScopedStorage";
import type {
  AutoSummaryResult,
  ConversationService,
} from "./ConversationService";

// #93 새 연락 자동 요약 (팀 확정)
// - 백그라운드: 알림 리스너(Kotlin)가 새 메시지를 저장하면 1시간 묶음을 시작하고, 1시간이 되면
//   Headless JS 작업(AUTO_SUMMARY_TASK)을 깨워 runAutoSummary를 부름 (1시간마다 끊어서 보냄)
// - 앱을 열 때: 1시간이 안 됐어도 쌓인 연락을 바로 보냄 (useAutoSummary)
// 화면이 없는 백그라운드에서는 SessionProvider가 없어서, 저장된 토큰으로 세션을 직접 복구해
// 사용자별 저장소와 마스킹 이름을 맞춘 뒤 보냄. 로그인하지 않았거나 복구에 실패하면 보내지 않음
// AI 전송 동의(AI_TRANSFER)는 #149부터 필수라 가입한 사용자는 모두 동의함 (철회는 회원 탈퇴)
// TODO(약관): #149 전에 동의하지 않고 가입한 사용자를 막을지는 백엔드(재동의)와 함께 정하기

export const AUTO_SUMMARY_TASK = "MalssiatAutoSummary";

export interface AutoSummaryDeps {
  conversation: Pick<ConversationService, "summarizePending">;
  auth: Pick<AuthService, "restoreSession">;
  tokens: Pick<TokenStore, "get" | "load">;
  userStorage: Pick<UserScopedStorage, "getUserId" | "setUserId">;
  maskNames: Pick<MaskNameStore, "setUserName">;
}

export type AutoSummaryRun =
  | { status: "done"; result: AutoSummaryResult }
  | { status: "signedOut" }
  | { status: "failed" };

// 화면 없이 깨어났을 때: 저장된 토큰으로 사용자를 알아냄 (앱이 켜져 있으면 이미 지정돼 있음)
const ensureUser = async ({
  auth,
  tokens,
  userStorage,
  maskNames,
}: AutoSummaryDeps): Promise<boolean> => {
  if (userStorage.getUserId()) return true;
  const saved = tokens.get() ?? (await tokens.load());
  if (!saved) return false;
  let user: AuthUser;
  try {
    user = await auth.restoreSession();
  } catch {
    // 세션 만료·오프라인: 이번에는 보내지 않음 (토큰 정리는 앱을 열 때 SessionProvider가 함)
    return false;
  }
  userStorage.setUserId(user.id);
  maskNames.setUserName(user.name);
  return true;
};

export const runAutoSummary = async (
  deps: AutoSummaryDeps
): Promise<AutoSummaryRun> => {
  if (!(await ensureUser(deps))) return { status: "signedOut" };
  try {
    return { status: "done", result: await deps.conversation.summarizePending() };
  } catch {
    // 알림 DB를 못 읽는 등: 다음 차례에 다시
    return { status: "failed" };
  }
};
