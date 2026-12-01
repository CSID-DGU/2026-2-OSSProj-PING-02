import { useCallback, useState } from "react";
import styled from "styled-components/native";
import { Checkbox } from "@core/ui/checkbox";
import LoadState from "@components/contact/LoadState";
import RawBubble from "@components/contact/RawBubble";
import { LINKED_APP_OPTIONS } from "@constants/onboarding";
import { subscribeConversations } from "@hooks/useConversations";
import { useFocusLoad } from "@hooks/useFocusLoad";
import { services, type Account, type AccountRawMessages, type Person } from "@services";
import { AppLogo } from "./AccountLine";

// 05 연락 D06 친구 설정 → 원문 관리 → "저장된 원문 >" (Figma "친구설정_원문관리_저장된 원문 관리", 360px 그대로, #151)
// 하위 탭 아래 "저장된 원문"(titleSubsection 16/24, 연결 계정 탭 제목과 같은 자리)
// → 연결된 계정마다: 계정 줄(높이 72: 체크 20(왼쪽 29) → 15 → 로고 36 → 14 → 이름 / 보조 줄, 오른쪽 "N개")
//   → 연한 파랑 상자(양옆 16, 안쪽 20, 사이 5)에 원문 말풍선(보낸 시각 순, 말풍선마다 체크). 원문이 0개면 상자 없음
// - 체크: 처음엔 모두 선택. 계정 체크 = 그 계정 원문 전체 선택/해제 (일부만 선택이면 해제 모양, 누르면 전체 선택)
//   선택은 이 화면 안에서만 (쓰는 곳 없음: 삭제 시안이 생기면 이어서 씀)
// - 개수·범위는 원문 관리 첫 화면 "최근 한 달 간 N개"와 같음 (services.friends.getRawMessages)
interface SavedRawMessagesPanelProps {
  personId: string;
  person: Person;
}

// 계정 줄 이름·보조 줄 (팀 확정): 카카오톡·문자 = 이름 / 전화번호, 인스타그램 = @아이디(없으면 이름) / 친구 이름
const accountTexts = (account: Account, person: Person) => {
  if (account.app === "INSTAGRAM") {
    return {
      name: account.handle ? `@${account.handle}` : account.senderName,
      sub: person.displayName,
    };
  }
  return { name: account.senderName, sub: person.phone ?? "" };
};

const APP_ORDER = LINKED_APP_OPTIONS.map(o => o.value);

// 연결 계정 탭처럼 카카오톡 → 인스타그램 → 문자 순 (같은 앱은 받은 순서 그대로)
const byApp = (groups: AccountRawMessages[]) =>
  [...groups].sort(
    (a, b) => APP_ORDER.indexOf(a.account.app) - APP_ORDER.indexOf(b.account.app)
  );

