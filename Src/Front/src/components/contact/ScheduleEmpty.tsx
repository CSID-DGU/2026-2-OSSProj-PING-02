import styled, { useTheme } from "styled-components/native";
import { CalendarIcon, PlusIcon } from "@core/ui/icon";

// 05 연락 D03 관련 일정: 다가오는 일정이 없을 때 (Figma "1_1 연락_관련 일정 빈 상태")
// 달력 아이콘 · "아직 연결된 일정이 없어요" · 설명 · "+ 일정 추가"(테두리 알약)
interface ScheduleEmptyProps {
  name: string;
  onAdd: () => void;
}

const ScheduleEmpty = ({ name, onAdd }: ScheduleEmptyProps) => {
  const theme = useTheme();
  return (
    <Empty>
      <CalendarIcon size={28} color={theme.colors.iconDefault} />
      {/* TODO(Figma 스타일 확인): 가장 가까운 titleSection 14/20 · captionRegular 12/17 */}
      <EmptyTitle>아직 연결된 일정이 없어요</EmptyTitle>
      <EmptyBody>{`${name}님과 관련된 약속이나 기념일을\n추가해보세요.`}</EmptyBody>
      <Add
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel="일정 추가"
        hitSlop={8}
      >
        <PlusIcon size={14} color={theme.colors.textPrimary} />
        <AddText>일정 추가</AddText>
      </Add>
    </Empty>
  );
};

const Empty = styled.View`
  align-items: center;
  margin-top: 39px;
  gap: 8px;
`;

const EmptyTitle = styled.Text`
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const EmptyBody = styled.Text`
  text-align: center;
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 시안 약 95×33 알약 · 테두리 brown (TODO(Figma 스타일 확인): 테두리 borderStrong, 글자 bodySmall)
const Add = styled.Pressable`
  flex-direction: row;
  align-items: center;
  gap: 6px;
  height: 33px;
  padding: 0px 16px;
  margin-top: 2px;
  border-radius: 17px;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
`;

const AddText = styled.Text`
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export default ScheduleEmpty;
