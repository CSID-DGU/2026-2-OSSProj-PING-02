import { StyleSheet } from "react-native";
import ReactTestRenderer from "react-test-renderer";
import { MalssiatProvider } from "../src/core";
import { fontFamily, fonts } from "../src/core/styles/fonts";
import BrandLogo from "../src/components/auth/BrandLogo";
import { INTRO_PAGES } from "../src/components/onboarding/IntroPages";
import type { Instance } from "../test-utils/app";

// #127 조선굴림체: Brand/Logo·Brand/Accent(+ 디자인 시스템에 적힌 홈 로고·일정 날짜 예외)만 조선굴림체, 나머지는 Pretendard

const render = async (element: React.ReactElement) => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<MalssiatProvider>{element}</MalssiatProvider>);
  });
  return renderer;
};

// 글자가 text인 Text의 펼친 스타일
const styleOf = (root: Instance, text: string) => {
  const node = root.find(n => typeof n.type === "string" && n.props.children === text);
  return StyleSheet.flatten(node.props.style);
};

const familyOf = (token: unknown) => {
  const match = /font-family:\s*([^;]+);/.exec((token as string[]).join(""));
  return match?.[1].trim();
};

describe("#127 조선굴림체 글자 토큰", () => {
  test("조선굴림체는 브랜드 토큰에만, 나머지는 모두 Pretendard", () => {
    const brand = Object.entries(fonts)
      .filter(([, token]) => familyOf(token) === fontFamily.brand)
      .map(([key]) => key)
      .sort();
    expect(brand).toEqual(
      ["brandAccent", "brandDateDay", "brandDateMonth", "brandHomeLogo", "brandLogo"].sort()
    );
    for (const [key, token] of Object.entries(fonts)) {
      if (brand.includes(key)) continue;
      expect(familyOf(token)).toMatch(/^Pretendard-/);
    }
  });

  test("로고 \"말씨앗\"은 Brand/Logo 28/36", async () => {
    const renderer = await render(<BrandLogo />);
    expect(styleOf(renderer.root, "말씨앗")).toMatchObject({
      fontFamily: "ChosunGu",
      fontSize: 28,
      lineHeight: 36,
    });
  });

  test("02-2 서비스 소개 번호 줄은 Brand/Accent 14/20, 설명·말풍선은 Pretendard", async () => {
    const PageReply = INTRO_PAGES[1];
    const renderer = await render(<PageReply />);
    expect(styleOf(renderer.root, "❶ 질문은 수락 · 거절 · 보류")).toMatchObject({
      fontFamily: "ChosunGu",
      fontSize: 14,
      lineHeight: 20,
    });
    expect(styleOf(renderer.root, "오늘은 조금 어려울 것 같아. 다음에 보자.").fontFamily).toBe(
      "Pretendard-Regular"
    );
  });
});
