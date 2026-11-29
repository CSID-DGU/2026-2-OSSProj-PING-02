import { useEffect } from "react";
import { reminderLaunch, services } from "@services";
import { useAuthNavigation } from "./useAuthNavigation";

// 나중에 답하기 알림을 눌러 앱이 열렸으면 그 대화 상세(D03)로 (#91, 팀 확정)
// 메인 탭(MainTabs)에서만 씀 → 로그인·온보딩 중에 눌렀으면 메인에 들어온 뒤 이동
// 대화가 없어졌으면(메시지가 보관 기간이 지나 지워짐 등) 연락 목록으로
export const useReminderLaunch = () => {
  const navigation = useAuthNavigation();

  useEffect(() => {
    let alive = true;
    const open = async () => {
      const conversationId = reminderLaunch.take();
      if (!conversationId) return;
      const exists = await services.conversation
        .get(conversationId)
        .then(() => true)
        .catch(() => false);
      if (!alive) return;
      if (exists) {
        navigation.navigate("Home", {
          screen: "contacts",
          params: { screen: "ConversationDetail", params: { conversationId } },
        });
      } else {
        navigation.navigate("Home", { screen: "contacts" });
      }
    };
    open();
    const unsubscribe = reminderLaunch.subscribe(() => {
      open();
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [navigation]);
};
