import styled from "styled-components/native";
import { Checkbox } from "@core/ui/checkbox";
import { AvatarDefaultIcon, WarningBadgeIcon } from "@core/ui/icon";
import {
  APP_LOGO_SMALL,
  APP_LABEL,
  formatRelative,
  LONG_MESSAGE_LABEL,
} from "@constants/contact";
import { roomAppsOf, type ConversationSummary } from "@services";

// 05 연락 D01 연락 목록 · D02 분석 대화방 관리 공통 줄 (720px 시안 ÷2)
// 줄 높이 72 · 왼쪽 28 · 아바타 44 → 12 → 이름(+ 잘린 장문이 남아 있으면 "!", #154)·요약 / 오른쪽 30 안쪽에 시간·메신저 로고
// 글자: 이름 titleSection 14/20 · 요약 captionDense 11/12 · 시간 captionHero 11/17 (디자이너 확인)
// 같은 친구의 여러 1:1 대화방(메신저·계정)은 한 줄 + 로고 여러 개 (#115, item.rooms, useConversations가 묶음)
interface ConversationRowProps {
  item: ConversationSummary;
  onPress: () => void;
  // 시간 자리에 다른 문구 (미뤄둔 답장: "3일 뒤 다시 보기")
  meta?: string;
  // D02: 왼쪽 체크 박스. 있으면 줄 전체가 체크 박스처럼 동작
  checked?: boolean;
  // D02: 바꿀 수 없는 줄의 이유 (친구 설정에서 분석을 끈 1:1). 있으면 누를 수 없고 요약 아래에 작게 보여 줌
  lockedNote?: string;
}

const ConversationRow = ({
  item,
  onPress,
  meta,
  checked,
  lockedNote,
}: ConversationRowProps) => {
  const { conversation, lastMessage, analysis } = item;
  const selectable = checked !== undefined;
  // 이름 앞 노란 "!" = 알림에서 잘려 아직 보완하지 않은 장문 메시지가 있음 (#154 팀 결정, #142 hasTruncated)
  // 꼭 챙길 연락(isMustCare)은 탭·묶음으로만 구분하고 "!"는 붙이지 않음
  const truncated = !!item.hasTruncated;
  const analyzing = analysis.status === "pending";
  const body = analyzing
    ? "정리하는 중…"
    : analysis.status === "done" && analysis.summary
    ? analysis.summary
    : conversation.kind === "group"
    ? `${lastMessage.senderName}: ${lastMessage.text}`
    : lastMessage.text;
  const time = meta ?? formatRelative(conversation.lastMessageAt);
  // 같은 친구의 여러 대화방을 묶은 줄은 메신저 로고 여러 개 (#115, 최근 순·같은 앱은 하나)
  const apps = roomAppsOf(item);

  const label = [
    conversation.title,
    // 위 장문 안내 상자와 같은 문구
    truncated ? LONG_MESSAGE_LABEL : null,
    time,
    body,
    apps.map(app => APP_LABEL[app]).join(", "),
    lockedNote,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Row
      onPress={onPress}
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
        <Summary numberOfLines={lockedNote ? 1 : 2}>{body}</Summary>
        {lockedNote && <LockedNote numberOfLines={1}>{lockedNote}</LockedNote>}
      </Texts>
      <Side>
        <Time numberOfLines={1}>{time}</Time>
        <Logos>
          {apps.map(app => (
            <Logo key={app} source={APP_LOGO_SMALL[app]} accessible={false} />
          ))}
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
