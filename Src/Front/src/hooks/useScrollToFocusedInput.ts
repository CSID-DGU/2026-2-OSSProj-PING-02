import { useCallback, useEffect, useRef, type ComponentRef, type RefObject } from "react";
import { Keyboard, TextInput, type ScrollView } from "react-native";

type ScrollRef = ComponentRef<typeof ScrollView>;

// 입력칸 아래로 남겨 둘 여백 (TextArea 글자 수 줄·TextField 도움말이 함께 보이게)
export const FOCUSED_INPUT_MARGIN = 48;

interface Frame {
  y: number;
  height: number;
}

/**
 * 입력칸이 보이는 영역 아래에 가려져 있으면 스크롤할 위치, 이미 보이면 null.
 * - input·scroll: 화면 기준 위치(measureInWindow)
 * - contentY: 스크롤 내용 안에서 입력칸 위치(measureLayout)
 */
export const scrollTargetFor = (
  input: Frame,
  scroll: Frame,
  contentY: number,
  margin = FOCUSED_INPUT_MARGIN
): number | null => {
  const visibleBottom = scroll.y + scroll.height;
  if (input.y + input.height + margin <= visibleBottom) return null;
  // 입력칸이 영역보다 크면 입력칸 위쪽을 맞춤
  const fromBottom = contentY + input.height + margin - scroll.height;
  return Math.max(0, Math.min(contentY, fromBottom));
};

/**
 * 입력칸을 누르면 키보드 위로 자동 스크롤 (#158, #132 후속)
 * edge-to-edge라 KeyboardAvoidingView(padding)가 본문을 줄이는 건 키보드가 다 올라온 뒤여서,
 * 안드로이드가 포커스 때 맞춘 스크롤로는 입력칸이 줄어든 영역 아래(키보드 뒤)에 남음
 * → 키보드가 올라온 뒤·스크롤 영역 높이가 바뀔 때 포커스된 입력칸이 이 스크롤 안에 있고 가려졌으면 스크롤
 * 돌려주는 onLayout을 그 ScrollView에 넘길 것 (탭바가 숨으며 높이가 다시 바뀌어도 맞춤)
 */
export const useScrollToFocusedInput = (scrollRef: RefObject<ScrollRef | null>) => {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reveal = useCallback(() => {
    const scroll = scrollRef.current;
    const input = TextInput.State.currentlyFocusedInput();
    const inner = scroll?.getInnerViewRef();
    if (!scroll || !input || !inner) return;
    scroll.getNativeScrollRef()?.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
      input.measureInWindow((_ix, iy, _iw, ih) => {
        // 이 스크롤 안의 입력칸이 아니면(다른 화면·시트) measureLayout이 실패해서 아무것도 안 함
        input.measureLayout(
          inner,
          (_cx, cy) => {
            const y = scrollTargetFor({ y: iy, height: ih }, { y: sy, height: sh }, cy);
            if (y !== null) scroll.scrollTo({ y, animated: true });
          },
          () => {}
        );
      });
    });
  }, [scrollRef]);

  // 레이아웃이 끝난 다음에 재도록 한 박자 늦게
  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(reveal, 50);
  }, [reveal]);

  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", schedule);
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [schedule]);

  return useCallback(() => {
    if (Keyboard.isVisible()) schedule();
  }, [schedule]);
};
