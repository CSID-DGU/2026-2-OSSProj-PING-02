import { AccessibilityInfo, Animated, StyleSheet } from "react-native";
import ReactTestRenderer from "react-test-renderer";
import { MalssiatProvider } from "../src/core";
import ReplyProgress, {
  riseEasing,
} from "../src/components/contact/ReplyProgress";
import { colors } from "../src/core/styles/colors";

// 05 연락 D03 답장 준비 막대 (#189): 시간에 따라 차오르는 예상치(Animated), 멈춤·다시 시작·완료·애니메이션 줄이기
type Props = React.ComponentProps<typeof ReplyProgress>;
type Instance = ReactTestRenderer.ReactTestInstance;

const WIDTH = 222;
// p(t) = 0.9 × (1 − e^(−t/4.5초))
const curve = (ms: number) => 0.9 * (1 - Math.exp(-ms / 4500));

let reduceMotion: Promise<boolean>;
const mockReduceMotion = (enabled: boolean) => {
  reduceMotion = Promise.resolve(enabled);
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockImplementation(() => reduceMotion);
  jest
    .spyOn(AccessibilityInfo, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() } as never));
};

// 이 컴포넌트가 시작한 애니메이션 중 아직 끝나거나 멈추지 않은 것
// Jest에는 네이티브 애니메이션 모듈이 없어 값이 JS로 바뀌지 않으므로, 테스트에서만 JS 드라이버로 돌림
let running: Set<object>;
const trackAnimations = () => {
  running = new Set();
  const timing = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => {
    expect(config.useNativeDriver).toBe(true);
    const animation = timing(value, { ...config, useNativeDriver: false });
    const start = animation.start.bind(animation);
    animation.start = (callback) => {
      running.add(animation);
      start((result) => {
        running.delete(animation);
        callback?.(result);
      });
    };
    return animation;
  });
};

const bar = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root.find(
    (n) =>
      typeof n.type === "string" && n.props.accessibilityRole === "progressbar"
  );
const fillOf = (r: ReactTestRenderer.ReactTestRenderer) =>
  bar(r).findAll(
    (n: Instance) => typeof n.type === "string" && n !== bar(r)
  )[0];

// 막대 값(0~1): 채움 막대를 왼쪽으로 민 만큼
const valueOf = (r: ReactTestRenderer.ReactTestRenderer) => {
  const style = StyleSheet.flatten(fillOf(r).props.style);
  const translateX =
    (style.transform as { translateX?: number }[] | undefined)?.find(
      (t) => t.translateX !== undefined
    )?.translateX ?? -WIDTH;
  return 1 + translateX / WIDTH;
};

const tree = (props: Props) => (
  <MalssiatProvider>
    <ReplyProgress {...props} />
  </MalssiatProvider>
);

const render = async (props: Props = {}) => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(tree(props));
  });
  return r;
};

const update = (r: ReactTestRenderer.ReactTestRenderer, props: Props) =>
  ReactTestRenderer.act(async () => r.update(tree(props)));

const advance = async (ms: number) => {
  // 프레임 단위로 나눠 진행 (Animated는 requestAnimationFrame마다 값을 바꿈)
  for (let left = ms; left > 0; left -= 100) {
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(Math.min(100, left));
    });
  }
};

