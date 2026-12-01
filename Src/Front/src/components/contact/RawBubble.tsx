import styled from "styled-components/native";

// 원문 말풍선 (왼쪽 꼬리 + 노란 몸통): 연락 상세 원문 확인하기(SummaryBlock)·친구 저장된 원문(#151)이 같이 씀
// 줄(flex-direction: row) 안에 꼬리와 몸통이 차례로 들어감

// 말풍선 꼬리 폭. 단톡 보낸 사람 이름 줄도 이만큼 들여 말풍선 몸통과 맞춤
export const TAIL_WIDTH = 9;

export const RawBubble = ({ text }: { text: string }) => (
  <>
    <Tail />
    <Bubble>
      {/* TODO(Figma 스타일 확인): 가장 가까운 captionRegular 12/17 */}
      <BubbleText>{text}</BubbleText>
    </Bubble>
  </>
);

// 말풍선 왼쪽 꼬리 (세모)
const Tail = styled.View`
  width: 0px;
  height: 0px;
  border-top-width: 5px;
  border-bottom-width: 5px;
  border-right-width: ${TAIL_WIDTH}px;
  border-top-color: transparent;
  border-bottom-color: transparent;
  border-right-color: ${({ theme }) => theme.colors.brandSeed};
`;

const Bubble = styled.View`
  flex-shrink: 1;
  padding: 11px 14px;
  border-radius: 14px;
  background-color: ${({ theme }) => theme.colors.brandSeed};
`;

const BubbleText = styled.Text`
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export default RawBubble;
