import { useCallback, useState } from "react";
import { ActivityIndicator } from "react-native";
import styled, { useTheme } from "styled-components/native";
import { Button } from "@core/ui/button";
import { isSameDay } from "@core/ui/calendar";
import AuthLayout from "@components/auth/AuthLayout";
import NotificationCard from "@components/notification/NotificationCard";
import Notice from "@components/onboarding/Notice";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { useFocusLoad } from "@hooks/useFocusLoad";
import { services, type AppNotification } from "@services";

// C09 알림 센터 (#61, Figma 04 HOME Screens "C09 / 알림 센터")
// 앱바 ← "알림" · "오늘" / "이전 알림" 묶음 · 알림 카드(사이 12, 양옆 16)
// - 카드를 누르면 그 알림만 읽음으로 바꾸고 해당 화면으로 (팀 확정)
//   새 연락·미뤄둔 답장 → 그 연락 상세(단톡도 같은 상세, #77 D05), 새 친구 → 친구 탭의 NEW 탭(#79)
// - 화면에 올 때마다 다시 읽음 (연락 상세에서 답장·미루기를 하고 돌아오면 반영)
// 앱바: 시안 Appbar_back대로 ← + 가운데 제목 (알림 센터 안에서는 🔔를 숨김)
// 알림 센터 바뀜 알림 (services를 테스트에서 바꿔 끼워도 반영되게 부를 때마다 꺼냄)
const subscribeNotifications = (listener: () => void) =>
  services.notifications.onChange(listener);

const Notifications = () => {
  const theme = useTheme();
  const navigation = useAuthNavigation();
  const load = useCallback(() => services.notifications.list(), []);
  // 보는 동안 새 연락이 쌓이거나 읽음이 바뀌면 다시 읽음 (#136)
  const { state, retry } = useFocusLoad(load, { subscribe: subscribeNotifications });
  // 누른 알림은 다시 불러오기 전에도 바로 읽음 모양으로
  const [readNow, setReadNow] = useState<Set<string>>(() => new Set());

  const open = (item: AppNotification) => {
    setReadNow(prev => new Set(prev).add(item.id));
    // 읽음 저장이 실패해도 이동은 함 (다음에 다시 안 읽음으로 보일 뿐)
    services.notifications.markRead(item.id).catch(() => {});
    const { target } = item;
    if (target.screen === "friends") {
      navigation.navigate("Home", {
        screen: "friends",
        params: { screen: "FriendsMain", params: { tab: "new" } },
      });
      return;
    }
    navigation.navigate("ConversationDetail", { conversationId: target.conversationId });
  };

  if (state.status === "loading") {
    return (
      <AuthLayout title="알림" titleAlign="center" centered>
        <ActivityIndicator
          color={theme.colors.iconSubtle}
          accessibilityLabel="알림을 불러오는 중"
        />
      </AuthLayout>
    );
  }

  // TODO(디자이너 공유): 오류 상태 시안 없음 (다른 목록과 같은 안내 상자 + 다시 불러오기)
  if (state.status === "error") {
    return (
      <AuthLayout title="알림" titleAlign="center" centered>
        <Notice tone="danger" align="center" title="알림을 불러오지 못했어요">
          <Button variant="text" onPress={retry}>
            다시 불러오기
          </Button>
        </Notice>
      </AuthLayout>
    );
  }

  const items = state.data.map(item =>
    readNow.has(item.id) ? { ...item, read: true } : item
  );

  // TODO(디자이너 공유): 빈 상태 시안 없음 (팀 확정: 안내 상자)
  if (items.length === 0) {
    return (
      <AuthLayout title="알림" titleAlign="center" centered>
        <Notice align="center" title="아직 받은 알림이 없어요">
          새 연락이나 다시 볼 연락이 생기면 여기에 모아 둘게요.
        </Notice>
      </AuthLayout>
    );
  }

  const today = new Date();
  const sections = [
    { title: "오늘", items: items.filter(i => isSameDay(new Date(i.at), today)) },
    {
      title: "이전 알림",
      items: items.filter(i => !isSameDay(new Date(i.at), today)),
    },
  ].filter(section => section.items.length > 0);

  return (
    <AuthLayout title="알림" titleAlign="center" scrollable={false}>
      <List>
        {sections.map(section => [
          <SectionTitle key={section.title} accessibilityRole="header">
            {section.title}
          </SectionTitle>,
          ...section.items.map(item => (
            <NotificationCard
              key={item.id}
              item={item}
              onPress={() => open(item)}
            />
          )),
        ])}
      </List>
    </AuthLayout>
  );
};

// 시안: 목록 양옆 16 · 앱바 바로 아래부터 · 항목 사이 12
const List = styled.ScrollView.attrs({
  contentContainerStyle: {
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
})``;

const SectionTitle = styled.Text`
  ${({ theme }) => theme.fonts.titleCard};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export default Notifications;
