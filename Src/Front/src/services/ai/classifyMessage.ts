import type { FriendRelation } from "../conversation/types";
import type { Relation } from "./AiReplyService";

// AI 답장 요청의 relation(말투)과 needsDecision(수락/거절 칸)을 기기에서 규칙으로 정함
// 규칙은 원문(마스킹 전)을 기기 안에서만 보고, 결과(관계·불리언)만 서버로 보냄
// 말투 결정 순서 (#102 #104, classifyRelation): 기관 → 관계 설명의 "존댓말"/"반말" → 관계 칩 직장 → 내가 그 대화에서 쓴 말투 → 상대 호칭·존댓말 → 반말

export interface RelationInput {
  /** 대화의 관계 칩 (친구와 연결된 1:1은 친구 정보, 아니면 대화방 단위로 저장한 관계) */
  relation?: FriendRelation;
  /** 대화의 관계 설명 (친구와 연결된 1:1은 친구 memo, 아니면 대화방 단위로 저장한 설명). "존댓말"/"반말"이 있으면 그 말투 (#104) */
  relationNote?: string;
  /** 알림의 보낸 사람 표시 이름 (예: "김민수", "박팀장님", "1588-0000", "국민건강보험") */
  senderName: string;
  /** 상대가 쓴 최근 메시지들 (오래된 것 → 최근) */
  texts: string[];
  /** 내가 그 대화에서 보낸 메시지들 (fromMe). 단톡이면 그 단톡에서 내가 쓴 것 */
  myTexts?: string[];
}

export interface Classified<T> {
  value: T;
  /** 어떤 규칙으로 정했는지 (디버그·테스트용, 서버로 보내지 않음) */
  reason: string;
}

// 기관·회사·서비스 이름에 흔한 낱말
const INSTITUTION_NAME_RE =
  /은행|뱅크|카드|보험|증권|공단|공사|구청|시청|군청|도청|주민센터|행정복지센터|우체국|택배|배송|병원|의원|치과|약국|학교|대학교|학원|어린이집|유치원|관리사무소|고객센터|센터$|정부|국세청|세무서|경찰|법원|검찰|협회|재단|㈜|\(주\)|주식회사|쇼핑|마트|몰$|스토어|통신|텔레콤|SKT|KT|LG ?U\+/i;
