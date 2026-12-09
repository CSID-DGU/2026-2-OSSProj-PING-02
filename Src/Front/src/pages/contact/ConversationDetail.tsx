import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, ScrollView, StyleSheet } from "react-native";
import {
  useFocusEffect,
  useRoute,
  type RouteProp,
} from "@react-navigation/native";
import styled from "styled-components/native";
import { Dialog } from "@core/ui/dialog";
import { UnderlineTabs } from "@core/ui/tabs";
import { useToast } from "@core/ui/toast";
import DeferSheet from "@components/contact/DeferSheet";
import LoadState from "@components/contact/LoadState";
import LongMessageNotice from "@components/contact/LongMessageNotice";
import ProfileCard from "@components/contact/ProfileCard";
import RelationTab from "@components/contact/RelationTab";
import ReplySection, {
  type ReplySendKind,
} from "@components/contact/ReplySection";
import SendMessengerDialog from "@components/contact/SendMessengerDialog";
import SessionCard from "@components/contact/SessionCard";
import SummaryBlock from "@components/contact/SummaryBlock";
import newEmptyImage from "@assets/img/friend/malssi-new-empty.png";
import ConversationSchedule from "@components/calendar/ConversationSchedule";
import TabScreen from "@components/main/TabScreen";
import { accountLabelOf, RELATION_OPTIONS } from "@constants/contact";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { useConversationDetail } from "@hooks/useConversationDetail";
import { useHomeHelp } from "@hooks/useHomeHelp";
import { useReplyFlow } from "@hooks/useReplyFlow";
import { useScrollToFocusedInput } from "@hooks/useScrollToFocusedInput";
import {
  appsOf,
  CONVERSATION_ERROR_CODE,
  getErrorCode,
  services,
  sourceMessagesOf,
  type ConversationDetail as Detail,
  type MessengerApp,
} from "@services";
import type { AppParamList } from "@routes/types";
import { useReplyConfirm } from "@stores/ReplyConfirmProvider";

// 05 연락 D03 연락 상세 (1:1) · D05 단체방 (Figma "05 연락 최종")
// 앱바: ← 가운데 "연락" + 🔔 / 프로필 카드 / 탭(최근 연락·관계·관련 일정)
// 최근 연락: 장문 안내(잘린 메시지가 있을 때) → 1:1은 세션마다 요약 카드 + 답장하기 (#143, SessionCard)
//   단톡(D05)은 대화방 단위 요약 → 답장하기 그대로
// 같은 친구라도 누른 메신저(대화방)의 연락만 (Figma D01·D03, #143: #115의 계정별 카드 묶기를 되돌림)
// 예전 08·09-A·09-B·09-C·10 화면을 이 한 화면의 구역으로 합침 (팀 확정)
type DetailTab = "recent" | "relation" | "schedule";

const TABS: { key: DetailTab; label: string }[] = [
  { key: "recent", label: "최근 연락" },
  { key: "relation", label: "관계" },
  { key: "schedule", label: "관련 일정" },
];

interface ContactInfo {
  apps: MessengerApp[];
  phone: string | null;
  birthday: string | null;
}

interface SendDialogState {
  mode: "direct" | "messenger";
  kind: ReplySendKind;
  text: string;
  // 1:1 세션 카드에서 보낸 경우 그 세션 (#143)
  sessionId?: string;
}

const SEND_WORD: Record<ReplySendKind, string> = {
  selected: "선택한",
  edited: "수정한",
  written: "작성한",
};

// 시안 문구 그대로
// - 바로 보내기: Figma "Dialog_선택한 답장 복사하기 이후 바로 보내기 팝업창" (그대로 둠, 팀 확정)
// - 메신저 열기: 2026-11-28 수정 시안 — 선택한·수정한·작성한 모두 설명 없이 제목 + 메신저 고르기
const directDialogText = (kind: ReplySendKind) => ({
  title: `${SEND_WORD[kind]} 답장을 지금 바로 보내볼까요?`,
  description: "아래 버튼만 누르면 자동으로 답장이 보내져요.",
  confirmLabel: "바로 보내기",
});

