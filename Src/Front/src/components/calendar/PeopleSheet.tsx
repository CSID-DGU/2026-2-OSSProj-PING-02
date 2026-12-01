import { useEffect, useState } from "react";
import { ActivityIndicator, Image } from "react-native";
import styled, { useTheme } from "styled-components/native";
import {
  AvatarDefaultIcon,
  CheckIcon,
  SearchIcon,
  WarningBadgeIcon,
} from "@core/ui/icon";
import { BottomSheet, BottomSheetActions } from "@core/ui/sheet";
import { formatRelative } from "@constants/contact";
import { LINKED_APP_OPTIONS } from "@constants/onboarding";
import {
  appsOf,
  resolvePersonId,
  services,
  type ConversationSummary,
  type EventPerson,
  type FriendSummary,
} from "@services";

// 인원 설정 시트 (Figma 07 캘린더 Bottom Sheet/인원 설정, 05 연락 D03 인원설정(전체인원·검색중·검색완료및선택))
// 검색칸 · 친구 목록(체크 · 아바타 · 이름 · 최근 대화 · 최근 연락 때 · 앱 로고들) · 선택하기 / 취소
// 목록은 친구 탭과 같은 사람들 (#140, services.friends: 친구 + NEW, 연락 최신순). 같은 친구의 여러 메신저는 한 줄
// 고르면 인원 id = 친구 id. 이름으로 검색
// 이름 앞 노란 "!" = 별·하트를 켠 친구 또는 관계가 직장 (연락 목록 isMustCare의 친구 기준, 경조사 태그는 대화 분석이라 뺌)
// 예전 일정의 인원(대화방 id)은 그 대화방의 친구 줄을 체크해 보여 주고, 선택하기를 누르면 친구 id로 바꿔 저장.
// 친구를 못 찾는 예전 인원은 목록에 안 보여도 그대로 남김
interface PeopleSheetProps {
  visible: boolean;
  selected: EventPerson[];
  onClose: () => void;
  onConfirm: (people: EventPerson[]) => void;
}

const APP_LOGO = Object.fromEntries(
  LINKED_APP_OPTIONS.map(o => [o.value, o.icon])
) as Record<string, number>;

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: FriendSummary[] };

// 별·하트 친구 또는 직장 (꼭 챙길 연락과 같은 기준, 친구 정보만)
const isMustCareFriend = ({ person }: FriendSummary) =>
  !!person.favorite || person.relation === "work";

// 예전 인원 → 지금 친구 id. 못 찾으면 그대로 (같은 친구가 겹치면 하나로)
// - 합쳐서 없어진 친구 id → 합쳐진 친구 (mergedInto)
// - 대화방 id(#140 이전 일정) → 그 대화방과 연결된 친구
export const toFriendPeople = (
  people: EventPerson[],
  friends: FriendSummary[],
  conversations: Pick<ConversationSummary, "conversation">[],
  mergedInto: Record<string, string> = {}
): EventPerson[] => {
  const friendIds = new Set(friends.map(f => f.person.id));
  const result: EventPerson[] = [];
  people.forEach(p => {
    let next = p;
    if (!friendIds.has(p.id)) {
      const merged = resolvePersonId(p.id, mergedInto);
      const personId =
        merged !== p.id
          ? merged
          : conversations.find(c => c.conversation.id === p.id)?.conversation
              .personId;
      const friend = personId
        ? friends.find(f => f.person.id === personId)
        : undefined;
      if (friend) next = { id: friend.person.id, name: friend.person.displayName };
    }
    if (!result.some(r => r.id === next.id)) result.push(next);
  });
  return result;
};

