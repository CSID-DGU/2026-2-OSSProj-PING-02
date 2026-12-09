import type { StoredNotification } from "@native/NotificationStore";
import { getErrorCode, NETWORK_ERROR, ServiceError } from "../common";
import {
  AI_ERROR_CODE,
  parseAiReplyResponse,
  type AiReplyService,
  type AiStance,
  type AiTone,
  type Relation,
} from "../ai/AiReplyService";
import type { AiReplyStore, SavedAiReply } from "../ai/AiReplyStore";
import { classifyNeedsDecision, looksLikeInstitution } from "../ai/classifyMessage";
import { relationFor, requestAiReply, type ConversationMessage } from "../ai/requestAiReply";
import { toMaskNames } from "../ai/maskNames";
import type { NetworkService } from "../network/NetworkService";
import type { ReminderService } from "../reminder/ReminderService";
import type { FriendLinks } from "../friend/FriendService";
import { loadFriendLinks, type FriendLinksSource } from "../friend/friendLinks";
import { accountIdOf } from "../friend/deviceFriendService";
import type { KeyValueStorage } from "../storage/KeyValueStorage";
import {
  CONVERSATION_ERROR_CODE,
  type AutoSummaryResult,
  type ConversationService,
} from "./ConversationService";
import { linkConversation } from "./personLink";
import type {
  Analysis,
  AnalysisTag,
  FriendRelation,
  Conversation,
  ConversationDetail,
  ConversationSession,
  ConversationSummary,
  DeferredReply,
  Message,
  MessengerApp,
  ReplyCandidate,
  ReplyStance,
  ReplyTone,
} from "./types";

// 기기에 쌓인 알림 메시지(Kotlin 알림 수집 모듈의 로컬 DB)로 연락 화면을 채우는 구현
//
// - 목록의 분석(질문·멘션·답장 필요 등)은 기기 안 규칙으로만 함. 목록을 보는 것만으로는 아무것도 보내지 않음
// - AI(POST /v1/ai/reply)는 대화방마다 요약·답장 후보를 한 번 받아 기기에 저장하고, 새 메시지가 오기 전까지 다시 보내지 않음
//   - 새 연락 자동 요약(#93, 팀 확정): 앱을 열 때 + 백그라운드에서 1시간마다 summarizePending이
//     아직 요약이 없는(또는 그 뒤에 새 메시지가 온) 대화방을 최근 연락부터 보냄
//   - 아직 보내지 못한 대화방은 지금처럼 사용자가 대화방을 열 때 보냄
// - 결정(수락·보류·거절)이 필요한 메시지인지는 AI가 요약하면서 판단함. AI 결과가 있으면 그 판단으로
//   "question" 태그를 정해서 답장 화면 갈래(입장 먼저 / 말투 바로)가 AI 판단을 따름.
//   AI 결과가 아직 없을 때(목록)만 기기 규칙으로 대신함
//   결정이 필요하면 답장 9개(입장 3 × 말투 3), 아니면 3개(말투)를 한 번에 받음
//   (기관·번호 발신자, 안내 문구만 있는 대화는 보내지 않음)
// - 마스킹·전송·되돌리기·로컬 저장은 requestAiReply가 함
// - 답장함·확인함·나중에 답하기 상태는 KeyValueStorage에 저장. 새 메시지가 오면 답장함·확인함은 풀림
// - 세션 (#143): AI가 한 번에 요약한 메시지 묶음(1시간 묶음 자동 요약 단위)과 아직 요약 전인 새 메시지 묶음.
//   D03은 세션마다 카드 + 답장하기. 답장함·"이번에는 답장하지 않기"(확인함)·나중에 답하기는 세션마다 (splitSessions)

/** 수집 앱 패키지 → 화면에서 쓰는 메신저 구분 */
const PACKAGE_TO_APP: Record<string, MessengerApp> = {
  "com.kakao.talk": "KAKAOTALK",
  "com.instagram.android": "INSTAGRAM",
  "com.samsung.android.messaging": "SMS",
  "com.google.android.apps.messaging": "SMS",
};

/** 목록을 만들 때 읽을 최근 메시지 수 */
const LIST_LIMIT = 1000;
/** 상세에서 보여 줄 대화방 메시지 수 */
const DETAIL_LIMIT = 200;
/**
 * AI에 넘길 최근 메시지 수. 이전 요약이 있으면 그 뒤의 새 메시지만 보냄 (#108).
 * 서버 1,000자 상한은 requestAiReply가 오래된 것부터 잘라 맞춤
 */
const AI_MESSAGE_LIMIT = 20;
/** 새 메시지 바로 앞에서 참고 메시지(context)로 함께 보낼 수 (#116). 서버 500자 상한은 requestAiReply가 맞춤 */
const AI_CONTEXT_LIMIT = 3;
export const STATE_KEY = "malssiat.deviceConversationState";
/**
 * AI 요청에서 보낸 사람을 모르는 단톡 메시지의 임시 이름 (#107).
 * 띄어쓰기가 있어 성 뺀 이름이 생기지 않음 (toMaskNames). 가려져도 되돌리면 그대로
 */
export const UNKNOWN_GROUP_SENDER = "알 수 없는 참여자";
/** 자동 요약 한 번에 보낼 최대 대화방 수 (서버 사용자별 한도 분당 10회 아래로, Doc/AI_답장_API_명세.md) */
export const AUTO_SUMMARY_MAX = 8;
/** 끝낸 세션 기록(대화방마다 마지막 메시지 시각)은 최근 이만큼만 남김 */
const ENDED_LIMIT = 50;
/** 앱에서 보낸 내 답장(#143)은 대화방마다 최근 이만큼, 이 기간만 남김 (원문 30일 삭제 주기와 맞춤) */
const SENT_LIMIT = 10;
const SENT_KEEP_MS = 30 * 24 * 60 * 60_000;
/** 메신저가 내 답장을 알림으로 다시 보내 주면(from_me) 남겨 둔 답장과 같은 것으로 봄: 같은 글자 + 이 시간 안 */
const SENT_ECHO_MS = 10 * 60_000;
/** 자동 요약은 마지막 메시지가 이 기간 안인 대화방만 (오래된 대화까지 몰아서 보내지 않게, 알림 센터와 같은 7일) */
export const AUTO_SUMMARY_DAYS = 7;

// 기기 안 규칙 (요약은 AI가 만든 것만 씀)
const OCCASION_RE = /결혼|청첩|부고|별세|장례|발인|조문|돌잔치|칠순|팔순|환갑/;
const DEADLINE_RE =
  /마감|기한|까지\s*(?:제출|납부|회신|신청|등록|입금)|D-\d+|디데이/;

const TONE_FROM_AI: Record<AiTone, ReplyTone> = {
  SHORT: "short",
  WARM: "warm",
  POLITE: "polite",
};
const STANCE_FROM_AI: Record<AiStance, ReplyStance> = {
  ACCEPT: "accept",
  HOLD: "hold",
  DECLINE: "decline",
};
const TONES: ReplyTone[] = ["short", "warm", "polite"];

/** 알림 메시지 출처. 기본은 네이티브 NotificationStore, 테스트에서는 가짜를 넣음 */
export interface DeviceMessageSource {
  getNotifications(options: { limit?: number }): Promise<StoredNotification[]>;
  /** 새 메시지가 저장될 때마다 부름 (#71). 없으면 목록은 화면에 들어올 때만 바뀜 */
  onSaved?(listener: () => void): () => void;
  getConversationMessages(
    packageName: string,
    conversationId: string,
    limit?: number
  ): Promise<StoredNotification[]>;
}

export interface DeviceConversationDeps {
  source: DeviceMessageSource;
  storage: KeyValueStorage;
  ai: AiReplyService;
  aiReplies: AiReplyStore;
  network?: NetworkService;
  /** 가릴 이름 (사용자 본인·친구 이름·별명). 보낸 사람 이름은 requestAiReply가 자동으로 더함 */
  getMaskNames?: () => Promise<string[]>;
  /**
   * 나중에 답하기 알림 예약 (#91). 미루면 예약, 답장함·확인함·미룬 것 취소면 지움.
   * 예약이 실패해도 미루기 저장은 그대로 둠 (목록의 "나중에 답하기" 표시는 남음)
   */
  reminders?: ReminderService;
  /** 친구 정보(관계·별/하트·분석 끈 계정, #86 리뷰). 기본은 services.friends (friendLinks) */
  friendLinks?: FriendLinksSource;
}

export type AnalysisOffLookup = (app: MessengerApp, senderId: string) => boolean;

export type PersonLookup = (app: MessengerApp, senderId: string) => string | null;

