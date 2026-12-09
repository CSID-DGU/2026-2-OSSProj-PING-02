import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import styled from "styled-components/native";
import ProgressBar from "@components/onboarding/ProgressBar";

// 05 연락 D03 답장 준비 막대 (#189, Figma "D03 / 답장 생성 미완료·실패")
// 너비 222 · 높이 9 · 막대 brandSeed · 바탕 surfaceBrown, 가운데
// 서버가 진행률을 주지 않아서 시간에 따라 차오르는 예상치: p(t) = 0.9 × (1 − e^(−t/4.5초))
//   3초 약 44% · 6초 약 66% · 10초 약 80% · 그 뒤 90% 근처에서 기다림 (로컬 실측 2.8초·5.9초 기준)
// - paused(실패): 그 자리에서 멈춤. 다시 false가 되면(다시 시도) 0부터
// - done: 약 250ms 동안 100%까지 채우고 onDone 한 번
// - 애니메이션 줄이기 설정이면 50%로 고정, done이면 바로 onDone
// 숫자(%)는 보이지도 읽지도 않음 (팀 P0: 진행률 숫자 없이)
interface ReplyProgressProps {
  paused?: boolean;
  done?: boolean;
  onDone?: () => void;
}

const LIMIT = 0.9;
const TAU_MS = 4500;
const TICK_MS = 100;
const FILL_MS = 250;
const FILL_TICK_MS = 25;
const REDUCED_VALUE = 0.5;
const LABEL = "답장 준비 중";

export const progressAt = (elapsedMs: number) =>
  LIMIT * (1 - Math.exp(-Math.max(elapsedMs, 0) / TAU_MS));

const ReplyProgress = ({ paused = false, done = false, onDone }: ReplyProgressProps) => {
  const [value, setValue] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const valueRef = useRef(0);
  valueRef.current = value;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneCalled = useRef(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (alive) setReduceMotion(enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", enabled => {
      if (alive) setReduceMotion(enabled);
    });
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  // 차오르기: 시작할 때(처음·다시 시도)마다 0부터. 멈추거나 끝나면 타이머 없음
  useEffect(() => {
    if (paused || done || reduceMotion) return;
    const start = Date.now();
    setValue(0);
    const timer = setInterval(() => setValue(progressAt(Date.now() - start)), TICK_MS);
    return () => clearInterval(timer);
  }, [paused, done, reduceMotion]);

  // 끝: 지금 값에서 100%까지 채운 뒤 onDone 한 번
  useEffect(() => {
    if (!done) {
      doneCalled.current = false;
      return;
    }
    const finish = () => {
      if (doneCalled.current) return;
      doneCalled.current = true;
      onDoneRef.current?.();
    };
    if (reduceMotion) {
      finish();
      return;
    }
    const from = valueRef.current;
    const start = Date.now();
    const timer = setInterval(() => {
      const t = Math.min((Date.now() - start) / FILL_MS, 1);
      setValue(from + (1 - from) * t);
      if (t >= 1) {
        clearInterval(timer);
        finish();
      }
    }, FILL_TICK_MS);
    return () => clearInterval(timer);
  }, [done, reduceMotion]);

  return (
    <Wrapper>
      <ProgressBar
        value={reduceMotion ? (done ? 1 : REDUCED_VALUE) : value}
        height={9}
        trackColor="surfaceBrown"
        accessibilityLabel={LABEL}
        accessibilityText={LABEL}
      />
    </Wrapper>
  );
};

const Wrapper = styled.View`
  align-self: center;
  width: 222px;
`;

export default ReplyProgress;
