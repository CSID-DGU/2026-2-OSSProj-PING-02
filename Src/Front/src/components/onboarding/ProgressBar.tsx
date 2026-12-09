import styled, { type DefaultTheme } from "styled-components/native";

// 가로 진행 막대 (Figma 08 연락처 불러오는 중: 높이 10 · 모서리 5 · 막대 brandSeed · 바탕 borderDefault)
// 높이·바탕색은 height·trackColor로 바꿀 수 있음 (05 연락 D03 답장 준비 막대는 9 · surfaceBrown, #189)
interface ProgressBarProps {
  value: number; // 0 ~ 1
  accessibilityLabel: string;
  accessibilityText?: string; // 스크린리더가 읽을 현재 값 (예: "45%")
  height?: number; // 막대 높이 (기본 10, 모서리는 높이의 절반)
  trackColor?: keyof DefaultTheme["colors"]; // 바탕 색 토큰 (기본 borderDefault)
}

const ProgressBar = ({
  value,
  accessibilityLabel,
  accessibilityText,
  height = 10,
  trackColor = "borderDefault",
}: ProgressBarProps) => {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);

  return (
    <Track
      $track={trackColor}
      style={{ height, borderRadius: height / 2 }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{
        min: 0,
        max: 100,
        now: percent,
        text: accessibilityText ?? `${percent}%`,
      }}
    >
      <Fill style={{ width: `${percent}%`, borderRadius: height / 2 }} />
    </Track>
  );
};

// 부모 너비를 가득 채움 (가로 줄에 넣을 때는 부모를 flex: 1로)
const Track = styled.View<{ $track: keyof DefaultTheme["colors"] }>`
  align-self: stretch;
  overflow: hidden;
  background-color: ${({ theme, $track }) => theme.colors[$track]};
`;

const Fill = styled.View`
  height: 100%;
  background-color: ${({ theme }) => theme.colors.brandSeed};
`;

export default ProgressBar;
