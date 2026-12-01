import type {
  Analysis,
  FriendRelation,
  ContactEvent,
  ConversationDetail,
  ConversationSummary,
  DeferredReply,
  MessengerApp,
  ReplyCandidate,
  ReplyStance,
  ReplyTone,
  TruncatedItem,
} from "./types";

// 연락·요약·답장 후보 (나중에 Kotlin 네이티브 모듈의 로컬 DB + 분석 파이프라인으로 교체)
// - 원문은 기기 안, 기기 안 규칙 마스킹(utils/masking)으로 이름·전화번호를 가린 뒤 중간 서버를 거쳐 외부 AI로
// - 자동 전송은 없음: 보내기는 MessengerService.sendReply를 사용자가 확인한 뒤에만
// #93 자동 요약 한 번의 결과
export interface AutoSummaryResult {
  // AI 요약을 받아 저장한 대화방 수
  sent: number;
  // 보내지 못한 대화방 수 (다음 차례에 다시 시도)
  failed: number;
  // 이번에 한도(max) 때문에 못 보내고 남긴 대화방 수
  remaining: number;
  // 한도 초과·오프라인이면 나머지를 보내지 않고 멈춤
  stoppedBy?: "rateLimited" | "offline";
}

export interface ConversationService {
  // 분석을 끈 대화방은 빠짐. includeAnalysisOff: 05 연락 D02 분석 대화방 관리처럼 모두 보여 줄 때
  list(options?: { includeAnalysisOff?: boolean }): Promise<ConversationSummary[]>;
  // 새 메시지가 들어와 목록이 바뀌었을 수 있을 때 부름 (#71). 구독을 끊는 함수를 돌려줌
  onChange(listener: () => void): () => void;
  // 05 연락 D02: 분석을 끈 대화방 id (TODO(네이티브): 끈 방은 알림 수집·분석에서도 빼기)
  getAnalysisOffIds(): Promise<string[]>;
  setAnalysisOffIds(conversationIds: string[]): Promise<void>;
  // 05 연락 D03 관계 탭: 친구와 연결되지 않은 대화(단톡·기관·연결 안 된 기기 대화)의 관계 종류·설명을 대화방 단위로 저장
  // (친구와 연결된 1:1은 FriendService.updateInfo, #86 리뷰). D01 관계 필터·꼭 챙길 연락에도 반영
  saveRelation(
    conversationId: string,
    relation: { relation: FriendRelation; note: string }
  ): Promise<void>;
  get(conversationId: string): Promise<ConversationDetail>;
  // 분석이 끝나지 않은(pending) 대화를 분석
  analyze(conversationId: string): Promise<Analysis>;
  // #93 새 연락 자동 요약: AI 요약이 없거나 그 뒤에 새 메시지가 온 대화방을 최근 연락부터 AI로 보내 결과를 저장해 둠
  // (앱을 열 때 + 백그라운드 1시간마다). 대화방을 열면 기다리지 않고 저장된 결과를 씀
  summarizePending(options?: { max?: number }): Promise<AutoSummaryResult>;
  // sessionId(#143): 그 세션의 요약으로 받은 후보. 없으면 가장 최근 세션
  getReplyCandidates(
    conversationId: string,
    options: { tone: ReplyTone; stance?: ReplyStance; sessionId?: string }
  ): Promise<ReplyCandidate[]>;
  // 05 연락 D04: 알림에서 잘린 메시지 (최근 순, 분석을 끈 방은 빠짐). conversationId면 그 대화만
  listTruncated(conversationId?: string): Promise<TruncatedItem[]>;
  // 잘린 메시지: 메신저에서 복사해 붙여 넣은 전체 내용을 기기 안에서 요약
  // 요약하면 그 메시지(messageId, 없으면 그 대화의 잘린 메시지 전부)는 보완된 것으로 표시
  summarizePasted(
    conversationId: string,
    text: string,
    messageId?: string
  ): Promise<string>;
  // #170 D04 쓰레기통 "붙여넣기 안 하고 넘기기": 그 잘린 메시지를 보완한 것처럼 표시(요약 없이) → "!"·D04 목록에서 빠짐.
  // 원문은 그대로, 새로 잘린 메시지가 오면 다시 보임. undoSkipTruncated는 넘기기 전으로 (되돌리기)
  skipTruncated(conversationId: string, messageId: string): Promise<void>;
  undoSkipTruncated(conversationId: string, messageId: string): Promise<void>;
  // 세션(#143): sessionId를 주면 그 세션만 끝냄(D03 카드), 없으면 지금까지 온 연락 전부
  // 답장 없이 확인만 (단톡·정보, D03 "이번에는 답장하지 않기")
  markChecked(conversationId: string, sessionId?: string): Promise<void>;
  markReplied(conversationId: string, sessionId?: string): Promise<void>;
  // sessionId가 없으면 가장 최근 세션을 미룸. 다시 알림은 대화방마다 하나(가장 이른 시각)
  deferReply(
    conversationId: string,
    remindAt: string | null,
    sessionId?: string
  ): Promise<DeferredReply>;
  // sessionId가 없으면 그 대화방의 미룬 세션 전부
  cancelDeferred(conversationId: string, sessionId?: string): Promise<void>;
  // 앱에서 보낸 답장(바로 보내기·복사하고 메신저 열기)을 기기에 "내 메시지"로 남김 (#143).
  // 메신저가 알림에 내 답장을 다시 넣어 주지 않아도 다음 AI 요약에서 참고 메시지로 씀. 화면 원문에는 보이지 않음
  recordSentReply(conversationId: string, text: string): Promise<void>;
  // 복사하고 메신저 열기 뒤 "아직 보내지 않았어요": 그 대화방에 마지막으로 남긴 답장을 지움
  forgetSentReply(conversationId: string): Promise<void>;
  // 설정 H07 원문 지금 삭제: 남겨 둔 내 답장도 함께 지움
  clearSentReplies(): Promise<void>;
  // 홈 "오늘의 작은 행동"
  getSmallAction(): Promise<{ conversationId: string | null; text: string }>;
  // 메시지에서 뽑은 일정 전체. 홈 "다가오는 일정"·D03 관련 일정은 #80부터 services.calendar가 맡아 지금은 부르는 곳 없음
  listEvents(): Promise<ContactEvent[]>;
}

