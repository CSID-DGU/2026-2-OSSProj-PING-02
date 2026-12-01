// 알림에서 잘린 메시지 끝에 붙이는 "…" (#158)
// 잘린 글이 마침표·말줄임표로 끝나면 그 위에 "…"를 또 붙여 "...."처럼 겹쳐 보이므로 끝의 점을 빼고 하나만 붙임
export const withTruncatedEllipsis = (text: string) =>
  `${text.replace(/[\s.…]+$/u, "")}…`;
