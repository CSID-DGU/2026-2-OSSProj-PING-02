import { Modal, Pressable, StyleSheet } from "react-native";
import styled from "styled-components/native";
import { Button } from "@core/ui/button";
import { CloseIcon } from "@core/ui/icon";

// 05 연락 "답장을 보내셨나요?" (Figma "05 연락 최종" Frame 66 · Card/답장 전송 확인, 2026-11-28 추가, ÷2)
// 320×270: 오른쪽 위 X(오른쪽 24 · 위 26) → 제목 → 설명 3줄 → 보냈어요(primary) · 아직 보내지 않았어요(secondary), 버튼 사이 4
// 공통 Dialog는 X와 두 번째 버튼이 없어서 Modal + 공통 Button으로 조합 (06 SameNamePopup과 같은 방식)
// TODO(#90 머지 후 Dialog로 교체): #90이 공통 Dialog에 showCloseIcon·onDismiss·closeVariant를 추가함
// 닫기: X · 딤 · 안드로이드 뒤로가기 = 아무것도 바꾸지 않고 닫음
interface ReplyConfirmDialogProps {
  visible: boolean;
  // 버튼을 누른 뒤 저장하는 동안 다시 누르지 못하게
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
  <Modal
    visible={visible}
    transparent
    animationType="fade"
    statusBarTranslucent
    navigationBarTranslucent
    onRequestClose={onClose}
  >
    <Dim>
      <Backdrop
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="팝업 닫기"
      />
      <Card accessibilityRole="alert" accessibilityViewIsModal>
        <Close
          onPress={onClose}
          // 보이는 X는 12, 터치 영역 48dp
          hitSlop={18}
          accessibilityRole="button"
          accessibilityLabel="닫기"
        >
          <CloseIcon />
        </Close>
        <Title accessibilityRole="header">답장을 보내셨나요?</Title>
        <Description>{DESCRIPTION}</Description>
        <Actions>
          <Button variant="primary" fullWidth onPress={onSent} disabled={busy}>
            보냈어요
          </Button>
          <Button variant="secondary" fullWidth onPress={onNotYet} disabled={busy}>
            아직 보내지 않았어요
          </Button>
        </Actions>
      </Card>
    </Dim>
  </Modal>
);

// Dialog와 같은 딤·카드 (폭 320 · 모서리 20 · 테두리 borderDefault · 그림자)
const Dim = styled.View`
  flex: 1;
  justify-content: center;
  align-items: center;
  padding: 0px 20px;
`;

const Backdrop = styled(Pressable)`
  background-color: ${({ theme }) => theme.colors.overlayDim};
`;

// 시안: 제목 줄이 카드 위에서 53 (X 줄 자리), 좌우·아래 21 (테두리 1 + 20)
const Card = styled.View`
  width: 100%;
  max-width: 320px;
  align-items: center;
  gap: 12px;
  padding: 52px 20px 20px;
  border-radius: 20px;
  border: 1px solid ${({ theme }) => theme.colors.borderDefault};
  background-color: ${({ theme }) => theme.colors.surfaceDefault};
  shadow-color: #2e241f;
  shadow-offset: 0px 8px;
  shadow-opacity: 0.18;
  shadow-radius: 12px;
  elevation: 8;
`;

const Close = styled.Pressable`
  position: absolute;
  top: 25px;
  right: 23px;
`;

const Title = styled.Text`
  ${({ theme }) => theme.fonts.headingDialog};
  color: ${({ theme }) => theme.colors.textPrimary};
  text-align: center;
`;

// Dialog 설명과 같은 bodySmall (팀 확정)
// TODO(Figma 스타일 확인): 시안 줄 간격은 약 15 (bodySmall은 19라 팝업이 약 12 높아짐)
const Description = styled.Text`
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textSecondary};
  text-align: center;
`;

const Actions = styled.View`
  align-self: stretch;
  gap: 4px;
`;

export default ReplyConfirmDialog;
