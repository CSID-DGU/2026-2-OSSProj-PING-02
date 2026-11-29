import { Relation } from './dto/ai-reply.dto';
import { matchesSpeech, sentenceEndings, speechMismatches } from './speech-check';

describe('speech-check (답장 말투 검사, #104)', () => {
  it.each([
    '네, 갈게요!',
    '감사합니다 ㅎㅎ',
    '이번엔 어려울 것 같아요ㅠㅠ',
    '일정 확인해 보고 말씀드릴게요. 괜찮으세요?',
    '좋아요~ 금요일에 뵐게요!!',
    '그럼요, 당연하죠 😊',
    '내일 오실 수 있을까요?',
    '수고하셨습니다^^',
    '넵! 알겠습니다.',
  ])('존댓말(SUPERIOR) 통과: %s', (text) => {
    expect(matchesSpeech(text, Relation.SUPERIOR)).toBe(true);
  });

  it.each([
    '응, 갈게!',
    '좋아요! 근데 나 금요일은 안 돼',
    '고마워 ㅎㅎ',
    '응, 갈게요',
    '알겠어요. 그럼 내일 봐',
    '이번 주는 어려울 것 같아',
  ])('존댓말(SUPERIOR) 실패: %s', (text) => {
    expect(matchesSpeech(text, Relation.SUPERIOR)).toBe(false);
  });

  it.each(['응, 갈게!', '고마워 ㅎㅎ', '좋아~ 금요일에 보자!!', '이번엔 어려울 것 같아ㅠ', '헐 대박 축하해 🎉', '네가 정해!'])(
    '반말(FRIEND) 통과: %s',
    (text) => {
      expect(matchesSpeech(text, Relation.FRIEND)).toBe(true);
    },
  );

  it.each(['네, 갈게요!', '고마워요 ㅎㅎ', '좋아! 금요일에 봬요', '감사합니다.', '괜찮으세요?'])(
    '반말(FRIEND) 실패: %s',
    (text) => {
      expect(matchesSpeech(text, Relation.FRIEND)).toBe(false);
    },
  );

  it.each(['확인했습니다.', '참석하겠습니다. 감사합니다.', '일정 확인 후 연락드리겠습니다', '확인해 볼게요.'])(
    '격식체(INSTITUTION) 통과 (존댓말 끝 허용): %s',
    (text) => {
      expect(matchesSpeech(text, Relation.INSTITUTION)).toBe(true);
    },
  );

  it.each(['확인했어.', '알겠습니다. 근데 언제 돼?'])('격식체(INSTITUTION) 실패: %s', (text) => {
    expect(matchesSpeech(text, Relation.INSTITUTION)).toBe(false);
  });

  it('문장 끝의 이모티콘·ㅎㅎ·ㅠ·!·~ 는 말투 판단에서 뺀다', () => {
    expect(sentenceEndings('좋아요ㅎㅎ')).toEqual(['honorific']);
    expect(sentenceEndings('좋아요~~!! 😊😊')).toEqual(['honorific']);
    expect(sentenceEndings('좋아 ㅋㅋㅋ ^^;;')).toEqual(['informal']);
    expect(sentenceEndings('ㅎㅎ 😊 !!')).toEqual([]);
  });

  it('대괄호 자리표시는 말투와 관계없이 그대로 둔다', () => {
    expect(matchesSpeech('[이름1]님, 감사합니다!', Relation.SUPERIOR)).toBe(true);
    expect(matchesSpeech('고마워요, [이름1]', Relation.SUPERIOR)).toBe(true);
    expect(matchesSpeech('[친구A] 고마워!', Relation.FRIEND)).toBe(true);
    expect(matchesSpeech('[이름1]', Relation.SUPERIOR)).toBe(true);
  });

  it('"네" 같은 짧은 대답만 있는 문장은 검사하지 않는다', () => {
    expect(sentenceEndings('네! 갈게요.')).toEqual(['honorific']);
    expect(matchesSpeech('넵!', Relation.SUPERIOR)).toBe(true);
  });

  it('틀린 답장만 순서대로 골라낸다', () => {
    const replies = [
      { tone: 'SHORT', text: '네, 갈게요!' },
      { tone: 'WARM', text: '응 갈게!' },
      { tone: 'POLITE', text: '좋아, 고마워' },
    ];
    expect(speechMismatches(replies, Relation.SUPERIOR).map((r) => r.tone)).toEqual(['WARM', 'POLITE']);
    expect(speechMismatches(replies, Relation.FRIEND).map((r) => r.tone)).toEqual(['SHORT']);
  });
});