beforeEach(() => {
  jest.useFakeTimers();
  trackAnimations();
  mockReduceMotion(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("ReplyProgress", () => {
  test("곡선: 20초 동안 p(t)를 0→1로 정규화, 끝은 90%", () => {
    expect(riseEasing(0)).toBe(0);
    expect(riseEasing(1)).toBeCloseTo(1, 10);
    // 3초 약 44% · 6초 약 66% · 10초 약 80% (정규화로 1% 남짓 높음)
    for (const ms of [3000, 6000, 10_000]) {
      const shown = 0.9 * riseEasing(ms / 20_000);
      expect(shown).toBeGreaterThanOrEqual(curve(ms));
      expect(shown - curve(ms)).toBeLessThan(0.015);
    }
  });

  test("시간이 지나면 값이 늘고 90%를 넘지 않는다", async () => {
    const r = await render();
    expect(valueOf(r)).toBe(0);
    await advance(3000);
    const at3 = valueOf(r);
    expect(at3).toBeGreaterThan(0.4);
    expect(at3).toBeLessThan(0.48);
    await advance(3000);
    expect(valueOf(r)).toBeGreaterThan(at3);
    await advance(30_000);
    expect(valueOf(r)).toBeCloseTo(0.9, 5);
    expect(running.size).toBe(0);
  });

  test("paused면 그 자리에서 멈추고, 다시 시작하면 0부터", async () => {
    const r = await render();
    await advance(6000);
    const stopped = valueOf(r);
    expect(stopped).toBeGreaterThan(0.5);
    await update(r, { paused: true });
    expect(running.size).toBe(0);
    await advance(10_000);
    expect(valueOf(r)).toBe(stopped);
    await update(r, { paused: false });
    expect(valueOf(r)).toBe(0);
    await advance(3000);
    expect(valueOf(r)).toBeGreaterThan(0);
    expect(valueOf(r)).toBeLessThan(stopped);
  });

  test("done이면 약 250ms 동안 100%까지 채우고 onDone을 한 번 부른다", async () => {
    const onDone = jest.fn();
    const r = await render({ onDone });
    await advance(3000);
    const before = valueOf(r);
    await update(r, { done: true, onDone });
    await advance(100);
    expect(onDone).not.toHaveBeenCalled();
    expect(valueOf(r)).toBeGreaterThan(before);
    expect(valueOf(r)).toBeLessThan(1);
    await advance(300);
    expect(valueOf(r)).toBe(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(running.size).toBe(0);
  });

  test("처음부터 done이면(채우는 중에 드러난 막대) 0에서 채우고 onDone", async () => {
    const onDone = jest.fn();
    await render({ done: true, onDone });
    await advance(400);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test("애니메이션 줄이기면 50%로 고정, done이면 바로 onDone", async () => {
    mockReduceMotion(true);
    const onDone = jest.fn();
    const r = await render({ onDone });
    expect(valueOf(r)).toBe(0.5);
    await advance(10_000);
    expect(valueOf(r)).toBe(0.5);
    expect(running.size).toBe(0);
    await update(r, { done: true, onDone });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test("설정을 읽기 전에는 0에서 기다린다", async () => {
    let answer!: (enabled: boolean) => void;
    reduceMotion = new Promise((resolve) => {
      answer = resolve;
    });
    const r = await render();
    await advance(2000);
    expect(valueOf(r)).toBe(0);
    expect(running.size).toBe(0);
    await ReactTestRenderer.act(async () => answer(true));
    expect(valueOf(r)).toBe(0.5);
  });

  test("언마운트하면 남은 애니메이션이 없다", async () => {
    const r = await render();
    await advance(1000);
    expect(running.size).toBe(1);
    await ReactTestRenderer.act(async () => r.unmount());
    expect(running.size).toBe(0);
  });

  test("채우는 중에 언마운트해도 애니메이션이 남지 않고 onDone을 부르지 않는다", async () => {
    const onDone = jest.fn();
    const r = await render({ onDone });
    await update(r, { done: true, onDone });
    await ReactTestRenderer.act(async () => r.unmount());
    await advance(1000);
    expect(running.size).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  test("스크린리더는 '답장 준비 중, 준비 중'으로 읽고 숫자 값은 넘기지 않는다", async () => {
    const r = await render();
    await advance(3000);
    const { accessibilityLabel, accessibilityValue } = bar(r).props;
    expect(accessibilityLabel).toBe("답장 준비 중");
    expect(accessibilityValue).toEqual({ text: "준비 중" });
  });

  test("Figma D03: 222×9 · 모서리 4.5 · 바탕 surfaceBrown · 막대 brandSeed", async () => {
    const r = await render();
    const track = StyleSheet.flatten(bar(r).props.style);
    expect(track.width).toBe(222);
    expect(track.height).toBe(9);
    expect(track.borderTopLeftRadius).toBe(4.5);
    expect(track.borderBottomRightRadius).toBe(4.5);
    expect(track.overflow).toBe("hidden");
    expect(track.backgroundColor).toBe(colors.surfaceBrown);
    const fill = StyleSheet.flatten(fillOf(r).props.style);
    expect(fill.width).toBe(222);
    expect(fill.borderTopLeftRadius).toBe(4.5);
    expect(fill.borderBottomRightRadius).toBe(4.5);
    expect(fill.backgroundColor).toBe(colors.brandSeed);
  });
});
