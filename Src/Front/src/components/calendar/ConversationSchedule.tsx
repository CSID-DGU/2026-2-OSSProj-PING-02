import { useCallback, useEffect, useState, type MutableRefObject } from "react";
import styled, { useTheme } from "styled-components/native";
import { Button } from "@core/ui/button";
import {
  DateTimeSheet,
  formatDate,
  formatDateTime,
  startOfDay,
} from "@core/ui/calendar";
import { Dialog } from "@core/ui/dialog";
import { PlusIcon } from "@core/ui/icon";
import { useToast } from "@core/ui/toast";
import LoadState from "@components/contact/LoadState";
import ScheduleEmpty from "@components/contact/ScheduleEmpty";
import {
  services,
  type CalendarEvent,
  type Conversation,
  type ConversationDetail,
  type EventPerson,
  type EventSuggestion,
} from "@services";
import EventCard from "./EventCard";
import EventForm, {
  eventFormOf,
  eventInputOf,
  isEventFormReady,
  type EventFormValue,
} from "./EventForm";
import NewEventSheet from "./NewEventSheet";
import PeopleSheet from "./PeopleSheet";

// 05 연락 D03 관련 일정 탭 (Figma "1_1 연락_관련 일정 / 빈 상태 / 새 일정 발견 / 새 일정 추가 / 일정 상세 수정", 시안 ÷2)
// - 새 일정이 발견됐어요: 이 대화 메시지에서 찾은 일정 (findSuggestions). 일정에 추가 → 찾은 내용으로 채운 새 일정 추가 시트,
//   무시 → 다시 안 보임
// - 다가오는 일정(오늘부터, 가까운 순) · 지난 일정(연도별, 최근 순, 진한 카드). 연결된 친구면 그 친구 생일도
// - "+ 일정 추가": 이 사람을 인원에 넣은 새 일정 추가 시트 (인원은 D03 시안대로 한 줄 요약 + 변경)
// - 카드를 누르면 탭 안에서 일정 상세 (시안: 연락 화면을 떠나지 않음). 수정하기 → 수정 완료 하기,
//   수정 중 "일정 삭제"는 캘린더 F02와 같음. 친구 생일은 고칠 수 없음
// - ←·안드로이드 뒤로가기: 수정 중이면 보기로, 상세면 목록으로 (backRef로 상세 화면에 알려 줌)
interface ConversationScheduleProps {
  conversation: Conversation;
  // 연락 상세가 다시 불러온 메시지. 바뀌면(새 메시지 등) 일정을 다시 찾음 (#100)
  messages?: ConversationDetail["messages"];
  // true를 돌려주면 뒤로가기를 여기서 처리함
  backRef: MutableRefObject<(() => boolean) | null>;
}

type LoadStatus =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      events: CalendarEvent[];
      suggestions: EventSuggestion[];
    };