// 메신저 연결. Kotlin Messenger 모듈(deviceMessengerService): 복사·앱 열기(#69), 클립보드 읽기·바로 답장(#91)
export interface MessengerService {
  copyText(text: string): Promise<void>;
  // 05 연락 D04 "붙여넣기": 클립보드 글자 (비어 있으면 "")
  readClipboard(): Promise<string>;
  // 메신저 앱 열기. conversationId(기기 대화방)를 주면 가능할 때 그 대화방을 바로 염. 못 열면 appNotInstalled
  openApp(app: MessengerApp, conversationId?: string): Promise<void>;
  // 알림의 바로 답장(RemoteInput)을 쓸 수 있는지 (그 대화방 알림이 남아 있을 때만 가능)
  canReplyDirectly(conversationId: string): Promise<boolean>;
  // 알림의 바로 답장으로 보냄. 화면에서 확인 팝업을 거친 뒤에만 호출
  // 알림이 사라졌으면 replyUnavailable, 그 밖의 실패는 sendFailed
  sendReply(conversationId: string, text: string): Promise<void>;
}

export const CONVERSATION_ERROR_CODE = {
  analysisFailed: "ANALYSIS_FAILED",
  notFound: "CONVERSATION_NOT_FOUND",
  replyUnavailable: "REPLY_UNAVAILABLE", // 알림이 사라져 바로 답장 불가
  appNotInstalled: "APP_NOT_INSTALLED", // 메신저 앱이 없거나 열 수 없음
  copyFailed: "COPY_FAILED",
  pasteFailed: "PASTE_FAILED", // 클립보드를 읽지 못함 (비어 있는 건 오류 아님)
  sendFailed: "SEND_FAILED", // 바로 답장을 메신저에 넘기지 못함 (알림은 남아 있음)
  // 고른 답장 화면 갈래(입장 먼저 / 말투 바로)와 AI의 결정 판단이 다름 → 화면이 맞는 갈래로 바꿔 감
  replyStepMismatch: "REPLY_STEP_MISMATCH",
  // 친구 화면에서 연락 분석을 끈 사람 → AI로 보내지 않음 (#88)
  analysisOff: "ANALYSIS_OFF",
} as const;