const messengerDialogTitle = (kind: ReplySendKind) =>
  `${SEND_WORD[kind]} 답장을 지금 보내볼까요?`;

// 단톡 요약 카드 본문 (1:1 세션 카드는 SessionCard의 bodyOf가 같은 순서로). 카드가 본 범위(#120)의 마지막 메시지를 D04에서 보완했으면 그 요약을 먼저 (#142:
// 붙여 넣은 요약은 대화방 AI 결과에 넣지 않아서, 1:1에서 보완한 마지막 메시지가 카드에 바로 보이게)
export const summaryOf = (room: Detail) => {
  const { analysis, lastMessage } = room;
  const pasted = sourceMessagesOf(room).at(-1)?.pastedSummary;
  if (pasted) return pasted;
  // #191 요약을 만드는 중이어도 원문을 가리지 않음 (안내는 summaryNoteOf가 본문 위에 한 줄로)
  return analysis.status === "done" && analysis.summary ? analysis.summary : lastMessage.text;
};

// #191 단톡 요약 카드 안내: 보내는 중(pending)·자동 요약 차례(summarizing)면 만드는 중, 실패면 실패 + 다시 시도
export const summaryNoteOf = (room: Detail) =>
  room.analysis.status === "failed"
    ? ("failed" as const)
    : room.analysis.status === "pending" || (room.summarizing && !room.analysis.summary)
    ? ("pending" as const)
    : undefined;

const ConversationDetail = () => {
  const navigation = useAuthNavigation();
  const { params } = useRoute<RouteProp<AppParamList, "ConversationDetail">>();
  const { conversationId, startReply = false } = params;
  const { state, retry, reload, retryAnalyze } = useConversationDetail(conversationId);

  const goBack = () => navigation.goBack();

  if (state.status !== "ready") {
    return (
      <TabScreen
        title="연락"
        onBack={goBack}
        divider={false}
        background="surface"
      >
        <LoadState
          status={state.status}
          loadingLabel="연락을 불러오는 중"
          errorTitle="연락을 불러오지 못했어요"
          onRetry={retry}
        />
      </TabScreen>
    );
  }

  return (
    <DetailBody
      key={conversationId}
      detail={state.detail}
      startReply={startReply}
      onReload={reload}
      onRetrySummary={retryAnalyze}
      onLeave={goBack}
    />
  );
};

interface DetailBodyProps {
  detail: Detail;
  startReply: boolean;
  onReload: () => void;
  // #191 요약 다시 시도 (대화방 요청이 실패했을 때)
  onRetrySummary: () => void;
  onLeave: () => void;
}

