import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";
import styled from "styled-components/native";

// 05 연락 D03 답장 준비 막대 (#189, Figma "D03 / 답장 생성 미완료·실패")
// 너비 222 · 높이 9 · 모서리 4.5 · 막대 brandSeed · 바탕 surfaceBrown, 가운데
// 서버가 진행률을 주지 않아서 시간에 따라 차오르는 예상치: p(t) = 0.9 × (1 − e^(−t/4.5초))
//   3초 약 44% · 6초 약 66% · 10초 약 80% · 20초에 90%에서 기다림 (로컬 실측 2.8초·5.9초 기준)
// - paused(실패): 그 자리에서 멈춤. 다시 false가 되면(다시 시도) 0부터
// - done: 지금 값에서 약 250ms 동안 100%까지 채우고 onDone 한 번
// - 애니메이션 줄이기 설정이면 50%로 고정, done이면 바로 onDone. 설정을 읽기 전에는 0에서 기다림
// 숫자(%)는 보이지도 읽지도 않음 (팀 P0: 진행률 숫자 없이)
// 부드럽게 움직이도록 Animated(네이티브 드라이버): 막대는 트랙 너비 그대로 두고 왼쪽으로 밀어(translateX) 가림
interface ReplyProgressProps {
  paused?: boolean;
  done?: boolean;
  onDone?: () => void;
}

const WIDTH = 222;
const HEIGHT = 9;
const LIMIT = 0.9;
const TAU_MS = 4500;
const RISE_MS = 20_000;
const FILL_MS = 250;
const REDUCED_VALUE = 0.5;

// p(t)를 RISE_MS 동안 0 → 1로 정규화한 곡선 (Animated.timing easing)
const RISE_END = 1 - Math.exp(-RISE_MS / TAU_MS);
export const riseEasing = (t: number) =>
  (1 - Math.exp((-RISE_MS * t) / TAU_MS)) / RISE_END;

type Motion = "unknown" | "full" | "reduce";

const ReplyProgress = ({
  paused = false,
  done = false,
  onDone,
}: ReplyProgressProps) => {
  const value = useRef(new Animated.Value(0)).current;
  const translateX = useRef(
    value.interpolate({ inputRange: [0, 1], outputRange: [-WIDTH, 0] })
  ).current;
  const [motion, setMotion] = useState<Motion>("unknown");
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneCalled = useRef(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (alive) setMotion(enabled ? "reduce" : "full");
      })
      .catch(() => {
        if (alive) setMotion("full");
      });
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (enabled) => {
        if (alive) setMotion(enabled ? "reduce" : "full");
      }
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!done) doneCalled.current = false;
    if (motion === "unknown") return;
    const finish = () => {
      if (doneCalled.current) return;
      doneCalled.current = true;
      onDoneRef.current?.();
    };
    if (motion === "reduce") {
      value.stopAnimation();
      value.setValue(REDUCED_VALUE);
      if (done) finish();
      return;
    }
    if (paused && !done) {
      value.stopAnimation();
      return;
    }
    if (!done) value.setValue(0);
    const animation = done
      ? Animated.timing(value, {
          toValue: 1,
          duration: FILL_MS,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      : Animated.timing(value, {
          toValue: LIMIT,
          duration: RISE_MS,
          easing: riseEasing,
          useNativeDriver: true,
        });
    animation.start(({ finished }) => {
      if (finished && done) finish();
    });
    return () => animation.stop();
  }, [motion, paused, done, value]);

  return (
    <Track
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="답장 준비 중"
      accessibilityValue={{ text: "준비 중" }}
    >
      <Fill style={{ transform: [{ translateX }] }} />
    </Track>
  );
};

const Track = styled.View`
  align-self: center;
  width: ${WIDTH}px;
  height: ${HEIGHT}px;
  border-radius: ${HEIGHT / 2}px;
  overflow: hidden;
  background-color: ${({ theme }) => theme.colors.surfaceBrown};
`;

const Fill = styled(Animated.View)`
  width: ${WIDTH}px;
  height: ${HEIGHT}px;
  border-radius: ${HEIGHT / 2}px;
  background-color: ${({ theme }) => theme.colors.brandSeed};
`;

export default ReplyProgress;
