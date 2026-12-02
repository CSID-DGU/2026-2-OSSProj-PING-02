import ReactTestRenderer from "react-test-renderer";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { services, STORAGE_KEYS } from "../src/services";
import { selectMustCheck, selectUpcomingEvent } from "../src/utils/home";
import { filterConversations } from "../src/constants/contact";
import {
  findText,
  press,
  pressBack,
  pressByRole,
  renderApp,
  waitForNoText,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// 홈·연락 화면 테스트: 로그인 + 온보딩 완료 상태에서 시작
const USER_ID = "mock-user-demo";

const seedSignedIn = async () => {
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  // 저장된 토큰 → 앱을 켜면 자동 로그인
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  // 오늘의 도움 수준은 테스트마다 "아직 선택하지 않음"에서 시작 (앞 테스트가 고른 모드가 남지 않게)
  await services.storage.removeItem(`${STORAGE_KEYS.homeHelp}.${USER_ID}`);
};

describe("홈·연락", () => {
  // 저장 토큰은 테스트마다 비워지므로(test-utils) 매번 준비
  beforeEach(() => seedSignedIn());

  // #172 모드 화면 "꼭 챙길 연락 N개" = 연락 탭 "꼭 챙길 연락" 탭 목록 수
  const mustCareLabel = async () =>
    `꼭 챙길 연락 ${filterConversations(await services.conversation.list(), "mustCare", "all").length}개`;

  test("홈(C01): 챙길 연락 최신순 3개 · 단체방 요약 · 다가오는 일정 · 안부 · 빠른 기능", async () => {
    const root = await renderApp();
    // 오늘 아직 고르지 않음 → 홈 히어로 문구
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await waitForText(root, "오늘 챙길 연락");

    // 최신순 최대 3개 (selectMustCheck). #172: 별/하트 친구 민지의 답장 필요 대화도 들어옴
    const expected = selectMustCheck(await services.conversation.list()).map(i => i.conversation.title);
    expect(expected).toContain("민지");
    const names = root
      .findAll(
        n =>
          typeof n.type === "string" &&
          ["마음숲 상담센터", "김서연 선배", "하늘", "민지"].includes(
            n.props.children
          )
      )
      .map(n => n.props.children);
    expect(names).toEqual(expected.filter(t => ["마음숲 상담센터", "김서연 선배", "하늘", "민지"].includes(t)));

    // 단체방: 요약이 있는 가장 최근 방 하나
    expect(
      findText(
        root,
        "2026 봄학기 오픈소스 프로젝트 PING 운영진 방 대화가 정리됐어요"
      ).length
    ).toBe(1);

    // 다가오는 일정: 캘린더(#80)의 가장 가까운 일정. 저장한 일정이 없으면 mock 친구 생일 중 가장 가까운 것
    await waitForText(root, "다가오는 일정");
    const nearest = selectUpcomingEvent(await services.calendar.list())!;
    expect(findText(root, nearest.title).length).toBeGreaterThan(0);

    expect(findText(root, "지금 확인하면 좋은 것").length).toBe(1);
    expect(findText(root, "오랜만에 안부 전하기").length).toBe(1);
    expect(findText(root, "빠른 기능").length).toBe(1);
    // 가리기 모델 안내는 홈에서 뺌
    expect(
      root.findAll(
        n =>
          typeof n.type === "string" &&
          typeof n.props.children === "string" &&
          n.props.children.includes("가리기 모델")
      ).length
    ).toBe(0);
  });

  test("도움 수준: 고르면 모드 화면, 홈 히어로가 바뀌고, 건너뛰면 원래대로", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");

    // C02: 처음에는 '추천을 수정할래요'가 선택돼 있음
    await pressByRole(root, "button", "상태 바꾸기");
    await waitForText(root, "오늘은 어느 정도 도움이 필요하세요?");
    const radio = (title: string) =>
      root
        .findAll(
          n =>
            typeof n.type === "string" &&
            n.props.accessibilityRole === "radio" &&
            n.props.accessibilityLabel?.startsWith(title)
        )
        .at(-1);
    expect(radio("추천을 수정할래요")?.props.accessibilityState).toMatchObject({
      selected: true,
    });

    // 골라서 보내기 → C03
    await pressByRole(root, "radio", "골라서 보내고 싶어요, 완성 답장 후보 중 선택");
    await press(root, "이대로 시작");
    await waitForText(root, "오늘은 고르기만 해도 충분해요");
    await waitForText(root, await mustCareLabel());
    // 미뤄둔 답장이 없으면 그 줄은 숨김
    expect(findText(root, "미뤄둔 답장").length).toBe(0);

    // 뒤로 → 홈 히어로가 모드 문구로
    await pressBack();
    await waitForText(root, "준비된 답장 중 골라볼래요");

    // 오늘은 미루기: C06이 없어 바로 홈으로
    await pressByRole(root, "button", "상태 바꾸기");
    await waitForText(root, "오늘은 어느 정도 도움이 필요하세요?");
    await pressByRole(root, "radio", "오늘은 미루고 싶어요, 답장을 만들지 않고 다시 볼 시간 선택");
    await press(root, "이대로 시작");
    await waitForText(root, "오늘은 답장을 미뤄둘게요");
    expect(findText(root, "오늘은 어느 정도 도움이 필요하세요?").length).toBe(0);

    // 건너뛰기 → 아직 선택하지 않음
    await pressByRole(root, "button", "상태 바꾸기");
    await waitForText(root, "오늘은 어느 정도 도움이 필요하세요?");
    await press(root, "오늘은 건너뛰기");
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
  });

  test("모드 화면에서 안부 줄을 고르면 첫마디 보내기(친구 고르기)로 간다", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await pressByRole(root, "button", "상태 바꾸기");
    await waitForText(root, "오늘은 어느 정도 도움이 필요하세요?");
    await press(root, "이대로 시작");
    await waitForText(root, "한 줄 뼈대부터 시작해요");
    await waitForText(root, await mustCareLabel());
    await pressByRole(
      root,
      "radio",
      "오랜만에 안부 전하기, 먼저 연락하고 싶은 친구에게 보낼 말을 추천받아요"
    );
    await press(root, "추천 답장 수정하기");
    await waitForText(root, "첫마디 보내기");
    expect(selectedTab(root)).toEqual(["홈"]);
  });

  // 연락 탭(D01) 안에서 선택된 탭 (전체·꼭 챙길 연락·미뤄둔 답장)
  const selectedContactTab = (root: Instance) =>
    root
      .findAll(
        n =>
          typeof n.type === "string" &&
          n.props.accessibilityRole === "tab" &&
          n.props.accessibilityState?.selected &&
          ["전체", "꼭 챙길 연락", "미뤄둔 답장"].includes(n.props.accessibilityLabel)
      )
      .map(n => n.props.accessibilityLabel);

  const openHelpMode = async () => {
    const root = await renderApp();
    await waitForText(root, "오늘은 어떻게 도와드릴까요?");
    await pressByRole(root, "button", "상태 바꾸기");
    await waitForText(root, "오늘은 어느 정도 도움이 필요하세요?");
    await press(root, "이대로 시작");
    // 기본 선택(추천 수정) → C04
    await waitForText(root, "한 줄 뼈대부터 시작해요");
    await waitForText(root, await mustCareLabel());
    return root;
  };

  test("모드 화면 맨 위 '새로운 연락'(기본 선택) → 연락 탭 '전체' (#145)", async () => {
    const root = await openHelpMode();
    const radios = root
      .findAll(n => typeof n.type === "string" && n.props.accessibilityRole === "radio")
      .map(n => ({
        label: n.props.accessibilityLabel as string,
        selected: !!n.props.accessibilityState?.selected,
      }));
    // 새로운 연락 → 꼭 챙길 연락 → (미뤄둔 답장) → 오랜만에 안부 전하기, 처음엔 맨 위가 선택
    expect(radios[0]).toEqual({ label: "새로운 연락, 새로왔거나, 새로오는 연락", selected: true });
    expect(radios.map(r => r.label.split(",")[0])).toEqual([
      "새로운 연락",
      await mustCareLabel(),
      "오랜만에 안부 전하기",
    ]);
    await press(root, "추천 답장 수정하기");
    expect(selectedTab(root)).toEqual(["연락"]);
    await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
    expect(selectedContactTab(root)).toEqual(["전체"]);
  });

  test("'꼭 챙길 연락' 줄 → 연락 탭 '꼭 챙길 연락' 탭으로 (#145)", async () => {
    const root = await openHelpMode();
    await pressByRole(
      root,
      "radio",
      root
        .findAll(n => n.props.accessibilityRole === "radio" && /^꼭 챙길 연락 \d+개/.test(n.props.accessibilityLabel ?? ""))
        .at(-1)!.props.accessibilityLabel
    );
    await press(root, "추천 답장 수정하기");
    expect(selectedTab(root)).toEqual(["연락"]);
    await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
    expect(selectedContactTab(root)).toEqual(["꼭 챙길 연락"]);
  });

  test("탭: 글자 탭으로 이동하고 선택 상태를 알린다", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘의 도움 수준");
    await pressByRole(root, "tab", "설정");
    await waitForText(root, "내 계정");
    const settings = root
      .findAll(
        n =>
          typeof n.type === "string" &&
          n.props.accessibilityRole === "tab" &&
          n.props.accessibilityLabel === "설정"
      )
      .at(-1);
    expect(settings?.props.accessibilityState).toMatchObject({ selected: true });
  });

  // 탭 안 스택 (#44): 상세 화면에서도 탭바가 보이고 🔔가 있음
  // 하단 탭바만 봄 (연락 목록의 밑줄 탭도 role이 tab)
  const BOTTOM_TABS = ["홈", "연락", "친구", "캘린더", "설정"];
  const selectedTab = (root: Instance) =>
    root
      .findAll(
        n =>
          typeof n.type === "string" &&
          n.props.accessibilityRole === "tab" &&
          n.props.accessibilityState?.selected &&
          BOTTOM_TABS.includes(n.props.accessibilityLabel)
      )
      .map(n => n.props.accessibilityLabel);

  test("연락 상세에서도 탭바가 보이고, 탭 다시 누르기·뒤로가기로 돌아온다", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘의 도움 수준");
    await pressByRole(root, "tab", "연락");
    await waitForText(root, "인식에 실패한 장문 메시지가 있어요");
    await waitForText(root, "민지");
    await pressByRole(root, "button", "민지");
    await waitForText(root, "최근 연락");
    expect(selectedTab(root)).toEqual(["연락"]);

    // 앱바 🔔 → 알림 센터(C09, #61), 뒤로가기로 상세에 돌아옴
    await pressByRole(root, "button", "알림");
    await waitForText(root, "새 연락이 도착했어요");
    expect(selectedTab(root)).toEqual(["연락"]);
    await pressBack();
    await waitForNoText(root, "새 연락이 도착했어요");
    expect(findText(root, "최근 연락").length).toBe(1);

    // 선택된 탭을 다시 누르면 그 탭 첫 화면(목록)으로
    await pressByRole(root, "tab", "연락");
    await waitForNoText(root, "최근 연락");
    expect(selectedTab(root)).toEqual(["연락"]);

    // 홈이 아닌 탭에서 뒤로가기 → 홈 탭
    await pressBack();
    expect(selectedTab(root)).toEqual(["홈"]);
  });

  test("홈에서 연 연락 상세는 홈 탭 안에 쌓이고, 뒤로가기로 홈에 돌아온다", async () => {
    const root = await renderApp();
    await waitForText(root, "오늘 챙길 연락");
    // 홈 "오늘 챙길 연락" 첫 카드 (최신순)
    const [first] = selectMustCheck(await services.conversation.list());
    await waitUntil(
      () => root.findAll(n => n.props.accessibilityRole === "button" && typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.startsWith(`${first.conversation.title}, `)).length > 0,
      "첫 카드"
    );
    const card = root
      .findAll(n => n.props.accessibilityRole === "button" && typeof n.props.onPress === "function" && typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.startsWith(`${first.conversation.title}, `))
      .at(-1)!;
    await ReactTestRenderer.act(async () => card.props.onPress());
    await waitForText(root, "최근 연락");
    expect(selectedTab(root)).toEqual(["홈"]);
    await pressBack();
    await waitForNoText(root, "최근 연락");
    expect(selectedTab(root)).toEqual(["홈"]);
    expect(findText(root, "오늘 챙길 연락").length).toBe(1);
  });
});
