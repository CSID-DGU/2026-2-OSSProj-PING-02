import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../common/errors/app.exception';
import { AiCompletionClient } from './ai-completion.client';
import { AiService } from './ai.service';
import { AiReplyDto, ConversationType, Relation, TONE_ORDER } from './dto/ai-reply.dto';
import { ChatMessage, GROUP_INSTRUCTION } from './prompt.builder';

// 로그 어디에도 나오면 안 되는 참고 메시지·본문 표시
const MARKER = 'CTXMARKERx8R1';

/** 결정이 필요 없는 메시지의 모델 출력 3개 (존댓말이라 말투 다시 요청 없음) */
const general = (summary = '상대가 안부를 물었어요.', texts = ['네, 고마워요', '정말 고마워요', '감사합니다']) =>
  JSON.stringify({
    summary,
    needsDecision: false,
    replies: TONE_ORDER.map((tone, i) => ({ stance: 'NONE', tone, text: texts[i] })),
  });

const dto = (over: Partial<Record<keyof AiReplyDto, unknown>> = {}): AiReplyDto =>
  ({ text: `[이름1]: 잘 지내요? ${MARKER}`, relation: Relation.SUPERIOR, ...over }) as AiReplyDto;

/** 상한은 설정에 두지 않아 기본값(AI_DEFAULTS: text 2000, context 500)을 쓴다 */
const config = (over: Record<string, unknown> = {}) =>
  ({ get: (key: string) => ({ 'ai.timeoutMs': 30_000, ...over })[key] }) as unknown as ConfigService;

function fakeClient(...steps: string[]) {
  const calls: ChatMessage[][] = [];
  const client: AiCompletionClient = {
    isConfigured: () => true,
    complete: async (messages) => {
      calls.push(messages);
      const step = steps[calls.length - 1];
      if (step === undefined) throw new Error('예상보다 많이 불림');
      return { content: step };
    },
  };
  return { client, calls };
}

async function errorOf(promise: Promise<unknown>): Promise<AppException> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return error as AppException;
}

