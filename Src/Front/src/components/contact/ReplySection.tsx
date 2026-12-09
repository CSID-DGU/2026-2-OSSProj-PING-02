import styled from "styled-components/native";
import { Button } from "@core/ui/button";
import { TextArea } from "@core/ui/field";
import { CopyIcon } from "@core/ui/icon";
import HelpRow from "@components/home/HelpRow";
import ReplyProgress from "@components/contact/ReplyProgress";
import writeImage from "@assets/img/home/malssi-mode-write.png";
import {
  STANCE_DESCRIPTION,
  STANCE_OPTIONS,
  TONE_OPTIONS,
} from "@constants/contact";
import type { HelpMode } from "@constants/homeHelp";
import type { ReplyFlow } from "@hooks/useReplyFlow";

// 05 연락 D03 "답장하기" 구역 (시안 ÷2)
// 제목 "답장하기"(16/22 Bold) 좌 26 → 단계마다 내용
// - 단계 질문 titleSection 14/20 · 선택 상자는 홈 도움 수준 줄(HelpRow)과 같은 모양(labelForm 13/18 + captionRegular 12/17)
//   고르면 바로 다음 단계로
// - 완성 답장 후보: 후보마다 오른쪽 갈색 말풍선(captionRegular). 기본은 후보1
// - 버튼: 도움 수준별 (Figma "Frame" 표)
//   추천 선택(오늘은 미루기·아직 안 고름 포함): 선택한 답장 복사하기 / 선택한 답장 수정하기
//   추천 수정: 선택한 답장 수정하기 / 직접 답장 쓰기
//   직접 쓰기: 처음부터 직접 쓰기 상자 + 작성 완료 (복사는 상자 안 아이콘)
// "선택한 답장 복사하기"·"수정 완료"·"작성 완료"는 onSend → 부모가 보내기 팝업을 띄움
// 시작 단계 맨 아래 "이번에는 답장하지 않기"(Figma D03 405:9102 "Action / 취소", #143): onSkip이 있을 때만 (1:1 세션 카드)
//   328×44 가운데 글자 11/20 Medium textSecondary → 가장 가까운 토큰 labelLink 11/17 (TODO(Figma 스타일 확인): 행간 20)
export type ReplySendKind = "selected" | "edited" | "written";

interface ReplySectionProps {
  flow: ReplyFlow;
  mode: HelpMode | null;
  startLabel: string;
  onDefer: () => void;
  onCopy: (text: string) => void;
  onSend: (text: string, kind: ReplySendKind) => void;
  // 이 연락(세션)은 답장하지 않고 넘김 (#143)
  onSkip?: () => void;
  // 같은 화면에 세션 카드가 여러 개일 때 버튼을 구분해 읽어 줄 이름 (예: "오후 3:20 연락")
  accessibilityContext?: string;
}

