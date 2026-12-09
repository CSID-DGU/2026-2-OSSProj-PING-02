import styled from "styled-components/native";
import {
  SUMMARY_FAILED_NOTE,
  SUMMARY_PENDING_NOTE,
  SUMMARY_RETRY_LABEL,
} from "@constants/contact";

// #191 AI 요약 안내 한 줄: 만드는 중 "AI가 요약을 준비하고 있어요" / 실패 "요약을 만들지 못했어요 · 다시 시도"
// 원문 바로 위에 두고 원문은 그대로 보여 줌. 스피너·막대 없이 문구만 (팀 P0)
// TODO(디자이너 공유): 시안 없는 자리. 글자는 보조 설명과 같은 captionRegular 12/17 · textSecondary
// 읽기: 만드는 중 문구는 감싼 줄·카드의 접근성 이름에 넣음(여기는 따로 읽지 않음).
// 실패는 "다시 시도" 버튼 라벨 "요약을 만들지 못했어요. 다시 시도" 한 곳에서만 읽음 (글자·"·"는 숨김, 카드 라벨에도 넣지 않음)
interface SummaryPendingNoteProps {
  kind: "pending" | "failed";
  // 실패일 때 "다시 시도" (없으면 문구만)
  onRetry?: () => void;
}

const SummaryPendingNote = ({ kind, onRetry }: SummaryPendingNoteProps) => (
  <Row>
    <Note numberOfLines={1} accessible={false} importantForAccessibility="no">
      {kind === "pending" ? SUMMARY_PENDING_NOTE : SUMMARY_FAILED_NOTE}
    </Note>
    {kind === "failed" && onRetry && (
      <>
        <Note accessible={false} importantForAccessibility="no">
          ·
        </Note>
        {/* 글자 높이 17 → 위아래 hitSlop 16 + 가로 여유로 48dp */}
        <Retry
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={`${SUMMARY_FAILED_NOTE}. ${SUMMARY_RETRY_LABEL}`}
          hitSlop={{ top: 16, bottom: 16, left: 8, right: 8 }}
        >
          <RetryText>{SUMMARY_RETRY_LABEL}</RetryText>
        </Retry>
      </>
    )}
  </Row>
);

const Row = styled.View`
  flex-direction: row;
  align-items: center;
  gap: 4px;
`;

const Note = styled.Text`
  flex-shrink: 1;
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Retry = styled.Pressable``;

// 누를 수 있는 글자임을 색만으로 구분하지 않게 밑줄
const RetryText = styled.Text`
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textPrimary};
  text-decoration-line: underline;
`;

export default SummaryPendingNote;