const ConversationSchedule = ({
  conversation,
  messages,
  backRef,
}: ConversationScheduleProps) => {
  const theme = useTheme();
  const [state, setState] = useState<LoadStatus>({ status: "loading" });
  const [adding, setAdding] = useState<EventSuggestion | "new" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let alive = true;
    Promise.all([
      services.calendar.listForConversation(
        conversation.id,
        conversation.personId ?? undefined
      ),
      // 일정 찾기가 실패해도 목록은 보여 줌
      services.calendar.findSuggestions(conversation.id).catch(() => []),
    ])
      .then(([events, suggestions]) => {
        if (alive) setState({ status: "ready", events, suggestions });
      })
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
  }, [conversation.id, conversation.personId, reloadKey, messages]);

  const ready = state.status === "ready" ? state : null;
  const opened = ready?.events.find((e) => e.id === openId) ?? null;

  // 상세가 열려 있지 않으면 뒤로가기는 상세 화면이 처리 (상세는 아래 EventDetail이 덮어씀)
  useEffect(() => {
    if (!opened) backRef.current = null;
  }, [opened, backRef]);

  // 1:1이면 그 사람을 인원으로 시작 (단체방은 비워 둠)
  // 친구와 연결된 1:1은 친구 id (#140, 같은 친구의 다른 대화방에서도 보임), 연결이 없으면 대화방 id
  const me: EventPerson[] =
    conversation.kind === "direct"
      ? [{ id: conversation.personId ?? conversation.id, name: conversation.title }]
      : [];

  const dismiss = async (key: string) => {
    if (!ready) return;
    setState({
      ...ready,
      suggestions: ready.suggestions.filter((s) => s.key !== key),
    });
    await services.calendar.dismissSuggestion(key).catch(() => {});
  };

  if (state.status !== "ready") {
    return (
      <Center>
        <LoadState
          status={state.status}
          loadingLabel="일정을 불러오는 중"
          errorTitle="일정을 불러오지 못했어요"
          onRetry={reload}
        />
      </Center>
    );
  }

  if (opened) {
    return (
      <EventDetail
        key={opened.id}
        initial={opened}
        backRef={backRef}
        onClose={() => setOpenId(null)}
        onChanged={reload}
      />
    );
  }

  const today = startOfDay(new Date()).getTime();
  const upcoming = state.events.filter(
    (e) => new Date(e.date).getTime() >= today
  );
  const past = state.events
    .filter((e) => new Date(e.date).getTime() < today)
    .reverse();
  const years = [...new Set(past.map((e) => new Date(e.date).getFullYear()))];
  const suggestion = adding !== null && adding !== "new" ? adding : null;

  return (
    <Wrapper>
      {state.suggestions.length > 0 && (
        <>
          <Found accessibilityRole="header">새 일정이 발견됐어요 !</Found>
          {state.suggestions.map((s) => (
            <SuggestionCard
              key={s.key}
              suggestion={s}
              onAdd={() => setAdding(s)}
              onDismiss={() => dismiss(s.key)}
            />
          ))}
        </>
      )}

      <HeaderRow $top={state.suggestions.length > 0 ? 28 : 0}>
        <Title accessibilityRole="header">다가오는 일정</Title>
        {upcoming.length > 0 && (
          <AddLink
            onPress={() => setAdding("new")}
            accessibilityRole="button"
            accessibilityLabel="일정 추가"
            hitSlop={12}
          >
            <PlusIcon size={14} color={theme.colors.textSecondary} />
            <AddLinkText>일정 추가</AddLinkText>
          </AddLink>
        )}
      </HeaderRow>
      {upcoming.length === 0 ? (
        <ScheduleEmpty
          name={conversation.title}
          onAdd={() => setAdding("new")}
        />
      ) : (
        <Cards>
          {upcoming.map((e) => (
            <EventCard key={e.id} event={e} onPress={() => setOpenId(e.id)} />
          ))}
        </Cards>
      )}

      <Title accessibilityRole="header" $top={upcoming.length === 0 ? 48 : 28}>
        지난 일정
      </Title>
      {past.length === 0 ? (
        <Muted>아직 지난 일정이 없어요</Muted>
      ) : (
        years.map((year) => (
          <YearBlock key={year}>
            <Year accessibilityRole="header">{String(year)}</Year>
            <Cards $top={8}>
              {past
                .filter((e) => new Date(e.date).getFullYear() === year)
                .map((e) => (
                  <EventCard
                    key={e.id}
                    event={e}
                    tone="dark"
                    onPress={() => setOpenId(e.id)}
                  />
                ))}
            </Cards>
          </YearBlock>
        ))
      )}

      <NewEventSheet
        visible={adding !== null}
        onClose={() => setAdding(null)}
        onAdded={reload}
        initialPeople={me}
        initialValue={
          suggestion
            ? {
                title: suggestion.title,
                date: new Date(suggestion.date),
                allDay: suggestion.allDay,
                place: suggestion.place ?? "",
              }
            : undefined
        }
        source={suggestion?.source}
        peopleSummary
      />
    </Wrapper>
  );
};

