// 기관(번호 발신자) 문자 중 홈 "오늘 챙길 연락"에 넣을 것 (#166)
// AI로 보내지 않고 기기 안에서 점수로만 판단. 표현을 더할 때는 이 파일만 고치면 됨
// - [뺄 것]이 하나라도 있으면 점수와 상관없이 제외
// - 점수: A 상황별 표현 / B 해야 할 일 신호 / C 날짜·시간 / D 맨 앞 기관명 대괄호, 각각 있으면 1점 → 2점 이상이면 챙김
//   단체 안내(개인 호칭 없이 "여러분"·모집·링크)는 점수와 상관없이 제외
// - 표현 안의 띄어쓰기는 있어도 없어도 맞음 ("서류 합격" = "서류합격"), 영문은 단어 단위 ("OT"가 "NOTICE"에 안 걸리게)

/** 챙길 점수 기준 */
export const INSTITUTION_IMPORTANT_SCORE = 2;

/** A 상황별 표현 (1점) */
export const INSTITUTION_SITUATION_PHRASES = {
  채용: [
    "지원해 주셔서", "전형 결과", "결과 안내", "아쉽게도", "함께하게 되어", "참석 가능 여부", "가능하신 일정",
    "일정 조율", "인터뷰", "화상", "Zoom", "Teams", "구글 밋", "채용 담당자", "인사 담당자", "리크루터", "HR",
    "포지션", "커피챗", "레퍼런스 체크", "처우 협의", "입사 서류", "첫 출근", "온보딩",
    // 처음 목록 (취업 준비)
    "면접", "서류전형", "서류 합격", "합격", "최종 결과", "결과 발표", "채용", "입사", "출근일", "근로계약",
    "처우", "인적성", "코딩테스트", "과제 전형", "면접 제안", "오리엔테이션",
  ],
  알바: ["근무 가능", "시급", "주휴", "대타", "교대", "근무표", "스케줄", "근로계약서", "알바몬", "알바천국"],
  회사: [
    "공유드립니다", "확인 부탁드립니다", "검토 부탁", "회신 부탁", "금일", "익일", "팀장님", "주간보고",
    "보고서", "회의실", "참석 요청",
    // 처음 목록 ("업무"는 뺌: 광고 꼬리말 "고객센터 업무시간"에 걸림)
    "회의", "미팅", "출근", "근무", "근태", "연차", "휴가", "급여명세", "결재", "인사팀", "사내 교육",
    "연말정산", "4대보험",
  ],
  기관: [
    "귀하", "대상자", "참여자", "선정되셨습니다", "모집", "구비서류", "등본", "신분증 지참", "본인 방문",
    "주무관", "담당 선생님", "설명회", "OT", "출석 확인", "회차", "바우처", "실업인정일", "구직활동",
    "구직급여", "실업급여", "청년도전지원", "청년내일저축", "청년마음건강", "희망두배",
    // 처음 목록 (도움 기관)
    "구청", "시청", "주민센터", "행정복지센터", "고용센터", "고용노동부", "고용24", "청년센터", "청년수당",
    "국민취업지원", "내일배움", "지원금", "수당", "선정", "심사", "서류 보완", "사례관리",
  ],
  상담건강: ["상담", "진료", "검사", "예약", "정신건강복지센터", "심리상담"],
} as const;

/** B 해야 할 일 신호 (1점) */
export const INSTITUTION_TODO_PHRASES = [
  "기한 내", "마감일", "하시기 바랍니다", "부탁드립니다", "회신 주시면", "참석", "방문", "지참", "작성", "서명",
  // 처음 목록 (해야 할 일)
  "일정", "제출", "접수", "신청", "마감", "기한", "회신", "답변 부탁", "확인 부탁", "참여", "출석",
] as const;
/** B 중 표현으로 쓰기 어려운 것: "~까지 회신/제출" */
const TODO_PATTERNS: RegExp[] = [/까지\s*(?:회신|제출)/];

