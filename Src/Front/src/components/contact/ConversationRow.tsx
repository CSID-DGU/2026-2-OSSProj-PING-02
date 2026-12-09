import type { AccessibilityActionEvent } from "react-native";
import styled from "styled-components/native";
import { Checkbox } from "@core/ui/checkbox";
import { AvatarDefaultIcon, WarningBadgeIcon } from "@core/ui/icon";
import {
  APP_LOGO_SMALL,
  APP_LABEL,
  formatRelative,
  SUMMARY_PENDING_NOTE,
  TRUNCATED_BADGE_LABEL,
} from "@constants/contact";
import SummaryPendingNote from "./SummaryPendingNote";
import type { ConversationSummary } from "@services";

// 05 연락 D01 연락 목록 · D02 분석 대화방 관리 공통 줄 (720px 시안 ÷2)
// 줄 높이 72 · 왼쪽 28 · 아바타 44 → 12 → 이름(+ 노란 "!")·요약 / 오른쪽 30 안쪽에 시간·메신저 로고
// 이름 앞 노란 "!" = 그 대화방에 알림에서 잘려 인식하지 못한 상대 장문 메시지가 있음 (팀 확정, #143: hasTruncated)
// 글자: 이름 titleSection 14/20 · 요약 captionDense 11/12 · 시간 captionHero 11/17 (디자이너 확인)
// 같은 친구라도 메신저(대화방)마다 한 줄 + 그 메신저 로고 하나 (Figma D01, #143)
interface ConversationRowProps {
  item: ConversationSummary;
  onPress: () => void;
  // 시간 자리에 다른 문구 (미뤄둔 답장: "3일 뒤 다시 보기")
  meta?: string;
  // D02: 왼쪽 체크 박스. 있으면 줄 전체가 체크 박스처럼 동작
  checked?: boolean;
  // D02: 바꿀 수 없는 줄의 이유 (친구 설정에서 분석을 끈 1:1). 있으면 누를 수 없고 요약 아래에 작게 보여 줌
  lockedNote?: string;
  // #170 목록에서 치우기 (SwipeToDismissRow): 길게 누르기·스크린리더 동작
  onLongPress?: () => void;
  accessibilityActions?: { name: string; label: string }[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

const ConversationRow = ({
  item,
  onPress,
  meta,
  checked,
  lockedNote,
  onLongPress,
  accessibilityActions,
  onAccessibilityAction,
}: ConversationRowProps) => {
  const { conversation, lastMessage, analysis } = item;
  const selectable = checked !== undefined;
  const truncated = item.hasTruncated;
  // #191 요약을 만드는 중(자동 요약 차례·보내는 중, 목록이 analyze로 보내는 중)이면 원문 위에 안내 한 줄
  // 원문은 가리지 않고 한 줄로 줄여 줄 높이 72를 그대로 둠. 말투가 바뀌어 다시 받는 중이라 예전 요약이 있으면 요약만
  const summarizing =
    (!!item.summarizing || analysis.status === "pending") && !analysis.summary;
  const body =
    analysis.status === "done" && analysis.summary
      ? analysis.summary
      : conversation.kind === "group"
      ? `${lastMessage.senderName}: ${lastMessage.text}`
      : lastMessage.text;
  const time = meta ?? formatRelative(conversation.lastMessageAt);

  const label = [
    conversation.title,
    truncated ? TRUNCATED_BADGE_LABEL : null,
    time,
    summarizing ? SUMMARY_PENDING_NOTE : null,
    body,
    APP_LABEL[conversation.app],
    lockedNote,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Row
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={!!lockedNote}
      $locked={!!lockedNote}
      accessibilityRole={selectable ? "checkbox" : "button"}
      accessibilityState={
        selectable ? { checked, disabled: !!lockedNote } : undefined
      }
      accessibilityLabel={label}
      accessibilityHint={selectable ? undefined : "눌러서 자세히 봐요"}
    >
      {selectable && (
        // 체크 박스는 모양만 (누르기·읽기는 줄 전체가 맡음)
        <CheckSlot
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <Checkbox
            checked={!!checked}
            onChange={() => {}}
            label=""
            disabled={!!lockedNote}
          />
        </CheckSlot>
      )}
      <Avatar>
        <AvatarDefaultIcon size={44} />
      </Avatar>
      <Texts>
        <NameRow>
          {truncated && <WarningBadgeIcon size={16} />}
          <Name numberOfLines={1}>{conversation.title}</Name>
        </NameRow>
        {summarizing && <SummaryPendingNote kind="pending" />}
        <Summary numberOfLines={lockedNote || summarizing ? 1 : 2}>{body}</Summary>
        {lockedNote && <LockedNote numberOfLines={1}>{lockedNote}</LockedNote>}
      </Texts>
      <Side>
        <Time numberOfLines={1}>{time}</Time>
        <Logos>
          <Logo source={APP_LOGO_SMALL[conversation.app]} accessible={false} />
        </Logos>
      </Side>
    </Row>
  );
};

// 바꿀 수 없는 줄(lockedNote)은 이유 한 줄이 더 들어가 높이를 72 이상으로 둠
const Row = styled.Pressable<{ $locked?: boolean }>`
  flex-direction: row;
  align-items: center;
  ${({ $locked }) => ($locked ? "min-height: 72px; padding-top: 8px; padding-bottom: 8px;" : "height: 72px;")}
  padding-left: 28px;
  padding-right: 30px;
  gap: 12px;
`;

// 체크 박스 20dp. Checkbox는 라벨 자리(10dp)가 오른쪽에 붙어 있어 폭을 20으로 잘라 둠
const CheckSlot = styled.View`
  width: 20px;
  overflow: hidden;
`;

// 그림 안쪽 빈 곳은 시안처럼 연노랑
const Avatar = styled.View`
  width: 44px;
  height: 44px;
  border-radius: 22px;
  background-color: ${({ theme }) => theme.colors.surfaceSeed};
`;

const Texts = styled.View`
  flex: 1;
  gap: 4px;
`;

const NameRow = styled.View`
  flex-direction: row;
  align-items: center;
  gap: 7px;
`;

const Name = styled.Text`
  flex-shrink: 1;
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Summary = styled.Text`
  ${({ theme }) => theme.fonts.captionDense};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// TODO(Figma 문구 확인): D02 시안에 없는 안내. 글자는 작은 설명 captionQuick 10/15
const LockedNote = styled.Text`
  ${({ theme }) => theme.fonts.captionQuick};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Side = styled.View`
  align-items: flex-end;
  gap: 5px;
`;

const Time = styled.Text`
  ${({ theme }) => theme.fonts.captionHero};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Logos = styled.View`
  flex-direction: row;
`;

const Logo = styled.Image`
  width: 17px;
  height: 17px;
`;

export default ConversationRow;
