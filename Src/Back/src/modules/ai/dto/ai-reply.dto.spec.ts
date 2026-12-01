import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AiReplyDto } from './ai-reply.dto';

/** 앱 ValidationPipe(whitelist·forbidNonWhitelisted·transform)와 같은 조건으로 검사한다 (#111) */
function check(body: Record<string, unknown>) {
  const dto = plainToInstance(AiReplyDto, { text: '안녕', relation: 'FRIEND', ...body });
  const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, fields: errors.map((e) => e.property) };
}

describe('AiReplyDto context·conversationType (#111)', () => {
  it.each([
    ['둘 다 없음', {}],
    ['context + GROUP', { context: '앞 대화', conversationType: 'GROUP' }],
    ['DIRECT', { conversationType: 'DIRECT' }],
    ['null', { context: null, conversationType: null }],
    ['공백만 있는 context', { context: '   ' }],
    ['2,000자 context', { context: '가'.repeat(2000) }],
  ])('%s 은 통과한다', (_label, body) => {
    expect(check(body).fields).toEqual([]);
  });

  it('context 앞뒤 공백을 지운다', () => {
    expect(check({ context: '  앞 대화 \n' }).dto.context).toBe('앞 대화');
  });

  it.each([
    ['context 가 숫자', { context: 123 }, 'context'],
    ['context 2,001자', { context: '가'.repeat(2001) }, 'context'],
    ['conversationType 값 오류', { conversationType: 'TEAM' }, 'conversationType'],
  ])('%s 이면 실패한다', (_label, body, field) => {
    expect(check(body).fields).toEqual([field]);
  });
});