/**
 * C 날짜·시간 (1점): 12월 5일, 12/5, 5일(목), 오후 2시, 14:00, 10시 30분
 * + 내일·모레·이번 주·다음 주·차주·○요일 ("내일 대타 가능하세요?"). "오늘"은 인사("오늘도 좋은 하루")에 흔해서 뺌
 */
const DATE_TIME_PATTERNS: RegExp[] = [
  /내일|모레|이번\s*주|다음\s*주|차주|[월화수목금토일]요일/,
  /\d{1,2}\s*월\s*\d{1,2}\s*일/,
  /(?:^|[^\d/])\d{1,2}\/\d{1,2}(?![\d/])/,
  /\d{1,2}\s*일\s*\(\s*[월화수목금토일]/,
  /(?:오전|오후|낮|저녁|밤)\s*\d{1,2}\s*시/,
  /(?:^|[^\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])/,
  /\d{1,2}\s*시\s*\d{1,2}\s*분/,
];

/** D 맨 앞 기관명 대괄호 (1점): [서울시], [○○구청], [고용노동부] ("[Web발신]"·"[광고]"는 빼고 그다음을 봄) */
const LEADING_BRACKET_RE = /^\s*\[(?!광고\])[^\]\n]{2,30}\]/;

/**
 * 단체 안내: 여러 사람에게 보내는 공지·모집은 점수와 상관없이 챙기지 않음. 개인 호칭("님"·"귀하")이 있으면 단체 안내로 보지 않음
 * (실기기: 학교 기관의 "학우·재학생 여러분" 공지가 4점, 개인 호칭 없이 링크로 신청을 받는 교육 과정 모집 문자가 3점으로 걸렸음.
 *  감점으로는 둘 다 다시 2점 이상이 될 수 있어 제외로 함)
 */
// 모집 안내 보강: "모집중"·"모집 안내"·"프로그램 안내", 그리고 호칭 없이 "모집"이 들어간 문자
// (실기기: "[동국대 취업팀] 모집중 취업프로그램 안내"가 A "모집" + D [기관명]으로 2점이 되어 들어왔음)
// 호칭("님"·"귀하")이 있으면 단체 안내로 보지 않아서 "[OO기업] 홍길동님 모집 서류 합격"은 그대로 통과
const BROADCAST_RE =
  /여러분|학우|재학생|선착순|수강생|참가자\s*모집|참여자\s*모집|모집\s*중|모집\s*안내|프로그램\s*안내|모집/;
const LINK_RE = /https?:\/\/|www\./i;
// 개인 호칭: "귀하"(글 어디든) 또는 글 앞부분(머리 줄·맨 앞 [기관명] 다음)의 "○○님"
// "선배님·교수님·고객님·회원님"처럼 여럿에게 쓰는 호칭은 빼고 봄 (실기기: 모집 안내 본문의 "선배님" 때문에 개인 문자로 보였음)
const GENERIC_TITLE_RE = /(?:선배|교수|학생|고객|회원|선생|멘토|동문|담당자|관계자|여러분)\s*님/g;
const LEADING_NAME_RE = /^\s*(?:\[[^\]\n]{1,30}\]\s*)?[^\s,.!?]{1,10}\s*님/;
const isPersonal = (body: string) => {
  if (/귀하/.test(body)) return true;
  const head = body.replace(HEADER_RE, "").replace(GENERIC_TITLE_RE, "");
  return LEADING_NAME_RE.test(head);
};

/** 뺄 것: 하나라도 있으면 점수와 상관없이 제외 */
export const INSTITUTION_SKIP_KEYWORDS = {
  인증: ["인증번호", "본인확인", "OTP", "보안코드"],
  돈알림: ["결제", "카드 승인", "출금", "입금", "잔액", "이용금액"],
  쇼핑배송: ["배송", "택배", "주문", "도착 예정"],
  // "혜택"은 혼자 쓰면 기관 안내("청년수당 혜택")도 빠져서 광고 표현만
  광고: ["(광고)", "[광고]", "이벤트", "쿠폰", "할인", "할인 혜택", "회원 혜택", "혜택 받", "수신거부", "무료거부"],
  // 구직 사이트 홍보: 아래 SKIP_PATTERNS에서 "추천 채용공고"처럼 사이에 낱말이 끼어도 뺌
  구직사이트: ["추천 공고", "새 공고", "맞춤 공고", "신규 공고"],
} as const;