// "새 일정이 발견됐어요" 카드: 제목 · 날짜(시간) · 장소 · 일정에 추가 / 무시
// 시안 버튼(진한 갈색 채움 · 흰 바탕 테두리)이 공통 Button 종류에 없어 카드 안에서 토큰 색으로 그림
// TODO(디자이너 공유): 공통 Button에 같은 모양이 생기면 바꾸기
const SuggestionCard = ({
  suggestion,
  onAdd,
  onDismiss,
}: {
  suggestion: EventSuggestion;
  onAdd: () => void;
  onDismiss: () => void;
}) => {
  const date = new Date(suggestion.date);
  const when = suggestion.allDay ? formatDate(date) : formatDateTime(date);
  return (
    <Suggestion>
      <SuggestionTitle numberOfLines={1}>{suggestion.title}</SuggestionTitle>
      <SuggestionBody>{when}</SuggestionBody>
      {suggestion.place && <SuggestionBody>{suggestion.place}</SuggestionBody>}
      <SuggestionActions>
        <Primary
          onPress={onAdd}
          accessibilityRole="button"
          accessibilityLabel={`${suggestion.title} 일정에 추가`}
        >
          <PrimaryText>일정에 추가</PrimaryText>
        </Primary>
        <Outline
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel={`${suggestion.title} 무시`}
        >
          <OutlineText>무시</OutlineText>
        </Outline>
      </SuggestionActions>
    </Suggestion>
  );
};

