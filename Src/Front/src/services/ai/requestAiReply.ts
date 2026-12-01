import { maskPii, unmaskPii, type MaskResult } from "../../utils/masking";
import { NETWORK_ERROR, ServiceError } from "../common";
import type { FriendRelation } from "../conversation/types";
import type { NetworkService } from "../network/NetworkService";
import {
  AI_MAX_CONTEXT_CHARS,
  AI_MAX_INPUT_CHARS,
  type AiConversationType,
  type AiReplyService,
  type Relation,
} from "./AiReplyService";
import type { AiReplyStore, SavedAiReply } from "./AiReplyStore";
import { classifyRelation, looksLikeInstitution } from "./classifyMessage";
import { toMaskNames } from "./maskNames";

// 답장 후보 만들기 전체 흐름 (Doc/AI_답장_API_명세.md 6장)
//   1. 말투(relation)를 규칙으로 정함 (기기 안, 원문·관계 칩·관계 설명 기준, relationFor)
//   2. 원문을 maskPii로 가림 → mapping은 이 함수 안에서만 쓰고 버림
//   3. 가린 문장만 서버(POST /v1/ai/reply)로 보냄. 참고 메시지(context)도 같은 mapping으로 함께 가려 보냄 (#116)
//      결정(수락·보류·거절)이 필요한 메시지인지는 AI가 요약하면서 판단함 (앱이 정해 둔 경우만 보냄)
//   4. 요약·답장의 자리표시를 unmaskPii로 되돌림
//   5. 되돌린 결과를 기기에만 저장
// 오류는 ServiceError로 그대로 올려 보냄. 자동 재시도는 하지 않음 (사용자가 "다시"를 누를 때만)

export interface ConversationMessage {
  /** 알림의 보낸 사람 표시 이름 */
  sender: string;
  text: string;
  /** 메시지 시각(epoch ms, 기기 시간대 기준으로 표시). 있으면 줄 앞에 "(12/1 14:05)"처럼 붙여 AI가 시간 흐름을 알게 함 (#108) */
  time?: number;
  /** 내가 보낸 메시지면 true (결정 판단·상대 말투에서 빼고, 내 말투 판단에 씀) */
  fromMe?: boolean;
}

export interface AiReplyInput {
  conversationId: string;
  /** 대화의 최근 메시지 (오래된 것 → 최근). 길면 오래된 것부터 잘림 */
  messages: ConversationMessage[];
  /** 가릴 이름: 사용자 본인·친구 이름·별명·아이디·대화방 이름. 메시지의 보낸 사람 이름은 자동으로 더함 */
  names: string[];
  /** 대화의 관계 칩 (친구와 연결된 1:1은 친구 정보 값). 직장이면 존댓말 */
  relation?: FriendRelation;
  /** 대화의 관계 설명 (친구와 연결된 1:1은 친구 memo, 아니면 대화방 설명). "존댓말"/"반말"이 있으면 그 말투 (#104) */
  relationNote?: string;
  /** 말투 판단에 쓸 메시지 (없으면 messages). 붙여 넣은 글만 보낼 때 그 대화의 메시지로 판단하려고 씀 */
  relationMessages?: ConversationMessage[];
  /** 앱이 결정 여부를 이미 정한 경우만. 없으면 AI가 판단함 */
  needsDecision?: boolean;
  /** 이 요청에서 본 대화의 마지막 메시지 시각. 결과와 함께 저장해 다음 요약의 기준으로 씀 (#108) */
  lastMessageTime?: number;
  /**
   * 참고 메시지: messages 바로 앞의 대화 (오래된 것 → 최근, #116). AI가 흐름 이해에만 쓰고 요약하지 않음.
   * messages와 함께 가려 같은 사람이 같은 자리표시를 받음. 길면 오래된 것부터 빠지고, 다 빠지면 보내지 않음
   */
  context?: ConversationMessage[];
  /** 단톡방이면 "GROUP" (#116). 1:1은 보내지 않음 (서버 기본 DIRECT) */
  conversationType?: AiConversationType;
}

export interface AiReplyDeps {
  ai: AiReplyService;
  store: AiReplyStore;
  network?: NetworkService;
  now?: () => number;
  createId?: () => string;
}

