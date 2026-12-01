import {
  CALENDAR_ERROR_CODE,
  createCalendarService,
} from "../src/services/calendar/CalendarService";
import {
  eventKindOf,
  findEventsInMessages,
} from "../src/services/calendar/findEvents";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import { getErrorCode, type ConversationDetail } from "../src/services";

// 07 캘린더 일정 데이터 (#80): 저장·생일·메시지에서 일정 찾기
const NOW = new Date(2026, 10, 22, 10); // 2026-11-22 일요일

const message = (text: string, id = "m1", receivedAt = NOW) => ({
  id,
  conversationId: "c1",
  senderName: "박소현",
  text,
  receivedAt: receivedAt.toISOString(),
});

describe("메시지에서 일정 찾기 (기기 안 규칙)", () => {
  test("날짜·시간·종류·장소를 읽어 '{보낸 사람} {종류}' 일정으로", () => {
    const [found] = findEventsInMessages([
      message("11월 29일 오후 1시에 청첩장 모임 하자! 충무로역 4번 출구에서 봐"),
    ]);
    expect(found.title).toBe("박소현 청모");
    expect(found.kind).toBe("occasion");
    expect(found.allDay).toBe(false);
    expect(new Date(found.date)).toEqual(new Date(2026, 10, 29, 13));
    expect(found.place).toBe("충무로역 4번 출구");
    expect(found.source).toEqual({ conversationId: "c1", messageId: "m1" });
  });

  test("시간이 없으면 하루 종일, 지난 날짜면 다음 해, '내일'도 읽음", () => {
    const [jan] = findEventsInMessages([message("1월 3일에 결혼식 올려")]);
    expect(new Date(jan.date)).toEqual(new Date(2027, 0, 3));
    expect(jan.allDay).toBe(true);
    expect(jan.title).toBe("박소현 결혼식");

    const [tomorrow] = findEventsInMessages([message("내일 저녁 7시 반에 모임 어때?")]);
    expect(new Date(tomorrow.date)).toEqual(new Date(2026, 10, 23, 19, 30));
    expect(tomorrow.title).toBe("박소현 모임");
  });

  test("'밤 12시'·'24시'는 자정이라 다음 날 0시, '오후 12시'는 정오", () => {
    const at = (text: string) => new Date(findEventsInMessages([message(text)])[0].date);
    expect(at("내일 밤 12시에 보자")).toEqual(new Date(2026, 10, 24, 0, 0));
    expect(at("내일 밤 12시 반에 보자")).toEqual(new Date(2026, 10, 24, 0, 30));
    expect(at("11월 30일 저녁 12시까지 제출")).toEqual(new Date(2026, 11, 1, 0, 0)); // 달이 넘어감
    expect(at("12월 31일 24시에 모여")).toEqual(new Date(2027, 0, 1, 0, 0)); // 해가 넘어감
    expect(at("내일 오후 12시에 점심")).toEqual(new Date(2026, 10, 23, 12, 0));
    expect(at("내일 오전 12시")).toEqual(new Date(2026, 10, 23, 0, 0));
    expect(at("내일 밤 11시")).toEqual(new Date(2026, 10, 23, 23, 0));
  });

  test("'밤 1시'~'밤 5시'는 다음 날 새벽, '밤 6시'~'밤 11시'는 그날 저녁", () => {
    const at = (text: string) => new Date(findEventsInMessages([message(text)])[0].date);
    expect(at("내일 밤 1시에 통화하자")).toEqual(new Date(2026, 10, 24, 1, 0));
    expect(at("내일 밤 2시 반")).toEqual(new Date(2026, 10, 24, 2, 30));
    expect(at("내일 밤 5시까지")).toEqual(new Date(2026, 10, 24, 5, 0));
    expect(at("11월 30일 밤 3시")).toEqual(new Date(2026, 11, 1, 3, 0)); // 달이 넘어감
    expect(at("내일 밤 6시")).toEqual(new Date(2026, 10, 23, 18, 0));
    expect(at("내일 밤 10시 30분")).toEqual(new Date(2026, 10, 23, 22, 30));
    expect(at("내일 저녁 5시")).toEqual(new Date(2026, 10, 23, 17, 0)); // 저녁은 그대로
  });

  test("날짜가 없으면 일정이 아니고, 낱말이 없으면 '약속'", () => {
    expect(findEventsInMessages([message("결혼식 축하해!")])).toEqual([]);
    expect(findEventsInMessages([message("12월 5일 13:00 어때?")])[0].title).toBe(
      "박소현 약속"
    );
  });

  test("같은 날짜·시간·장소는 일정 하나로 합치고, 종류 낱말이 있는 메시지로 제목을 정함 (#100)", () => {
    const found = findEventsInMessages([
      message("11월 29일 오후 1시 충무로역 4번 출구에서 보자", "m1"),
      message("11월 29일 오후 1시 청첩장 모임 충무로역 4번 출구!", "m2"),
      message("다시 말하지만 11월 29일 오후 1시 충무로역 4번 출구야", "m3"),
      // 시간이 다르면 다른 일정
      message("11월 29일 오후 3시 충무로역 4번 출구", "m4"),
      // 장소가 다르면 다른 일정
      message("11월 29일 오후 1시 신라호텔 영빈관", "m5"),
      // 장소가 없으면 장소가 있는 것과 다른 일정
      message("11월 29일 오후 1시 어때?", "m6"),
    ]);
    expect(found).toHaveLength(4);
    expect(found[0]).toMatchObject({
      key: "m1",
      messageIds: ["m1", "m2", "m3"],
      title: "박소현 청모",
      kind: "occasion",
      place: "충무로역 4번 출구",
      source: { conversationId: "c1", messageId: "m2" },
    });
    expect(found.slice(1).map(s => s.messageIds)).toEqual([["m4"], ["m5"], ["m6"]]);
  });

  test("직접 추가한 일정의 종류는 제목 낱말로", () => {
    expect(eventKindOf("박하늘 결혼식")).toBe("occasion");
    expect(eventKindOf("이채은 생일")).toBe("birthday");
    expect(eventKindOf("스터디 모임")).toBe("other");
  });
});

