import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../common/errors/app.exception';
import { AiCompletionClient } from './ai-completion.client';
import { AiService, MIN_RETRY_MS } from './ai.service';
import { AiReplyDto, Relation, STANCE_ORDER, TONE_ORDER } from './dto/ai-reply.dto';
import { UpstreamError } from './openrouter.client';
import { ChatMessage } from './prompt.builder';

// 로그 어디에도 나오면 안 되는 본문·답장 표시
const MARKER = 'MARKERxS7Q2';

/** 결정이 필요한 메시지의 모델 출력 9개. wrong 에 든 자리(0~8)만 반말, 나머지는 존댓말 */
const output = (wrong: number[] = [], patch: Record<string, unknown> = {}) =>
  JSON.stringify({
    summary: `요약 ${MARKER}`,
    needsDecision: true,
    replies: STANCE_ORDER.flatMap((stance) => TONE_ORDER.map((tone) => ({ stance, tone }))).map((r, i) => ({
      ...r,
      text: wrong.includes(i) ? `${MARKER} 응 알겠어` : `${MARKER} 네, 알겠어요`,
    })),
    ...patch,
  });

const dto = (over: Partial<AiReplyDto> = {}): AiReplyDto =>
  ({ text: `[이름1]: 금요일에 올 수 있니? ${MARKER}`, relation: Relation.SUPERIOR, ...over }) as AiReplyDto;

const config = (over: Record<string, unknown> = {}) =>
  ({ get: (key: string) => ({ 'ai.maxInputChars': 1000, 'ai.timeoutMs': 30_000, ...over })[key] }) as unknown as ConfigService;

/** 차례대로 응답(문자열) 또는 오류를 돌려주는 가짜 AI 통로 */
function fakeClient(...steps: Array<string | Error>) {
  const calls: Array<{ messages: ChatMessage[]; options?: { timeoutMs?: number } }> = [];
  const client: AiCompletionClient = {
    isConfigured: () => true,
    complete: async (messages, options) => {
      calls.push({ messages, options });
      const step = steps[calls.length - 1];
      if (step === undefined) throw new Error('예상보다 많이 불림');
      if (step instanceof Error) throw step;
      return { content: step };
    },
  };
  return { client, calls };
}