interface StoredState {
  /** 대화방 id → 답장한 시각(ms). 그 뒤에 온 메시지가 있으면 다시 답장 필요 */
  replied: Record<string, number>;
  /** 대화방 id → 확인만 한 시각(ms) */
  checked: Record<string, number>;
  deferred: Record<string, DeferredReply>;
  /** 05 연락 D02에서 분석을 끈 대화방 id. 목록·홈에서 빠짐 */
  analysisOff: string[];
  /** 05 연락 D03 관계 탭에서 저장한 관계 종류·설명 */
  relations: Record<string, { relation: FriendRelation; note: string }>;
  /** D04 붙여넣기로 보완한 잘린 메시지 id (알림 DB 행 id, 최근 RESOLVED_LIMIT개) */
  resolvedTruncated: string[];
  /** D04에서 그 메시지에 붙여 넣은 내용의 요약 (메시지 id → 요약, resolvedTruncated에 남은 것만, #142) */
  pastedSummaries: Record<string, string>;
  /**
   * 대화방 id → 끝낸 세션의 마지막 상대 메시지 시각(ms) (#143: 세션 답장함·이번에는 답장하지 않기).
   * 세션을 나누는 경계로도 씀 → 끝낸 뒤에 온 메시지는 새 세션
   */
  endedSessions: Record<string, number[]>;
  /** 대화방 id → 세션 id → 나중에 답하기 (#143). 예전 대화방 단위 deferred는 그때까지의 세션에 적용 */
  sessionDeferred: Record<string, Record<string, DeferredReply>>;
  /** 대화방 id → 앱에서 보낸 내 답장 (#143, AI 참고 메시지로만 씀) */
  sentReplies: Record<string, SentReply[]>;
}

interface SentReply {
  text: string;
  time: number;
}

const emptyState = (): StoredState => ({
  replied: {},
  checked: {},
  deferred: {},
  analysisOff: [],
  relations: {},
  resolvedTruncated: [],
  endedSessions: {},
  sessionDeferred: {},
  sentReplies: {},
  pastedSummaries: {},
});

const KAKAO = "com.kakao.talk";
/**
 * 카카오톡이 알림에서 자르는 길이 (#162, 실기기 갤럭시 S24 2026-12-02, UTF-16 글자 수 = text.length)
 * - 1:1 사람: 152·302자는 끝까지 오고 502·802·1502자는 모두 정확히 500자에서 잘림 (끝 표시 없음)
 * - 1:1 채널(업체): 정확히 200자에서 잘린 것 2건, 162·192·193·196자는 끝까지
 * - 단톡: 498자에서 잘린 것 1건(네이티브가 끝 공백을 자름), 158·165·198·286자는 끝까지
 * #91의 104자 기준은 이제 맞지 않음 (100~500자 메시지가 잘린 것으로 잘못 보였음)
 */
export const KAKAO_TRUNCATED_LENGTH = 500;
/** 1:1 채널 메시지가 잘리는 길이 (단톡에는 쓰지 않음: 단톡 198자 메시지가 끝까지 옴) */
export const KAKAO_DIRECT_SHORT_TRUNCATED_LENGTH = 200;
/** 잘린 끝이 공백이면 네이티브가 공백을 지워 기준보다 조금 짧아짐 → 이만큼 짧아도 잘린 것 */
const TRUNCATED_TRIM_MARGIN = 5;
/** 200자 잘림은 좁게 (1:1에서 196자 메시지가 끝까지 옴) */
const SHORT_TRUNCATED_MARGIN = 2;
/** D04 붙여넣기에서 그 메시지를 찾을 때 읽을 대화방 메시지 수 (#142: 상세 200개보다 오래된 메시지도. 네이티브 최대 1000 = 목록 LIST_LIMIT) */
const TRUNCATED_SEARCH_LIMIT = 1000;
const RESOLVED_LIMIT = 500;
/** 저장하지 않는 AI 결과 저장소 (#142 붙여넣기 요약은 대화방 결과로 남기지 않음) */
const DISCARD_STORE: AiReplyStore = {
  save: async () => {},
  listByConversation: async () => [],
  stats: async () => ({ summaries: 0, replies: 0 }),
  clearAll: async () => 0,
};

/**
 * 알림에서 잘린 긴 메시지인지 (#91 → #162 실기기 측정으로 기준 변경)
 * - 카카오톡: 알림에 잘림 표시·전용 키가 없어서 길이로만 판단. 길이는 UTF-16(text.length, 카카오톡이 자르는 단위)
 *   500자 근처(495 이상)면 잘린 것, 1:1은 200자 근처(198~200)도 잘린 것(채널 메시지)
 *   끝 "…"는 보지 않음 (#162: 실제 잘린 5건 모두 끝 표시 없음)
 * - 내 메시지·안내 문구("사진을 보냈습니다." 등)·사진 등 글자가 아닌 메시지는 제외
 * - 다른 앱은 아직 판별하지 않음 (샘플 없음)
 */
export const isTruncatedInNotification = (row: StoredNotification) =>
  row.packageName === KAKAO &&
  !row.fromMe &&
  !row.isPlaceholder &&
  row.contentType === "text" &&
  isCutLength(row.text, row.isGroupConversation);

const isCutLength = (text: string, group: boolean) => {
  const length = text.length;
  if (length >= KAKAO_TRUNCATED_LENGTH - TRUNCATED_TRIM_MARGIN) return true;
  return (
    !group &&
    length >= KAKAO_DIRECT_SHORT_TRUNCATED_LENGTH - SHORT_TRUNCATED_MARGIN &&
    length <= KAKAO_DIRECT_SHORT_TRUNCATED_LENGTH
  );
};

/**
 * "원문 확인하기"에 보여 줄 메시지 (#120): 요약 카드가 본 범위 + 그 요약 뒤에 새로 온 메시지.
 * AI에 보낸 범위(#108 aiReplyFor)와 같게 잡음
 * - until: 가장 최근 요약이 본 마지막 메시지 시각(SavedAiReply.lastMessageTime), since: 그 앞 요약의 것
 * - 본 범위: since 뒤 ~ until. 앞 요약이 없거나(처음 요약) 그 범위에 글 메시지가 없으면 until까지의 최근 AI_MESSAGE_LIMIT개
 * - until 뒤 메시지(아직 요약 안 된 새 메시지)는 모두 뒤에 이어 붙임 (다음 요약이 볼 메시지)
 * - 요약 기준이 없으면(아직 요약 전·#108 전에 저장한 결과뿐) 최근 AI_MESSAGE_LIMIT개
 * 안내 문구·내 메시지·분석을 끈 친구 메시지도 그 범위 안이면 원문에 그대로 보임 (AI에는 빠져도 원문은 그대로)
 */
export const sourceRowsOf = (
  rows: StoredNotification[],
  until?: number,
  since?: number
): StoredNotification[] => {
  if (until === undefined) return rows.slice(-AI_MESSAGE_LIMIT);
  const upTo = rows.filter(r => r.messageTime <= until);
  const after = rows.filter(r => r.messageTime > until);
  const window = since === undefined ? [] : upTo.filter(r => r.messageTime > since);
  const seen = window.some(r => !r.isPlaceholder) ? window : upTo.slice(-AI_MESSAGE_LIMIT);
  return [...seen, ...after];
};

/** 세션 하나: 메시지(오래된 것 → 최근)와 그 세션을 닫는 경계(AI가 요약한 마지막 메시지 시각 또는 끝낸 세션의 마지막 시각) */
export interface SessionSegment {
  rows: StoredNotification[];
  // 없으면 아직 요약 전·끝내기 전인 마지막 세션
  until?: number;
}

/**
 * 대화방 메시지를 세션으로 나눔 (#143). 경계 = AI 요약이 본 마지막 메시지 시각(SavedAiReply.lastMessageTime) + 끝낸 세션의 마지막 시각
 * - 경계 사이(앞 경계 뒤 ~ 이 경계)가 세션 하나. 첫 경계 앞은 그 요약이 본 최근 AI_MESSAGE_LIMIT개만 (#120 sourceRowsOf와 같게)
 * - 마지막 경계 뒤 메시지는 아직 요약 전인 세션 하나 (경계가 없으면 전부)
 * - 상대 메시지가 없는 묶음(내 메시지·안내만)은 세션으로 보지 않음
 */
export const splitSessions = (
  rows: StoredNotification[],
  boundaries: number[]
): SessionSegment[] => {
  const sorted = [...new Set(boundaries)].sort((a, b) => a - b);
  const segments: SessionSegment[] = [];
  let prev: number | undefined;
  for (const until of sorted) {
    const upTo = rows.filter(r => r.messageTime <= until && (prev === undefined || r.messageTime > prev));
    const part = prev === undefined ? upTo.slice(-AI_MESSAGE_LIMIT) : upTo;
    if (part.some(r => !r.fromMe)) segments.push({ rows: part, until });
    prev = until;
  }
  const rest = rows.filter(r => prev === undefined || r.messageTime > prev);
  if (rest.some(r => !r.fromMe)) segments.push({ rows: rest });
  return segments;
};

// 화면에서 쓰는 대화방 id: "패키지::대화방ID" (대화방 ID는 앱마다 겹칠 수 있어 앱을 붙임)
const SEPARATOR = "::";
export const toConversationKey = (packageName: string, conversationId: string) =>
  `${packageName}${SEPARATOR}${conversationId}`;