const PeopleSheet = ({
  visible,
  selected,
  onClose,
  onConfirm,
}: PeopleSheetProps) => {
  const theme = useTheme();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<EventPerson[]>(selected);

  // 열 때마다 지금 고른 인원으로 시작, 친구 목록을 새로 읽음
  useEffect(() => {
    if (!visible) return;
    setPicked(selected);
    setQuery("");
    let alive = true;
    setState({ status: "loading" });
    Promise.all([
      services.friends.list(),
      // 예전 인원(대화방 id)을 친구로 바꿀 때만 씀. 못 읽으면 예전 인원은 그대로
      services.conversation.list().catch(() => []),
      // 합쳐서 없어진 친구 id 인원을 합쳐진 친구로 바꿀 때만 씀 (#140). 못 읽으면 그대로
      services.friends.getLinks().catch(() => null),
    ])
      .then(([items, conversations, links]) => {
        if (!alive) return;
        setPicked(
          toFriendPeople(selected, items, conversations, links?.mergedInto)
        );
        setState({ status: "ready", items });
      })
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
    // selected는 열 때의 값만 씀
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = (person: EventPerson) =>
    setPicked(list =>
      list.some(p => p.id === person.id)
        ? list.filter(p => p.id !== person.id)
        : [...list, person]
    );

  const items =
    state.status === "ready"
      ? state.items.filter(i => i.person.displayName.includes(query.trim()))
      : [];

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="인원 설정"
      footer={
        <BottomSheetActions
          confirmLabel="선택하기"
          onConfirm={() => onConfirm(picked)}
          onCancel={onClose}
        />
      }
    >
      <Search>
        <SearchInput
          value={query}
          onChangeText={setQuery}
          placeholder="검색하기"
          placeholderTextColor={theme.colors.textTertiary}
          accessibilityLabel="인원 검색"
        />
        <SearchIcon size={22} />
      </Search>

      {state.status === "loading" && (
        <Center>
          <ActivityIndicator
            color={theme.colors.brandBrown}
            accessibilityLabel="연락을 불러오는 중"
          />
        </Center>
      )}
      {/* TODO(Figma 문구 확인): 시안에 없는 오류·빈 상태 문구 */}
      {state.status === "error" && (
        <Empty>연락을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.</Empty>
      )}
      {state.status === "ready" && items.length === 0 && (
        <Empty>{query.trim() ? "찾는 사람이 없어요." : "아직 모인 연락이 없어요."}</Empty>
      )}

      {items.map(item => {
        const { person: friend, lastTopic, lastContactAt } = item;
        const mustCare = isMustCareFriend(item);
        const person = { id: friend.id, name: friend.displayName };
        const checked = picked.some(p => p.id === person.id);
        return (
          <Row
            key={friend.id}
            onPress={() => toggle(person)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={[
              friend.displayName,
              mustCare ? "꼭 챙길 연락" : null,
              lastTopic,
            ]
              .filter(Boolean)
              .join(", ")}
          >
            <Box $checked={checked}>
              {checked && <CheckIcon size={16} color={theme.colors.textOnDark} />}
            </Box>
            <Avatar>
              <AvatarDefaultIcon size={44} color={theme.colors.iconSubtle} />
            </Avatar>
            <Texts>
              <NameRow>
                {mustCare && <WarningBadgeIcon size={16} />}
                <Name numberOfLines={1}>{friend.displayName}</Name>
                {lastContactAt ? <Time>{formatRelative(lastContactAt)}</Time> : null}
              </NameRow>
              <NameRow>
                <Summary numberOfLines={1}>{lastTopic ?? ""}</Summary>
                <Logos>
                  {appsOf(item.accounts).map(app => (
                    <Logo key={app} source={APP_LOGO[app]} accessible={false} />
                  ))}
                </Logos>
              </NameRow>
            </Texts>
          </Row>
        );
      })}
    </BottomSheet>
  );
};

// 검색칸 (시안: 높이 52 · 모서리 10 · 오른쪽 돋보기)
const Search = styled.View`
  flex-direction: row;
  align-items: center;
  height: 52px;
  margin-bottom: 8px;
  padding: 0px 16px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.borderDefault};
`;

const SearchInput = styled.TextInput`
  flex: 1;
  padding: 0px;
  ${({ theme }) => theme.fonts.bodyLarge};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Center = styled.View`
  padding: 24px 0px;
  align-items: center;
`;

const Empty = styled.Text`
  padding: 24px 0px;
  text-align: center;
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 한 줄: 시안 간격 약 76 (아바타 44 + 위아래)
const Row = styled.Pressable`
  flex-direction: row;
  align-items: center;
  min-height: 76px;
  gap: 12px;
  padding: 0px 4px 0px 12px;
`;

// TODO(디자이너 공유): 체크 칸은 공통 Checkbox(라벨이 붙은 줄)와 모양이 달라 줄 안에 그림
const Box = styled.View<{ $checked: boolean }>`
  width: 20px;
  height: 20px;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  border: 1px solid
    ${({ theme, $checked }) =>
      $checked ? theme.colors.brandSeed : theme.colors.borderDefault};
  background-color: ${({ theme, $checked }) =>
    $checked ? theme.colors.brandSeed : theme.colors.surfaceDefault};
`;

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
  gap: 8px;
`;

const Name = styled.Text`
  flex: 1;
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Time = styled.Text`
  ${({ theme }) => theme.fonts.captionHero};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Summary = styled.Text`
  flex: 1;
  ${({ theme }) => theme.fonts.captionSmall};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 같은 친구의 여러 메신저 로고를 나란히 (친구 목록·친구 고르기 시트와 같은 간격)
const Logos = styled.View`
  flex-direction: row;
  gap: 2px;
`;

const Logo = styled(Image)`
  width: 17px;
  height: 17px;
  border-radius: 4px;
`;

export default PeopleSheet;