const DetailBody = ({
  detail,
  startReply,
  onReload,
  onRetrySummary,
  onLeave,
}: DetailBodyProps) => {
  const navigation = useAuthNavigation();
  const toast = useToast();
  const replyConfirm = useReplyConfirm();
  const { mode } = useHomeHelp();
  const { conversation, messages, analysis, sessions } = detail;
  const group = conversation.kind === "group";
  const [tab, setTab] = useState<DetailTab>("recent");
  const [contact, setContact] = useState<ContactInfo | null>(null);
  // null = 아직 확인 중
  const [direct, setDirect] = useState<boolean | null>(null);
  const [sendDialog, setSendDialog] = useState<SendDialogState | null>(null);
  // 나중에 답하기 시트: 연 세션 (단톡은 sessionId 없음)
  const [deferFor, setDeferFor] = useState<{ sessionId?: string } | null>(null);
  const [deferSaving, setDeferSaving] = useState(false);
  const sending = useRef(false);
  // 관계 설명·답장 입력칸을 누르면 키보드 위로 (#158)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealInput = useScrollToFocusedInput(scrollRef);
  // 관련 일정 탭 안 일정 상세가 열려 있으면 뒤로가기를 그쪽이 처리
  const scheduleBack = useRef<(() => boolean) | null>(null);
  // 1:1 세션 카드마다 답장 단계 되돌리기 (#143)
  const sessionBacks = useRef(new Map<string, () => boolean>());
  const registerBack = useCallback(
    (sessionId: string, fn: (() => boolean) | null) => {
      if (fn) sessionBacks.current.set(sessionId, fn);
      else sessionBacks.current.delete(sessionId);
    },
    []
  );

  // 알림의 바로 답장을 쓸 수 있는지 (보내기 팝업 종류)
  useEffect(() => {
    let alive = true;
    services.messenger
      .canReplyDirectly(conversation.id)
      .then((value) => alive && setDirect(value))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [conversation.id]);

  // 단톡(D05) 답장하기: 대화방 단위 그대로
  const flow = useReplyFlow({
    conversationId: conversation.id,
    needsStance: analysis.tags.includes("question"),
    startWithWrite: mode === "write",
  });

  // 07 캘린더 F02 "답장 보내기"로 왔으면 답장하기를 바로 시작 (처음 한 번만, 1:1은 가장 최근 세션 카드)
  // 직접 쓰기 모드면 이미 작성 상자부터라 그대로
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!group || !startReply || autoStarted.current) return;
    autoStarted.current = true;
    if (flow.step.kind === "start") flow.start();
  }, [group, startReply, flow]);

  // 1:1 친구: 전화번호·생일·연결된 메신저 (번호는 가져온 기기 연락처, 친구 정보에서 읽음)
  useEffect(() => {
    if (group || !conversation.personId) return;
    let alive = true;
    services.friends
      .get(conversation.personId)
      .then((friend) => {
        if (!alive) return;
        const apps = appsOf(friend.accounts);
        setContact({
          apps: apps.length > 0 ? apps : [conversation.app],
          phone: friend.person.phone ?? null,
          birthday: friend.person.birthday ?? null,
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [group, conversation.personId, conversation.app]);

  // 답장 단계를 한 단계 되돌림 (단톡은 대화방 flow, 1:1은 답장을 고르는 중인 세션 카드)
  const replyBack = () => {
    if (group) return flow.back();
    for (const back of sessionBacks.current.values()) {
      if (back()) return true;
    }
    return false;
  };

  // 앱바 ←와 안드로이드 뒤로가기가 같은 동작: 답장 단계를 한 단계씩 되돌리고, 첫 단계면 나감
  const back = () => {
    if (tab === "recent" && replyBack()) return;
    if (tab === "schedule" && scheduleBack.current?.()) return;
    onLeave();
  };
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () =>
        tab === "recent"
          ? replyBack()
          : tab === "schedule"
          ? scheduleBack.current?.() ?? false
          : false
      );
      return () => sub.remove();
      // replyBack은 렌더마다 새로 만들어지지만 읽는 값(group·flow·ref)은 deps로 충분
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, flow, group])
  );

  // 입력 상자 안 복사 아이콘 (시안에 토스트 없음, 팀 확정)
  const copy = async (text: string) => {
    try {
      await services.messenger.copyText(text.trim());
      toast.show("답장을 복사했어요");
    } catch {
      toast.show("복사하지 못했어요. 다시 시도해 주세요", { icon: "error" });
    }
  };

  // 보내기 팝업 (Figma "Dialog_선택한 답장 복사하기 이후 메신저 열기 / 바로 보내기 팝업창")
  // - 바로 답장이 되는 대화: "바로 보내기" 팝업 (자동 전송 없음, 팝업에서 눌러야 보냄)
  // - 안 되는 대화: 누르는 순간 복사 → "메신저 열기" 팝업
  const send = async (text: string, kind: ReplySendKind, sessionId?: string) => {
    // 화면을 열자마자 눌러 아직 모르면 그때 확인
    const canDirect =
      direct ??
      (await services.messenger
        .canReplyDirectly(conversation.id)
        .catch(() => false));
    if (canDirect) {
      setSendDialog({ mode: "direct", kind, text, sessionId });
      return;
    }
    try {
      await services.messenger.copyText(text.trim());
      setSendDialog({ mode: "messenger", kind, text, sessionId });
    } catch {
      toast.show("복사하지 못했어요. 다시 시도해 주세요", { icon: "error" });
    }
  };

  // 팝업 버튼을 누른 뒤 (시안 없음, 팀 확정) TODO(Figma 문구 확인): 토스트 문구
  // 메신저 열기 → 고른 앱을 열고, 앱에 돌아오면 "답장을 보내셨나요?" (ReplyConfirmProvider, Figma Frame 66)
  // - 그 대화의 앱이면 그 대화방을 바로 엶 (#69), 다른 앱이면 그 앱 첫 화면
  // - 앱을 못 열어도 복사는 됐으니 그대로 둠
  // - 복사한 답장은 내가 보낸 메시지로 남겨 다음 AI 요약의 참고로 씀 (#143, "아직 보내지 않았어요"면 지움)
  const openMessenger = async (app: MessengerApp) => {
    const dialog = sendDialog;
    setSendDialog(null);
    await replyConfirm.remember(conversation.id, dialog?.sessionId);
    if (dialog) {
      await services.conversation
        .recordSentReply(conversation.id, dialog.text)
        .catch(() => {});
    }
    await services.messenger
      .openApp(app, app === conversation.app ? conversation.id : undefined)
      .catch(() => {});
  };

  // 바로 보내기 → 보낸 뒤 토스트. 남은 세션이 없으면 목록으로, 있으면 상세에 남아 다음 카드를 보여 줌
  // 실패하면 토스트만 (상세에 남음)
  const sendDirectly = async () => {
    if (!sendDialog || sending.current) return;
    const { sessionId } = sendDialog;
    const text = sendDialog.text.trim();
    setSendDialog(null);
    sending.current = true;
    try {
      await services.messenger.sendReply(conversation.id, text);
    } catch (error) {
      sending.current = false;
      // 알림이 사라졌으면 다음부터는 메신저 열기 팝업으로
      if (getErrorCode(error) === CONVERSATION_ERROR_CODE.replyUnavailable) {
        setDirect(false);
      }
      toast.show("보내지 못했어요. 복사해서 메신저에서 보내 주세요", {
        icon: "error",
      });
      return;
    }
    // 보내기는 끝났으니 답장함 표시가 실패해도 보낸 것으로 안내
    await services.conversation
      .recordSentReply(conversation.id, text)
      .catch(() => {});
    await services.conversation
      .markReplied(conversation.id, sessionId)
      .catch(() => {});
    toast.show("답장을 보냈어요");
    sending.current = false;
    if (sessionId && sessions.length > 1) {
      onReload();
      return;
    }
    navigation.popToTop();
  };

  // 나중에 답하기: 저장하면 시안대로 상세에 남고 토스트만 ("내일 오전 9시에 다시 알려드릴게요")
  // 알림 예약은 deferReply 안에서 (#91 services.reminders: 대화 키·시각만, 처음이면 앱 알림 권한 팝업)
  const defer = async (remindAt: Date, label: string) => {
    setDeferSaving(true);
    try {
      await services.conversation.deferReply(
        conversation.id,
        remindAt.toISOString(),
        deferFor?.sessionId
      );
      toast.show(`${label}에 다시 알려드릴게요`);
      onReload();
    } catch {
      toast.show("잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요", {
        icon: "error",
      });
    } finally {
      setDeferSaving(false);
      setDeferFor(null);
    }
  };

  // 이번에는 답장하지 않기 (#143, Figma D03 "Action / 취소"): 그 세션을 끝내고 카드를 뺌
  // 원문·요약 기록·친구 관계는 그대로. TODO(Figma 문구 확인): 토스트 문구 (시안 없음)
  const skip = async (sessionId: string) => {
    try {
      await services.conversation.markChecked(conversation.id, sessionId);
      toast.show("이번 연락은 답장하지 않고 넘겼어요");
      onReload();
    } catch {
      toast.show("잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요", {
        icon: "error",
      });
    }
  };

  const relationLabel = RELATION_OPTIONS.find(
    (o) => o.value === conversation.relation
  )?.label;
  // 장문 안내: 끝나지 않은 세션에 잘린 상대 장문이 있을 때만 (#143, 끝낸 세션의 장문은 다시 묻지 않음)
  const truncated = detail.hasTruncated;
  const summaryBody = summaryOf(detail);

  // D05: 나를 언급한 메시지 (없으면 "나를 언급한 질문은 없어요", 디자이너 확인)
  const mentions = messages.filter((m) =>
    analysis.highlightedMessageIds.includes(m.id)
  );
  const mentionBody = mentions
    .map((m) => `${m.senderName}: ${m.text}`)
    .join("\n");
  const replyNeeded = group && analysis.needsReply && mentions.length > 0;
  // 원문 확인하기 범위 (#120): 요약 카드가 본 메시지 + 그 요약 뒤 새로 온 메시지 (sourceMessagesOf)
  // D05 "나를 언급한 내용"·"답장 필요"는 카드 본문·답장 필요 판단은 그대로 두고, 펼치는 원문만 같은 범위로 거름
  const source = sourceMessagesOf(detail);
  const sourceIds = new Set(source.map((m) => m.id));
  const mentionSource = mentions.filter((m) => sourceIds.has(m.id));

  const lastMention = mentions.at(-1);

  return (
    <TabScreen title="연락" onBack={back} divider={false} background="surface">
      <ScrollView
        ref={scrollRef}
        onLayout={revealInput}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Top>
          <ProfileCard
            name={conversation.title}
            relationLabel={relationLabel}
            // ✏️ → D06 친구 설정 (#133). 단톡·친구와 연결 안 된 대화는 친구가 없어 숨김
            onEdit={
              !group && conversation.personId
                ? () =>
                    navigation.navigate("FriendSettings", {
                      personId: conversation.personId!,
                    })
                : undefined
            }
            apps={contact?.apps ?? [conversation.app]}
            contact={
              group
                ? undefined
                : {
                    phone: contact?.phone ?? null,
                    birthday: contact?.birthday ?? null,
                  }
            }
          />
        </Top>
        <TabsSlot>
          <UnderlineTabs tabs={TABS} value={tab} onChange={setTab} />
        </TabsSlot>

        {tab === "relation" && (
          <RelationTab conversation={conversation} onSaved={onReload} />
        )}
        {tab === "schedule" && (
          <ConversationSchedule
            conversation={conversation}
            messages={messages}
            backRef={scheduleBack}
          />
        )}
        {tab === "recent" && (
          <>
            {truncated && (
              <Block $top={12}>
                <LongMessageNotice
                  onPress={() =>
                    navigation.navigate("TruncatedMessage", {
                      conversationId: conversation.id,
                    })
                  }
                />
              </Block>
            )}

            {group ? (
              <>
                <Block $top={truncated ? 18 : 30}>
                  <BigTitle accessibilityRole="header">요약</BigTitle>
                </Block>
                <Block $top={4}>
                  <SummaryBlock
                    title="전체 대화"
                    titleSize="sub"
                    group
                    cardTitle={conversation.title}
                    body={summaryBody}
                    note={summaryNoteOf(detail)}
                    onRetry={onRetrySummary}
                    app={conversation.app}
                    receivedAt={conversation.lastMessageAt}
                    messages={source}
                  />
                </Block>
                <Block $top={20}>
                  <SummaryBlock
                    title="나를 언급한 내용"
                    titleSize="sub"
                    group
                    cardTitle={
                      lastMention
                        ? accountLabelOf(conversation.app, lastMention)
                        : undefined
                    }
                    body={mentionBody || "나를 언급한 질문은 없어요"}
                    app={conversation.app}
                    receivedAt={
                      lastMention?.receivedAt ?? conversation.lastMessageAt
                    }
                    messages={mentionSource}
                  />
                </Block>
                {replyNeeded && (
                  <>
                    <Block $top={20}>
                      <BigTitle accessibilityRole="header">요약</BigTitle>
                    </Block>
                    <Block $top={4}>
                      <SummaryBlock
                        title="답장 필요"
                        titleSize="sub"
                        group
                        cardTitle="직접 질문 건"
                        body={mentionBody}
                        app={conversation.app}
                        receivedAt={mentions.at(-1)!.receivedAt}
                        messages={mentionSource}
                      />
                    </Block>
                  </>
                )}
                <Block $top={20}>
                  <ReplySection
                    flow={flow}
                    mode={mode}
                    startLabel={
                      replyNeeded ? "답장 필요 건에 답장하기" : "답장 추천 받기"
                    }
                    onDefer={() => setDeferFor({})}
                    onCopy={copy}
                    onSend={(text, kind) => send(text, kind)}
                  />
                </Block>
              </>
            ) : sessions.length > 0 ? (
              // 1:1: 세션마다 요약 카드 + 답장하기 (최근 순, #143)
              <Block $top={truncated ? 18 : 30}>
                {sessions.map((session, i) => (
                  <SessionCard
                    key={session.id}
                    conversation={conversation}
                    session={session}
                    first={i === 0}
                    multiple={sessions.length > 1}
                    roomStatus={analysis.status}
                    mode={mode}
                    autoStart={startReply && i === 0}
                    registerBack={registerBack}
                    onCopy={copy}
                    onSend={(sessionId, text, kind) =>
                      send(text, kind, sessionId)
                    }
                    onDefer={(sessionId) => setDeferFor({ sessionId })}
                    onSkip={skip}
                    onRetrySummary={i === 0 ? onRetrySummary : undefined}
                  />
                ))}
              </Block>
            ) : (
              // 남은 세션이 없음 (모두 답장했거나 넘김). 06 친구 E02 빈 상태(Figma 786:18885)의 문구 + 캐릭터 모양을
              // 그대로 쓰고 문구만 바꿈 (사용자 확인, #143). 연락처 연동 버튼은 없음
              <Empty $top={truncated ? 18 : 32}>
                <EmptyText accessibilityRole="header">
                  {"새로 온 연락이 없어요.\n답장했거나 넘긴 연락은 여기서 정리돼요."}
                </EmptyText>
                <EmptyImage source={newEmptyImage} accessible={false} />
              </Empty>
            )}
          </>
        )}
      </ScrollView>

      <DeferSheet
        visible={!!deferFor}
        onClose={() => setDeferFor(null)}
        onConfirm={defer}
        saving={deferSaving}
      />
      {sendDialog?.mode === "direct" && (
        <Dialog
          visible
          {...directDialogText(sendDialog.kind)}
          onConfirm={sendDirectly}
          onClose={() => setSendDialog(null)}
        />
      )}
      <SendMessengerDialog
        visible={sendDialog?.mode === "messenger"}
        title={messengerDialogTitle(sendDialog?.kind ?? "selected")}
        defaultApp={conversation.app}
        onOpen={openMessenger}
        onClose={() => setSendDialog(null)}
      />
    </TabScreen>
  );
};

const styles = StyleSheet.create({ content: { paddingBottom: 24 } });

const Top = styled.View`
  padding-top: 2px;
`;

const TabsSlot = styled.View`
  margin-top: 16px;
  padding: 0px 16px;
`;

const Block = styled.View<{ $top: number }>`
  margin-top: ${({ $top }) => $top}px;
`;

// 06 친구 E02 빈 상태(Figma 786:18885)와 같은 배치: 탭 아래 32 → 문구(13/20 Medium, 가운데) → 32 → 캐릭터 120×110
// 그림은 친구 탭 빈 상태와 같은 malssi-new-empty (#137)
const Empty = styled.View<{ $top: number }>`
  margin-top: ${({ $top }) => $top}px;
  align-items: center;
  gap: 32px;
  padding: 0px 40px;
`;

const EmptyText = styled.Text`
  ${({ theme }) => theme.fonts.bodySmallMedium};
  color: ${({ theme }) => theme.colors.textPrimary};
  text-align: center;
`;

const EmptyImage = styled.Image`
  width: 120px;
  height: 110px;
`;

const BigTitle = styled.Text`
  padding-left: 26px;
  ${({ theme }) => theme.fonts.titleHomeSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export default ConversationDetail;
