import { delay, ServiceError } from "../common";
import type { FriendLinks } from "../friend/FriendService";
import { loadFriendLinks, type FriendLinksSource } from "../friend/friendLinks";
import {
  CONVERSATION_ERROR_CODE,
  type ConversationService,
  type MessengerService,
} from "./ConversationService";
import {
  DIRECT_REPLY_IDS,
  FALLBACK_TEXTS,
  PENDING_RESULTS,
  REPLY_TEXTS,
  SEEDS,
} from "./mockConversationData";
import { linkConversation, type RoomRelation } from "./personLink";
import type {
  Analysis,
  ConversationDetail,
  ConversationSummary,
  DeferredReply,
  Message,
  ReplyCandidate,
  ReplyTone,
} from "./types";

interface MockOptions {
  latency?: number;
  // true면 목록 불러오기가 실패 (오류 화면 확인용)
  failList?: boolean;
  // true면 연락이 하나도 없음 (빈 상태 확인용)
  empty?: boolean;
  // 친구 정보(관계·별/하트·분석 끈 계정). 기본은 services.friends (friendLinks)
  friendLinks?: FriendLinksSource;
}

const TONES: ReplyTone[] = ["short", "warm", "polite"];

export const createMockConversationService = ({
  latency = 500,
  failList = false,
  empty = false,
  friendLinks = loadFriendLinks,
}: MockOptions = {}): ConversationService => {
  const seeds = empty ? [] : SEEDS;
  const analyses = new Map<string, Analysis>(
    seeds.map(s => [s.conversation.id, { ...s.analysis }])
  );
  const deferred = new Map<string, DeferredReply>();
  const replied = new Set<string>();
  // mock은 대화방마다 세션 하나 (#143). 답장함·확인함이면 끝남
  const ended = new Set<string>();
  // #170 목록에서 치운 대화 → 치울 때 마지막 메시지 시각 (그 뒤 메시지가 오면 다시 보임)
  const dismissed = new Map<string, string>();
  const sent = new Map<string, string[]>();
  let analysisOff = new Set<string>();
  // 친구와 연결되지 않은 대화의 관계 (D03 관계 탭, 대화방 단위)
  const relations = new Map<string, RoomRelation>();

  const find = (id: string) => {
    const seed = seeds.find(s => s.conversation.id === id);
    if (!seed) {
      throw new ServiceError(
        CONVERSATION_ERROR_CODE.notFound,
        "대화를 찾을 수 없습니다."
      );
    }
    return seed;
  };

  // 붙여넣기로 보완한 메시지는 더 이상 잘린 메시지가 아님
  const resolved = new Set<string>();
  // 붙여 넣은 내용의 요약은 그 메시지에만 (#142, 대화방 요약은 그대로)
  const pastedSummaries = new Map<string, string>();
  const messagesOf = (id: string): Message[] =>
    find(id).messages.map(m => {
      const pastedSummary = pastedSummaries.get(m.id);
      const next = m.truncated && resolved.has(m.id) ? { ...m, truncated: false } : m;
      return pastedSummary ? { ...next, pastedSummary } : next;
    });

  // 친구 정보로 관계·별/하트를 채움 (연결된 1:1은 person, 아니면 대화방 단위 관계)
  const linkOf = (id: string, links: FriendLinks) => {
    const seed = find(id);
    return linkConversation(
      seed.conversation,
      seed.messages.map(m => m.accountId),
      links,
      relations.get(id)
    );
  };

  const summarize = (id: string, links: FriendLinks): ConversationSummary => {
    const messages = messagesOf(id);
    const link = linkOf(id, links);
    return {
      conversation: link.conversation,
      accountAnalysisOff: link.accountAnalysisOff,
      lastMessage: messages[messages.length - 1],
      analysis: analyses.get(id)!,
      deferred: deferred.get(id),
      replied: replied.has(id),
      // mock은 세션 하나: 끝나지 않았고 잘린 메시지가 있으면
      hasTruncated: !ended.has(id) && messages.some(m => m.truncated),
    };
  };

  return {
    // mock은 새 메시지가 오지 않음
    onChange: () => () => {},
    // mock 대화는 처음부터 분석이 끝나 있어 보낼 것이 없음
    async summarizePending() {
      return { sent: 0, failed: 0, remaining: 0 };
    },
    async list({ includeAnalysisOff = false } = {}) {
      await delay(latency);
      if (failList) {
        throw new ServiceError("NETWORK_ERROR", "불러오지 못했습니다.");
      }
      const links = await friendLinks();
      // 분석: 대화방(D02)과 상대 계정(06 E03)이 모두 켜져 있을 때만
      return seeds
        .filter(
          s =>
            includeAnalysisOff ||
            (!analysisOff.has(s.conversation.id) &&
              !linkOf(s.conversation.id, links).accountAnalysisOff)
        )
        .map(s => summarize(s.conversation.id, links))
        .filter(item => {
          const at = dismissed.get(item.conversation.id);
          return at === undefined || item.conversation.lastMessageAt > at;
        })
        .sort((a, b) =>
          b.conversation.lastMessageAt.localeCompare(
            a.conversation.lastMessageAt
          )
        );
    },

    async getAnalysisOffIds() {
      await delay(latency);
      return [...analysisOff];
    },

    async setAnalysisOffIds(ids) {
      await delay(300);
      analysisOff = new Set(ids);
    },

    async saveRelation(id, { relation, note }) {
      await delay(300);
      find(id);
      relations.set(id, { relation, note });
    },

    async get(id) {
      await delay(latency);
      const seed = find(id);
      const summary = summarize(id, await friendLinks());
      const messages = messagesOf(id);
      const detail: ConversationDetail = {
        ...summary,
        messages,
        events: seed.events ?? [],
        sessions: ended.has(id)
          ? []
          : [
              {
                id: `${id}-session`,
                messages,
                lastMessageAt: summary.conversation.lastMessageAt,
                analysis: summary.analysis,
                deferred: summary.deferred,
              },
            ],
      };
      return detail;
    },

    async analyze(id) {
      await delay(1500);
      const current = analyses.get(id);
      if (!current) {
        throw new ServiceError(CONVERSATION_ERROR_CODE.notFound, "없는 대화");
      }
      if (current.status !== "pending") return current;
      const result = PENDING_RESULTS[id];
      const next: Analysis = result
        ? { ...result, status: "done" }
        : { ...current, status: "failed" };
      analyses.set(id, next);
      return next;
    },

    async getReplyCandidates(id, { tone, stance }) {
      await delay(latency);
      const texts = REPLY_TEXTS[id];
      // 입장을 고른 경우: 그 입장의 말투별 후보 / 아니면 안부·축하 말투별 후보
      const byTone =
        (stance ? texts?.[stance] : texts?.greeting) ?? FALLBACK_TEXTS;
      const ordered = [tone, ...TONES.filter(t => t !== tone)];
      return ordered.map<ReplyCandidate>(t => ({
        id: `${id}-${stance ?? "greeting"}-${t}`,
        conversationId: id,
        tone: t,
        stance,
        text: byTone[t],
      }));
    },

    async listTruncated(conversationId) {
      await delay(latency);
      const links = await friendLinks();
      return seeds
        .filter(s =>
          // 끝난 세션(#143)의 장문은 빼고
          !ended.has(s.conversation.id) &&
          (conversationId
            ? s.conversation.id === conversationId
            : !analysisOff.has(s.conversation.id) &&
              !linkOf(s.conversation.id, links).accountAnalysisOff)
        )
        .flatMap(s => {
          const { conversation } = linkOf(s.conversation.id, links);
          return messagesOf(s.conversation.id)
            .filter(m => m.truncated)
            .map(message => ({ conversation, message }));
        })
        .sort((a, b) => b.message.receivedAt.localeCompare(a.message.receivedAt));
    },

    async summarizePasted(id, text, messageId) {
      await delay(1200);
      find(id);
      const trimmed = text.trim();
      if (!trimmed) {
        throw new ServiceError(
          CONVERSATION_ERROR_CODE.analysisFailed,
          "요약할 내용이 없습니다."
        );
      }
      // TODO(네이티브): 기기 안 모델로 가린 뒤 요약. mock은 앞부분만 잘라 보여 줌
      const head = trimmed.length > 60 ? `${trimmed.slice(0, 60)}…` : trimmed;
      const summary = `붙여 넣은 내용을 정리했어요: ${head}`;
      // 그 메시지에만 남김 (#142, 대화방 요약은 바꾸지 않음). 보완할 메시지가 없으면 오류
      const targets = messagesOf(id).filter(
        m => m.truncated && (!messageId || m.id === messageId)
      );
      if (targets.length === 0) {
        throw new ServiceError(
          CONVERSATION_ERROR_CODE.analysisFailed,
          "보완할 잘린 메시지를 찾지 못했어요"
        );
      }
      targets.forEach(m => {
        resolved.add(m.id);
        pastedSummaries.set(m.id, summary);
      });
      return summary;
    },

    async dismiss(id) {
      await delay(100);
      const seed = seeds.find(x => x.conversation.id === id);
      dismissed.set(id, seed?.conversation.lastMessageAt ?? "");
    },

    async undoDismiss(id) {
      await delay(100);
      dismissed.delete(id);
    },

    async markChecked(id) {
      await delay(300);
      ended.add(id);
      const current = analyses.get(id);
      if (current) analyses.set(id, { ...current, needsReply: false });
      deferred.delete(id);
    },

    async markReplied(id) {
      await delay(300);
      replied.add(id);
      ended.add(id);
      deferred.delete(id);
      const current = analyses.get(id);
      if (current) analyses.set(id, { ...current, needsReply: false });
    },

    async deferReply(id, remindAt) {
      await delay(400);
      const seed = find(id);
      const item: DeferredReply = {
        id: `d-${id}`,
        conversationId: id,
        remindAt,
        topic: analyses.get(id)?.summary ?? seed.messages[0].text,
        createdAt: new Date().toISOString(),
      };
      deferred.set(id, item);
      return item;
    },

    async cancelDeferred(id) {
      await delay(300);
      deferred.delete(id);
    },

    async recordSentReply(id, text) {
      sent.set(id, [...(sent.get(id) ?? []), text.trim()]);
    },

    async forgetSentReply(id) {
      sent.set(id, (sent.get(id) ?? []).slice(0, -1));
    },

    async clearSentReplies() {
      sent.clear();
    },

    async getSmallAction() {
      await delay(300);
      // 답장이 필요한 안부 중 하나를 골라 아주 작은 행동으로 제안
      const greeting = seeds.find(s => {
        const a = analyses.get(s.conversation.id);
        return a?.tags.includes("greeting") && a.needsReply;
      });
      if (!greeting) {
        return {
          conversationId: null,
          text: "오늘은 쉬어 가도 괜찮아요. 마음이 내킬 때 둘러봐요.",
        };
      }
      return {
        conversationId: greeting.conversation.id,
        text: `${greeting.conversation.title}에게 "고마워" 한마디만 건네 볼까요?`,
      };
    },

    async listEvents() {
      await delay(latency);
      return seeds
        .flatMap(s => s.events ?? [])
        .sort((a, b) => a.date.localeCompare(b.date));
    },
  };
};

