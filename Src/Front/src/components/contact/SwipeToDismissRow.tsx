import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Animated,
  PanResponder,
  StyleSheet,
  type AccessibilityActionEvent,
} from "react-native";
import styled, { useTheme } from "styled-components/native";
import { TrashIcon } from "@core/ui/icon";

// #170 연락 목록 줄을 왼쪽으로 밀면 오른쪽에 쓰레기통 버튼 → 누르면 목록에서 치움
// RN 기본 PanResponder + Animated (패키지 설치·네이티브 빌드 없이). TODO(다음 APK 빌드 때 검토): gesture-handler Swipeable
// - 세로 스크롤이 먼저: 가로로 확실히 밀 때만(가로 12 넘고 세로의 2배 넘게) 잡음
// - 한 줄만 열림: 열린 줄은 목록(부모)이 open으로 정함
// - 길게 누르기로도 열고 닫음, 스크린리더는 "목록에서 치우기" 동작으로 바로 치움
// - 쓰레기통 칸: 시안 없음 → 줄 높이(72)만큼 정사각, 연한 빨강 바탕(Button danger와 같은 색) + 빨간 아이콘
export const DISMISS_ACTION_WIDTH = 72;
const START_DX = 12;
const OPEN_VELOCITY = 0.5;

export interface SwipeRowControls {
  // 줄을 길게 눌렀을 때 (열고 닫기)
  onLongPress: () => void;
  // 열린 줄을 누르면 대화로 들어가지 않고 닫기만. true면 이번 누르기는 닫는 데 씀
  consumePress: () => boolean;
  accessibilityActions: { name: string; label: string }[];
  onAccessibilityAction: (event: AccessibilityActionEvent) => void;
}

interface SwipeToDismissRowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDismiss: () => void;
  children: (controls: SwipeRowControls) => ReactNode;
}

const SwipeToDismissRow = ({ open, onOpenChange, onDismiss, children }: SwipeToDismissRowProps) => {
  const theme = useTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const openRef = useRef(open);
  openRef.current = open;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const animateTo = (toValue: number) =>
    Animated.spring(translateX, {
      toValue,
      useNativeDriver: true,
      bounciness: 0,
      speed: 20,
    }).start();

  // 부모가 다른 줄을 열면 이 줄은 닫힘
  useEffect(() => {
    animateTo(open ? -DISMISS_ACTION_WIDTH : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > START_DX && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderGrant: () => translateX.stopAnimation(),
        onPanResponderMove: (_, g) => {
          const base = openRef.current ? -DISMISS_ACTION_WIDTH : 0;
          translateX.setValue(Math.min(0, Math.max(-DISMISS_ACTION_WIDTH, base + g.dx)));
        },
        onPanResponderRelease: (_, g) => {
          const base = openRef.current ? -DISMISS_ACTION_WIDTH : 0;
          const x = base + g.dx;
          const next = g.vx < -OPEN_VELOCITY || (g.vx <= OPEN_VELOCITY && x < -DISMISS_ACTION_WIDTH / 2);
          animateTo(next ? -DISMISS_ACTION_WIDTH : 0);
          onOpenChangeRef.current(next);
        },
        onPanResponderTerminate: () => {
          animateTo(openRef.current ? -DISMISS_ACTION_WIDTH : 0);
        },
        // 가로로 미는 중에는 목록이 가져가지 않게
        onPanResponderTerminationRequest: () => false,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const controls: SwipeRowControls = {
    onLongPress: () => onOpenChange(!open),
    consumePress: () => {
      if (!openRef.current) return false;
      onOpenChange(false);
      return true;
    },
    accessibilityActions: [{ name: "dismiss", label: "목록에서 치우기" }],
    onAccessibilityAction: event => {
      if (event.nativeEvent.actionName === "dismiss") onDismiss();
    },
  };

  return (
    <Wrap>
      <ActionSlot
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        accessibilityElementsHidden={!open}
      >
        <TrashButton
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="목록에서 치우기"
          disabled={!open}
        >
          <TrashIcon size={22} color={theme.colors.feedbackDangerText} />
        </TrashButton>
      </ActionSlot>
      <Animated.View
        style={[
          styles.front,
          // 뒤의 쓰레기통이 비치지 않게 앞면은 목록 바탕색
          { backgroundColor: theme.colors.surfaceDefault, transform: [{ translateX }] },
        ]}
        {...responder.panHandlers}
      >
        {children(controls)}
      </Animated.View>
    </Wrap>
  );
};

const styles = StyleSheet.create({ front: { flex: 1 } });

const Wrap = styled.View`
  overflow: hidden;
  background-color: ${({ theme }) => theme.colors.surfaceDefault};
`;

const ActionSlot = styled.View`
  position: absolute;
  top: 0px;
  right: 0px;
  bottom: 0px;
  width: ${DISMISS_ACTION_WIDTH}px;
`;

const TrashButton = styled.Pressable`
  flex: 1;
  justify-content: center;
  align-items: center;
  background-color: ${({ theme }) => theme.colors.feedbackDangerBg};
`;

export default SwipeToDismissRow;