/** 표현으로 쓰기 어려운 뺄 것 */
const SKIP_PATTERNS: RegExp[] = [
  // "승인"은 결제·카드·금액(원)과 같이 나오면 돈 알림
  /승인(?=[\s\S]*(?:결제|카드|\d[\d,]*\s*원))|(?:결제|카드|\d[\d,]*\s*원)[\s\S]*승인/,
  // 수신거부 번호 (080-000-0000). 글 속 아무 "080"이 아니라 번호 모양일 때만
  /(?:^|[^\d])080[-.)\s]?\d{3,4}/,
  // 구직 사이트 홍보: "추천 채용공고", "맞춤 채용 공고", "새로운 공고"
  /(?:추천|맞춤|신규|새로운|새)\s*(?:채용\s*)?공고/,
];

/** 점수를 볼 때 지우는 흔한 꼬리말 (광고·안내 끝의 고객센터·상담원 안내가 "상담"에 걸리지 않게) */
const NOISE_RE = /고객센터|고객상담|상담원|상담\s*문의/g;
/** 맨 앞 머리 줄 ("<제목: …>", "[Web발신]") */
const HEADER_RE = /^\s*(?:<제목:[^>\n]*>\s*|\[Web발신\]\s*)+/;
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 영문만으로 된 표현은 단어 단위, 나머지는 띄어쓰기 무시
const toPattern = (phrases: readonly string[]) =>
  new RegExp(
    phrases
      .map(p => {
        const body = escapeRe(p).replace(/\s+/g, "\\s*");
        return /^[A-Za-z\s]+$/.test(p) ? `(?<![A-Za-z])${body}(?![A-Za-z])` : body;
      })
      .join("|"),
    "i"
  );

const SITUATION_RE = toPattern(Object.values(INSTITUTION_SITUATION_PHRASES).flat());
const TODO_RE = toPattern(INSTITUTION_TODO_PHRASES);
const SKIP_RE = toPattern(Object.values(INSTITUTION_SKIP_KEYWORDS).flat());

export interface InstitutionScore {
  skipped: boolean;
  situation: boolean;
  todo: boolean;
  dateTime: boolean;
  leadingBracket: boolean;
  broadcast: boolean;
  score: number;
}

/** 기관 문자 점수 (테스트·조정용으로 항목별 결과도 줌) */
export const scoreInstitutionMessage = (text: string): InstitutionScore => {
  const clean = text.replace(INVISIBLE_CHARS, "");
  const skipped = SKIP_RE.test(clean) || SKIP_PATTERNS.some(p => p.test(clean));
  const body = clean.replace(NOISE_RE, "");
  const situation = SITUATION_RE.test(body);
  const todo = TODO_RE.test(body) || TODO_PATTERNS.some(p => p.test(body));
  const dateTime = DATE_TIME_PATTERNS.some(p => p.test(body));
  const leadingBracket = LEADING_BRACKET_RE.test(body.replace(HEADER_RE, ""));
  const broadcast =
    !isPersonal(body) && (BROADCAST_RE.test(body) || LINK_RE.test(body));
  const score = [situation, todo, dateTime, leadingBracket].filter(Boolean).length;
  return { skipped, situation, todo, dateTime, leadingBracket, broadcast, score };
};

/** 기관 문자가 홈 "오늘 챙길 연락"에 넣을 만큼 중요한지 (뺄 것·단체 안내가 먼저, 그다음 점수) */
export const isImportantInstitutionMessage = (text: string) => {
  const s = scoreInstitutionMessage(text);
  return !s.skipped && !s.broadcast && s.score >= INSTITUTION_IMPORTANT_SCORE;
};
