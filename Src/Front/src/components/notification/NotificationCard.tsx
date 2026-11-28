import styled, { css } from "styled-components/native";
import { BellIcon } from "@core/ui/icon";
import { formatRelative } from "@constants/contact";
import type { AppNotification } from "@services";

// C09 알림 센터 카드 (Figma 04 HOME "C09 / 알림 센터" > Notification / 새 연락·새 친구·미뤄둔 답장)
// 328 폭 · 안쪽 14 · 모서리 18 · 아이콘 원 40 · 사이 12
// - 안 읽음: 노란 바탕(stateSelectedBg) + 오른쪽 위 노란 점 8, 아이콘 원도 노란 바탕
// - 읽음: 흰 바탕 + borderDefault 테두리, 아이콘 원은 backgroundSubtle
// 글자: 제목 titleCardSmall 13/19 · 본문 captionHero 11/17 · 시각 captionCard 10/16 (시안은 한 줄씩)
interface NotificationCardProps {
  item: AppNotification;
  onPress: () => void;
}

const NotificationCard = ({ item, onPress }: NotificationCardProps) => {
  const time = formatRelative(item.at);
  return (
    <Card
      $unread={!item.read}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${item.body}, ${time}`}
      // 안 읽음을 색만으로 알리지 않게 읽어 줌
      accessibilityValue={!item.read ? { text: "안 읽음" } : undefined}
    >
      <IconCircle $unread={!item.read}>
        <BellIcon />
      </IconCircle>
      <Copy>
        <Title numberOfLines={1}>{item.title}</Title>
        <Body numberOfLines={1}>{item.body}</Body>
        <Time>{time}</Time>
      </Copy>
      {!item.read && <UnreadDot />}
    </Card>
  );
};

// 읽은 카드는 테두리 1이 있어 안쪽 내용 위치(15)가 시안과 같음
const Card = styled.Pressable<{ $unread: boolean }>`
  flex-direction: row;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border-radius: 18px;
  ${({ theme, $unread }) =>
    $unread
      ? css`
          background-color: ${theme.colors.stateSelectedBg};
        `
      : css`
          background-color: ${theme.colors.surfaceDefault};
          border-width: 1px;
          border-color: ${theme.colors.borderDefault};
        `}
`;

const IconCircle = styled.View<{ $unread: boolean }>`
  width: 40px;
  height: 40px;
  border-radius: 20px;
  border-width: 1px;
  border-color: ${({ theme }) => theme.colors.iconDefault};
  align-items: center;
  justify-content: center;
  background-color: ${({ theme, $unread }) =>
    $unread ? theme.colors.stateSelectedBg : theme.colors.backgroundSubtle};
`;

const Copy = styled.View`
  flex: 1;
  gap: 3px;
`;

const Title = styled.Text`
  ${({ theme }) => theme.fonts.titleCardSmall};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Body = styled.Text`
  ${({ theme }) => theme.fonts.captionHero};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Time = styled.Text`
  ${({ theme }) => theme.fonts.captionCard};
  color: ${({ theme }) => theme.colors.textTertiary};
`;

// 시안 Unread dot: 8 · #F7D876(brandSeed) · 카드 오른쪽에서 12 (안쪽 여백 14보다 2 바깥)
const UnreadDot = styled.View`
  width: 8px;
  height: 8px;
  margin-right: -2px;
  border-radius: 4px;
  background-color: ${({ theme }) => theme.colors.brandSeed};
`;

export default NotificationCard;
