import { Linking } from "react-native";
import { Toast } from "../src/core/ui/toast";
import { TERMS_URLS } from "../src/constants/terms";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { services, STORAGE_KEYS } from "../src/services";
import {
  findText,
  press,
  pressByRole,
  renderApp,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// #129 약관 전문 주소(GitHub Doc/terms)와 설정 "약관 보기"
const USER_ID = "mock-user-demo";
jest.setTimeout(20000);

const BASE = "https://github.com/CSID-DGU/2026-2-OSSProj-PING-02/blob/main/Doc/terms";

afterEach(() => jest.restoreAllMocks());

const openSettings = async () => {
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  const root = await renderApp();
  await waitForText(root, "오늘의 도움 수준");
  await pressByRole(root, "tab", "설정");
  await waitForText(root, "내 계정");
  return root;
};

const toastIcon = (root: Instance, message: string) =>
  root.findAll(n => n.type === Toast && n.props.message === message).at(-1)?.props.icon;

describe("#129 약관 주소", () => {
  test("약관 3개는 저장소 Doc/terms 문서의 GitHub 주소 (mock 약관 목록도 같음)", async () => {
    expect(TERMS_URLS).toEqual({
      SERVICE: `${BASE}/service.md`,
      PRIVACY: `${BASE}/privacy.md`,
      AI_TRANSFER: `${BASE}/ai-transfer.md`,
    });
    const terms = await services.auth.getTerms();
    expect(Object.fromEntries(terms.map(t => [t.type, t.url]))).toEqual(TERMS_URLS);
  });
});

describe("#129 설정 약관 보기", () => {
  test("데이터 및 개인정보 묶음의 약관 보기 → 약관 3개, 누르면 그 약관 주소를 연다", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    const root = await openSettings();
    await press(root, "약관 보기");
    await waitForText(root, "서비스 이용약관");
    expect(findText(root, "개인정보 수집 및 이용 동의").length).toBe(1);
    expect(findText(root, "외부 AI 서버 전송 및 국외 이전 동의").length).toBe(1);

    await press(root, "서비스 이용약관");
    await press(root, "개인정보 수집 및 이용 동의");
    await press(root, "외부 AI 서버 전송 및 국외 이전 동의");
    expect(openURL.mock.calls.map(([url]) => url)).toEqual([
      TERMS_URLS.SERVICE,
      TERMS_URLS.PRIVACY,
      TERMS_URLS.AI_TRANSFER,
    ]);
  });

  test("브라우저를 열지 못하면 오류 토스트", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("열 수 없음"));
    const root = await openSettings();
    await press(root, "약관 보기");
    await waitForText(root, "서비스 이용약관");
    await press(root, "서비스 이용약관");
    await waitUntil(
      () => toastIcon(root, "잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요") === "error",
      "오류 토스트"
    );
  });
});
