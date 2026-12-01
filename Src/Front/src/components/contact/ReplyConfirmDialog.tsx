import styled from "styled-components/native";
import { Dialog } from "@core/ui/dialog";

// 05 연락 "답장을 보내셨나요?" (Figma "05 연락 최종" Frame 66 · Card/답장 전송 확인, 2026-11-28 추가, ÷2)
// 320×270: 오른쪽 위 X → 제목 → 설명 3줄(bodyCompact 13/15) → 보냈어요(primary) · 아직 보내지 않았어요(secondary), 버튼 사이 4
// 공통 Dialog(#90: showCloseIcon·onDismiss·closeVariant)로 조합. 설명만 시안 행간(13/15)이라 children으로 넣음
// 닫기: X · 딤 · 안드로이드 뒤로가기 = 아무것도 바꾸지 않고 닫음 (onDismiss)
interface ReplyConfirmDialogProps {
  visible: boolean;
  // 버튼을 누른 뒤 저장하는 동안 다시 누르지 못하게 (공통 Dialog 버튼은 비활성 모양이 없어 누름만 무시)
  busy?: boolean;
  onSent: () => void;
  onNotYet: () => void;
  onClose: () => void;
}

// TODO(디자이너 확인): "말씨앗 한 개가 심어져요"는 시안 문구 그대로. 씨앗 모으기는 MVP에서 빠짐
const DESCRIPTION =
  "답장을 보냈다고 말씀해주시면\n말씨앗 한 개가 심어져요.\n아직 보내지 않았다면 미뤄둔 답장으로 옮겨드릴게요.";

const ReplyConfirmDialog = ({
  visible,
  busy = false,
  onSent,
  onNotYet,
  onClose,
}: ReplyConfirmDialogProps) => (
  <Dialog
    visible={visible}
    icon={null}
    showCloseIcon
    title="답장을 보내셨나요?"
    confirmLabel="보냈어요"
    onConfirm={() => !busy && onSent()}
    closeVariant="secondary"
    closeLabel="아직 보내지 않았어요"
    onClose={() => !busy && onNotYet()}
    onDismiss={onClose}
  >
    <Description>{DESCRIPTION}</Description>
  </Dialog>
);

// Figma: Body/Small 13 · 행간 15 → bodyCompact 13/15 (디자이너 확인, 공통 Dialog 설명은 bodySmall 13/19)
const Description = styled.Text`
  ${({ theme }) => theme.fonts.bodyCompact};
  color: ${({ theme }) => theme.colors.textSecondary};
  text-align: center;
`;

export default ReplyConfirmDialog;