interface MockMessengerOptions {
  // 알림이 아직 남아 있어 바로 답장할 수 있는 대화 (나머지는 복사하고 메신저 열기만)
  directReplyIds?: string[];
  // true면 보내기가 실패 (오류 안내 확인용)
  failSend?: boolean;
  // 클립보드 글자 ("": 비어 있음). 기본은 예시 긴 메시지
  clipboard?: string;
}

export const MOCK_CLIPBOARD_TEXT =
  "오랜만이야. 지난번에 이야기했던 일정이 확정이 되었거든! 그래서 혹시 이날 오전 10시부터 시험 감독을 도와줄 수 있을까? 편하게 답장해줘!";

export const createMockMessengerService = ({
  directReplyIds = DIRECT_REPLY_IDS,
  failSend = false,
  clipboard = MOCK_CLIPBOARD_TEXT,
}: MockMessengerOptions = {}): MessengerService => {
  const available = new Set(directReplyIds);
  let clipboardText = clipboard;
  return {
    async copyText(text) {
      await delay(100);
      clipboardText = text;
    },
    async readClipboard() {
      await delay(100);
      return clipboardText;
    },
    async openApp() {
      await delay(200);
    },
    async canReplyDirectly(id) {
      await delay(200);
      return available.has(id);
    },
    async sendReply(id) {
      await delay(800);
      if (failSend) {
        throw new ServiceError("NETWORK_ERROR", "보내지 못했습니다.");
      }
      if (!available.has(id)) {
        throw new ServiceError(
          CONVERSATION_ERROR_CODE.replyUnavailable,
          "알림이 사라져 바로 답장할 수 없습니다."
        );
      }
      // 한 번 보내면 그 알림은 사라짐
      available.delete(id);
    },
  };
};