const defaultId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * 메시지를 "보낸 사람: 내용" 줄로 만듦. 시각이 있으면 앞에 "(14:05)"를 붙이고,
 * 첫 줄과 날짜가 바뀐 줄은 "(12/1 14:05)"처럼 날짜도 붙임 (#108). 시각은 개인정보가 아니라 가리지 않음
 */
export function toLines(messages: ConversationMessage[]): string[] {
  let prevDay = "";
  return messages.map((m) => {
    if (m.time === undefined) return `${m.sender}: ${m.text}`;
    const d = new Date(m.time);
    const day = `${d.getMonth() + 1}/${d.getDate()}`;
    const clock = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    const stamp = day === prevDay ? clock : `${day} ${clock}`;
    prevDay = day;
    return `(${stamp}) ${m.sender}: ${m.text}`;
  });
}

/** 참고 메시지와 메시지를 한 번에 가린 뒤 나누는 경계 (알림 글에 없는 NUL, 탐지 규칙의 공백·글자에 걸리지 않음) */
const CONTEXT_SPLIT = "\n\u0000\n";

const hasText = (m: ConversationMessage) => m.text.trim().length > 0;

/** 가린 결과. context는 참고 메시지를 보낼 때만 있음. mapping은 text·context 둘 다의 자리표시 */
export interface MaskedConversation extends MaskResult {
  context?: string;
}

export interface MaskConversationOptions {
  /** 참고 메시지 (#116). messages와 함께 가려 같은 사람이 같은 자리표시를 받음 */
  context?: ConversationMessage[];
  contextLimit?: number;
}

/**
 * 메시지를 "보낸 사람: 내용" 줄로 이어 붙여 가린다. 가린 결과가 서버 상한을 넘으면
 * 오래된 메시지부터 빼고, 한 개만 남았는데도 길면 그 메시지의 앞부분을 잘라 다시 가린다.
 * (가린 뒤 문자열을 자르면 자리표시가 반쯤 잘려 되돌릴 수 없어서, 항상 원문을 줄이고 다시 가림)
 *
 * 참고 메시지가 있으면 "참고 + 경계 + 메시지"를 한 번에 가린 뒤 경계에서 나눔 (#116).
 * 따로 가리면 같은 사람이 참고에서는 [이름1], 메시지에서는 [이름2]가 될 수 있어서.
 * 참고가 상한을 넘으면 오래된 줄부터 빼고, 다 빠지거나 경계가 깨지면 참고 없이 보냄
 */
export function maskConversation(
  messages: ConversationMessage[],
  names: string[],
  limit = AI_MAX_INPUT_CHARS,
  { context = [], contextLimit = AI_MAX_CONTEXT_CHARS }: MaskConversationOptions = {}
): MaskedConversation {
  let kept = messages.filter(hasText);
  if (kept.length === 0) {
    throw new ServiceError("EMPTY_MESSAGE", "답장할 메시지가 없어요");
  }
  let refs = context.filter(hasText);
  for (;;) {
    // 앞 줄을 빼면 남은 첫 줄에 날짜가 붙도록 매번 다시 만듦
    const body = toLines(kept).join("\n");
    const masked =
      refs.length === 0
        ? maskPii(body, { names })
        : maskPii(toLines(refs).join("\n") + CONTEXT_SPLIT + body, { names });
    let text = masked.text;
    let ref: string | undefined;
    if (refs.length > 0) {
      const parts = masked.text.split(CONTEXT_SPLIT);
      if (parts.length !== 2) {
        refs = [];
        continue;
      }
      [ref, text] = parts;
      if (ref.length > contextLimit) {
        refs = refs.slice(1);
        continue;
      }
    }
    if (text.length <= limit) {
      return ref === undefined ? masked : { ...masked, text, context: ref };
    }
    // 메시지가 상한을 넘으면 메시지를 줄임 (참고는 그대로, 참고 길이는 메시지 상한과 따로 셈)
    if (kept.length > 1) {
      kept = kept.slice(1);
      continue;
    }
    const only = kept[0];
    const over = text.length - limit;
    // 넘친 만큼 + 여유(자리표시가 원문보다 길어질 수 있음)를 앞에서 자름
    const cut = Math.min(only.text.length - 1, over + 20);
    if (cut <= 0) {
      // 보낸 사람 이름만으로 상한을 넘는 경우 (사실상 없음). 무한 반복을 막음
      throw new ServiceError("MESSAGE_TOO_LONG", "메시지가 너무 길어요");
    }
    kept = [{ ...only, text: only.text.slice(cut) }];
  }
}

/**
 * 대화 메시지·관계 칩·관계 설명으로 AI에 보낼 말투를 정함 (classifyRelation 순서).
 * 저장된 결과가 지금 말투와 같은지 볼 때도 이 함수를 씀
 */
export function relationFor(
  messages: ConversationMessage[],
  relation?: FriendRelation,
  relationNote?: string
): Relation {
  const incoming = messages.filter((m) => !m.fromMe);
  const lastSender =
    incoming[incoming.length - 1]?.sender ??
    messages[messages.length - 1]?.sender ??
    "";
  return classifyRelation({
    relation,
    relationNote,
    senderName: lastSender,
    texts: incoming.map((m) => m.text),
    myTexts: messages.filter((m) => m.fromMe).map((m) => m.text),
  }).value;
}

export async function requestAiReply(
  input: AiReplyInput,
  { ai, store, network, now = Date.now, createId = defaultId }: AiReplyDeps
): Promise<SavedAiReply> {
  if (network && (await network.getConnectionType()) === "none") {
    throw new ServiceError(
      NETWORK_ERROR,
      "인터넷에 연결되면 답장 후보를 만들 수 있어요"
    );
  }

  const relation = relationFor(
    input.relationMessages ?? input.messages,
    input.relation,
    input.relationNote
  );
  // 보낸 사람 이름도 가린다 (성을 뺀 이름도). 단, 기관·번호 발신자 이름("국민건강보험")은 개인정보가 아니고 요약에 필요해서 둠
  const context = input.context ?? [];
  const senders = [...context, ...input.messages]
    .map((m) => m.sender)
    .filter((name) => !looksLikeInstitution(name))
    .flatMap(toMaskNames);
  const masked = maskConversation(
    input.messages,
    [...input.names, ...senders],
    AI_MAX_INPUT_CHARS,
    { context }
  );

  const response = await ai.reply({
    text: masked.text,
    relation,
    ...(input.needsDecision === undefined ? {} : { needsDecision: input.needsDecision }),
    ...(masked.context ? { context: masked.context } : {}),
    ...(input.conversationType ? { conversationType: input.conversationType } : {}),
  });

  const saved: SavedAiReply = {
    id: createId(),
    conversationId: input.conversationId,
    createdAt: now(),
    ...(input.lastMessageTime === undefined ? {} : { lastMessageTime: input.lastMessageTime }),
    relation,
    needsDecision: response.needsDecision,
    summary: unmaskPii(response.summary, masked.mapping),
    replies: response.replies.map((r) => ({
      ...r,
      text: unmaskPii(r.text, masked.mapping),
    })),
  };
  await store.save(saved);
  return saved;
}