describe('AiService 말투 검사·한 번 다시 요청 (#104)', () => {
  let logs: jest.SpyInstance[];
  beforeEach(() => {
    logs = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });
  afterEach(() => {
    // 로그에는 개수만 남고 메시지·답장 내용은 없다
    for (const spy of logs) expect(JSON.stringify(spy.mock.calls)).not.toContain(MARKER);
    jest.restoreAllMocks();
  });
  const logText = () => JSON.stringify(logs.map((s) => s.mock.calls));

  it('말투가 맞으면 다시 요청하지 않는다', async () => {
    const { client, calls } = fakeClient(output());
    const result = await new AiService(client, config()).reply(dto());
    expect(calls).toHaveLength(1);
    expect(result.replies.every((r) => r.text.includes('네, 알겠어요'))).toBe(true);
    expect(logText()).not.toContain('다시 요청');
  });

  it('틀린 답장이 있으면 틀린 항목을 알려 주며 한 번만 다시 요청하고, 맞게 고친 응답을 준다', async () => {
    const first = output([1, 5]);
    const { client, calls } = fakeClient(first, output());
    const result = await new AiService(client, config()).reply(dto());

    expect(calls).toHaveLength(2);
    const retry = calls[1].messages;
    // 처음 보낸 대화 + 첫 응답(assistant) + 정정 요청(user)
    expect(retry.slice(0, 2)).toEqual(calls[0].messages);
    expect(retry.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(retry[2].content).toBe(first);
    const correction = retry[3].content;
    expect(correction).toContain('stance=ACCEPT, tone=WARM');
    expect(correction).toContain('stance=HOLD, tone=POLITE');
    expect(correction).not.toContain('tone=SHORT');
    expect(correction).toContain('존댓말');
    expect(correction).toContain('9개');
    // 남은 시간만 기다린다 (두 호출을 합쳐 AI_TIMEOUT_MS 안)
    expect(calls[1].options?.timeoutMs).toBeGreaterThan(MIN_RETRY_MS);
    expect(calls[1].options?.timeoutMs).toBeLessThanOrEqual(30_000);

    expect(result.replies.every((r) => r.text.includes('네, 알겠어요'))).toBe(true);
    expect(logText()).toContain('불일치 2개');
  });

  it('다시 요청한 뒤에도 틀리면 그대로 응답한다 (실패로 막지 않음)', async () => {
    const { client, calls } = fakeClient(output([0, 1, 2]), output([0]));
    const result = await new AiService(client, config()).reply(dto());
    expect(calls).toHaveLength(2);
    expect(result.replies[0].text.includes('응 알겠어')).toBe(true);
    expect(result.replies.slice(1).every((r) => r.text.includes('네, 알겠어요'))).toBe(true);
  });

  it('다시 받은 응답이 더 많이 틀리면 첫 응답을 쓴다', async () => {
    const { client } = fakeClient(output([0]), output([0, 1, 2]));
    const result = await new AiService(client, config()).reply(dto());
    expect(result.replies.map((r) => r.text.includes('응')).filter(Boolean)).toHaveLength(1);
  });

  it.each([
    ['JSON 이 아님', '말투를 고쳤어요'],
    ['답장 개수가 다름', output([], { replies: [] })],
    ['needsDecision 을 뒤집음', output([], { needsDecision: false })],
  ])('다시 받은 응답이 형식 오류(%s)면 첫 응답을 그대로 쓴다', async (_label, second) => {
    const { client, calls } = fakeClient(output([4]), second);
    const result = await new AiService(client, config()).reply(dto());
    expect(calls).toHaveLength(2);
    expect(result.needsDecision).toBe(true);
    expect(result.replies).toHaveLength(9);
    expect(result.replies[4].text.includes('응 알겠어')).toBe(true);
    expect(logText()).toContain('첫 응답 사용');
  });

  it.each([
    ['시간 초과', new UpstreamError('timeout')],
    ['연결 실패', new UpstreamError('unavailable')],
  ])('다시 요청이 실패(%s)해도 첫 응답을 쓴다', async (_label, error) => {
    const { client } = fakeClient(output([4]), error);
    const result = await new AiService(client, config()).reply(dto());
    expect(result.replies[4].text.includes('응 알겠어')).toBe(true);
  });

  it('시간 제한이 거의 남지 않았으면 다시 요청하지 않는다', async () => {
    const { client, calls } = fakeClient(output([4]));
    const result = await new AiService(client, config({ 'ai.timeoutMs': MIN_RETRY_MS - 1 })).reply(dto());
    expect(calls).toHaveLength(1);
    expect(result.replies).toHaveLength(9);
  });

  it('첫 응답이 형식 오류면 기존처럼 502 이고 다시 요청하지 않는다', async () => {
    const { client, calls } = fakeClient('형식 오류', output());
    await expect(new AiService(client, config()).reply(dto())).rejects.toMatchObject({ code: 'AI_RESPONSE_INVALID' });
    expect(calls).toHaveLength(1);
  });

  it('첫 호출이 시간 초과면 기존처럼 504', async () => {
    const { client } = fakeClient(new UpstreamError('timeout'));
    const error = await new AiService(client, config()).reply(dto()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).code).toBe('UPSTREAM_TIMEOUT');
  });

  it('반말 관계(FRIEND)는 존댓말이 섞인 답장을 다시 요청한다', async () => {
    const { client, calls } = fakeClient(output([0, 1, 2, 3, 4, 5, 6, 7]), output([0, 1, 2, 3, 4, 5, 6, 7, 8]));
    await new AiService(client, config()).reply(dto({ relation: Relation.FRIEND }));
    expect(calls).toHaveLength(2);
    expect(calls[1].messages[3].content).toContain('반말');
    expect(calls[1].messages[3].content).toContain('stance=DECLINE, tone=POLITE');
  });

  it('결정이 필요 없는 3개 답장도 같은 흐름이다', async () => {
    const general = (texts: string[]) =>
      JSON.stringify({
        summary: '요약',
        needsDecision: false,
        replies: TONE_ORDER.map((tone, i) => ({ stance: 'NONE', tone, text: texts[i] })),
      });
    const { client, calls } = fakeClient(general(['고마워요', '고마워!', '감사합니다']), general(['고마워요', '정말 고마워요', '감사합니다']));
    const result = await new AiService(client, config()).reply(dto());
    expect(calls).toHaveLength(2);
    expect(calls[1].messages[3].content).toContain('tone=WARM');
    expect(calls[1].messages[3].content).toContain('3개');
    expect(result.replies.map((r) => r.text)).toEqual(['고마워요', '정말 고마워요', '감사합니다']);
  });
});