describe("CalendarService", () => {
  const detail = (texts: string[], personId: string | null = null) =>
    ({
      conversation: { id: "c1", personId },
      messages: texts.map((t, i) => message(t, `m${i + 1}`)),
    }) as unknown as ConversationDetail;

  const setup = (texts: string[] = [], personId: string | null = null) => {
    const storage = createMemoryStorage();
    const service = createCalendarService({
      storage,
      friends: {
        list: async () =>
          [
            {
              person: {
                id: "p1",
                displayName: "이채은",
                isFriend: true,
                birthday: "12-31",
                frozen: false,
              },
              accounts: [],
              lastContactAt: null,
            },
          ] as never,
      },
      conversation: { get: async () => detail(texts, personId) },
      now: () => NOW,
    });
    return { storage, service };
  };

  test("추가·수정·삭제한 일정이 저장소에 남고, 친구 생일과 날짜순으로", async () => {
    const { storage, service } = setup();
    const added = await service.add({
      title: "박하늘 결혼식",
      date: new Date(2026, 10, 22, 13).toISOString(),
      place: " 남산 예식장 ",
      people: [{ id: "c1", name: "박하늘" }],
    });
    expect(added.kind).toBe("occasion");
    expect(added.place).toBe("남산 예식장");

    // 같은 저장소로 새로 만들어도(앱 재시작) 남아 있음
    const again = createCalendarService({
      storage,
      friends: { list: async () => [] },
      conversation: { get: async () => detail([]) },
      now: () => NOW,
    });
    expect((await again.list()).map(e => e.title)).toEqual(["박하늘 결혼식"]);

    const list = await service.list();
    expect(list.map(e => e.title)).toEqual([
      "이채은 생일", // 2025-12-31
      "박하늘 결혼식",
      "이채은 생일", // 2026-12-31
      "이채은 생일", // 2027-12-31
    ]);
    const birthday = list.find(e => e.kind === "birthday")!;
    expect(birthday.readOnly).toBe(true);
    expect(birthday.allDay).toBe(true);

    const updated = await service.update(added.id, {
      title: "박하늘 결혼식",
      date: new Date(2026, 10, 29, 13).toISOString(),
      people: [],
    });
    expect(updated.createdAt).toBe(added.createdAt);
    expect((await service.get(added.id)).date).toBe(updated.date);

    await service.remove(added.id);
    expect((await service.list()).some(e => e.id === added.id)).toBe(false);
  });

  test("친구 생일은 고치거나 지울 수 없음", async () => {
    const { service } = setup();
    const birthday = (await service.list())[0];
    await expect(service.remove(birthday.id)).rejects.toMatchObject({
      code: CALENDAR_ERROR_CODE.readOnly,
    });
  });

  test("새 일정 발견: 추가했거나 무시한 메시지는 다시 안 나옴", async () => {
    const { service } = setup([
      "11월 29일 오후 1시 청첩장 모임!",
      "12월 12일 결혼식이야",
      "잘 지내?",
    ]);
    const found = await service.findSuggestions("c1");
    expect(found.map(s => s.title)).toEqual(["박소현 청모", "박소현 결혼식"]);

    await service.add({ ...found[0], people: [] });
    await service.dismissSuggestion(found[1].key);
    expect(await service.findSuggestions("c1")).toEqual([]);

    // 원문 대화의 관련 일정
    const related = await service.listForConversation("c1");
    expect(related.map(e => e.title)).toEqual(["박소현 청모"]);
    // 연결된 친구가 있으면 그 친구 생일도 (다른 친구 생일은 안 나옴)
    const withFriend = await service.listForConversation("c1", "p1");
    expect(withFriend.map(e => e.title)).toEqual([
      "이채은 생일", // 2025-12-31
      "박소현 청모", // 2026-11-29
      "이채은 생일", // 2026-12-31
      "이채은 생일", // 2027-12-31
    ]);
    expect(await service.listForConversation("c1", "nobody")).toHaveLength(1);
  });

  test("새 일정 발견: 같은 일정 카드는 하나, 추가하거나 무시하면 같은 일정을 말한 메시지가 모두 안 나옴 (#100)", async () => {
    const texts = [
      "11월 29일 오후 1시 청첩장 모임!",
      "12월 12일 결혼식이야",
      "11월 29일 오후 1시 청모 잊지 마",
      "12월 12일 결혼식 꼭 와",
      "12월 12일 결혼식 다시 알려 줄게",
    ];
    const { service } = setup(texts);
    const found = await service.findSuggestions("c1");
    expect(found.map(s => [s.title, s.messageIds])).toEqual([
      ["박소현 청모", ["m1", "m3"]],
      ["박소현 결혼식", ["m2", "m4", "m5"]],
    ]);

    // 추가: 카드의 원문 메시지 하나만 일정에 남아도 같은 일정 메시지가 모두 빠짐
    await service.add({ ...found[0], people: [] });
    expect((await service.findSuggestions("c1")).map(s => s.title)).toEqual([
      "박소현 결혼식",
    ]);
    // 무시: 카드 key 하나만 저장해도 같은 일정 메시지가 모두 빠짐
    await service.dismissSuggestion(found[1].key);
    expect(await service.findSuggestions("c1")).toEqual([]);
  });

  test("새 일정 발견: 그 대화에 같은 날짜·시간·장소 일정이 이미 저장돼 있으면 안 나옴 (#100)", async () => {
    const { service } = setup([
      "11월 29일 오후 1시 충무로역 4번 출구에서 청모!",
      "12월 12일 결혼식이야",
      "12월 20일 오후 7시 모임",
    ]);
    // 이 대화 사람을 인원으로 직접 추가한 같은 일정 (원문 메시지 없음, 장소 앞뒤 빈칸은 저장 때 지워짐)
    await service.add({
      title: "청모",
      date: new Date(2026, 10, 29, 13).toISOString(),
      place: " 충무로역 4번 출구 ",
      people: [{ id: "c1", name: "박소현" }],
    });
    // 하루 종일 일정도 같은 날이면 같은 일정
    await service.add({
      title: "결혼식",
      date: new Date(2026, 11, 12).toISOString(),
      allDay: true,
      people: [{ id: "c1", name: "박소현" }],
    });
    // 다른 대화의 같은 시간 일정은 상관없음
    await service.add({
      title: "다른 모임",
      date: new Date(2026, 11, 20, 19).toISOString(),
      people: [{ id: "c2", name: "이채은" }],
    });
    expect((await service.findSuggestions("c1")).map(s => s.title)).toEqual([
      "박소현 모임",
    ]);
  });

  test("인원이 친구 id인 일정은 그 친구의 다른 대화방에서도, 예전 대화방 id 일정도 계속 나옴 (#140)", async () => {
    const { service } = setup();
    const at = (day: number) => new Date(2026, 11, day, 12).toISOString();
    await service.add({ title: "친구 id 일정", date: at(1), people: [{ id: "p1", name: "이채은" }] });
    await service.add({ title: "카톡방 일정", date: at(2), people: [{ id: "c1", name: "이채은" }] });
    await service.add({ title: "인스타방 일정", date: at(3), people: [{ id: "c2", name: "이채은" }] });
    await service.add({ title: "다른 친구 일정", date: at(4), people: [{ id: "p2", name: "박소현" }] });

    const mine = (list: { title: string; readOnly?: boolean }[]) =>
      list.filter(e => !e.readOnly).map(e => e.title);
    // 같은 친구(p1)의 카톡방 c1·인스타방 c2 모두 친구 id 일정이 보이고, 그 방 id 일정도 보임
    expect(mine(await service.listForConversation("c1", "p1"))).toEqual([
      "친구 id 일정",
      "카톡방 일정",
    ]);
    expect(mine(await service.listForConversation("c2", "p1"))).toEqual([
      "친구 id 일정",
      "인스타방 일정",
    ]);
    // personId가 없으면 지금과 같음 (대화방 id만)
    expect(mine(await service.listForConversation("c1"))).toEqual(["카톡방 일정"]);
  });

  test("친구를 합쳐 없어진 친구 id 인원의 일정도 합쳐진 친구의 대화방에서 나옴 (#140)", async () => {
    const storage = createMemoryStorage();
    // p-new(NEW)를 p1에 합쳤고, p-old는 p-new에 합쳐진 적이 있음 (여러 번 합침)
    const service = createCalendarService({
      storage,
      friends: {
        list: async () => [],
        getLinks: async () => ({
          persons: [],
          accounts: [],
          analysisOff: [],
          mergedInto: { "p-new": "p1", "p-old": "p-new" },
        }),
      },
      conversation: { get: async () => detail([], "p1") },
      now: () => NOW,
    });
    const at = (day: number) => new Date(2026, 11, day, 12).toISOString();
    await service.add({ title: "NEW 때 만든 일정", date: at(1), people: [{ id: "p-new", name: "010-1234-5678" }] });
    await service.add({ title: "더 예전 일정", date: at(2), people: [{ id: "p-old", name: "민지" }] });
    await service.add({ title: "다른 사람 일정", date: at(3), people: [{ id: "p2", name: "박소현" }] });

    expect((await service.listForConversation("c9", "p1")).map(e => e.title)).toEqual([
      "NEW 때 만든 일정",
      "더 예전 일정",
    ]);
  });

  test("새 일정 발견: 같은 친구를 인원으로 넣은 같은 일정이 있으면 안 나옴 (#140)", async () => {
    const texts = ["11월 29일 오후 1시 청첩장 모임!", "12월 12일 결혼식이야"];
    const withFriend = setup(texts, "p1");
    // 다른 대화방에서 그 친구(친구 id)를 인원으로 추가한 같은 날짜·시간 일정
    await withFriend.service.add({
      title: "청모",
      date: new Date(2026, 10, 29, 13).toISOString(),
      people: [{ id: "p1", name: "이채은" }],
    });
    expect((await withFriend.service.findSuggestions("c1")).map(s => s.title)).toEqual([
      "박소현 결혼식",
    ]);

    // 대화가 친구와 연결돼 있지 않으면 친구 id 일정은 상관없음 (지금과 같음)
    const noFriend = setup(texts);
    await noFriend.service.add({
      title: "청모",
      date: new Date(2026, 10, 29, 13).toISOString(),
      people: [{ id: "p1", name: "이채은" }],
    });
    expect((await noFriend.service.findSuggestions("c1")).map(s => s.title)).toEqual([
      "박소현 청모",
      "박소현 결혼식",
    ]);
  });

  test("없는 일정은 EVENT_NOT_FOUND", async () => {
    const { service } = setup();
    const error = await service.get("nope").catch(e => e);
    expect(getErrorCode(error)).toBe(CALENDAR_ERROR_CODE.notFound);
  });
});