export const parseConversationKey = (key: string) => {
  const i = key.indexOf(SEPARATOR);
  if (i < 0) {
    throw new ServiceError(CONVERSATION_ERROR_CODE.notFound, "대화를 찾을 수 없습니다.");
  }
  return { packageName: key.slice(0, i), conversationId: key.slice(i + SEPARATOR.length) };
};

const iso = (ms: number) => new Date(ms).toISOString();
const byTimeAsc = (a: StoredNotification, b: StoredNotification) =>
  a.messageTime - b.messageTime || a.id - b.id;

const toMessage = (
  key: string,
  row: StoredNotification,
  resolved: ReadonlySet<string> = new Set(),
  pasted: Readonly<Record<string, string>> = {}
): Message => ({
  id: String(row.id),
  conversationId: key,
  // 보낸 사람 구분용. 나는 null (#91 from_me: 알림에서 바로 답장한 메시지 등)
  accountId: row.fromMe ? null : row.senderId ?? `name:${row.sender}`,
  senderName: row.sender,
  text: row.text,
  receivedAt: iso(row.messageTime),
  // 알림에서 잘린 긴 메시지 (D04 붙여넣기로 보완했으면 더 이상 잘린 것이 아님)
  truncated: isTruncatedInNotification(row) && !resolved.has(String(row.id)),
  ...(pasted[String(row.id)] ? { pastedSummary: pasted[String(row.id)] } : {}),
});

// 저장된 상태의 보완 기록으로 메시지 만들기 (#142 붙여 넣은 요약 포함)
const messageOf = (key: string, row: StoredNotification, state: StoredState) =>
  toMessage(key, row, new Set(state.resolvedTruncated), state.pastedSummaries);

// 아직 보완하지 않은 잘린 메시지가 있는지 (#142 D01 안내: 대화의 모든 메시지 기준)
const hasTruncatedIn = (rows: StoredNotification[], state: StoredState) => {
  const resolved = new Set(state.resolvedTruncated);
  return rows.some(r => isTruncatedInNotification(r) && !resolved.has(String(r.id)));
};

/** 알림 한 줄의 보낸 사람 id (문자 tel·인스타 ig, 카카오톡은 이름) */

/** 분석을 끈 대화방: 메시지는 그대로 보이고 분석(답장 필요·태그·요약)은 없음 */
const notAnalyzed = (key: string): Analysis => ({
  conversationId: key,
  status: "done",
  needsReply: false,
  mentionsMe: false,
  tags: [],
  priority: "low",
  highlightedMessageIds: [],
});

// personId는 linkConversation이 친구 정보(friendLinks)로 채움 (#79 #86 리뷰)
const toConversation = (key: string, rows: StoredNotification[]): Conversation => {
  const last = rows[rows.length - 1];
  const group = rows.some(r => r.isGroupConversation);
  const app = PACKAGE_TO_APP[last.packageName];
  // 1:1 방 이름을 모를 때는 상대 이름으로. 내가 보낸 메시지의 이름(나)은 쓰지 않음 (#91)
  const lastOther = [...rows].reverse().find(r => !r.fromMe);
  const titled = [...rows].reverse().find(r => r.conversationTitle);
  return {
    id: key,
    app,
    kind: group ? "group" : "direct",
    // 이름을 모르는 단톡방은 앱 이름으로 대신 보여 줌
    title:
      titled?.conversationTitle ||
      (group ? `${last.appName} 단체방` : (lastOther ?? last).sender),
    personId: null,
    lastMessageAt: iso(last.messageTime),
  };
};

/**
 * 기기 안 규칙으로 하는 분석. 답장했거나 확인한 뒤에 온 메시지(fresh)만 본다.
 * - question: 수락·거절을 정해야 하는 말. AI 결과가 있으면 AI 판단(aiNeedsDecision), 없으면 classifyNeedsDecision
 * - occasion·deadline: 경조사·마감 낱말
 * - info: 기관·번호 발신자
 */
export const analyzeLocally = (
  kind: Conversation["kind"],
  rows: StoredNotification[],
  handledAt: number,
  aiSummary?: string,
  aiNeedsDecision?: boolean
): Analysis => {
  // 내가 보낸 메시지(#91 from_me)는 답장한 것으로 봄: 그보다 앞선 메시지와 내 메시지는 분석하지 않음
  // (바로 답장 뒤 메신저가 내 답장을 알림에 다시 담아도 "답장 필요"로 돌아가지 않게)
  const myLast = rows.reduce((t, r) => (r.fromMe ? Math.max(t, r.messageTime) : t), 0);
  const handled = Math.max(handledAt, myLast);
  const fresh = rows.filter(r => !r.fromMe && r.messageTime > handled);
  const recentTexts = fresh
    .filter(r => !r.isPlaceholder)
    .slice(-5)
    .map(r => r.text);
  const lastSender = [...rows].reverse().find(r => !r.fromMe)?.sender ?? "";

  const tags: AnalysisTag[] = [];
  const decision =
    recentTexts.length > 0 &&
    (aiNeedsDecision ?? classifyNeedsDecision(recentTexts.slice(-3)).value);
  if (decision) tags.push("question");
  if (recentTexts.some(t => OCCASION_RE.test(t))) tags.push("occasion");
  if (recentTexts.some(t => DEADLINE_RE.test(t))) tags.push("deadline");
  const institution = looksLikeInstitution(lastSender);
  if (institution) tags.push("info");

  const mentionIds = fresh.filter(r => r.isMention).map(r => String(r.id));
  const mentionsMe = mentionIds.length > 0;
  const needsReply =
    fresh.length > 0 &&
    !institution &&
    (kind === "direct" || mentionsMe || tags.includes("question"));

  const priority: Analysis["priority"] = institution
    ? "low"
    : tags.includes("occasion") || tags.includes("deadline") || (kind === "group" && mentionsMe)
    ? "high"
    : "normal";

  return {
    conversationId: "",
    status: "done",
    summary: aiSummary,
    needsReply,
    mentionsMe,
    tags,
    priority,
    highlightedMessageIds: mentionIds,
  };
};

