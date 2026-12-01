import { useRef, type ReactNode, type ComponentRef } from "react";
import { ScrollView, StyleSheet } from "react-native";
import styled from "styled-components/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Header } from "@core/ui/header";
import NotificationBell from "@components/main/NotificationBell";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { useScrollToFocusedInput } from "@hooks/useScrollToFocusedInput";

// 08 설정 화면 공통 틀 (Figma Appbar_back): 흰 배경, 가운데 제목 + 왼쪽 뒤로가기 + 오른쪽 🔔
// 내용은 좌우 16(카드 폭 328)으로 스크롤. gap은 화면마다 (H01 12, H07 4)
interface SettingsLayoutProps {
  title: string;
  children: ReactNode;
  gap?: number;
  // 없으면 이전 화면으로
  onBack?: () => void;
  // 탭 첫 화면(H01)은 화살표 없음 (연락·친구·캘린더 첫 화면과 같게, 안드로이드 뒤로가기는 탭 규칙대로 홈)
  hideBack?: boolean;
  // 아래 고정 버튼 (시안 Content / Screen: 탭바 위 안쪽 20)
  footer?: ReactNode;
}

const SettingsLayout = ({
  title,
  children,
  gap = 12,
  onBack,
  hideBack = false,
  footer,
}: SettingsLayoutProps) => {
  const insets = useSafeAreaInsets();
  const navigation = useAuthNavigation();
  // 입력칸을 누르면 키보드 위로 자동 스크롤 (#158)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealInput = useScrollToFocusedInput(scrollRef);
  return (
    <Screen $top={insets.top}>
      <Header
        title={title}
        titleAlign="center"
        onBack={hideBack ? undefined : onBack ?? (() => navigation.goBack())}
        right={<NotificationBell />}
      />
      {/* 키보드: edge-to-edge라 adjustResize만으로는 안 밀려서 AuthLayout처럼 padding으로 (#132)
          내용과 아래 고정 버튼이 키보드 위로 올라감. 탭바가 숨으면서 높이가 바뀌어도 다시 계산함 */}
      <KeyboardAvoiding behavior="padding">
        {/* handled: 키보드가 열린 채 버튼(팝업·시트 포함, 이 아래에 그려짐)을 누르면 첫 탭이 키보드 닫기로 먹히지 않게 */}
        <ScrollView
          ref={scrollRef}
          onLayout={revealInput}
          contentContainerStyle={[styles.content, { gap }]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer && <Footer>{footer}</Footer>}
      </KeyboardAvoiding>
    </Screen>
  );
};

const Screen = styled.View<{ $top: number }>`
  flex: 1;
  padding-top: ${({ $top }) => $top}px;
  background-color: ${({ theme }) => theme.colors.surfaceDefault};
`;

const KeyboardAvoiding = styled.KeyboardAvoidingView`
  flex: 1;
`;

const Footer = styled.View`
  padding: 20px;
`;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 },
});

export default SettingsLayout;
