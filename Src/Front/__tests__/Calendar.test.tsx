import ReactTestRenderer from "react-test-renderer";
import { MOCK_DEMO_ACCOUNT } from "../src/services/auth/mockAuthService";
import { createMockConversationService } from "../src/services/conversation/mockConversationService";
import { createMockFriendService } from "../src/services/friend/mockFriendService";
import { CALENDAR_STORAGE_KEYS } from "../src/services/calendar/CalendarService";
import { toFriendPeople } from "../src/components/calendar/PeopleSheet";
import {
  services,
  STORAGE_KEYS,
  type EventInput,
  type FriendSummary,
} from "../src/services";
import {
  findText,
  press,
  pressBack,
  pressByRole,
  renderApp,
  type,
  waitForNoText,
  waitForText,
  waitUntil,
  type Instance,
} from "../test-utils/app";

// 07 캘린더 (#80): F01 월 화면 · F03 새 일정 추가 · F02 일정 상세·수정·삭제 · 홈 다가오는 일정
// 오늘을 2026-11-22(일) 오전 10시로 고정 (Date만 가짜, 타이머는 진짜)
const USER_ID = "mock-user-demo";
const TODAY = new Date(2026, 10, 22, 10);

jest.setTimeout(20000);

beforeEach(async () => {
  jest.useFakeTimers({
    now: TODAY,
    doNotFake: [
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
    ],
  });
  const login = await services.auth.login(
    MOCK_DEMO_ACCOUNT.loginId,
    MOCK_DEMO_ACCOUNT.password
  );
  services.tokens.set(login.tokens);
  await services.storage.setItem(
    `${STORAGE_KEYS.onboarding}.${USER_ID}`,
    JSON.stringify({ completed: true, lastStep: "OnboardingDone" })
  );
  // 일정은 사용자별 저장소(user.{id}.calendar.*)에 있음 → 테스트마다 비움
  await Promise.all(
    Object.values(CALENDAR_STORAGE_KEYS).map((key) =>
      services.storage.removeItem(`user.${USER_ID}.${key}`)
    )
  );
  services.conversation = createMockConversationService({ latency: 20 });
  services.friends = createMockFriendService({ latency: 20 });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const start = async () => {
  const root = await renderApp();
  await waitUntil(
    () => root.findAll((n) => n.props.accessibilityRole === "tab").length > 0,
    "탭바 표시"
  );
  return root;
};

// 로그인(사용자 지정)이 끝난 뒤에만 사용자별 저장소에 쓸 수 있음
const addEvent = (input: Partial<EventInput> & { title: string }) =>
  ReactTestRenderer.act(async () => {
    await services.calendar.add({
      date: new Date(2026, 10, 22, 13).toISOString(),
      people: [],
      ...input,
    });
  });

const openCalendar = async (root: Instance) => {
  await pressByRole(root, "tab", "캘린더");
  await waitForText(root, "11월 22일 일요일");
};

const dayButton = (root: Instance, label: string) =>
  root.find(
    (n) =>
      n.props.accessibilityRole === "button" &&
      typeof n.props.onPress === "function" &&
      String(n.props.accessibilityLabel).startsWith(label)
  );

describe("07 캘린더 F01", () => {
  test("첫 화면은 오늘 선택, 그날 일정·다가오는 일정(친구 생일 포함)과 날짜 아래 점", async () => {
    const root = await start();
    await addEvent({ title: "박하늘 결혼식", place: "남산 예식장" });
    await addEvent({
      title: "박소현 청모",
      date: new Date(2026, 10, 29, 13).toISOString(),
    });
    await openCalendar(root);

    await waitForText(root, "박하늘 결혼식");
    expect(findText(root, "일요일 오후 1시 남산 예식장").length).toBe(1);
    expect(findText(root, "다가오는 일정").length).toBeGreaterThan(0);
    expect(findText(root, "박소현 청모").length).toBeGreaterThan(0);
    // mock 친구 김서연 선배 생일 12-03 → 다가오는 일정, 설명은 "생일"
    expect(findText(root, "김서연 선배 생일").length).toBeGreaterThan(0);

    // 일정이 있는 날은 라벨에 "일정 있음" (점)
    expect(
      dayButton(root, "2026년 11월 29일").props.accessibilityLabel
    ).toContain("일정 있음");
    expect(
      dayButton(root, "2026년 11월 23일").props.accessibilityLabel
    ).not.toContain("일정 있음");

    // 다른 날을 고르면 빈 상태 문구
    await pressByRole(root, "button", "2026년 11월 23일 월요일");
    await waitForText(root, "11월 23일 월요일");
    expect(
      findText(
        root,
        "아직 일정이 없어요.\n오른쪽 아래 + 버튼으로 일정을 추가해 보세요."
      ).length
    ).toBe(1);
  });

  test("+ 버튼 → 새 일정 추가: 날짜·인원 고르고 추가하면 토스트와 함께 그날에 보인다", async () => {
    const root = await start();
    await openCalendar(root);
    await pressByRole(root, "button", "새 일정 추가");
    await waitForText(root, "추가하기");
    expect(findText(root, "날짜 및 시간을 선택해 주세요").length).toBe(1);

    await type(root, "일정 제목", "스터디 모임");
    // 날짜: 고른 날(오늘) 오후 1시로 시작
    await pressByRole(root, "button", "날짜 및 시간 선택");
    await waitForText(root, "11월 22일 일요일 오후 1시 선택하기");
    await press(root, "11월 22일 일요일 오후 1시 선택하기");
    await waitForText(root, "2026.11.22 오후 1시");

    // 인원: 친구 탭과 같은 친구 목록에서 고름 (#140)
    await pressByRole(root, "button", "인원 선택");
    await waitForText(root, "인원 설정");
    await type(root, "인원 검색", "민");
    await waitUntil(
      () =>
        root.findAll(
          (n) =>
            n.props.accessibilityRole === "checkbox" &&
            String(n.props.accessibilityLabel).startsWith("민지")
        ).length > 0,
      "검색 결과 민지"
    );
    // 인원 설정에는 "!"가 없음 (#154: 잘린 장문 표시라 메시지가 없는 인원 목록에는 붙이지 않음)
    expect(checkboxLabel(root, "민지")).not.toContain("꼭 챙길 연락");
    await pressByRole(root, "checkbox", checkboxLabel(root, "민지"));
    await press(root, "선택하기");
    await waitForText(root, "@민지");

    await press(root, "추가하기");
    await waitForText(root, "일정을 등록했어요");
    await waitForText(root, "스터디 모임");
    const saved = await services.calendar.list();
    expect(saved.find((e) => e.title === "스터디 모임")).toMatchObject({
      kind: "other",
      people: [{ id: "p-minji", name: "민지" }],
    });
  });
});

// 인원 설정 시트의 줄 (라벨이 prefix로 시작하는 체크 칸)
// (styled·Pressable이 겹쳐 같은 줄이 여러 번 잡혀서 라벨로 하나만)
const checkboxRows = (root: Instance) =>
  root
    .findAll(
      (n) =>
        n.props.accessibilityRole === "checkbox" &&
        typeof n.props.onPress === "function"
    )
    .filter(
      (n, i, all) =>
        all.findIndex(
          (m) => m.props.accessibilityLabel === n.props.accessibilityLabel
        ) === i
    );

const checkboxRow = (root: Instance, prefix: string) => {
  const row = checkboxRows(root).find((n) =>
    String(n.props.accessibilityLabel).startsWith(prefix)
  );
  if (!row) throw new Error(`"${prefix}" 줄이 없습니다`);
  return row;
};

const checkboxLabel = (root: Instance, prefix: string) =>
  String(checkboxRow(root, prefix).props.accessibilityLabel);

describe("인원 설정 시트 (#140 친구 기준)", () => {
  const friend = (
    id: string,
    displayName: string,
    extra: Partial<FriendSummary["person"]>,
    apps: FriendSummary["accounts"][number]["app"][],
    lastTopic?: string
  ): FriendSummary => ({
    person: { id, displayName, isFriend: true, frozen: false, ...extra },
    accounts: apps.map((app) => ({
      id: `${id}-${app}`,
      personId: id,
      app,
      senderName: displayName,
    })),
    lastContactAt: lastTopic ? new Date(2026, 10, 22, 9).toISOString() : null,
    attention: false,
    lastTopic,
  });

  test("합쳐서 없어진 친구 id 인원은 합쳐진 친구로 바뀜 (toFriendPeople)", () => {
    const minji = friend("p1", "민지", {}, ["KAKAOTALK"]);
    const people = toFriendPeople(
      [
        { id: "p-new", name: "010-1234-5678" },
        { id: "p1", name: "민지" },
        { id: "p-gone", name: "지운 사람" },
      ],
      [minji],
      [],
      { "p-new": "p1" }
    );
    // 합쳐진 친구로 바뀌고 같은 친구는 하나로, 못 찾는 인원은 그대로
    expect(people).toEqual([
      { id: "p1", name: "민지" },
      { id: "p-gone", name: "지운 사람" },
    ]);
  });

  const openPeopleSheet = async () => {
    const root = await start();
    await openCalendar(root);
    await pressByRole(root, "button", "새 일정 추가");
    await waitForText(root, "추가하기");
    await type(root, "일정 제목", "스터디 모임");
    await pressByRole(root, "button", "날짜 및 시간 선택");
    await waitForText(root, "11월 22일 일요일 오후 1시 선택하기");
    await press(root, "11월 22일 일요일 오후 1시 선택하기");
    await waitForText(root, "2026.11.22 오후 1시");
    await pressByRole(root, "button", "인원 선택");
    await waitForText(root, "인원 설정");
    return root;
  };

  test("친구·NEW가 친구 탭 순서로, 같은 친구의 메신저는 한 줄(로고 여러 개), \"!\"는 별·하트 또는 직장", async () => {
    const list: FriendSummary[] = [
      friend("p-a", "하트친구", { relation: "friend", favorite: true }, ["KAKAOTALK", "INSTAGRAM"], "주말 약속 이야기"),
      friend("p-b", "회사동료", { relation: "work" }, ["SMS"]),
      friend("p-c", "그냥친구", { relation: "friend" }, ["KAKAOTALK"], "안부"),
      friend("p-new", "새발신자", { isFriend: false }, ["INSTAGRAM"]),
    ];
    services.friends = {
      ...createMockFriendService({ latency: 20 }),
      list: async () => list,
    };
    const root = await openPeopleSheet();
    await waitUntil(() => checkboxRows(root).length === 4, "친구 4줄");

    // 순서는 친구 서비스 순서 그대로 (친구 탭과 같음), NEW도 나옴
    expect(checkboxRows(root).map((n) => n.props.accessibilityLabel)).toEqual([
      "하트친구, 주말 약속 이야기",
      "회사동료",
      "그냥친구, 안부",
      "새발신자",
    ]);
    // 같은 친구의 카톡·인스타는 한 줄에 로고 두 개
    const logos = (prefix: string) =>
      checkboxRow(root, prefix).findAll(
        (n) => String(n.type) === "Image" && n.props.accessible === false
      ).length;
    expect(logos("하트친구")).toBe(2);
    expect(logos("그냥친구")).toBe(1);
    // 최근 연락이 없으면 시간 칸 비움
    expect(findText(checkboxRow(root, "회사동료"), "방금").length).toBe(0);
    expect(findText(checkboxRow(root, "하트친구"), "1시간 전").length).toBe(1);

    // 검색: 이름에 검색어가 들어 있으면
    await type(root, "인원 검색", "친구");
    await waitUntil(() => checkboxRows(root).length === 2, "검색 결과 2줄");
    await type(root, "인원 검색", "없는이름");
    await waitForText(root, "찾는 사람이 없어요.");
    await type(root, "인원 검색", "");

    // 고르면 친구 id로 저장
    await pressByRole(root, "checkbox", checkboxLabel(root, "새발신자"));
    await pressByRole(root, "checkbox", checkboxLabel(root, "회사동료"));
    await press(root, "선택하기");
    await waitForText(root, "@회사동료");
    await press(root, "추가하기");
    await waitForText(root, "일정을 등록했어요");
    const saved = (await services.calendar.list()).find(
      (e) => e.title === "스터디 모임"
    );
    expect(saved?.people).toEqual([
      { id: "p-new", name: "새발신자" },
      { id: "p-b", name: "회사동료" },
    ]);
  });

  test("예전 일정의 대화방 id 인원은 그 친구 줄이 체크돼 보이고 저장하면 친구 id로, 못 찾는 인원은 그대로", async () => {
    const root = await start();
    await addEvent({
      title: "예전 모임",
      people: [
        { id: "minji", name: "민지" }, // 예전: 민지와의 카톡 대화방 id
        { id: "room-gone", name: "사라진 사람" },
      ],
    });
    await openCalendar(root);
    await waitForText(root, "예전 모임");
    await pressByRole(root, "button", "11월 22일 예전 모임, 일요일 오후 1시");
    await waitForText(root, "일정 상세");
    await press(root, "수정하기");
    await waitForText(root, "저장하기");
    await pressByRole(root, "button", "인원 선택");
    await waitForText(root, "인원 설정");
    await waitUntil(() => checkboxRows(root).length > 0, "친구 목록");

    expect(checkboxRow(root, "민지").props.accessibilityState).toEqual({
      checked: true,
    });
    expect(checkboxRow(root, "준호").props.accessibilityState).toEqual({
      checked: false,
    });
    // 못 찾는 예전 인원은 목록에 없음
    expect(
      checkboxRows(root).some((n) =>
        String(n.props.accessibilityLabel).startsWith("사라진 사람")
      )
    ).toBe(false);

    await press(root, "선택하기");
    await waitForText(root, "@민지");
    await press(root, "저장하기");
    await waitForText(root, "일정을 저장했어요");
    const saved = (await services.calendar.list()).find(
      (e) => e.title === "예전 모임"
    );
    expect(saved?.people).toEqual([
      { id: "p-minji", name: "민지" },
      { id: "room-gone", name: "사라진 사람" },
    ]);
  });
});

describe("07 캘린더 F02 일정 상세", () => {
  test("수정하기 → 저장, 일정 삭제는 확인 팝업을 거쳐 지운다", async () => {
    const root = await start();
    await addEvent({ title: "박하늘 결혼식", place: "신라호텔 영빈관" });
    await openCalendar(root);
    await waitForText(root, "박하늘 결혼식");
    await pressByRole(
      root,
      "button",
      "11월 22일 박하늘 결혼식, 일요일 오후 1시 신라호텔 영빈관"
    );

    await waitForText(root, "일정 상세");
    expect(findText(root, "2026.11.22 오후 1시").length).toBe(1);
    // 직접 추가한 일정은 원문이 없어 답장 보내기·원문 연락 버튼 없음
    expect(findText(root, "답장 보내기").length).toBe(0);
    expect(findText(root, "일정 삭제").length).toBe(0);

    await press(root, "수정하기");
    await waitForText(root, "저장하기");
    await type(root, "일정 제목", "박하늘 결혼식 (2부)");
    await press(root, "저장하기");
    await waitForText(root, "일정을 저장했어요");
    const mine = (await services.calendar.list()).filter((e) => !e.readOnly);
    expect(mine.map((e) => e.title)).toEqual(["박하늘 결혼식 (2부)"]);

    // 수정 중 뒤로가기는 보기로 돌아감
    await press(root, "수정하기");
    await waitForText(root, "일정 삭제");
    await pressBack();
    await waitForNoText(root, "일정 삭제");
    expect(findText(root, "일정 상세").length).toBe(1);

    await press(root, "수정하기");
    await press(root, "일정 삭제");
    await waitForText(root, "이 일정을 지울까요?");
    await press(root, "지우기");
    await waitForText(root, "일정을 지웠어요");
    await waitForNoText(root, "일정 상세");
    expect(await services.calendar.list()).not.toContainEqual(
      expect.objectContaining({ title: "박하늘 결혼식 (2부)" })
    );
  });

  test("메시지에서 찾은 일정은 원문 연락으로 가고, 친구 생일은 고칠 수 없다", async () => {
    const root = await start();
    await addEvent({
      title: "민지 모임",
      source: { conversationId: "minji", messageId: "minji-m1" },
    });
    await openCalendar(root);
    await waitForText(root, "민지 모임");
    await pressByRole(root, "button", "11월 22일 민지 모임, 일요일 오후 1시");
    await waitForText(root, "답장 보내기");
    await press(root, "원문 연락 확인하러 가기");
    await waitForText(root, "최근 연락");
    // 원문 확인은 답장하기 시작 전 그대로
    expect(findText(root, "답장 추천 받기").length).toBe(1);

    await pressBack();
    await waitForText(root, "일정 상세");
    // 답장 보내기: 연락 상세에서 답장하기를 바로 시작 (민지는 질문이라 입장부터)
    await press(root, "답장 보내기");
    await waitForText(root, "어떻게 답하고 싶으세요?");
    expect(findText(root, "답장 추천 받기").length).toBe(0);
    // 뒤로가기는 답장 단계를 한 단계씩 → 시작 단계 → 일정 상세
    await pressBack();
    await waitForText(root, "답장 추천 받기");
    await pressBack();
    await waitForText(root, "일정 상세");
    await pressBack();
    await waitForText(root, "김서연 선배 생일");
    await pressByRole(root, "button", "12월 3일 김서연 선배 생일, 생일");
    await waitForText(root, "일정 상세");
    expect(findText(root, "수정하기").length).toBe(0);
  });
});

describe("04 홈 다가오는 일정", () => {
  test("캘린더에 저장한 일정이 홈에도 보인다", async () => {
    const root = await start();
    await addEvent({
      title: "박소현 청모",
      date: new Date(2026, 10, 29, 13).toISOString(),
    });
    // 홈은 화면에 올 때 다시 읽음 → 다른 탭에 갔다 오기
    await openCalendar(root);
    await pressByRole(root, "tab", "홈");
    await waitForText(root, "박소현 청모");
  });
});

describe("05 연락 D03 관련 일정", () => {
  const openSchedule = async (root?: Instance) => {
    root = root ?? (await start());
    await pressByRole(root, "tab", "연락");
    await waitForText(root, "민지");
    await pressByRole(root, "button", "민지");
    await waitForText(root, "최근 연락");
    await pressByRole(root, "tab", "관련 일정");
    return root;
  };

  test("다가오는 일정·지난 일정(연도별)에 이 대화 일정과 친구 생일, 카드를 누르면 탭 안 일정 상세", async () => {
    const root = await start();
    await addEvent({
      title: "민지 모임",
      date: new Date(2026, 10, 29, 13).toISOString(),
      place: "충무로역 4번 출구",
      people: [{ id: "minji", name: "민지" }],
    });
    // 다른 사람 일정은 안 나옴
    await addEvent({
      title: "서연 선배 점심",
      people: [{ id: "seoyeon", name: "서연 선배" }],
    });
    await openSchedule(root);
    await waitForText(root, "민지 모임");
    expect(findText(root, "서연 선배 점심").length).toBe(0);
    // 민지 생일 05-18: 다가오는 2027 + 지난 2026·2025
    expect(findText(root, "민지 생일").length).toBe(3);
    expect(findText(root, "2026").length).toBe(1);
    expect(findText(root, "2025").length).toBe(1);
    expect(findText(root, "아직 연결된 일정이 없어요").length).toBe(0);

    await pressByRole(
      root,
      "button",
      "11월 29일 민지 모임, 일요일 오후 1시 충무로역 4번 출구"
    );
    await waitForText(root, "일정 상세");
    // 연락 화면을 떠나지 않음 (프로필·탭 그대로)
    expect(findText(root, "최근 연락").length).toBeGreaterThan(0);
    await press(root, "수정하기");
    await waitForText(root, "수정 완료 하기");
    // 수정 중 뒤로가기 → 보기, 한 번 더 → 목록, 한 번 더 → 연락 목록
    await pressBack();
    await waitForText(root, "수정하기");
    await pressBack();
    await waitForText(root, "다가오는 일정");
    expect(findText(root, "일정 상세").length).toBe(0);
    // 연락 목록으로 (홈 탭에도 "다가오는 일정"이 있어 탭 이름으로 확인)
    await pressBack();
    await waitForNoText(root, "관련 일정");
  });

  test("일정이 없으면 빈 상태, + 일정 추가는 이 사람을 인원으로 한 시트 (인원은 한 줄 요약)", async () => {
    services.friends = createMockFriendService({ empty: true, latency: 20 });
    const root = await openSchedule();
    await waitForText(root, "아직 연결된 일정이 없어요");
    expect(findText(root, "아직 지난 일정이 없어요").length).toBe(1);

    await pressByRole(root, "button", "일정 추가");
    await waitForText(root, "새 일정 추가");
    await waitForText(root, "민지님과 연결");
    expect(findText(root, "변경").length).toBe(1);
  });

  test("친구와 연결된 1:1의 + 일정 추가는 친구 id를 인원으로 (#140)", async () => {
    const add = jest.spyOn(services.calendar, "add");
    const root = await openSchedule();
    await waitForText(root, "민지 생일");
    await pressByRole(root, "button", "일정 추가");
    await waitForText(root, "민지님과 연결");
    await type(root, "일정 제목", "민지랑 점심");
    await pressByRole(root, "button", "날짜 및 시간 선택");
    await pressByRole(root, "button", "2026년 11월 29일 일요일");
    await waitForText(root, "11월 29일 일요일 오후 1시 선택하기");
    await press(root, "11월 29일 일요일 오후 1시 선택하기");
    await waitForText(root, "2026.11.29 오후 1시");
    await press(root, "추가하기");
    await waitUntil(() => add.mock.calls.length > 0, "일정 추가");
    expect(add.mock.calls[0][0].people).toEqual([
      { id: "p-minji", name: "민지" },
    ]);
  });

  test("새 일정 발견: 일정에 추가 → 찾은 내용으로 채운 시트 → 추가하면 카드가 사라지고 다가오는 일정에", async () => {
    const suggestion = {
      key: "minji:minji-m1",
      messageIds: ["minji-m1"],
      title: "박소현 청모",
      date: new Date(2026, 10, 29, 13).toISOString(),
      allDay: false,
      place: "충무로역 4번 출구",
      kind: "occasion" as const,
      source: { conversationId: "minji", messageId: "minji-m1" },
    };
    jest
      .spyOn(services.calendar, "findSuggestions")
      .mockImplementation(async (id) => {
        const stored = await services.calendar.listForConversation(id);
        return stored.some((e) => e.source?.messageId === "minji-m1")
          ? []
          : [suggestion];
      });
    const root = await openSchedule();
    await waitForText(root, "새 일정이 발견됐어요 !");
    expect(findText(root, "11월 29일 일요일 오후 1시").length).toBe(1);

    await pressByRole(root, "button", "박소현 청모 일정에 추가");
    await waitForText(root, "새 일정 추가");
    await waitForText(root, "2026.11.29 오후 1시");
    await waitForText(root, "민지님과 연결");
    await press(root, "추가하기");
    await waitForText(root, "일정을 등록했어요");
    await waitForNoText(root, "새 일정이 발견됐어요 !");
    await waitForText(root, "박소현 청모");

    const saved = await services.calendar.listForConversation("minji");
    expect(saved[0]).toMatchObject({
      title: "박소현 청모",
      place: "충무로역 4번 출구",
      people: [{ id: "p-minji", name: "민지" }],
      source: suggestion.source,
    });
  });

  test("새 일정 발견: 무시하면 카드가 사라지고 다시 안 보이게 저장", async () => {
    const dismiss = jest.spyOn(services.calendar, "dismissSuggestion");
    jest.spyOn(services.calendar, "findSuggestions").mockResolvedValue([
      {
        key: "minji:minji-m1",
        messageIds: ["minji-m1"],
        title: "박소현 청모",
        date: new Date(2026, 10, 29).toISOString(),
        allDay: true,
        kind: "occasion",
        source: { conversationId: "minji", messageId: "minji-m1" },
      },
    ]);
    const root = await openSchedule();
    await waitForText(root, "새 일정이 발견됐어요 !");
    await pressByRole(root, "button", "박소현 청모 무시");
    await waitForNoText(root, "새 일정이 발견됐어요 !");
    expect(dismiss).toHaveBeenCalledWith("minji:minji-m1");
  });

  test("관련 일정 탭을 연 채로 새 메시지가 오면 일정을 다시 찾아 발견 카드가 생긴다 (#100)", async () => {
    // 새 메시지 저장 이벤트를 테스트에서 보낼 수 있게
    const listeners = new Set<() => void>();
    services.conversation = {
      ...services.conversation,
      onChange(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    let arrived = false;
    const find = jest
      .spyOn(services.calendar, "findSuggestions")
      .mockImplementation(async () =>
        arrived
          ? [
              {
                key: "minji-new",
                messageIds: ["minji-new"],
                title: "민지 모임",
                date: new Date(2026, 10, 29, 13).toISOString(),
                allDay: false,
                kind: "other",
                source: { conversationId: "minji", messageId: "minji-new" },
              },
            ]
          : []
      );
    const root = await openSchedule();
    await waitForText(root, "민지 생일");
    expect(findText(root, "새 일정이 발견됐어요 !").length).toBe(0);
    const before = find.mock.calls.length;

    arrived = true;
    await ReactTestRenderer.act(async () => listeners.forEach((l) => l()));
    await waitForText(root, "새 일정이 발견됐어요 !");
    expect(find.mock.calls.length).toBeGreaterThan(before);
    // 다시 불러와도 탭은 그대로 (로딩 화면으로 바뀌지 않음)
    expect(findText(root, "민지 생일").length).toBeGreaterThan(0);
  });
});
