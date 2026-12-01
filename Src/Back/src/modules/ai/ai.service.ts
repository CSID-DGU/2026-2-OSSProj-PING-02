import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { AI_DEFAULTS } from '../../config/configuration';
import { AI_COMPLETION_CLIENT, AiCompletionClient } from './ai-completion.client';
import { AiReplyDto, ConversationType, Relation, Stance, STANCE_ORDER, Tone, TONE_ORDER } from './dto/ai-reply.dto';
import { UpstreamError } from './openrouter.client';
import { buildMessages, ChatMessage, SPEECH } from './prompt.builder';
import { speechMismatches } from './speech-check';
import { findUnmaskedKinds } from './unmasked-content.util';

/** 결정이 필요하면 입장 × 말투 9개({stance, tone, text}), 아니면 말투 3개({tone, text}) (#65). */
export interface AiReplyCandidate {
  stance?: Stance;
  tone: Tone;
  text: string;
}

export interface AiReplyResult {
  summary: string;
  needsDecision: boolean;
  replies: AiReplyCandidate[];
}

const MAX_SUMMARY = 200;
const MAX_REPLY = 300;
/** 말투를 다시 요청하려면 시간 제한(AI_TIMEOUT_MS) 안에서 이만큼은 남아 있어야 한다 (#104). */
export const MIN_RETRY_MS = 5_000;

/**
 * AI 답장 통로. 받은 문장을 검사하고 외부 AI(주: OpenRouter, 보조: Claude API)에 넘긴 뒤 결과를 그대로 돌려준다.
 * 본문·요약·답장은 어디에도 저장하거나 기록하지 않는다(메모리에서만 다룬다).
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger('AiService');

  constructor(
    @Inject(AI_COMPLETION_CLIENT) private readonly client: AiCompletionClient,
    private readonly config: ConfigService,
  ) {}

  async reply(dto: AiReplyDto): Promise<AiReplyResult> {
    const maxChars = this.config.get<number>('ai.maxInputChars') ?? AI_DEFAULTS.maxInputChars;
    if (dto.text.length > maxChars) {
      throw new AppException(
        ErrorCode.VALIDATION_FAILED,
        `메시지는 ${maxChars}자까지 보낼 수 있습니다.`,
        400,
        [{ field: 'text', reason: 'maxLength' }],
      );
    }

    // 참고 메시지(#111): 공백만 있으면 보내지 않은 것과 같다
    const context = dto.context?.trim() || undefined;
    const maxContextChars = this.config.get<number>('ai.maxContextChars') ?? AI_DEFAULTS.maxContextChars;
    if (context !== undefined && context.length > maxContextChars) {
      throw new AppException(
        ErrorCode.VALIDATION_FAILED,
        `참고 메시지는 ${maxContextChars}자까지 보낼 수 있습니다.`,
        400,
        [{ field: 'context', reason: 'maxLength' }],
      );
    }

    // 마스킹 누락이 있으면 외부로 보내지 않는다. 어떤 종류인지만 알려 주고 값은 응답에 담지 않는다.
    const unmasked = [
      ...findUnmaskedKinds(dto.text).map((kind) => ({ field: 'text', reason: kind })),
      ...(context !== undefined ? findUnmaskedKinds(context) : []).map((kind) => ({ field: 'context', reason: kind })),
    ];
    if (unmasked.length > 0) {
      throw new AppException(
        ErrorCode.UNMASKED_CONTENT,
        '개인정보(전화번호, 계좌번호 등)가 가려지지 않아 보낼 수 없습니다.',
        400,
        unmasked,
      );
    }

    // null 은 보내지 않은 것과 같게 본다 (AI 가 판단 / 1:1)
    const needsDecision = dto.needsDecision ?? undefined;
    const conversationType = dto.conversationType ?? ConversationType.DIRECT;

    // 말투를 다시 요청해도 앱 대기 시간을 넘지 않게, 두 호출을 합쳐 AI_TIMEOUT_MS 안에서 끝낸다
    const deadline = Date.now() + (this.config.get<number>('ai.timeoutMs') ?? AI_DEFAULTS.timeoutMs);
    const messages = buildMessages({ text: dto.text, relation: dto.relation, needsDecision, context, conversationType });
    // 대괄호 자리표시 되살리기는 text 와 context 에 있던 이름을 모두 기준으로 한다
    const placeholderSource = context !== undefined ? `${dto.text}\n${context}` : dto.text;

    let content: string;
    try {
      ({ content } = await this.client.complete(messages));
    } catch (error) {
      throw toAppException(error);
    }

    // 첫 응답이 형식 오류면 기존처럼 502 (다시 요청하지 않음)
    const first = restorePlaceholders(parseReply(content, needsDecision), placeholderSource);
    return this.fixSpeech(first, content, messages, dto.relation, placeholderSource, deadline);
  }

  /**
   * 말투 검사 + 한 번만 다시 요청 (#104).
   * 관계가 정한 존댓말·반말·격식체를 지키지 않은 답장이 있으면, 틀린 항목을 알려 주며 한 번만 다시 요청한다.
   * - 다시 받은 응답이 형식 오류이거나 호출이 실패(시간 초과 포함)하면 첫 응답을 쓴다.
   * - 다시 받은 응답도 틀리면 그대로 쓴다(실패로 막지 않음, 팀 결정). 첫 응답보다 더 많이 틀리면 첫 응답을 쓴다.
   * 로그에는 다시 요청한 사실과 틀린 개수만 남긴다(메시지·답장 내용은 남기지 않는다).
   */
  private async fixSpeech(
    first: AiReplyResult,
    firstContent: string,
    messages: ChatMessage[],
    relation: Relation,
    placeholderSource: string,
    deadline: number,
  ): Promise<AiReplyResult> {
    const wrong = speechMismatches(first.replies, relation);
    if (wrong.length === 0) return first;

    const remaining = deadline - Date.now();
    if (remaining < MIN_RETRY_MS) {
      this.logger.warn(`답장 말투 불일치 ${wrong.length}개, 남은 시간이 부족해 다시 요청하지 않음`);
      return first;
    }
    this.logger.warn(`답장 말투 불일치 ${wrong.length}개, 한 번 다시 요청`);

    const retryMessages: ChatMessage[] = [
      ...messages,
      { role: 'assistant', content: firstContent },
      { role: 'user', content: speechCorrection(wrong, relation, first.needsDecision) },
    ];

    let second: AiReplyResult;
    try {
      const { content } = await this.client.complete(retryMessages, { timeoutMs: remaining });
      // 첫 응답의 needsDecision 을 그대로 지키게 한다 (뒤집으면 형식 오류로 보고 첫 응답을 쓴다)
      second = restorePlaceholders(parseReply(content, first.needsDecision), placeholderSource);
    } catch (error) {
      const reason = error instanceof UpstreamError ? error.kind : 'invalid_format';
      this.logger.warn(`말투 다시 요청 실패(${reason}), 첫 응답 사용`);
      return first;
    }

    const stillWrong = speechMismatches(second.replies, relation).length;
    if (stillWrong > wrong.length) {
      this.logger.warn(`말투 다시 요청 뒤 불일치 ${stillWrong}개(첫 응답 ${wrong.length}개), 첫 응답 사용`);
      return first;
    }
    this.logger.log(`말투 다시 요청 뒤 불일치 ${stillWrong}개`);
    return second;
  }
}