const SavedRawMessagesPanel = ({ personId, person }: SavedRawMessagesPanelProps) => {
  const load = useCallback(() => services.friends.getRawMessages(personId), [personId]);
  // 새 메시지가 저장되면 다시 읽음 (#136). 새로 온 원문은 선택된 채로 (해제한 것만 기억)
  const { state, retry } = useFocusLoad(load, { subscribe: subscribeConversations });
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set());

  const toggleMessage = (id: string) =>
    setUnchecked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // 모두 선택돼 있으면 모두 해제, 아니면(일부만 선택 포함) 모두 선택
  const toggleAccount = (ids: string[], allChecked: boolean) =>
    setUnchecked(prev => {
      const next = new Set(prev);
      ids.forEach(id => (allChecked ? next.add(id) : next.delete(id)));
      return next;
    });

  return (
    <Wrapper>
      <SectionTitle accessibilityRole="header">저장된 원문</SectionTitle>
      {state.status !== "ready" ? (
        // TODO(Figma 문구 확인): 저장된 원문 로딩·오류는 시안 없음 → 친구 상세와 같은 안내 상자
        <LoadState
          status={state.status}
          loadingLabel="저장된 원문을 불러오는 중"
          errorTitle="저장된 원문을 불러오지 못했어요"
          onRetry={retry}
        />
      ) : (
        byApp(state.data).map(({ account, messages }) => {
          const ids = messages.map(m => m.id);
          const allChecked = ids.every(id => !unchecked.has(id));
          const { name, sub } = accountTexts(account, person);
          const count = `${messages.length}개`;
          return (
            <Group key={account.id}>
              <AccountRow
                onPress={() => toggleAccount(ids, allChecked)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: allChecked }}
                accessibilityLabel={[name, sub, count].filter(Boolean).join(", ")}
              >
                {/* 체크 상자는 모양만 (누르기·읽기는 줄 전체가 맡음) */}
                <CheckSlot pointerEvents="none" importantForAccessibility="no-hide-descendants">
                  <Checkbox checked={allChecked} onChange={() => {}} label="" />
                </CheckSlot>
                <LogoSlot>
                  <AppLogo app={account.app} />
                </LogoSlot>
                <Texts>
                  <NameLine>
                    <Name numberOfLines={1}>{name}</Name>
                    <Count>{count}</Count>
                  </NameLine>
                  {sub ? <Sub numberOfLines={1}>{sub}</Sub> : null}
                </Texts>
              </AccountRow>
              {messages.length > 0 && (
                <Originals>
                  {messages.map(m => {
                    const checked = !unchecked.has(m.id);
                    return (
                      <MessageRow
                        key={m.id}
                        testID="saved-raw-message"
                        onPress={() => toggleMessage(m.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                        accessibilityLabel={m.text}
                      >
                        <CheckSlot
                          pointerEvents="none"
                          importantForAccessibility="no-hide-descendants"
                        >
                          <Checkbox checked={checked} onChange={() => {}} label="" />
                        </CheckSlot>
                        <TailGap />
                        <RawBubble text={m.text} />
                      </MessageRow>
                    );
                  })}
                </Originals>
              )}
            </Group>
          );
        })
      )}
    </Wrapper>
  );
};

const Wrapper = styled.View`
  padding-bottom: 24px;
`;

// 연결 계정 탭 "연결된 계정"과 같은 자리 (하위 탭 아래 약 22 · 왼쪽 30)
const SectionTitle = styled.Text`
  margin-top: 22px;
  padding: 0px 30px;
  ${({ theme }) => theme.fonts.titleSubsection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Group = styled.View``;

// 시안: 상자 위·아래로 로고까지 약 18 → 줄 높이 72
const AccountRow = styled.Pressable`
  min-height: 72px;
  flex-direction: row;
  align-items: center;
  padding: 0px 30px 0px 29px;
`;

// Checkbox의 빈 라벨 자리(gap)는 잘라 체크 상자 20만
const CheckSlot = styled.View`
  width: 20px;
  overflow: hidden;
`;

const LogoSlot = styled.View`
  margin-left: 15px;
`;

const Texts = styled.View`
  flex: 1;
  margin-left: 14px;
  gap: 3px;
`;

const NameLine = styled.View`
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

// TODO(Figma 스타일 확인): 이름 약 14 Bold → titleCard 14/20 (연결 계정 줄 앱 이름과 같음)
const Name = styled.Text`
  flex: 1;
  ${({ theme }) => theme.fonts.titleCard};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

// TODO(Figma 스타일 확인): 개수 약 11 → captionSmall 11/16
const Count = styled.Text`
  ${({ theme }) => theme.fonts.captionSmall};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// TODO(Figma 스타일 확인): 전화번호·이름 약 12 → captionRegular 12/17
const Sub = styled.Text`
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 연락 상세 원문 확인하기(SummaryBlock)와 같은 상자·말풍선(RawBubble), 말풍선 앞에 체크
const Originals = styled.View`
  margin: 0px 16px;
  padding: 20px;
  gap: 5px;
  border-radius: 20px;
  background-color: ${({ theme }) => theme.colors.feedbackInfoBg};
`;

// 체크 20 → 5 → 꼬리 9 → 말풍선
const MessageRow = styled.Pressable`
  flex-direction: row;
  align-items: center;
`;

const TailGap = styled.View`
  width: 5px;
`;

export default SavedRawMessagesPanel;