// 탭 안 일정 상세 (Figma "1_1 연락_일정 상세 수정" · "-1"): "일정 상세" · 입력 칸 · 수정하기 / 수정 완료 하기
// 캘린더 F02와 같은 EventForm. 수정 중 "일정 삭제"(확인 팝업)는 F02와 같음 (팀 확정)
const EventDetail = ({
  initial,
  backRef,
  onClose,
  onChanged,
}: {
  initial: CalendarEvent;
  backRef: MutableRefObject<(() => boolean) | null>;
  onClose: () => void;
  onChanged: () => void;
}) => {
  const toast = useToast();
  const [event, setEvent] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<EventFormValue>(() =>
    eventFormOf(initial)
  );
  const [sheet, setSheet] = useState<"date" | "people" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const back = useCallback(() => {
    if (editing) {
      setValue(eventFormOf(event));
      setEditing(false);
    } else {
      onClose();
    }
    return true;
  }, [editing, event, onClose]);

  useEffect(() => {
    backRef.current = back;
  }, [back, backRef]);

  const save = async () => {
    if (!isEventFormReady(value) || busy) return;
    setBusy(true);
    try {
      const next = await services.calendar.update(
        event.id,
        eventInputOf(value)
      );
      setEvent(next);
      setValue(eventFormOf(next));
      setEditing(false);
      // TODO(Figma 문구 확인): 시안에 없는 저장 완료 토스트 (F02와 같음)
      toast.show("일정을 저장했어요");
      onChanged();
    } catch {
      toast.show("일정을 저장하지 못했어요. 다시 시도해 주세요", {
        icon: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setConfirmDelete(false);
    setBusy(true);
    try {
      await services.calendar.remove(event.id);
      toast.show("일정을 지웠어요");
      onClose();
      onChanged();
    } catch {
      setBusy(false);
      toast.show("일정을 지우지 못했어요. 다시 시도해 주세요", {
        icon: "error",
      });
    }
  };

  return (
    <Wrapper>
      <Title accessibilityRole="header">일정 상세</Title>
      <Form>
        <EventForm
          value={value}
          onChange={setValue}
          editable={editing}
          onPickDate={() => setSheet("date")}
          onPickPeople={() => setSheet("people")}
        />
        <Actions>
          {editing ? (
            <>
              <Button
                fullWidth
                typo="labelButtonCompact"
                disabled={!isEventFormReady(value) || busy}
                onPress={save}
              >
                수정 완료 하기
              </Button>
              <Button
                variant="text"
                disabled={busy}
                onPress={() => setConfirmDelete(true)}
              >
                일정 삭제
              </Button>
            </>
          ) : (
            !event.readOnly && (
              <Button
                fullWidth
                typo="labelButtonCompact"
                onPress={() => setEditing(true)}
              >
                수정하기
              </Button>
            )
          )}
        </Actions>
      </Form>

      <DateTimeSheet
        visible={sheet === "date"}
        onClose={() => setSheet(null)}
        initialValue={value.date ?? undefined}
        onConfirm={(date) => {
          setValue((v) => ({ ...v, date, allDay: false }));
          setSheet(null);
        }}
      />
      <PeopleSheet
        visible={sheet === "people"}
        selected={value.people}
        onClose={() => setSheet(null)}
        onConfirm={(people) => {
          setValue((v) => ({ ...v, people }));
          setSheet(null);
        }}
      />
      {/* TODO(Figma 문구 확인): 시안에 없는 삭제 확인 팝업 (F02와 같음) */}
      <Dialog
        visible={confirmDelete}
        icon={null}
        title="이 일정을 지울까요?"
        description="지운 일정은 되돌릴 수 없어요."
        confirmLabel="지우기"
        onConfirm={remove}
        closeLabel="닫기"
        onClose={() => setConfirmDelete(false)}
      />
    </Wrapper>
  );
};

const Wrapper = styled.View`
  padding-top: 22px;
`;

const Center = styled.View`
  padding-top: 48px;
`;

const HeaderRow = styled.View<{ $top: number }>`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: ${({ $top }) => $top}px;
  padding-right: 26px;
`;

const Title = styled.Text<{ $top?: number }>`
  margin-top: ${({ $top }) => $top ?? 0}px;
  padding-left: 26px;
  ${({ theme }) => theme.fonts.titleHomeSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

// TODO(Figma 스타일 확인): "+ 일정 추가"는 가장 가까운 bodySmall
const AddLink = styled.Pressable`
  flex-direction: row;
  align-items: center;
  gap: 4px;
`;

const AddLinkText = styled.Text`
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Cards = styled.View<{ $top?: number }>`
  gap: 5px;
  margin-top: ${({ $top }) => $top ?? 16}px;
  padding: 0px 16px;
`;

const YearBlock = styled.View`
  margin-top: 16px;
`;

// TODO(Figma 스타일 확인): 연도는 가장 가까운 titleSection + textSecondary
const Year = styled.Text`
  padding-left: 16px;
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Muted = styled.Text`
  margin-top: 23px;
  text-align: center;
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textTertiary};
`;

// TODO(Figma 스타일 확인): "새 일정이 발견됐어요 !"는 가장 가까운 bodyLarge
const Found = styled.Text`
  text-align: center;
  ${({ theme }) => theme.fonts.bodyLarge};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

// 시안: 폭 328 · 높이 약 160 · 모서리 22 · 크림 바탕 · 테두리 (일정 카드와 같은 색)
const Suggestion = styled.View`
  margin: 14px 16px 0px;
  padding: 22px 15px 19px 16px;
  border-radius: 22px;
  border: 1px solid ${({ theme }) => theme.colors.borderDefault};
  background-color: ${({ theme }) => theme.colors.backgroundBase};
`;

const SuggestionTitle = styled.Text`
  ${({ theme }) => theme.fonts.titleHomeSection};
  color: ${({ theme }) => theme.colors.textPrimary};
  margin-bottom: 10px;
`;

// TODO(Figma 스타일 확인): 날짜·장소는 가장 가까운 bodyMedium
const SuggestionBody = styled.Text`
  ${({ theme }) => theme.fonts.bodyMedium};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const SuggestionActions = styled.View`
  flex-direction: row;
  gap: 9px;
  margin-top: 12px;
`;

const Primary = styled.Pressable`
  flex: 1.8;
  height: 42px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
  background-color: ${({ theme }) => theme.colors.actionPrimaryBg};
`;

const PrimaryText = styled.Text`
  ${({ theme }) => theme.fonts.labelButtonCompact};
  color: ${({ theme }) => theme.colors.textOnDark};
`;

const Outline = styled.Pressable`
  flex: 1;
  height: 42px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
  border: 1px solid ${({ theme }) => theme.colors.borderDefault};
  background-color: ${({ theme }) => theme.colors.surfaceDefault};
`;

const OutlineText = styled.Text`
  ${({ theme }) => theme.fonts.labelButtonCompact};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Form = styled.View`
  margin-top: 14px;
  padding: 0px 20px;
`;

const Actions = styled.View`
  gap: 5px;
  margin-top: 18px;
`;

export default ConversationSchedule;