/** 말투를 고쳐 달라는 정정 메시지. 틀린 답장의 입장·말투·내용을 알려 준다(모델에게만 보내고 기록하지 않는다). */
export function speechCorrection(wrong: AiReplyCandidate[], relation: Relation, needsDecision: boolean): string {
  const speech = SPEECH[relation];
  const lines = wrong.map((r) => `- stance=${r.stance ?? 'NONE'}, tone=${r.tone}: ${JSON.stringify(r.text)}`);
  return [
    `다음 답장이 말투 규칙(${speech.name}: ${speech.rule})을 지키지 않았다.`,
    ...lines,
    `틀린 답장을 말투 규칙에 맞게 고쳐서, 처음과 같은 JSON 형식으로 답장 전체(${needsDecision ? 9 : 3}개)를 다시 써라.`,
    `needsDecision(${needsDecision})과 요약, 입장, 내용은 바꾸지 않는다. tone(POLITE 포함)은 느낌일 뿐이고 존댓말·반말은 말투 규칙을 따른다. 예: ${speech.example}`,
  ].join('\n');
}

/** 외부 호출 실패를 앱용 에러로 바꾼다. 외부 오류 내용은 전달하지 않는다. */
function toAppException(error: unknown): AppException {
  const kind = error instanceof UpstreamError ? error.kind : 'unavailable';
  if (kind === 'not_configured') {
    return new AppException(ErrorCode.UPSTREAM_UNAVAILABLE, 'AI 기능이 아직 준비되지 않았습니다.', 503);
  }
  if (kind === 'timeout') {
    return new AppException(
      ErrorCode.UPSTREAM_TIMEOUT,
      'AI 응답이 늦어지고 있습니다. 잠시 후 다시 시도해 주세요.',
      504,
    );
  }
  return new AppException(
    ErrorCode.UPSTREAM_UNAVAILABLE,
    'AI 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    503,
  );
}

