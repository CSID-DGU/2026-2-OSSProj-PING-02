import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet } from "react-native";
import styled, { css } from "styled-components/native";
import { Button } from "../button";
import { CloseMdIcon, SuccessIcon } from "../icon";
import { useKeyboardHeight } from "../sheet/useKeyboardHeight";

// Figma: Dialog / 아이디 찾기 완료, Dialog / 임시 비밀번호 발송 완료
// 사용처: 결과 안내, 바로 보내기 전 확인, 데이터 삭제 확인 등
export interface DialogProps {
  visible: boolean;
  title: string;
  description?: string;
  children?: ReactNode; // 설명 아래 추가 내용 (결과 박스, 안내 문구 등)
  icon?: "success" | ReactNode; // null이면 아이콘 없음 (확인형 팝업)
  confirmLabel: string;
  onConfirm: () => void;
  closeLabel?: string;
  // 아래 버튼 모양: 글자 버튼(기본), 연한 빨강 버튼(Figma 08 설정 H07 "128개 모두 삭제하기"),
  // 연노랑 버튼(H02 "비밀번호 재설정"), 없음(H02 비밀번호 확인 팝업 처음 상태: X로만 닫음)
  closeVariant?: "text" | "danger" | "secondary" | "none";
  onClose: () => void;
  dismissOnBackdrop?: boolean; // 바깥 딤을 누르면 닫기
  // 오른쪽 위 닫기(X) 버튼 (Figma 08 설정 로그아웃·탈퇴·삭제 확인 팝업)
  showCloseIcon?: boolean;
  // 딤·X·안드로이드 뒤로가기로 닫을 때. 없으면 onClose
  // 아래 텍스트 버튼이 "닫기"가 아닌 다른 행동일 때 씀 (예: "탈퇴 진행하기")
  onDismiss?: () => void;
}

// 팝업 카드 그림자 (Figma: 0 8px 24px rgba(46, 36, 31, 0.18)).
// Modal로 따로 조합한 팝업(06 E04 SameNamePopup)도 같은 값을 쓰도록 내보냄 (색 토큰에 없는 값이라 여기 한 곳에만)
export const dialogShadow = css`
  shadow-color: #2e241f;
  shadow-offset: 0px 8px;
  shadow-opacity: 0.18;
  shadow-radius: 12px;
  elevation: 8;
`;

const Dim = styled.View<{ $keyboard: number }>`
  flex: 1;
  justify-content: center;
  align-items: center;
  padding: 0px 20px ${({ $keyboard }) => $keyboard}px;
`;

const Backdrop = styled(Pressable)`
  background-color: ${({ theme }) => theme.colors.overlayDim};
`;

const Card = styled.View<{ $withClose: boolean }>`
  width: 100%;
  max-width: 320px;
  align-items: center;
  gap: 12px;
  /* 닫기(X) 줄이 있으면 시안대로 위 21dp */
  padding: ${({ $withClose }) => ($withClose ? 21 : 24)}px 20px 20px;
  border-radius: 20px;
  border: 1px solid ${({ theme }) => theme.colors.borderDefault};
  background-color: ${({ theme }) => theme.colors.surfaceDefault};
  ${dialogShadow}
`;

const CloseRow = styled.View`
  align-self: stretch;
  align-items: flex-end;
`;

const CloseIconButton = styled.TouchableOpacity`
  width: 20px;
  height: 20px;
`;

const Title = styled.Text`
  ${({ theme }) => theme.fonts.headingDialog};
  color: ${({ theme }) => theme.colors.textPrimary};
  text-align: center;
`;

const Description = styled.Text`
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textSecondary};
  text-align: center;
`;

const Actions = styled.View`
  align-self: stretch;
  gap: 4px;
`;

const CloseButton = styled.TouchableOpacity`
  justify-content: center;
  align-items: center;
  align-self: stretch;
  height: 36px;
`;

const CloseLabel = styled.Text`
  ${({ theme }) => theme.fonts.labelForm};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

export const Dialog = ({
  visible,
  title,
  description,
  children,
  icon = "success",
  confirmLabel,
  onConfirm,
  closeLabel = "닫기",
  closeVariant = "text",
  onClose,
  dismissOnBackdrop = true,
  showCloseIcon = false,
  onDismiss,
}: DialogProps) => {
  const dismiss = onDismiss ?? onClose;
  // 입력칸이 있는 팝업(H02 비밀번호 확인)에서 키보드가 올라오면 그만큼 위로
  const keyboard = useKeyboardHeight(visible);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={dismiss}
    >
      <Dim $keyboard={keyboard}>
        <Backdrop
          style={StyleSheet.absoluteFill}
          onPress={dismissOnBackdrop ? dismiss : undefined}
          accessibilityLabel="팝업 닫기"
        />
        <Card
          $withClose={showCloseIcon}
          accessibilityRole="alert"
          accessibilityViewIsModal
        >
          {showCloseIcon && (
            <CloseRow>
              <CloseIconButton
                onPress={dismiss}
                accessibilityRole="button"
                accessibilityLabel="닫기"
                // 아이콘 20dp, 터치 영역 48dp
                hitSlop={14}
              >
                <CloseMdIcon />
              </CloseIconButton>
            </CloseRow>
          )}
          {icon === "success" ? <SuccessIcon /> : icon}
          <Title>{title}</Title>
          {description && <Description>{description}</Description>}
          {children}
          {closeVariant === "none" ? (
            <Button variant="primary" fullWidth onPress={onConfirm}>
              {confirmLabel}
            </Button>
          ) : closeVariant === "danger" || closeVariant === "secondary" ? (
            // 두 버튼을 4dp 간격으로 붙임 (시안)
            <Actions>
              <Button variant="primary" fullWidth onPress={onConfirm}>
                {confirmLabel}
              </Button>
              <Button variant={closeVariant} fullWidth onPress={onClose}>
                {closeLabel}
              </Button>
            </Actions>
          ) : (
            <>
              <Button variant="primary" fullWidth onPress={onConfirm}>
                {confirmLabel}
              </Button>
              <CloseButton
                onPress={onClose}
                activeOpacity={0.7}
                accessibilityRole="button"
                // 보이는 높이는 36px 그대로, 터치 영역만 48dp
                hitSlop={{ top: 6, bottom: 6 }}
              >
                <CloseLabel>{closeLabel}</CloseLabel>
              </CloseButton>
            </>
          )}
        </Card>
      </Dim>
    </Modal>
  );
};

// 다이얼로그 안 강조 박스 (Figma: Result / Masked ID의 "mals****")
const HighlightBox = styled.View`
  align-self: stretch;
  justify-content: center;
  align-items: center;
  height: 52px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.borderDefault};
  background-color: ${({ theme }) => theme.colors.surfaceSeed};
`;

const HighlightText = styled.Text`
  ${({ theme }) => theme.fonts.headingDialog};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export const DialogHighlight = ({ children }: { children: ReactNode }) => (
  <HighlightBox>
    <HighlightText>{children}</HighlightText>
  </HighlightBox>
);

export { Description as DialogDescription };
export default Dialog;