const ReplySection = ({
  flow,
  mode,
  startLabel,
  onDefer,
  onCopy,
  onSend,
  onSkip,
  accessibilityContext,
}: ReplySectionProps) => {
  const { step } = flow;
  const hint = accessibilityContext ? `${accessibilityContext}, ` : "";

  const title = (
    <Title accessibilityRole="header">답장하기</Title>
  );

  if (step.kind === "start") {
    return (
      <Section>
        {title}
        <Actions $top={9}>
          <Button
            fullWidth
            typo="labelButtonCompact"
            onPress={flow.start}
            accessibilityLabel={`${hint}${startLabel}`}
          >
            {startLabel}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            typo="labelButtonCompact"
            onPress={onDefer}
            accessibilityLabel={`${hint}나중에 답하기`}
          >
            나중에 답하기
          </Button>
          {onSkip && (
            <Skip
              onPress={onSkip}
              accessibilityRole="button"
              accessibilityLabel={`${hint}이번에는 답장하지 않기`}
              hitSlop={2}
            >
              <SkipText>이번에는 답장하지 않기</SkipText>
            </Skip>
          )}
        </Actions>
      </Section>
    );
  }

  if (step.kind === "stance" || step.kind === "tone") {
    const isStance = step.kind === "stance";
    const options = isStance
      ? STANCE_OPTIONS.map(o => ({
          value: o.value,
          title: o.label,
          description: STANCE_DESCRIPTION[o.value],
        }))
      : TONE_OPTIONS.map(o => ({
          value: o.value,
          title: o.label,
          description:
            step.candidates.find(c => c.tone === o.value)?.text ?? "",
        })).filter(o => o.description);
    return (
      <Section>
        {title}
        <Question accessibilityRole="header">
          {isStance ? "어떻게 답하고 싶으세요?" : "어떤 말투로 전할까요?"}
        </Question>
        <List accessibilityRole="radiogroup">
          {options.map((o, i) => (
            <HelpRow
              key={o.value}
              title={o.title}
              description={o.description}
              selected={step.selected === o.value}
              divider={i < options.length - 1}
              onPress={() =>
                step.kind === "stance"
                  ? flow.chooseStance(o.value as typeof STANCE_OPTIONS[number]["value"])
                  : flow.chooseTone(o.value as typeof TONE_OPTIONS[number]["value"])
              }
            />
          ))}
        </List>
      </Section>
    );
  }

  if (step.kind === "candidates") {
    const selected = step.candidates[step.selectedIndex];
    const editMode = mode === "edit";
    return (
      <Section>
        {title}
        {/* TODO(Figma 스타일 확인): 단계 설명은 가장 가까운 captionRegular 12/17 */}
        <Description>
          {`${step.stance ? "선택한 입장과 말투에" : "선택한 말투에"} 맞는 답장 ${
            step.candidates.length
          }개가 준비됐어요.`}
        </Description>
        <List accessibilityRole="radiogroup">
          {step.candidates.map((c, i) => (
            <CandidateSlot
              key={c.id}
              $divider={i < step.candidates.length - 1}
            >
              <CandidatePress
                onPress={() => flow.selectCandidate(i)}
                accessibilityRole="radio"
                accessibilityState={{ selected: i === step.selectedIndex }}
                accessibilityLabel={`후보${i + 1}, ${c.text}`}
                $selected={i === step.selectedIndex}
              >
                {/* TODO(Figma 스타일 확인): "후보1"은 가장 가까운 captionRegular 12/17 */}
                <CandidateLabel>{`후보${i + 1}`}</CandidateLabel>
                <BubbleRow>
                  <Bubble>
                    <BubbleText>{c.text}</BubbleText>
                  </Bubble>
                  <Tail />
                </BubbleRow>
              </CandidatePress>
            </CandidateSlot>
          ))}
        </List>
        <Actions $top={12}>
          <Button
            fullWidth
            typo="labelButtonCompact"
            onPress={() =>
              editMode ? flow.editSelected() : onSend(selected.text, "selected")
            }
          >
            {editMode ? "선택한 답장 수정하기" : "선택한 답장 복사하기"}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            typo="labelButtonCompact"
            onPress={editMode ? flow.writeMyself : flow.editSelected}
          >
            {editMode ? "직접 답장 쓰기" : "선택한 답장 수정하기"}
          </Button>
        </Actions>
      </Section>
    );
  }

  if (step.kind === "edit") {
    const write = step.source === "write";
    const empty = !step.text.trim();
    const label = write ? "직접 답장 작성하기" : "선택한 답장";
    return (
      <Section>
        {title}
        {/* TODO(Figma 스타일 확인): 가장 가까운 captionRegular 12/17 */}
        <Description $left={34}>
          {write
            ? "보낼 답장을 처음부터 직접 작성해보세요."
            : "추천 답장을 내 말로 다듬어보세요."}
        </Description>
        <EditBox>
          <TextArea
            label={label}
            accessibilityLabel="답장 내용"
            value={step.text}
            onChangeText={flow.setText}
            maxLength={500}
            minHeight={118}
            typo="bodyReply"
          >
            <CopyButton
              onPress={() => onCopy(step.text)}
              disabled={empty}
              accessibilityRole="button"
              accessibilityLabel="답장 복사하기"
              accessibilityState={{ disabled: empty }}
              hitSlop={16}
            >
              <CopyIcon />
            </CopyButton>
          </TextArea>
        </EditBox>
        <Actions $top={10}>
          <Button
            fullWidth
            typo="labelButtonCompact"
            disabled={empty}
            accessibilityHint={empty ? "내용을 적으면 누를 수 있어요" : undefined}
            onPress={() => onSend(step.text, write ? "written" : "edited")}
          >
            {write ? "작성 완료" : "수정 완료"}
          </Button>
          {/* 처음부터 직접 쓰기(도움 수준 "직접 쓰기")일 때만: 시안에 없는 자리라 텍스트 버튼으로 작게 (팀 확정)
              TODO(디자이너 공유) */}
          {!flow.canGoBack && (
            <Button variant="text" onPress={onDefer}>
              나중에 답하기
            </Button>
          )}
        </Actions>
      </Section>
    );
  }

  // 미완료·실패: 같은 그림·막대·문구 (디자이너 확인)
  // 막대(#189)는 두 상태에서 같은 자리의 같은 컴포넌트라, 실패하면 그 자리에서 멈추고 다시 시도하면 0부터
  const failed = step.kind === "failed";
  const finishing = step.kind === "loading" && !!step.finishing;
  return (
    <Section>
      {title}
      <Waiting>
        {/* TODO(에셋): 답장 준비 그림. 지금은 홈 "직접 쓰기" 캐릭터 */}
        <WaitingImage source={writeImage} accessible={false} />
        <ReplyProgress
          paused={failed}
          done={finishing}
          onDone={flow.finishLoading}
        />
        {/* TODO(Figma 스타일 확인): 가장 가까운 bodySmall 13/19 */}
        <WaitingText accessibilityLiveRegion="polite">
          아직 말씨가 답장을 준비하고 있어요.
        </WaitingText>
      </Waiting>
      <Actions $top={19}>
        {failed ? (
          <>
            <Button fullWidth typo="labelButtonCompact" onPress={flow.retry}>
              다시 시도하기
            </Button>
            <Button
              variant="secondary"
              fullWidth
              typo="labelButtonCompact"
              onPress={flow.writeMyself}
            >
              직접 답장 쓰기
            </Button>
          </>
        ) : (
          <Button
            fullWidth
            typo="labelButtonCompact"
            onPress={flow.writeMyself}
          >
            직접 답장 쓰기
          </Button>
        )}
      </Actions>
    </Section>
  );
};

