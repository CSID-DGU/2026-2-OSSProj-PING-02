import type { ReactNode } from "react";
import styled from "styled-components/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Header } from "@core/ui/header";
import NotificationBell from "./NotificationBell";

// 탭 화면 공통 틀: 가운데 제목 앱바(오른쪽 🔔) + 내용 (탭바는 MainTabs가 그림)
// Figma 07·12 앱바의 햄버거·프로필은 기능이 정해지지 않아 생략 (TODO(디자인))
// onBack: 탭 안 상세 화면도 같은 앱바를 쓸 때 (예: 05 연락 D02 분석 대화방 관리)
// divider: 앱바 아래 구분선 (05 연락 D01·D02 시안은 없음)
// background: 본문 바탕. 05 연락 시안은 흰색("surface"), 나머지 탭은 크림("base")
// 키보드: edge-to-edge라 adjustResize만으로는 안 밀려서 AuthLayout처럼 본문을 padding으로 올림 (#132)
//   키보드가 올라오면 탭바가 숨어(MainTabs) 본문 높이가 바뀌는데, KeyboardAvoidingView가 높이가 바뀔 때 다시 계산함
//   본문이 줄어든 뒤 입력칸이 가려지지 않게, 입력칸이 있는 화면은 자기 ScrollView에 useScrollToFocusedInput을 붙임
//   (#158: D03·D04·E03/D06. 스크롤은 화면마다 따로라 이 틀이 아니라 ScrollView 쪽에서)
interface TabScreenProps {
  title: string;
  children: ReactNode;
  onBack?: () => void;
  divider?: boolean;
  background?: "base" | "surface";
}

const TabScreen = ({
  title,
  children,
  onBack,
  divider = true,
  background = "base",
}: TabScreenProps) => {
  const insets = useSafeAreaInsets();
  return (
    <Wrapper $top={insets.top}>
      <Header
        title={title}
        titleAlign="center"
        divider={divider}
        onBack={onBack}
        right={<NotificationBell />}
      />
      <Body behavior="padding" $surface={background === "surface"}>
        {children}
      </Body>
    </Wrapper>
  );
};

// 상태 표시줄 뒤는 앱바와 같은 흰색
const Wrapper = styled.View<{ $top: number }>`
  flex: 1;
  padding-top: ${({ $top }) => $top}px;
  background-color: ${({ theme }) => theme.colors.surfaceDefault};
`;

const Body = styled.KeyboardAvoidingView<{ $surface: boolean }>`
  flex: 1;
  background-color: ${({ theme, $surface }) =>
    $surface ? theme.colors.surfaceDefault : theme.colors.backgroundBase};
`;

export default TabScreen;
