import { Relation } from './dto/ai-reply.dto';

/**
 * 답장 말투 검사 (#104). 문장 끝만 보는 간단한 규칙이다(형태소 분석 없음).
 * - 존댓말(SUPERIOR)·격식체(INSTITUTION): 모든 문장이 존댓말 끝(~요, ~니다, ~니까, ~죠, ~시오)이어야 한다.
 *   격식체도 ~요를 허용한다. ~습니다만 받으면 "확인해 볼게요" 같은 정중한 답까지 다시 요청하게 되어서다.
 * - 반말(FRIEND): 존댓말 끝인 문장이 하나도 없어야 한다.
 * 문장 끝의 이모티콘·ㅎㅎ·ㅠ·!·~ 등은 문장 구분으로만 쓰고 말투 판단에서는 뺀다.
 * 대괄호 자리표시([이름1])는 말투와 관계없으므로 지우고 본다(원문은 바꾸지 않는다).
 */

/** 존댓말로 끝나는 말. "~세요·~까요·~지요" 는 "요" 로, "~습니다·~입니다" 는 "니다" 로 함께 잡힌다. */
const HONORIFIC_END = /(요|니다|니까|죠|시오)$/;

/** 말투가 드러나지 않는 짧은 대답·감탄. 혼자 있으면 검사하지 않는다. */
const NEUTRAL_WORDS = new Set(['네', '넵', '넹', '예', '아', '아하', '오', '와', '우와', '헉', '앗', '음']);

/** 반말 대답. 문장 앞에 있으면 그 문장은 반말이다 (예: "응, 갈게요"). */
const INFORMAL_LEAD = /^(응|웅|엉|어어)(?=$|[\s,])/;

/** 한글 음절·영문·숫자·공백·쉼표·따옴표가 아닌 글자(문장부호, 이모티콘, ㅎㅎ·ㅠㅠ 같은 낱자모 등)는 문장 구분으로 본다. */
const SENTENCE_BREAK = /[^가-힣A-Za-z0-9\s,'"]+/u;
const PLACEHOLDER = /\[[^[\]\n]{1,30}\]/g;

type Ending = 'honorific' | 'informal';

/** 문장마다 존댓말인지 반말인지. 말투가 드러나지 않는 문장(한글 없음, "네" 같은 대답)은 빠진다. */
export function sentenceEndings(text: string): Ending[] {
  return text
    .replace(PLACEHOLDER, ' ')
    .split(SENTENCE_BREAK)
    .map((s) => s.replace(/[\s,'"]+$/, '').trim())
    .filter((s) => /[가-힣]/.test(s))
    .flatMap((s): Ending[] => {
      if (INFORMAL_LEAD.test(s)) return ['informal'];
      const words = s.split(/[\s,]+/).filter(Boolean);
      const last = words[words.length - 1].replace(/[^가-힣]+$/, '');
      if (!last || (words.length === 1 && NEUTRAL_WORDS.has(last))) return [];
      return [HONORIFIC_END.test(last) ? 'honorific' : 'informal'];
    });
}

/** 답장 한 개가 관계가 정한 말투(존댓말·반말·격식체)를 지켰는지. */
export function matchesSpeech(text: string, relation: Relation): boolean {
  const endings = sentenceEndings(text);
  return relation === Relation.FRIEND
    ? endings.every((e) => e === 'informal')
    : endings.every((e) => e === 'honorific');
}

/** 말투를 지키지 않은 답장만 골라낸다 (원래 순서 그대로). */
export function speechMismatches<T extends { text: string }>(replies: readonly T[], relation: Relation): T[] {
  return replies.filter((r) => !matchesSpeech(r.text, relation));
}