export const createDeviceConversationService = ({
  source,
  storage,
  ai,
  aiReplies,
  network,
  getMaskNames = async () => [],
  reminders,
  friendLinks = loadFriendLinks,
}: DeviceConversationDeps): ConversationService => {
  // AI로 보내기 전에 가릴 이름: 사용자·친구 이름(getMaskNames) + 이 대화방 이름 (1:1이면 상대를 저장한 이름)
  // 기관·번호 발신자 방 이름은 개인정보가 아니고 요약에 필요해서 둠
  const namesFor = async (rows: StoredNotification[]) => {
    const titles = [...new Set(rows.map(r => r.conversationTitle).filter(Boolean))].filter(
      t => !looksLikeInstitution(t)
    );
    return [...(await getMaskNames().catch(() => [])), ...titles.flatMap(toMaskNames)];
  };
  // 알림 예약은 덤: 실패해도 상태 저장·화면 흐름은 그대로
  const cancelReminder = (key: string) =>
    reminders?.cancel(key).catch(() => {}) ?? Promise.resolve();

  const readState = async (): Promise<StoredState> => {
    const raw = await storage.getItem(STATE_KEY);
    if (!raw) return emptyState();
    try {
      return { ...emptyState(), ...(JSON.parse(raw) as StoredState) };
    } catch {
      return emptyState();
    }
  };
  const writeState = (state: StoredState) =>
    storage.setItem(STATE_KEY, JSON.stringify(state));
  // 바뀐 게 없으면 쓰지 않음 (쓰기마다 Keystore 작업이 듦)
  const updateState = async (fn: (s: StoredState) => void) => {
    const state = await readState();
    const before = JSON.stringify(state);
    fn(state);
    if (JSON.stringify(state) !== before) await writeState(state);
  };

  const loadRows = async (key: string) => {
    const { packageName, conversationId } = parseConversationKey(key);
    const rows = await source.getConversationMessages(packageName, conversationId, DETAIL_LIMIT);
    if (rows.length === 0) {
      throw new ServiceError(CONVERSATION_ERROR_CODE.notFound, "대화를 찾을 수 없습니다.");
    }
    return [...rows].sort(byTimeAsc);
  };

  // D04 붙여넣기에서 메시지 하나 찾기 (#142): 상세 행에 없으면 더 오래된 메시지까지 읽어 찾음
  const findRow = async (key: string, rows: StoredNotification[], messageId: string) => {
    const near = rows.filter(r => String(r.id) === messageId);
    if (near.length > 0) return near;
    const { packageName, conversationId } = parseConversationKey(key);
    const older = await source.getConversationMessages(
      packageName,
      conversationId,
      TRUNCATED_SEARCH_LIMIT
    );
    return older.filter(r => String(r.id) === messageId);
  };

  /**
   * 마지막 메시지 이후에 만든 AI 결과 (그 전 것은 지난 대화라 쓰지 않음).
   * 예전 형식으로 저장된 결과(#65 전, replies[{ label }])는 답장 화면에서 쓸 수 없어 없는 것으로 보고 다시 받음.
   * relation을 주면 그 말투로 받은 결과만 (관계 칩·관계 설명을 바꿨거나 내가 다른 말투로 보내서 말투가 바뀌면 다시 받음, #102 #104)
   */
  const latestAiReply = async (key: string, lastMessageTime: number, relation?: Relation) => {
    const saved = await aiReplies.listByConversation(key);
    return saved.find(
      r =>
        r.createdAt >= lastMessageTime &&
        parseAiReplyResponse(r) !== null &&
        (!relation || r.relation === relation)
    );
  };

  /**
   * 지금 대화(마지막 메시지 lastMessageTime)보다 앞서 요약한 결과가 어디까지 봤는지 (#108).
   * 같은 대화를 말투만 바꿔 다시 받을 때는 그 결과를 건너뛰어 같은 새 메시지를 다시 보냄.
   * 기준이 없으면(처음 요약·#108 전 결과·보관 기간이 지나 지워짐) undefined
   */
  const summarizedUntil = async (key: string, lastMessageTime: number) => {
    const saved = await aiReplies.listByConversation(key);
    return saved.find(r => r.lastMessageTime !== undefined && r.lastMessageTime < lastMessageTime)
      ?.lastMessageTime;
  };

  /** AI로 보낼 대화 내용이 있는지 (안내 문구만 있거나 기관·번호 발신자면 보내지 않음) */
  const canAskAi = (rows: StoredNotification[], analysis: Analysis) =>
    !analysis.tags.includes("info") && rows.some(r => !r.isPlaceholder);

  /**
   * @param forDetail 대화방을 연 경우. 아직 AI 요약이 없으면 status를 "pending"으로 돌려서
   *   상세 화면이 analyze를 한 번 부르게 함 (= 대화방을 열 때만 AI 호출).
   *   목록은 항상 "done"이라 목록을 보는 것만으로는 아무것도 보내지 않음.
   */
  // 친구와 연결된 1:1은 person의 관계·별/하트, 아니면 대화방 단위로 저장한 관계 (#86 리뷰)
  // 계정 id는 두 모양을 함께 봄: 메시지의 보낸 사람 id("name:민지", mock 친구)와
  // 기기 친구 서비스의 "앱:보낸 사람 id"(accountIdOf, 문자 번호는 0으로 맞춤)
  const linkOf = (key: string, rows: StoredNotification[], state: StoredState, links: FriendLinks) => {
    const conversation = toConversation(key, rows);
    const ids = rows.flatMap(r => {
      const id = toMessage(key, r).accountId;
      return id ? [id, accountIdOf(conversation.app, id)] : [];
    });
    return linkConversation(conversation, ids, links, state.relations[key]);
  };

  /**
   * 상대 메시지 없이 내 메시지(#91 from_me)만 있는 대화인데 등록된 친구의 대화도 아닌지 (#169)
   * 실기기: 인스타 알림의 바로가기 이름이 내 아이디라 내 메시지만 담긴 대화가 내 아이디 이름으로 연락 목록에 보였음.
   * 친구(isFriend)의 대화는 남김 (내가 먼저 보내고 답을 기다리는 경우). 내 메시지만 있으면 상대 계정 id가 없어서
   * 연결된 사람 → 대화방 이름과 같은 이름 계정("앱:name:이름") → 같은 표시 이름의 친구 순으로 찾음
   */
  const isSelfOnlyStranger = (
    key: string,
    rows: StoredNotification[],
    state: StoredState,
    links: FriendLinks
  ) => {
    if (rows.length === 0 || rows.some(r => !r.fromMe)) return false;
    const { conversation } = linkOf(key, rows, state, links);
    const title = conversation.title.trim();
    const byName = links.accounts.find(a => a.id === accountIdOf(conversation.app, `name:${title}`));
    const friendIds = new Set(links.persons.filter(p => p.isFriend).map(p => p.id));
    const isFriend =
      (!!conversation.personId && friendIds.has(conversation.personId)) ||
      (!!byName?.personId && friendIds.has(byName.personId)) ||
      (!!title && links.persons.some(p => p.isFriend && p.displayName.trim() === title));
    return !isFriend;
  };

  // 단톡은 목록·분석은 그대로(#79 #86 리뷰), 분석을 끈 친구가 보낸 메시지만 AI 요청에서 뺌 (#88)
  const isOffSender = (key: string, app: MessengerApp, links: FriendLinks) => {
    const off = new Set(links.analysisOff);
    return (r: StoredNotification) => {
      const id = toMessage(key, r).accountId;
      return !!id && (off.has(id) || off.has(accountIdOf(app, id)));
    };
  };

  /**
   * AI로 보낼 메시지와 지금 말투. 분석을 끈 친구가 보낸 메시지(단톡)와 안내 문구는 뺌.
   * relation은 보낼 메시지가 없으면 undefined
   */
  const aiRequestOf = (
    key: string,
    rows: StoredNotification[],
    linked: ReturnType<typeof linkOf>,
    links: FriendLinks
  ) => {
    const offSender = isOffSender(key, linked.conversation.app, links);
    const sendable = rows.filter(r => !offSender(r));
    const group = linked.conversation.kind === "group";
    // 안내 문구("사진을 보냈습니다." 등)는 대화 내용이 아니라서 AI에 보내지 않음
    // all: 보낼 수 있는 메시지 전체(새 메시지·참고 메시지를 고를 때, #116), messages: 최근 AI_MESSAGE_LIMIT개
    const all: ConversationMessage[] = sendable
      .filter(r => !r.isPlaceholder)
      // 내 메시지는 보낸 사람 "나" + fromMe (결정 판단에서 빠지고 내 말투 판단에 씀, 내 인스타 아이디도 보내지 않음, #91)
      // 단톡에서 보낸 사람 이름이 빈 줄(카톡 미리보기 "표시 안 함")은 ": 내용"이 되지 않게 임시 이름 (#107)
      // 시각을 같이 넘겨 AI가 시간 흐름을 알게 함 (#108)
      .map(r =>
        r.fromMe
          ? { sender: "나", text: r.text, time: r.messageTime, fromMe: true }
          : {
              sender: group && !r.sender.trim() ? UNKNOWN_GROUP_SENDER : r.sender,
              text: r.text,
              time: r.messageTime,
            }
      );
    const messages = all.slice(-AI_MESSAGE_LIMIT);
    const chip = linked.conversation.relation;
    // 관계 설명: 연결된 1:1은 친구 memo, 아니면 대화방 설명 (linkConversation이 채움, #104)
    const note = linked.conversation.relationNote;
    return {
      sendable,
      all,
      messages,
      group,
      chip,
      note,
      relation: messages.length > 0 ? relationFor(messages, chip, note) : undefined,
    };
  };

  /** 내가 보낸 마지막 메시지 시각(알림에 잡힌 것, #91 from_me) */
  const myLastOf = (rows: StoredNotification[]) =>
    rows.reduce((t, r) => (r.fromMe ? Math.max(t, r.messageTime) : t), 0);

  interface SessionInfo {
    id: string;
    rows: StoredNotification[];
    until?: number;
    // 상대가 보낸 마지막 메시지 시각 (끝낼 때 경계로 남김)
    lastIncoming: number;
    ended: boolean;
    // 이 세션을 요약한 결과 (마지막 세션은 마지막 메시지 이후 결과·붙여 넣은 글 요약 포함)
    saved?: SavedAiReply;
    deferred?: DeferredReply;
  }

  /**
   * 세션으로 나누고 끝났는지·요약·미루기를 붙임 (#143, 오래된 것 → 최근)
   * - 끝난 세션: 끝낸 기록이 있거나, 대화방 전체를 답장함·확인함 했거나, 그 뒤에 내가 보낸 메시지가 알림에 잡힘
   * - 마지막 세션은 대화방 전체 답장함·확인함 뒤에 온 메시지만 (그 앞은 이미 처리한 것)
   */
  const sessionInfosOf = async (
    key: string,
    rows: StoredNotification[],
    state: StoredState
  ): Promise<SessionInfo[]> => {
    const saved = await aiReplies.listByConversation(key);
    const last = rows[rows.length - 1];
    const aiBounds = saved
      .map(r => r.lastMessageTime)
      .filter((t): t is number => t !== undefined && t <= last.messageTime);
    const endedTimes = state.endedSessions[key] ?? [];
    const ended = new Set(endedTimes);
    const roomHandled = Math.max(state.replied[key] ?? 0, state.checked[key] ?? 0);
    const handled = Math.max(roomHandled, myLastOf(rows));
    const legacy = state.deferred[key];
    const usable = (r: SavedAiReply) => parseAiReplyResponse(r) !== null;
    return splitSessions(rows, [...aiBounds, ...endedTimes]).flatMap(segment => {
      const segRows =
        segment.until === undefined
          ? segment.rows.filter(r => r.messageTime > roomHandled)
          : segment.rows;
      const incoming = segRows.filter(r => !r.fromMe);
      if (incoming.length === 0) return [];
      const lastIncoming = incoming[incoming.length - 1].messageTime;
      const id = String(segRows[0].messageTime);
      const deferred =
        state.sessionDeferred[key]?.[id] ??
        (legacy && lastIncoming <= Date.parse(legacy.createdAt) ? legacy : undefined);
      return [
        {
          id,
          rows: segRows,
          until: segment.until,
          lastIncoming,
          ended: ended.has(lastIncoming) || lastIncoming <= handled,
          saved:
            segment.until === undefined
              ? saved.find(r => r.createdAt >= last.messageTime && usable(r))
              : saved.find(r => r.lastMessageTime === segment.until && usable(r)),
          deferred,
        },
      ];
    });
  };

  // #191 AI 요약을 보내는 중이거나 이번 자동 요약 차례를 기다리는 대화방 (앱 메모리, 저장하지 않음)
  // 자동 요약(summarizePending)과 대화방 열 때(analyze)가 같은 대화방을 함께 다룰 수 있어 개수로 셈
  // (한쪽이 끝나도 다른 쪽이 아직이면 표시가 남게)
  const summarizingKeys = new Map<string, number>();
  const markSummarizing = (key: string) =>
    summarizingKeys.set(key, (summarizingKeys.get(key) ?? 0) + 1);
  const unmarkSummarizing = (key: string) => {
    const count = (summarizingKeys.get(key) ?? 0) - 1;
    if (count > 0) summarizingKeys.set(key, count);
    else summarizingKeys.delete(key);
  };

  /**
   * 목록 한 줄(요약)과 D03 세션 카드를 함께 만듦
   * @param forDetail 대화방을 연 경우. 가장 최근 세션의 AI 요약이 아직 없으면 status를 "pending"으로 돌려서
   *   상세 화면이 analyze를 한 번 부르게 함 (= 대화방을 열 때만 AI 호출).
   *   목록은 항상 "done"이라 목록을 보는 것만으로는 아무것도 보내지 않음.
   */
  const build = async (
    key: string,
    rows: StoredNotification[],
    state: StoredState,
    links: FriendLinks,
    forDetail = false
  ): Promise<{ summary: ConversationSummary; sessions: ConversationSession[] }> => {
    const linked = linkOf(key, rows, state, links);
    const { conversation, accountAnalysisOff } = linked;
    const last = rows[rows.length - 1];
    const infos = await sessionInfosOf(key, rows, state);
    const open = infos.filter(i => !i.ended);
    const handled = Math.max(state.replied[key] ?? 0, state.checked[key] ?? 0);
    // 미뤄둔 답장: 끝나지 않은 세션 중 다시 볼 때가 가장 이른 것 (날짜 없이 보관한 것은 뒤로)
    const deferred = open
      .map(i => i.deferred)
      .filter((d): d is DeferredReply => !!d)
      .sort((a, b) => (a.remindAt ?? "\uffff").localeCompare(b.remindAt ?? "\uffff"))[0];
    const base = {
      conversation,
      accountAnalysisOff,
      lastMessage: messageOf(key, last, state),
      deferred,
      replied: open.length === 0,
      // 끝나지 않은 세션 안의 상대 장문만 (#142 대화 전체 기준에서 끝낸 세션을 뺌, #143)
      hasTruncated: hasTruncatedIn(open.flatMap(i => i.rows), state),
    };
    const toSession = (info: SessionInfo, analysis: Analysis): ConversationSession => ({
      id: info.id,
      messages: info.rows.map(r => messageOf(key, r, state)),
      lastMessageAt: iso(info.rows[info.rows.length - 1].messageTime),
      analysis,
      deferred: info.deferred,
    });
    // 상대 계정의 분석을 끈 1:1은 분석하지 않음 (#88). 단톡은 그대로 (#79 #86 리뷰)
    if (accountAnalysisOff) {
      return {
        summary: { ...base, analysis: notAnalyzed(key) },
        sessions: open.reverse().map(i => toSession(i, notAnalyzed(key))),
      };
    }
    // 말투가 바뀌어 다시 받아야 하는 결과도 요약은 그대로 보여 주고, 상세를 열면 다시 받음
    const fresh = await latestAiReply(key, last.messageTime, aiRequestOf(key, rows, linked, links).relation);
    const saved = fresh ?? (await latestAiReply(key, last.messageTime));
    // 목록 분석은 끝나지 않은 세션의 메시지로만 (끝낸 세션 때문에 "답장 필요"가 남지 않게)
    const newest = open[open.length - 1];
    const summarySource = newest?.saved ?? saved;
    const analysis: Analysis = {
      ...analyzeLocally(
        conversation.kind,
        open.flatMap(i => i.rows),
        handled,
        summarySource?.summary,
        summarySource?.needsDecision
      ),
      conversationId: key,
    };
    // 가장 최근 세션이 마지막 메시지까지 온 세션이고 지금 말투로 받은 결과가 없으면 분석 요청
    const latestOpen = newest !== undefined && newest === infos[infos.length - 1];
    // 보낼 내용은 대화방 전체로 판단 (새 세션이 안내 문구뿐이어도 #108처럼 최근 대화로 요약)
    const pending = forDetail && latestOpen && !fresh && canAskAi(rows, analysis);
    if (pending) analysis.status = "pending";
    // #191 지금 보내는 중이거나 이번 자동 요약 차례를 기다리는 중 (이미 지금 말투로 받은 결과가 있으면 아님)
    // 표시할 때만 필드를 넣음 (아니면 예전과 같은 모양)
    const isSummarizing = latestOpen && !fresh && summarizingKeys.has(key);
    const sessions = open
      .map(info => {
        const own = info.saved;
        const sessionAnalysis: Analysis = {
          ...analyzeLocally(conversation.kind, info.rows, handled, own?.summary, own?.needsDecision),
          conversationId: key,
        };
        if (pending && info === newest) sessionAnalysis.status = "pending";
        const session = toSession(info, sessionAnalysis);
        return isSummarizing && info === newest ? { ...session, summarizing: true } : session;
      })
      .reverse();
    return {
      summary: { ...base, analysis, ...(isSummarizing && { summarizing: true }) },
      sessions,
    };
  };

  const summarize = async (
    key: string,
    rows: StoredNotification[],
    state: StoredState,
    links: FriendLinks
  ): Promise<ConversationSummary> => (await build(key, rows, state, links)).summary;

  const detailOf = async (
    key: string,
    rows: StoredNotification[],
    state: StoredState,
    links: FriendLinks
  ): Promise<ConversationDetail> => {
    const { summary, sessions } = await build(key, rows, state, links, true);
    return {
      ...summary,
      messages: rows.map(r => messageOf(key, r, state)),
      sourceMessageIds: await sourceIdsOf(key, rows),
      // 메시지에서 찾은 일정은 services.calendar(findEventsInMessages, #80)가 맡음
      events: [],
      sessions,
    };
  };

  /**
   * 원문 확인하기 범위 (#120, sourceRowsOf): 가장 최근 요약(lastMessageTime이 있는 것)이 본 범위 + 그 뒤 새 메시지.
   * 앞 요약은 #108 summarizedUntil과 같게 "가장 최근 요약보다 앞을 본 결과" (말투만 바꿔 다시 받은 결과는 같은 범위)
   */
  const sourceIdsOf = async (key: string, rows: StoredNotification[]) => {
    const saved = await aiReplies.listByConversation(key);
    const until = saved.find(r => r.lastMessageTime !== undefined)?.lastMessageTime;
    const since =
      until === undefined
        ? undefined
        : saved.find(r => r.lastMessageTime !== undefined && r.lastMessageTime < until)?.lastMessageTime;
    return sourceRowsOf(rows, until, since).map(r => String(r.id));
  };

  /** 남겨 둔 내 답장 중 쓸 것 (보관 기간 안, 메신저가 알림으로 다시 보내 준 것은 빼서 한 줄로) */
  const sentRepliesOf = (state: StoredState, key: string, rows: StoredNotification[]) => {
    const now = Date.now();
    return (state.sentReplies[key] ?? []).filter(
      r =>
        now - r.time < SENT_KEEP_MS &&
        !rows.some(
          row =>
            row.fromMe && row.text.trim() === r.text && Math.abs(row.messageTime - r.time) < SENT_ECHO_MS
        )
    );
  };

  // 같은 대화의 AI 요청이 동시에 여러 번 오면 한 번만 보냄
  // (09-A 입장 선택 화면은 수락·보류·거절 후보를 동시에 요청함)
  const inFlight = new Map<string, Promise<SavedAiReply>>();

  const aiReplyFor = async (key: string): Promise<SavedAiReply> => {
    const running = inFlight.get(key);
    if (running) return running;

    const [rows, state, links] = await Promise.all([loadRows(key), readState(), friendLinks()]);
    const last = rows[rows.length - 1];
    const linked = linkOf(key, rows, state, links);
    const { sendable, all, messages, group, chip, note, relation } = aiRequestOf(key, rows, linked, links);
    // 지금 말투로 받은 결과만 다시 씀 (#102)
    const cached = await latestAiReply(key, last.messageTime, relation);
    if (cached) return cached;
    // 상대 계정의 분석을 끈 1:1은 AI로 보내지 않음, 단톡은 그 친구 메시지만 뺌 (#88)
    if (linked.accountAnalysisOff || sendable.length === 0) {
      throw new ServiceError(
        CONVERSATION_ERROR_CODE.analysisOff,
        "연락 분석을 꺼 둔 친구라 답장 후보를 만들지 않아요"
      );
    }
    // 기다리는 사이 다른 호출이 먼저 보냈을 수 있음
    const started = inFlight.get(key);
    if (started) return started;

    if (messages.length === 0) {
      throw new ServiceError(
        CONVERSATION_ERROR_CODE.analysisFailed,
        "알림에 내용이 없어서 답장 후보를 만들 수 없어요"
      );
    }

    // 이전 요약 뒤에 온 메시지만 보냄 (이미 요약한 메시지가 새 요약에 섞이지 않게, #108).
    // 그 바로 앞 메시지 몇 개는 참고 메시지(context)로 보내 앞 대화 흐름 안에서 이해하게 함 (#116).
    // 처음 요약하거나 새 메시지에 보낼 내용이 없으면(안내 문구뿐 등) 예전처럼 최근 메시지만, 참고 없이
    // (inFlight에 등록하기 전에 await하면 동시 요청이 한 번으로 묶이지 않아서 요청 안에서 읽음)
    // 끝낸 세션(#143)·대화방 전체 답장함·확인함까지는 이미 처리한 대화 → 새 세션만 요약하고 앞은 참고 메시지로
    const handledBefore = [
      ...(state.endedSessions[key] ?? []),
      state.replied[key] ?? 0,
      state.checked[key] ?? 0,
    ].filter(t => t > 0 && t < last.messageTime);
    const request = (async () => {
      const summarized = await summarizedUntil(key, last.messageTime);
      const bounds = [...handledBefore, ...(summarized === undefined ? [] : [summarized])];
      const since = bounds.length > 0 ? Math.max(...bounds) : undefined;
      const fresh = since === undefined ? [] : all.filter(m => (m.time ?? 0) > since).slice(-AI_MESSAGE_LIMIT);
      const start = fresh.length > 0 ? all.indexOf(fresh[0]) : -1;
      const before = start > 0 ? all.slice(Math.max(0, start - AI_CONTEXT_LIMIT), start) : [];
      const outgoing = fresh.length > 0 ? fresh : messages;
      // 앱에서 보낸 내 답장(#143): 알림에 잡히지 않았어도 참고 메시지에 "나"로 넣음 (요약·답장 대상은 아님)
      const windowStart = (before[0] ?? outgoing[0])?.time ?? 0;
      const sent = sentRepliesOf(state, key, rows)
        .filter(r => r.time >= windowStart && r.time <= last.messageTime)
        .map<ConversationMessage>(r => ({ sender: "나", text: r.text, time: r.time, fromMe: true }));
      const context = [...before, ...sent].sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
      return requestAiReply(
        {
          conversationId: key,
          messages: outgoing,
          ...(context.length > 0 && { context }),
          ...(group && { conversationType: "GROUP" as const }),
          // 말투는 보내는 메시지가 아니라 최근 대화 전체로 정함 (저장된 결과와 같은 말투인지 볼 때와 맞춤)
          relationMessages: messages,
          relation: chip,
          relationNote: note,
          names: await namesFor(rows),
          lastMessageTime: last.messageTime,
        },
        { ai, store: aiReplies, network }
      );
    })();
    inFlight.set(key, request);
    try {
      return await request;
    } finally {
      inFlight.delete(key);
    }
  };

  /** 최근 메시지를 대화방별로 묶음 (각 대화방은 오래된 것 → 최근) */
  const loadGroups = async () => {
    const rows = await source.getNotifications({ limit: LIST_LIMIT });
    const groups = new Map<string, StoredNotification[]>();
    for (const row of rows) {
      if (!PACKAGE_TO_APP[row.packageName]) continue;
      const key = toConversationKey(row.packageName, row.conversationId);
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
    return [...groups.entries()].map(([key, list]) => [key, [...list].sort(byTimeAsc)] as const);
  };

  // 자동 요약으로 결과가 저장되면 목록·홈이 다시 읽게 알림 (새 메시지 저장 신호와 같은 구독)
  const aiSavedListeners = new Set<() => void>();
  // 구독자 하나가 던져도 다른 구독자와 자동 요약 흐름은 이어 감 (#191: 한 건마다 알리게 되어 실행 도중에 부름)
  const notifyAiSaved = () =>
    aiSavedListeners.forEach(listener => {
      try {
        listener();
      } catch {
        // 화면 쪽 오류는 화면이 맡음. 여기서는 무시
      }
    });

  /** 자동 요약에서 보낼 대화방: AI로 보낼 내용이 있고 마지막 메시지 이후 결과가 없는 것, 최근 연락부터 */
  const pendingKeys = async () => {
    const [groups, state, links] = await Promise.all([loadGroups(), readState(), friendLinks()]);
    const since = Date.now() - AUTO_SUMMARY_DAYS * 24 * 60 * 60_000;
    const pending: { key: string; lastTime: number }[] = [];
    for (const [key, rows] of groups) {
      // 분석을 끈 대화방(05 연락 D02)과 분석을 끈 친구 계정의 1:1(06 E03)은 보내지 않음
      if (state.analysisOff.includes(key)) continue;
      const linked = linkOf(key, rows, state, links);
      if (linked.accountAnalysisOff) continue;
      // 단톡에서 분석을 끈 친구의 메시지만 있으면 보낼 내용이 없음 (#88)
      const offSender = isOffSender(key, linked.conversation.app, links);
      if (!rows.some(r => !r.isPlaceholder && !offSender(r))) continue;
      const last = rows[rows.length - 1];
      if (last.messageTime < since) continue;
      // 마지막 메시지 뒤에 답장했거나 확인만 한 대화, 마지막이 내 메시지(#91 from_me)인 대화,
      // 마지막 세션을 끝낸 대화(#143)는 보내지 않음 (새 메시지가 오면 다시 대상)
      const handledAt = Math.max(state.replied[key] ?? 0, state.checked[key] ?? 0);
      if (handledAt >= last.messageTime || last.fromMe) continue;
      const newest = (await sessionInfosOf(key, rows, state)).pop();
      if (!newest || newest.ended) continue;
      if (await latestAiReply(key, last.messageTime, aiRequestOf(key, rows, linked, links).relation)) continue;
      const kind = toConversation(key, rows).kind;
      if (!canAskAi(rows, analyzeLocally(kind, rows, handledAt))) continue;
      pending.push({ key, lastTime: last.messageTime });
    }
    return pending.sort((a, b) => b.lastTime - a.lastTime).map(p => p.key);
  };

  // 앱을 열 때와 백그라운드 작업이 겹쳐도 한 번만 돎
  let summarizing: Promise<AutoSummaryResult> | null = null;

  /** 예전 대화방 단위 미루기(#143 전)를 그때까지의 세션 미루기로 옮김 (세션 하나만 바꿔도 나머지는 그대로 남게) */
  const moveLegacyDeferred = (s: StoredState, key: string, open: SessionInfo[]) => {
    const legacy = s.deferred[key];
    if (!legacy) return;
    const own = { ...s.sessionDeferred[key] };
    open
      .filter(i => i.lastIncoming <= Date.parse(legacy.createdAt) && !own[i.id])
      .forEach(i => {
        own[i.id] = { ...legacy, id: `d-${key}-${i.id}` };
      });
    if (Object.keys(own).length > 0) s.sessionDeferred[key] = own;
    delete s.deferred[key];
  };

  /** 세션 하나의 미루기를 지움 (대화방에 남은 것이 없으면 칸도 지움) */
  const dropSessionDeferred = (s: StoredState, key: string, sessionId: string) => {
    const own = s.sessionDeferred[key];
    if (!own) return;
    delete own[sessionId];
    if (Object.keys(own).length === 0) delete s.sessionDeferred[key];
  };

  /**
   * 나중에 답하기 알림은 대화방마다 하나 (#91 ReminderStore는 대화 키로 예약): 끝나지 않은 세션 중 가장 이른 시각.
   * 없으면 지움. 예약이 실패해도 상태 저장은 그대로
   */
  const syncReminder = async (key: string) => {
    if (!reminders) return;
    try {
      const [rows, state] = await Promise.all([loadRows(key), readState()]);
      const times = (await sessionInfosOf(key, rows, state))
        .filter(i => !i.ended)
        .map(i => i.deferred?.remindAt)
        .filter((t): t is string => !!t)
        .sort();
      if (times.length > 0) await reminders.schedule(key, times[0]);
      else await reminders.cancel(key);
    } catch {
      await cancelReminder(key);
    }
  };

  /** 세션 끝내기 (#143): 답장함(replied)·이번에는 답장하지 않기(checked). sessionId가 없으면 지금까지 전부 */
  const endSession = async (key: string, kind: "replied" | "checked", sessionId?: string) => {
    if (!sessionId) {
      const at = Date.now();
      await updateState(s => {
        s[kind][key] = at;
        delete s.deferred[key];
        delete s.sessionDeferred[key];
      });
      await cancelReminder(key);
      return;
    }
    const [rows, state] = await Promise.all([loadRows(key), readState()]);
    const open = (await sessionInfosOf(key, rows, state)).filter(i => !i.ended);
    const target = open.find(i => i.id === sessionId);
    // 이미 끝났거나(다른 화면에서 끝냄) 없는 세션
    if (!target) return;
    await updateState(s => {
      moveLegacyDeferred(s, key, open);
      const ended = (s.endedSessions[key] ?? []).filter(t => t !== target.lastIncoming);
      s.endedSessions[key] = [...ended, target.lastIncoming].sort((a, b) => a - b).slice(-ENDED_LIMIT);
      dropSessionDeferred(s, key, sessionId);
    });
    await syncReminder(key);
  };

  /**
   * 세션의 답장 후보에 쓸 AI 결과 (#143)
   * - 세션이 없거나 가장 최근(아직 요약 전·마지막 메시지까지) 세션: 지금처럼 받아 오거나 저장된 것 (aiReplyFor)
   * - 앞 세션: 그 세션을 요약할 때 같이 받아 둔 결과 (다시 보내지 않음). 보관 기간이 지나 없으면 실패 안내
   */
  const sessionReplyOf = async (key: string, sessionId?: string): Promise<SavedAiReply> => {
    if (!sessionId) return aiReplyFor(key);
    const [rows, state] = await Promise.all([loadRows(key), readState()]);
    const infos = await sessionInfosOf(key, rows, state);
    const info = infos.find(i => i.id === sessionId);
    if (!info || info === infos[infos.length - 1]) return aiReplyFor(key);
    if (info.saved) return info.saved;
    throw new ServiceError(
      CONVERSATION_ERROR_CODE.analysisFailed,
      "이 연락의 답장 후보를 찾지 못했어요"
    );
  };

  const service: ConversationService = {
    onChange: listener => {
      aiSavedListeners.add(listener);
      const unsubscribe = source.onSaved?.(listener) ?? (() => {});
      return () => {
        aiSavedListeners.delete(listener);
        unsubscribe();
      };
    },
    async list({ includeAnalysisOff = false } = {}) {
      const [loaded, state, links] = await Promise.all([loadGroups(), readState(), friendLinks()]);
      // 내 메시지만 있고 친구도 아닌 대화는 목록에서 뺌 (#169, 저장된 예전 알림에도 적용. 친구 NEW도 이 목록으로 만들어서 같이 빠짐)
      const all = loaded.filter(([key, rows]) => !isSelfOnlyStranger(key, rows, state, links));
      // 분석: 대화방(D02)과 상대 계정(06 E03)이 모두 켜져 있을 때만
      const groups = includeAnalysisOff
        ? all
        : all.filter(
            ([key, rows]) =>
              !state.analysisOff.includes(key) && !linkOf(key, rows, state, links).accountAnalysisOff
          );
      const summaries = await Promise.all(
        groups.map(([key, rows]) => summarize(key, rows, state, links))
      );
      return summaries.sort((a, b) =>
        b.conversation.lastMessageAt.localeCompare(a.conversation.lastMessageAt)
      );
    },

    // TODO(네이티브): 끈 방은 알림 수집(Kotlin)에서도 빼서 메시지를 쌓지 않기. 지금은 화면에서만 숨김
    async saveRelation(key, relation) {
      await updateState(s => {
        s.relations[key] = relation;
      });
    },

    async getAnalysisOffIds() {
      return (await readState()).analysisOff;
    },

    async setAnalysisOffIds(ids) {
      await updateState(s => {
        s.analysisOff = [...ids];
      });
    },

    async get(key) {
      const [rows, state, links] = await Promise.all([loadRows(key), readState(), friendLinks()]);
      return detailOf(key, rows, state, links);
    },

    async analyze(key) {
      // 상세 화면이 대화방을 열었을 때만 부름 (get이 "pending"을 돌려준 경우).
      // 요약과 답장 후보를 한 번에 받아 저장해 두고, 답장 화면에서는 저장된 결과를 다시 씀
      const detail = await service.get(key);
      const { analysis } = detail;
      if (analysis.status !== "pending") return analysis;
      // #191 보내는 동안 "요약 중" (목록이 다시 읽어도 맞게). 알림은 예전처럼 보내지 않음: 상세는 결과를 직접 받음
      markSummarizing(key);
      try {
        const reply = await aiReplyFor(key).finally(() => unmarkSummarizing(key));
        // 저장된 결과로 다시 분석: 요약과 AI의 결정 판단("question" 태그 → 답장 화면 갈래)이 함께 반영됨
        const next = (await service.get(key)).analysis;
        // 보내는 사이 새 메시지가 와서 결과가 지난 것이 됐어도 이번에 받은 요약은 보여 줌 (다시 부르지 않게)
        return next.status === "pending" ? { ...next, status: "done", summary: reply.summary } : next;
      } catch {
        // 실패해도 받은 메시지는 그대로 보이고, 사용자가 직접 답장을 쓸 수 있음
        return { ...analysis, status: "failed" };
      }
    },

    summarizePending({ max = AUTO_SUMMARY_MAX } = {}) {
      if (summarizing) return summarizing;
      // #191 이번 실행이 "요약 중"으로 표시한 대화방. 끝나거나 멈추면 반드시 뺌
      const marked = new Set<string>();
      const release = (key: string) => {
        if (!marked.delete(key)) return false;
        unmarkSummarizing(key);
        return true;
      };
      summarizing = (async (): Promise<AutoSummaryResult> => {
        const keys = await pendingKeys();
        const result: AutoSummaryResult = { sent: 0, failed: 0, remaining: 0 };
        const targets = keys.slice(0, max);
        // 이번에 보낼 대화방을 한꺼번에 "요약 중"으로 → 목록·홈이 다시 읽어 표시 (9번째부터는 표시 없음)
        targets.forEach(key => {
          marked.add(key);
          markSummarizing(key);
        });
        if (targets.length > 0) notifyAiSaved();
        let index = 0;
        // 한 번에 하나씩 (서버 한도·기기 부담). 실패한 대화방은 다음 차례에 다시
        for (; index < targets.length; index++) {
          const key = targets[index];
          try {
            await aiReplyFor(key);
            result.sent += 1;
          } catch (error) {
            const code = getErrorCode(error);
            if (code === AI_ERROR_CODE.rateLimited) {
              result.stoppedBy = "rateLimited";
              break;
            }
            if (code === NETWORK_ERROR) {
              result.stoppedBy = "offline";
              break;
            }
            result.failed += 1;
          }
          // 한 건 끝날 때마다 알림 (예전에는 묶음 끝에 한 번): 그 대화방만 요약본 또는 원문으로 바뀜
          release(key);
          notifyAiSaved();
        }
        result.remaining = keys.length - index;
        return result;
      })().finally(() => {
        // 다음 실행을 막지 않게 먼저 비움
        summarizing = null;
        // 멈췄거나(429·오프라인) 도중에 오류가 나서 남은 표시를 모두 지움
        const left = [...marked].filter(release);
        if (left.length > 0) notifyAiSaved();
      });
      return summarizing;
    },

    async getReplyCandidates(key, { tone, stance, sessionId }) {
      const reply = await sessionReplyOf(key, sessionId);
      const ordered = [tone, ...TONES.filter(t => t !== tone)];
      // 결정이 필요한 메시지면 9개 중 고른 입장의 3개, 아니면 입장 없는 3개
      const pool = reply.replies.filter(r =>
        stance ? r.stance && STANCE_FROM_AI[r.stance] === stance : !r.stance
      );
      if (pool.length === 0) {
        // 화면 갈래와 AI 판단이 엇갈린 경우 (예: AI 분석 전에 기기 규칙으로 화면을 고른 뒤 받은 결과가 다름)
        // 결과는 저장돼 있어 다시 불러도 같으므로, 화면이 이 코드를 보고 맞는 갈래로 바꿔 감
        throw new ServiceError(
          CONVERSATION_ERROR_CODE.replyStepMismatch,
          "이 메시지에 맞는 답장 화면이 달라요"
        );
      }
      return ordered
        .map(t => ({ t, text: pool.find(r => TONE_FROM_AI[r.tone] === t)?.text }))
        .filter((c): c is { t: ReplyTone; text: string } => !!c.text)
        .map<ReplyCandidate>(({ t, text }) => ({
          id: stance ? `${reply.id}-${stance}-${t}` : `${reply.id}-${t}`,
          conversationId: key,
          tone: t,
          ...(stance ? { stance } : {}),
          text,
        }));
    },

    // D04: 알림에서 잘린 메시지 (최근 순). conversationId가 없으면 분석을 끈 방은 빠짐
    // 끝나지 않은 세션(#143)의 메시지만 (D01·D03 안내와 같은 기준: 끝낸 세션의 장문은 다시 묻지 않음)
    async listTruncated(conversationId) {
      const [state, links] = await Promise.all([readState(), friendLinks()]);
      const resolved = new Set(state.resolvedTruncated);
      const groups: (readonly [string, StoredNotification[]])[] = conversationId
        ? [[conversationId, await loadRows(conversationId)]]
        : // 전체 목록은 연락 목록과 같게: 분석을 끈 대화방(D02)·친구 계정(06 E03)의 1:1은 뺌
          (await loadGroups()).filter(
            ([key, rows]) =>
              !state.analysisOff.includes(key) && !linkOf(key, rows, state, links).accountAnalysisOff
          );
      const perRoom = await Promise.all(
        groups.map(async ([key, rows]) => {
          const { conversation } = linkOf(key, rows, state, links);
          const open = (await sessionInfosOf(key, rows, state)).filter(i => !i.ended);
          return open
            .flatMap(i => i.rows)
            .map(r => toMessage(key, r, resolved))
            .filter(m => m.truncated)
            .map(message => ({ conversation, message }));
        })
      );
      return perRoom
        .flat()
        .sort((a, b) => b.message.receivedAt.localeCompare(a.message.receivedAt));
    },

    // D04 붙여넣기 (#142)
    // - messageId: 그 메시지 행을 직접 찾음 (상세의 최근 200개(DETAIL_LIMIT)보다 오래된 메시지도)
    //   없으면 그 대화의 보완하지 않은 잘린 메시지 전부. 찾은 게 0건이면 AI를 부르지 않고 오류
    // - 보낸 사람은 그 메시지의 보낸 사람 (단톡에서 이름이 빈 메시지는 #107 임시 이름)
    // - 요약은 그 메시지에만 남기고(pastedSummaries) 대화방 "전체 대화" 요약(latestAiReply)은 바꾸지 않음
    async summarizePasted(key, text, messageId) {
      const trimmed = text.trim();
      if (!trimmed) {
        throw new ServiceError(CONVERSATION_ERROR_CODE.analysisFailed, "요약할 내용이 없습니다.");
      }
      const [rows, state, links] = await Promise.all([loadRows(key), readState(), friendLinks()]);
      const linked = linkOf(key, rows, state, links);
      if (linked.accountAnalysisOff) {
        throw new ServiceError(
          CONVERSATION_ERROR_CODE.analysisOff,
          "연락 분석을 꺼 둔 친구라 요약하지 않아요"
        );
      }
      const resolved = new Set(state.resolvedTruncated);
      const targets = messageId
        ? (await findRow(key, rows, messageId)).filter(isTruncatedInNotification)
        : rows.filter(r => isTruncatedInNotification(r) && !resolved.has(String(r.id)));
      if (targets.length === 0) {
        throw new ServiceError(
          CONVERSATION_ERROR_CODE.analysisFailed,
          "보완할 잘린 메시지를 찾지 못했어요"
        );
      }
      const target = targets[targets.length - 1];
      const group = linked.conversation.kind === "group";
      const sender =
        group && !target.sender.trim() ? UNKNOWN_GROUP_SENDER : target.sender || linked.conversation.title;
      const aiRequest = aiRequestOf(key, rows, linked, links);
      const saved = await requestAiReply(
        {
          conversationId: key,
          messages: [{ sender, text: trimmed }],
          // 말투는 붙여 넣은 글이 아니라 그 대화로 정함 (#102)
          relation: linked.conversation.relation,
          relationNote: linked.conversation.relationNote,
          relationMessages: aiRequest.messages.length > 0 ? aiRequest.messages : undefined,
          ...(aiRequest.group && { conversationType: "GROUP" as const }),
          names: await namesFor(rows),
        },
        // 대화방 AI 결과 저장소에 넣지 않음: 넣으면 그 대화방 "전체 대화" 요약이 붙여 넣은 글 요약으로 바뀜
        { ai, store: DISCARD_STORE, network }
      );
      const done = targets.map(r => String(r.id));
      await updateState(s => {
        s.resolvedTruncated = [...new Set([...s.resolvedTruncated, ...done])].slice(-RESOLVED_LIMIT);
        const kept = new Set(s.resolvedTruncated);
        const summaries: Record<string, string> = {};
        for (const [id, summary] of Object.entries(s.pastedSummaries)) {
          if (kept.has(id)) summaries[id] = summary;
        }
        done.forEach(id => {
          summaries[id] = saved.summary;
        });
        s.pastedSummaries = summaries;
      });
      return saved.summary;
    },

    // sessionId(#143)를 주면 그 세션만 끝냄. 없으면 지금까지 온 연락 전부 (단톡·답장 확인 팝업의 예전 기록 등)
    markChecked: (key, sessionId) => endSession(key, "checked", sessionId),

    // #170 D04 "붙여넣기 안 하고 넘기기": 보완한 메시지 목록(resolvedTruncated)에 요약 없이 넣음
    async skipTruncated(_key, messageId) {
      await updateState(s => {
        if (!s.resolvedTruncated.includes(messageId)) {
          s.resolvedTruncated = [...s.resolvedTruncated, messageId].slice(-RESOLVED_LIMIT);
        }
      });
      // 목록·D03이 "!"를 다시 읽게
      notifyAiSaved();
    },

    async undoSkipTruncated(_key, messageId) {
      await updateState(s => {
        // 붙여 넣어 요약까지 한 메시지는 그대로 (넘기기만 되돌림)
        if (s.pastedSummaries[messageId]) return;
        s.resolvedTruncated = s.resolvedTruncated.filter(id => id !== messageId);
      });
      notifyAiSaved();
    },
    markReplied: (key, sessionId) => endSession(key, "replied", sessionId),

    async deferReply(key, remindAt, sessionId) {
      const [rows, state] = await Promise.all([loadRows(key), readState()]);
      const open = (await sessionInfosOf(key, rows, state)).filter(i => !i.ended);
      const target = (sessionId && open.find(i => i.id === sessionId)) || open[open.length - 1];
      const last = rows.filter(r => !r.isPlaceholder).pop() ?? rows[rows.length - 1];
      const item: DeferredReply = {
        id: target ? `d-${key}-${target.id}` : `d-${key}`,
        conversationId: key,
        remindAt,
        topic: target?.saved?.summary ?? (target?.rows.filter(r => !r.fromMe).pop() ?? last).text,
        createdAt: new Date().toISOString(),
      };
      await updateState(s => {
        moveLegacyDeferred(s, key, open);
        if (target) {
          s.sessionDeferred[key] = { ...s.sessionDeferred[key], [target.id]: item };
        } else {
          // 끝나지 않은 세션이 없으면(그사이 모두 끝남) 대화방 단위로만 남김
          s.deferred[key] = item;
        }
      });
      await syncReminder(key);
      return item;
    },

    async cancelDeferred(key, sessionId) {
      const [rows, state] = await Promise.all([loadRows(key).catch(() => []), readState()]);
      const open = rows.length > 0 ? (await sessionInfosOf(key, rows, state)).filter(i => !i.ended) : [];
      await updateState(s => {
        moveLegacyDeferred(s, key, open);
        if (sessionId) dropSessionDeferred(s, key, sessionId);
        else delete s.sessionDeferred[key];
      });
      await syncReminder(key);
    },

    async recordSentReply(key, text) {
      const trimmed = text.trim();
      if (!trimmed) return;
      const now = Date.now();
      await updateState(s => {
        const kept = (s.sentReplies[key] ?? []).filter(r => now - r.time < SENT_KEEP_MS);
        s.sentReplies[key] = [...kept, { text: trimmed, time: now }].slice(-SENT_LIMIT);
      });
    },

    async forgetSentReply(key) {
      await updateState(s => {
        const list = s.sentReplies[key];
        if (!list?.length) return;
        s.sentReplies[key] = list.slice(0, -1);
        if (s.sentReplies[key].length === 0) delete s.sentReplies[key];
      });
    },

    async clearSentReplies() {
      await updateState(s => {
        s.sentReplies = {};
      });
    },

    async getSmallAction() {
      const items = await service.list();
      // 결정이 필요 없는 1:1 연락 중 가장 최근 것을 아주 작은 행동으로 제안
      const pick = items.find(
        i =>
          i.conversation.kind === "direct" &&
          i.analysis.needsReply &&
          !i.analysis.tags.includes("question") &&
          !i.deferred
      );
      if (!pick) {
        return {
          conversationId: null,
          text: "오늘은 쉬어 가도 괜찮아요. 마음이 내킬 때 둘러봐요.",
        };
      }
      return {
        conversationId: pick.conversation.id,
        text: `${pick.conversation.title}에게 "고마워" 한마디만 건네 볼까요?`,
      };
    },

    // 메시지에서 찾은 일정은 services.calendar가 맡음 (#80). 부르는 곳 없음
    async listEvents() {
      return [];
    },
  };
  return service;
};