const Section = styled.View``;

const Title = styled.Text`
  padding-left: 26px;
  ${({ theme }) => theme.fonts.titleHomeSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Question = styled.Text`
  margin-top: 13px;
  padding-left: 26px;
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Description = styled.Text<{ $left?: number }>`
  margin-top: 5px;
  padding-left: ${({ $left }) => $left ?? 26}px;
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 선택 줄 첫 칸 위 여백(12)이 질문과 겹쳐 보이지 않게 조금 당김
const List = styled.View`
  margin-top: -4px;
  padding: 0px 26px;
`;

const Actions = styled.View<{ $top: number }>`
  gap: 5px;
  margin-top: ${({ $top }) => $top}px;
  padding: 0px 20px;
`;

// 후보 한 칸: 홈 도움 수준 줄과 같은 여백(위 12 · 아래 11 + 구분선)
const CandidateSlot = styled.View<{ $divider: boolean }>`
  padding: 12px 0px ${({ $divider }) => ($divider ? 11 : 0)}px;
  border-bottom-width: ${({ $divider }) => ($divider ? 1 : 0)}px;
  border-bottom-color: ${({ theme }) => theme.colors.borderDefault};
`;

const CandidatePress = styled.Pressable<{ $selected: boolean }>`
  gap: 9px;
  padding: 15px 16px;
  border-radius: 20px;
  background-color: ${({ theme, $selected }) =>
    $selected ? theme.colors.stateSelectedBg : "transparent"};
`;

const CandidateLabel = styled.Text`
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const BubbleRow = styled.View`
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
`;

const Bubble = styled.View`
  flex-shrink: 1;
  padding: 10px 17px;
  border-radius: 16px;
  background-color: ${({ theme }) => theme.colors.actionPrimaryBg};
`;

const BubbleText = styled.Text`
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.actionPrimaryText};
`;

// 말풍선 오른쪽 꼬리 (세모)
const Tail = styled.View`
  width: 0px;
  height: 0px;
  border-top-width: 5px;
  border-bottom-width: 5px;
  border-left-width: 9px;
  border-top-color: transparent;
  border-bottom-color: transparent;
  border-left-color: ${({ theme }) => theme.colors.actionPrimaryBg};
`;

const EditBox = styled.View`
  margin-top: 10px;
  padding: 0px 16px;
`;

// 상자 오른쪽 위 복사 아이콘 (라벨과 같은 줄)
const CopyButton = styled.Pressable`
  position: absolute;
  top: 15px;
  right: 17px;
  width: 20px;
  height: 20px;
  justify-content: center;
  align-items: center;
`;

// "이번에는 답장하지 않기": 버튼 아래 5 → 높이 44(+hitSlop 2 = 48dp), 가로는 버튼 영역(20) 밖까지 328
const Skip = styled.Pressable`
  height: 44px;
  margin: 0px -4px;
  justify-content: center;
  align-items: center;
`;

const SkipText = styled.Text`
  ${({ theme }) => theme.fonts.labelLink};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 그림 → 22 → 막대 → 12 → 문구 (Figma D03 미완료)
const Waiting = styled.View`
  align-items: center;
  margin-top: 16px;
`;

const WaitingImage = styled.Image`
  width: 80px;
  height: 80px;
  margin-bottom: 22px;
`;

const WaitingText = styled.Text`
  margin-top: 12px;
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export default ReplySection;