describe('AiService 참고 메시지(context)·단톡방 (#111)', () => {
  let logs: jest.SpyInstance[];
  beforeEach(() => {
    logs = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });
  afterEach(() => {
    // 로그에는 참고 메시지·본문 내용이 없다
    for (const spy of logs) expect(JSON.stringify(spy.mock.calls)).not.toContain(MARKER);
    jest.restoreAllMocks();
  });

  describe('길이 상한 (기본 설정)', () => {
    it('text 2000자는 통과한다', async () => {
      const { client, calls } = fakeClient(general());
      await new AiService(client, config()).reply(dto({ text: '가'.repeat(2000) }));
      expect(calls).toHaveLength(1);
    });

    it('text 2001자는 400 VALIDATION_FAILED field text 이고 외부로 보내지 않는다', async () => {
      const { client, calls } = fakeClient(general());
      const error = await errorOf(new AiService(client, config()).reply(dto({ text: '가'.repeat(2001) })));
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.details).toEqual([{ field: 'text', reason: 'maxLength' }]);
      expect(calls).toHaveLength(0);
    });

    it('context 500자는 통과한다', async () => {
      const { client, calls } = fakeClient(general());
      await new AiService(client, config()).reply(dto({ context: '나'.repeat(500) }));
      expect(calls).toHaveLength(1);
    });

    it('context 501자는 400 VALIDATION_FAILED field context 이고 외부로 보내지 않는다', async () => {
      const { client, calls } = fakeClient(general());
      const error = await errorOf(new AiService(client, config()).reply(dto({ context: '나'.repeat(501) })));
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toBe('참고 메시지는 500자까지 보낼 수 있습니다.');
      expect(error.details).toEqual([{ field: 'context', reason: 'maxLength' }]);
      expect(calls).toHaveLength(0);
    });

    it('AI_MAX_CONTEXT_CHARS 설정을 따른다', async () => {
      const { client } = fakeClient(general());
      const error = await errorOf(
        new AiService(client, config({ 'ai.maxContextChars': 10 })).reply(dto({ context: '나'.repeat(11) })),
      );
      expect(error.message).toBe('참고 메시지는 10자까지 보낼 수 있습니다.');
    });
  });

  describe('마스킹 누락 검사', () => {
    it('context 에 전화번호가 있으면 UNMASKED_CONTENT field context 이고 외부로 보내지 않는다', async () => {
      const { client, calls } = fakeClient(general());
      const error = await errorOf(
        new AiService(client, config()).reply(dto({ context: `내 번호 010-9876-5432 ${MARKER}` })),
      );
      expect(error.code).toBe('UNMASKED_CONTENT');
      expect(error.details).toEqual([{ field: 'context', reason: 'phone' }]);
      expect(JSON.stringify(error.getResponse())).not.toContain('9876');
      expect(calls).toHaveLength(0);
    });

    it('text 와 context 둘 다 걸리면 둘 다 details 에 담는다', async () => {
      const { client, calls } = fakeClient(general());
      const error = await errorOf(
        new AiService(client, config()).reply(
          dto({ text: '메일 a.b@example.com 로 줘', context: '번호는 010-1234-5678' }),
        ),
      );
      expect(error.details).toEqual([
        { field: 'text', reason: 'email' },
        { field: 'context', reason: 'phone' },
      ]);
      expect(calls).toHaveLength(0);
    });
  });

  it('context 에만 있는 대괄호 이름이 답장에서 괄호가 빠져 나오면 되돌린다', async () => {
    const { client } = fakeClient(general('이름2가 안부를 물었어요.', ['네, 이름2님 고마워요', '정말 고마워요', '감사합니다']));
    const result = await new AiService(client, config()).reply(
      dto({ text: '잘 지내요?', context: '[이름2]: 오랜만이에요' }),
    );
    expect(result.summary).toBe('[이름2]가 안부를 물었어요.');
    expect(result.replies[0].text).toBe('네, [이름2]님 고마워요');
  });

  it.each([['공백만', '   \n  '], ['빈 문자열', ''], ['null', null]])(
    '%s 인 context 는 보내지 않은 것과 같다 (프롬프트에 <context> 없음)',
    async (_label, context) => {
      const { client, calls } = fakeClient(general());
      await new AiService(client, config()).reply(dto({ context }));
      expect(calls[0][1].content).not.toContain('<context>');
    },
  );

  it('context 는 프롬프트의 <context> 안에 들어간다', async () => {
    const { client, calls } = fakeClient(general());
    await new AiService(client, config()).reply(dto({ context: `[이름1]: 요즘 어때요 ${MARKER}` }));
    expect(calls[0][1].content).toContain(`<context>\n[이름1]: 요즘 어때요 ${MARKER}\n</context>\n<message>`);
  });

  it.each([
    ['GROUP', ConversationType.GROUP, true],
    ['DIRECT', ConversationType.DIRECT, false],
    ['없음', undefined, false],
    ['null', null, false],
  ])('conversationType %s → 단톡 지시 포함 %s', async (_label, conversationType, included) => {
    const { client, calls } = fakeClient(general());
    await new AiService(client, config()).reply(dto({ conversationType }));
    expect(calls[0][1].content.includes(GROUP_INSTRUCTION)).toBe(included);
  });

  it('말투를 다시 요청할 때도 context·단톡 지시가 들어간 같은 messages 를 쓴다', async () => {
    const wrong = general('상대가 안부를 물었어요.', ['응 고마워', '정말 고마워요', '감사합니다']);
    const { client, calls } = fakeClient(wrong, general());
    await new AiService(client, config()).reply(
      dto({ context: `[이름2]: 다들 잘 지내? ${MARKER}`, conversationType: ConversationType.GROUP }),
    );
    expect(calls).toHaveLength(2);
    expect(calls[1].slice(0, 2)).toEqual(calls[0]);
    expect(calls[1][1].content).toContain('<context>');
    expect(calls[1][1].content).toContain(GROUP_INSTRUCTION);
    expect(calls[1].map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
  });
});
