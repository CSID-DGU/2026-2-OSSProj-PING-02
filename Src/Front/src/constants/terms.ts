// 약관 전문 주소 (#129): 저장소 Doc/terms/*.md를 GitHub(공개 저장소, main 브랜치)에서 엶
// - 회원가입 "보기"는 서버(GET /terms)가 준 url을 씀 → 실서버 DB의 url도 같은 주소여야 함 (백엔드 seed.ts)
// - mock 약관 목록과 설정 "약관 보기"는 이 주소를 씀
const TERMS_BASE_URL =
  "https://github.com/CSID-DGU/2026-2-OSSProj-PING-02/blob/main/Doc/terms";

export type TermsDocKey = "SERVICE" | "PRIVACY" | "AI_TRANSFER";

export const TERMS_URLS: Record<TermsDocKey, string> = {
  SERVICE: `${TERMS_BASE_URL}/service.md`,
  PRIVACY: `${TERMS_BASE_URL}/privacy.md`,
  AI_TRANSFER: `${TERMS_BASE_URL}/ai-transfer.md`,
};

// 설정 "약관 보기" 목록 (제목은 회원가입 약관 동의 줄과 같게, 서버 seed 제목 기준)
export const TERMS_DOCS: { key: TermsDocKey; title: string }[] = [
  { key: "SERVICE", title: "서비스 이용약관" },
  { key: "PRIVACY", title: "개인정보 수집 및 이용 동의" },
  { key: "AI_TRANSFER", title: "외부 AI 서버 전송 및 국외 이전 동의" },
];
