import { useCallback, useState } from "react";
import {
  useFocusEffect,
  useNavigation,
  useRoute,
} from "@react-navigation/native";
import styled from "styled-components/native";
import { BellIcon } from "@core/ui/icon";
import { RELOAD_BATCH_MS } from "@hooks/useConversations";
import { services } from "@services";

// 앱바 오른쪽 🔔 (Figma 05 연락·06 친구 Screens): 누르면 C09 알림 센터 (#61)
// 안 읽은 알림이 하나라도 있으면 점 (홈 #53에서 남겨 둔 부분). 화면에 올 때·새 연락이 쌓일 때·읽음이 바뀔 때 다시 확인
// 바뀜 알림은 RELOAD_BATCH_MS 안의 것을 한 번으로 묶음 (#191: 자동 요약이 한 건마다 알려서 몰려 올 수 있음, 목록과 같은 방식)
// 알림 센터 화면 자신에서는 숨김
const NotificationBell = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const hidden = route.name === "Notifications";
  const [unread, setUnread] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (hidden) return;
      let alive = true;
      const check = () =>
        services.notifications
          .hasUnread()
          .then(next => alive && setUnread(next))
          // 못 읽으면 점 없이 (알림 센터에 들어가면 다시 읽음)
          .catch(() => alive && setUnread(false));
      check();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const unsubscribe = services.notifications.onChange(() => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = undefined;
          check();
        }, RELOAD_BATCH_MS);
      });
      return () => {
        alive = false;
        unsubscribe();
        if (timer) clearTimeout(timer);
      };
    }, [hidden])
  );

  if (hidden) return null;

  return (
    <Press
      onPress={() => navigation.navigate("Notifications")}
      accessibilityRole="button"
      accessibilityLabel="알림"
      // 점은 색만으로 알리지 않게 읽어 줌
      accessibilityValue={unread ? { text: "안 읽은 알림 있음" } : undefined}
      hitSlop={12}
    >
      <BellIcon dot={unread} />
    </Press>
  );
};

// 아이콘 24dp, 터치 영역은 hitSlop으로 48dp
const Press = styled.TouchableOpacity`
  width: 24px;
  height: 24px;
`;

export default NotificationBell;