/**
 * 모델 출력(JSON 문자열)을 검사해 앱에 줄 모양으로 바꾼다 (#65).
 * - 결정이 필요하면 입장 × 말투 9개가 하나씩 있어야 하고, 아니면 말투 3개가 하나씩 있어야 한다.
 * - 순서가 섞여 있으면 정해진 순서(ACCEPT→HOLD→DECLINE × SHORT→WARM→POLITE)로 정렬한다.
 * - 앱이 needsDecision 을 보냈는데 모델이 다르게 판단했으면 받지 않는다.
 * 형식이 틀리면 자동으로 다시 생성하지 않고 에러로 응답한다 (다시 만들기는 사용자가 앱에서 누를 때만).
 */
export function parseReply(content: string, requestedNeedsDecision?: boolean): AiReplyResult {
  const invalid = () =>
    new AppException(ErrorCode.AI_RESPONSE_INVALID, 'AI 답장을 만들지 못했습니다. 다시 시도해 주세요.', 502);

  let parsed: unknown;
  try {
    // 일부 모델이 ```json 으로 감싸서 주는 경우를 허용한다
    const unwrapped = content
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    parsed = JSON.parse(unwrapped);
  } catch {
    throw invalid();
  }

  const value = parsed as { summary?: unknown; needsDecision?: unknown; replies?: unknown };
  const summary = typeof value?.summary === 'string' ? value.summary.trim() : '';
  if (!summary || summary.length > MAX_SUMMARY) throw invalid();

  if (typeof value.needsDecision !== 'boolean') throw invalid();
  const needsDecision = value.needsDecision;
  if (requestedNeedsDecision !== undefined && needsDecision !== requestedNeedsDecision) throw invalid();

  const items = Array.isArray(value.replies) ? value.replies : [];
  // 입장(결정이 필요할 때만)과 말투 조합마다 답장 하나
  const slots = needsDecision
    ? STANCE_ORDER.flatMap((stance) => TONE_ORDER.map((tone) => ({ stance, tone })))
    : TONE_ORDER.map((tone) => ({ stance: undefined, tone }));
  if (items.length !== slots.length) throw invalid();

  const byKey = new Map<string, string>();
  for (const item of items) {
    const r = item as { stance?: unknown; tone?: unknown; text?: unknown };
    const text = typeof r?.text === 'string' ? r.text.trim() : '';
    if (!text || text.length > MAX_REPLY) throw invalid();
    // 결정이 필요 없으면 입장 값은 보지 않는다 (모델은 "NONE" 을 쓴다)
    const key = `${needsDecision ? String(r.stance) : ''}:${String(r.tone)}`;
    if (byKey.has(key)) throw invalid(); // 같은 조합이 두 번
    byKey.set(key, text);
  }

  const replies = slots.map(({ stance, tone }) => {
    const text = byKey.get(`${stance ?? ''}:${tone}`);
    if (text === undefined) throw invalid(); // 빠진 조합 (또는 정해진 값이 아닌 입장·말투)
    return stance ? { stance, tone, text } : { tone, text };
  });

  return { summary, needsDecision, replies };
}

/**
 * 가린 이름 자리표시([이름1], [친구A] 등)의 대괄호를 되살린다 (#65).
 * 앱은 응답에서 대괄호 자리표시를 찾아 원래 이름으로 되돌리는데, 모델이 가끔 대괄호를 빼고 "이름1이"처럼 쓴다.
 * 요청 문장에 실제로 있던 자리표시만, 대괄호 없이 나온 곳에 다시 붙인다(다른 글자는 바꾸지 않는다).
 * - "이름1" 이 "이름10" 의 앞부분을 잘못 고치지 않도록 긴 것부터, 뒤에 숫자가 이어지면 건너뛴다.
 * - 한국어 조사("선배A가")는 바로 붙으므로 뒤 글자는 막지 않는다.
 */
export function restorePlaceholders(result: AiReplyResult, inputText: string): AiReplyResult {
  const labels = [...new Set([...inputText.matchAll(/\[([^[\]\n]{1,30})\]/g)].map((m) => m[1].trim()))]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (labels.length === 0) return result;

  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = labels.map((label) => ({
    label,
    // 앞에 "[" 가 없고, 뒤에 "]" 나 숫자가 이어지지 않는 곳만
    re: new RegExp(`(?<!\\[)${escape(label)}(?![\\]\\d])`, 'gu'),
  }));
  const fix = (text: string) => patterns.reduce((acc, { label, re }) => acc.replace(re, `[${label}]`), text);

  return {
    ...result,
    summary: fix(result.summary),
    replies: result.replies.map((r) => ({ ...r, text: fix(r.text) })),
  };
}
