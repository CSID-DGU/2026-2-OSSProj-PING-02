import { AccessibilityInfo, StyleSheet } from "react-native";
import ReactTestRenderer from "react-test-renderer";
import { MalssiatProvider } from "../src/core";
import ReplyProgress, { progressAt } from "../src/components/contact/ReplyProgress";
import { colors } from "../src/core/styles/colors";

// 05 연락 D03 답장 준비 막대 (#189): 시간에 따라 차오르는 예상치, 멈춤·다시 시작·완료·애니메이션 줄이기
type Props = React.ComponentProps<typeof ReplyProgress>;

const mockReduceMotion = (enabled: boolean) => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(enabled);
  jest
    .spyOn(AccessibilityInfo, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() }) as never);
};

const bar = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.find(
    n => typeof n.type === "string" && n.props.accessibilityRole === "progressbar"
  );

const valueOf = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  bar(renderer).props.accessibilityValue.now as number;

const tree = (props: Props) => (
  <MalssiatProvider>
    <ReplyProgress {...props} />
  </MalssiatProvider>
);

const render = async (props: Props = {}) => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(tree(props));
  });
  return renderer;
};

const advance = async (ms: number) => {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

// 이 컴포넌트가 건 타이머(setInterval)만 셈. jest.getTimerCount()는 Provider·React가 건 타이머까지 세서 쓰지 않음
let active: Set<unknown>;
const trackIntervals = () => {
  active = new Set();
  const set = globalThis.setInterval;
  const clear = globalThis.clearInterval;
  jest.spyOn(globalThis, "setInterval").mockImplementation(((fn: () => void, ms?: number) => {
    const id = set(fn, ms);
    active.add(id);
    return id;
  }) as typeof setInterval);
  jest.spyOn(globalThis, "clearInterval").mockImplementation(((id?: Parameters<typeof clearInterval>[0]) => {
    active.delete(id);
    clear(id);
  }) as typeof clearInterval);
};
const timerCount = () => active.size;

beforeEach(() => {
  jest.useFakeTimers();
  trackIntervals();
  mockReduceMotion(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("ReplyProgress", () => {
  test("곡선: 3초 약 44% · 6초 약 66% · 10초 약 80%, 90%를 넘지 않음", () => {
    expect(progressAt(0)).toBe(0);
    expect(Math.round(progressAt(3000) * 100)).toBe(44);
    expect(Math.round(progressAt(6000) * 100)).toBe(66);
    expect(Math.round(progressAt(10000) * 100)).toBe(80);
    expect(progressAt(10 * 60_000)).toBeLessThanOrEqual(0.9);
  });

  test("시간이 지나면 값이 늘고 90%를 넘지 않는다", async () => {
    const r = await render();
    expect(valueOf(r)).toBe(0);
    await advance(3000);
    const at3 = valueOf(r);
    expect(at3).toBeGreaterThanOrEqual(40);
    expect(at3).toBeLessThanOrEqual(46);
    await advance(3000);
    expect(valueOf(r)).toBeGreaterThan(at3);
    await advance(120_000);
    expect(valueOf(r)).toBeLessThanOrEqual(90);
    expect(valueOf(r)).toBeGreaterThanOrEqual(89);
  });

  test("paused면 그 자리에서 멈추고, 다시 시작하면 0부터", async () => {
    const r = await render();
    await advance(6000);
    const stopped = valueOf(r);
    expect(stopped).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => r.update(tree({ paused: true })));
    await advance(10_000);
    expect(valueOf(r)).toBe(stopped);
    await ReactTestRenderer.act(async () => r.update(tree({ paused: false })));
    expect(valueOf(r)).toBe(0);
    await advance(3000);
    expect(valueOf(r)).toBeGreaterThan(0);
    expect(valueOf(r)).toBeLessThan(stopped);
  });

  test("done이면 약 250ms 안에 100%가 되고 onDone을 한 번 부른다", async () => {
    const onDone = jest.fn();
    const r = await render({ onDone });
    await advance(3000);
    await ReactTestRenderer.act(async () => r.update(tree({ done: true, onDone })));
    await advance(100);
    expect(onDone).not.toHaveBeenCalled();
    expect(valueOf(r)).toBeLessThan(100);
    await advance(200);
    expect(valueOf(r)).toBe(100);
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(timerCount()).toBe(0);
  });

  test("애니메이션 줄이기면 50%로 고정, done이면 바로 onDone", async () => {
    mockReduceMotion(true);
    const onDone = jest.fn();
    const r = await render({ onDone });
    expect(valueOf(r)).toBe(50);
    await advance(10_000);
    expect(valueOf(r)).toBe(50);
    expect(timerCount()).toBe(0);
    await ReactTestRenderer.act(async () => r.update(tree({ done: true, onDone })));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test("언마운트하면 남은 타이머가 없다", async () => {
    const r = await render();
    await advance(1000);
    expect(timerCount()).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => r.unmount());
    expect(timerCount()).toBe(0);
  });

  test("채우는 중에 언마운트해도 타이머가 남지 않고 onDone을 부르지 않는다", async () => {
    const onDone = jest.fn();
    const r = await render({ onDone });
    await ReactTestRenderer.act(async () => r.update(tree({ done: true, onDone })));
    await ReactTestRenderer.act(async () => r.unmount());
    expect(timerCount()).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  test("스크린리더는 숫자 없이 '답장 준비 중'으로 읽는다", async () => {
    const r = await render();
    await advance(3000);
    const { accessibilityLabel, accessibilityValue } = bar(r).props;
    expect(accessibilityLabel).toBe("답장 준비 중");
    expect(accessibilityValue.text).toBe("답장 준비 중");
    expect(`${accessibilityLabel} ${accessibilityValue.text}`).not.toMatch(/\d|%/);
  });

  test("Figma D03: 높이 9 · 모서리 4.5 · 바탕 surfaceBrown · 막대 brandSeed", async () => {
    const r = await render();
    const track = StyleSheet.flatten(bar(r).props.style);
    expect(track.height).toBe(9);
    expect(track.borderRadius).toBe(4.5);
    expect(track.backgroundColor).toBe(colors.surfaceBrown);
    const [fillNode] = bar(r).findAll(n => typeof n.type === "string" && n !== bar(r));
    const fill = StyleSheet.flatten(fillNode.props.style);
    expect(fill.backgroundColor).toBe(colors.brandSeed);
  });
});