// 보이지 않는 방향 표시·폭 없는 문자 (문자 앱이 제목·이름에 붙임, 네이티브 NotificationParser.clean과 같은 범위)
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// 번호만 있는 발신자 (대표번호 1588-0000, 문자 발신번호 등)
const NUMBER_ONLY_RE = /^[\d\s\-+().#*]+$/;
// 기관·광고 문자에 흔한 표현
const INSTITUTION_TEXT_RE =
  /\[Web발신\]|\(광고\)|\[광고\]|고객님|회원님|본인인증|인증번호|수신거부|무료거부|납부|고지서|청구|예약이 (?:확정|완료)|배송(?:이|을|중|완료)|주문(?:이|하신)/;
// 광고 문자 표시 (정보통신망법상 광고 문자는 "(광고)"와 수신거부 안내를 넣어야 함)
const AD_TEXT_RE = /\(광고\)|\[광고\]|수신거부|무료거부/;

/** 광고 문자인지 (홈 꼭 챙길 연락에서 뺌. 기관 연락은 광고가 아니면 남김) */
export const isAdMessage = (text: string) => AD_TEXT_RE.test(text);

// 기관 문자 머리 줄 (#163): MMS 제목 "<제목: …>"과 "[Web발신]"
const MESSAGE_HEADER_RE = /^\s*(?:<제목:[^>\n]*>\s*|\[Web발신\]\s*)+/;

/**
 * 기관 문자 미리보기용: 앞의 "<제목: …>"·"[Web발신]" 머리 줄을 빼고 본문부터 (#163)
 * 머리 줄만 있으면 원래 글 그대로
 */
export const stripMessageHeader = (text: string) => {
  const clean = text.replace(INVISIBLE_CHARS, "");
  const body = clean.replace(MESSAGE_HEADER_RE, "").trim();
  return body || text.trim();
};

/**
 * 본문이 "(광고)"로 시작하는지 (#163, 정보통신망법상 광고 문자는 맨 앞에 "(광고)")
 * 네이티브 #106은 "(광고)"·"[Web발신] (광고)"로 시작할 때만 저장하지 않아서 "<제목: …>"이 앞에 붙은 광고 문자·#106 전에 저장된 글은 남음
 */
export const startsWithAd = (text: string) => /^\(광고\)/.test(stripMessageHeader(text));

// 존댓말로 답해야 할 사람의 호칭·직함
const SUPERIOR_TITLE_RE =
  /교수|선생|쌤|팀장|부장|과장|차장|실장|대표|사장|원장|이사|상무|전무|본부장|센터장|소장|선배|사모님|목사|신부|스님|할머니|할아버지|어머님|아버님|장모님|장인어른|시어머니|시아버지|님$/;
// 존댓말 문장 끝 (해요체·하십시오체)
const POLITE_END_RE =
  /(?:요|니다|니까|세요|셔요|십시오|시죠|죠)[\s.!?~^ㅎㅠ]*$/;

/** 보낸 사람 이름이 기관·회사·번호처럼 보이는지 */
export const looksLikeInstitution = (senderName: string) => {
  // #163: #42 전에 저장된 문자 이름은 앞뒤에 방향 표시 문자가 붙어 있어("\u206802-1234-5678\u2069") 번호로 안 보였음
  const name = senderName.replace(INVISIBLE_CHARS, "").trim();
  return NUMBER_ONLY_RE.test(name) || INSTITUTION_NAME_RE.test(name);
};

const splitSentences = (texts: string[]) =>
  texts
    .flatMap((t) => t.split(/[\n.!?]+(?=\s|$)|\n/))
    .map((s) => s.trim())
    .filter(Boolean);

// 판단에 쓸 문장: 한글 음절이 있는 것만 ("ㅋㅋ", 이모티콘, 링크만 있는 문장은 말투를 알 수 없음)
const HANGUL_SYLLABLE_RE = /[가-힣]/;

/**
 * 존댓말 끝 문장이 절반을 넘는지. 판단할 문장이 없으면 undefined
 * @param hangulOnly 한글 음절이 없는 문장은 세지 않음 (내 말투 판단용. 상대 말투는 예전 규칙 그대로 모두 셈)
 */
const mostlyPolite = (texts: string[], hangulOnly: boolean): boolean | undefined => {
  const sentences = splitSentences(texts).filter((s) => !hangulOnly || HANGUL_SYLLABLE_RE.test(s));
  if (sentences.length === 0) return undefined;
  const polite = sentences.filter((s) => POLITE_END_RE.test(s)).length;
  return polite * 2 > sentences.length;
};

/**
 * 관계 설명에 적힌 말투 (#104). "존댓말"이면 SUPERIOR, "반말"이면 FRIEND.
 * 둘 다 있으면 나중에 나온 것 (예: "예전엔 존댓말, 지금은 반말" → 반말). 없으면 undefined
 */
export const relationFromNote = (note?: string): Relation | undefined => {
  if (!note) return undefined;
  const polite = note.lastIndexOf("존댓말");
  const casual = note.lastIndexOf("반말");
  if (polite < 0 && casual < 0) return undefined;
  return polite > casual ? "SUPERIOR" : "FRIEND";
};

export function classifyRelation({
  relation,
  relationNote,
  senderName,
  texts,
  myTexts = [],
}: RelationInput): Classified<Relation> {
  // 1. 기관·번호 발신자·기관 문자는 관계 칩·내 말투와 상관없이 격식체
  const name = senderName.trim();
  if (NUMBER_ONLY_RE.test(name)) {
    return { value: "INSTITUTION", reason: "번호만 있는 발신자" };
  }
  if (INSTITUTION_NAME_RE.test(name)) {
    return { value: "INSTITUTION", reason: "기관·회사 이름" };
  }
  if (texts.some((t) => INSTITUTION_TEXT_RE.test(t))) {
    return { value: "INSTITUTION", reason: "기관·광고 문자 표현" };
  }
  // 2. 관계 설명에 사용자가 적은 말투 (#104)
  const noted = relationFromNote(relationNote);
  if (noted) {
    return { value: noted, reason: noted === "SUPERIOR" ? "관계 설명 존댓말" : "관계 설명 반말" };
  }
  // 3. 관계 칩이 직장이면 존댓말
  if (relation === "work") {
    return { value: "SUPERIOR", reason: "관계 칩 직장" };
  }
  // 4. 내가 그 대화에서 쓰던 말투를 따름
  const mine = mostlyPolite(myTexts, true);
  if (mine !== undefined) {
    return mine
      ? { value: "SUPERIOR", reason: "내가 존댓말을 씀" }
      : { value: "FRIEND", reason: "내가 반말을 씀" };
  }
  // 5. 상대 호칭·직함, 또는 상대가 존댓말을 주로 쓰면 아직 반말할 사이가 아닐 가능성이 높아 존댓말
  if (SUPERIOR_TITLE_RE.test(name)) {
    return { value: "SUPERIOR", reason: "호칭·직함" };
  }
  if (mostlyPolite(texts, false)) {
    return { value: "SUPERIOR", reason: "상대가 존댓말을 씀" };
  }
  // 6. 기본 반말
  return { value: "FRIEND", reason: "기본값(반말)" };
}

// 수락/거절을 정해야 하는 메시지의 단서. 위에서부터 먼저 맞는 것을 이유로 씀
// "~줘서"(고마워 해줘서)는 부탁이 아니라 고마움이라 뺀다
const ASK = "(?:줘(?!서)|줄래|줄 ?수|주세요|주실|주시겠)";
const DECISION_RULES: Array<[RegExp, string]> = [
  [
    /초대|청첩장|결혼식|돌잔치|집들이|생일 ?파티|송년회|신년회|회식|모임|번개|동창회|참석|참여 ?(?:여부|가능)/,
    "초대·모임",
  ],
  [
    new RegExp(
      `부탁|(?:해|도와|빌려|보내|와|맡아|챙겨|사다|데려다) ?${ASK}|대신 ?해`
    ),
    "부탁",
  ],
  [
    /가능(?:해|할까|하세요|하신가요|할까요|한가요|하니|하냐|하실까요)|시간 ?(?:돼|되|괜찮|있)|괜찮(?:아|으세요|으신가요|을까|겠어|겠어요)\s*[?？]|어때(?:요)?\s*[?？]|어떠(?:세요|신가요|니)/,
    "가능 여부·제안",
  ],
  // "먹을래?", "갈래요?" (그래?·뭐래? 같은 되묻기는 뺌)
  [/[가-힣](?<![그이저뭐])래(?:요)?\s*[?？]/, "~래? 제안"],
  // "할까?", "만날까요?"
  [/[가-힣]까(?:요)?\s*[?？]/, "~까? 제안"],
  // "만나자", "가자", "보자", "먹자" (남자·과자 같은 낱말은 빼려고 흔한 동사만)
  [
    /(?:하|가|보|먹|만나|놀|마시|오|타|사|모이|나가|들어가|찍|쉬|잡|정하|노)자(?:요)?(?![가-힣])/,
    "~자 제안",
  ],
  [
    /회신|답장 ?(?:부탁|주세요|줘)|확인 ?(?:부탁|해 ?주세요|해 ?줘)/,
    "회신 요청",
  ],
  [/(?:놀러|밥 먹으러|보러|집에|우리 ?집) ?와(?![가-힣])/, "오라는 초대"],
];

/** 보낸 사람의 최근 메시지로 needsDecision을 정함. 단서가 없으면 false(짧게·다정하게·공손하게) */
export function classifyNeedsDecision(
  texts: string[],
  saved?: boolean
): Classified<boolean> {
  if (saved !== undefined) {
    return { value: saved, reason: "직접 지정" };
  }
  const joined = texts.join("\n");
  for (const [re, reason] of DECISION_RULES) {
    if (re.test(joined)) {
      return { value: true, reason };
    }
  }
  return { value: false, reason: "결정 단서 없음" };
}
