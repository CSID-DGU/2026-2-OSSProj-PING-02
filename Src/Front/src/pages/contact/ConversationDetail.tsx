import { useCallback, useEffect, useRef, useState } from "react";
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
import SummaryBlock from "@components/contact/SummaryBlock";
import ConversationSchedule from "@components/calendar/ConversationSchedule";
import TabScreen from "@components/main/TabScreen";
import { accountLabelOf, RELATION_OPTIONS } from "@constants/contact";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { useConversationDetail } from "@hooks/useConversationDetail";
import { useHomeHelp } from "@hooks/useHomeHelp";
import { useReplyFlow } from "@hooks/useReplyFlow";
import {
  appsOf,
  CONVERSATION_ERROR_CODE,
  getErrorCode,
  replyTargetOf,
  roomOfApp,
  services,
  sourceMessagesOf,
  type ConversationDetail as Detail,
  type MessengerApp,
} from "@services";
import type { AppParamList } from "@routes/types";
import { useReplyConfirm } from "@stores/ReplyConfirmProvider";

// 05 연락 D03 연락 상세 (1:1) · D05 단체방 (Figma "05 연락 최종")
// 앱바: ← 가운데 "연락" + 🔔 / 프로필 카드 / 탭(최근 연락·관계·관련 일정)
// 최근 연락: 장문 안내(잘린 메시지가 있을 때) → 요약(원문 확인하기) → 답장하기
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

// 요약 카드 본문: AI 요약 → 분석 중 안내 → 마지막 메시지
// 요약 카드 본문. 카드가 본 범위(#120)의 마지막 메시지를 D04에서 보완했으면 그 요약을 먼저 (#142:
// 붙여 넣은 요약은 대화방 AI 결과에 넣지 않아서, 1:1에서 보완한 마지막 메시지가 카드에 바로 보이게)
export const summaryOf = (room: Detail) => {
  const { analysis, lastMessage } = room;
  const pasted = sourceMessagesOf(room).at(-1)?.pastedSummary;
  if (pasted) return pasted;
  return analysis.status === "done" && analysis.summary
    ? analysis.summary
    : analysis.status === "pending"
    ? "정리하는 중이에요…"
    : lastMessage.text;
};

// D03 메시지 카드의 계정 이름 (Figma Frame 68): 그 대화방에서 상대가 보낸 마지막 메시지의 계정
const accountLabelFor = ({ conversation, messages, lastMessage }: Detail) => {
  const counterpart =
    [...messages].reverse().find((m) => m.accountId !== null) ?? lastMessage;
  return accountLabelOf(conversation.app, counterpart) || conversation.title;
};

const ConversationDetail = () => {
  const navigation = useAuthNavigation();
  const { params } = useRoute<RouteProp<AppParamList, "ConversationDetail">>();
  const { conversationId, startReply = false } = params;
  const { state, retry, reload } = useConversationDetail(conversationId);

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
      onLeave={goBack}
    />
  );
};

interface DetailBodyProps {
  detail: Detail;
  startReply: boolean;
  onReload: () => void;
  onLeave: () => void;
}

const DetailBody = ({
  detail,
  startReply,
  onReload,
  onLeave,
}: DetailBodyProps) => {
  const navigation = useAuthNavigation();
  const toast = useToast();
  const replyConfirm = useReplyConfirm();
  const { mode } = useHomeHelp();
  // 같은 친구의 1:1 대화방들 (#115, 메신저·계정마다 카드). 없으면 이 대화방 하나
  const rooms = detail.rooms ?? [detail];
  const linkedRooms = rooms.length > 1;
  // 답장(후보·바로 보내기·메신저 열기·답장함·미루기)은 상대가 마지막으로 보낸 방 기준 (#115)
  // 아래 conversation·messages·analysis는 그 방의 것 (단톡·대화방이 하나면 연 대화방 그대로)
  const target = linkedRooms ? replyTargetOf(rooms) : detail;
  const { conversation, messages, analysis } = target;
  const group = conversation.kind === "group";
  const [tab, setTab] = useState<DetailTab>("recent");
  const [contact, setContact] = useState<ContactInfo | null>(null);
  // null = 아직 확인 중
  const [direct, setDirect] = useState<boolean | null>(null);
  const [sendDialog, setSendDialog] = useState<SendDialogState | null>(null);
  const [deferOpen, setDeferOpen] = useState(false);
  const [deferSaving, setDeferSaving] = useState(false);
  const sending = useRef(false);
  // 관련 일정 탭 안 일정 상세가 열려 있으면 뒤로가기를 그쪽이 처리
  const scheduleBack = useRef<(() => boolean) | null>(null);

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

  const flow = useReplyFlow({
    conversationId: conversation.id,
    needsStance: analysis.tags.includes("question"),
    startWithWrite: mode === "write",
  });

  // 07 캘린더 F02 "답장 보내기"로 왔으면 답장하기를 바로 시작 (처음 한 번만)
  // 직접 쓰기 모드면 이미 작성 상자부터라 그대로
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!startReply || autoStarted.current) return;
    autoStarted.current = true;
    if (flow.step.kind === "start") flow.start();
  }, [startReply, flow]);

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

  // 앱바 ←와 안드로이드 뒤로가기가 같은 동작: 답장 단계를 한 단계씩 되돌리고, 첫 단계면 나감
  const back = () => {
    if (tab === "recent" && flow.back()) return;
    if (tab === "schedule" && scheduleBack.current?.()) return;
    onLeave();
  };
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () =>
        tab === "recent"
          ? flow.back()
          : tab === "schedule"
          ? scheduleBack.current?.() ?? false
          : false
      );
      return () => sub.remove();
    }, [tab, flow])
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
  const send = async (text: string, kind: ReplySendKind) => {
    // 화면을 열자마자 눌러 아직 모르면 그때 확인
    const canDirect =
      direct ??
      (await services.messenger
        .canReplyDirectly(conversation.id)
        .catch(() => false));
    if (canDirect) {
      setSendDialog({ mode: "direct", kind, text });
      return;
    }
    try {
      await services.messenger.copyText(text.trim());
      setSendDialog({ mode: "messenger", kind, text });
    } catch {
      toast.show("복사하지 못했어요. 다시 시도해 주세요", { icon: "error" });
    }
  };

  // 팝업 버튼을 누른 뒤 (시안 없음, 팀 확정) TODO(Figma 문구 확인): 토스트 문구
  // 메신저 열기 → 고른 앱을 열고, 앱에 돌아오면 "답장을 보내셨나요?" (ReplyConfirmProvider, Figma Frame 66)
  // - 그 대화의 앱이면 그 대화방을 바로 엶 (#69), 다른 앱이면 그 앱 첫 화면
  // - 앱을 못 열어도 복사는 됐으니 그대로 둠
  // - 같은 친구의 다른 메신저를 고르면 그 메신저의 대화방 (같은 앱 계정이 여럿이면 최근 방, #115)
  const openMessenger = async (app: MessengerApp) => {
    setSendDialog(null);
    await replyConfirm.remember(conversation.id);
    const room =
      app === conversation.app ? target : roomOfApp(rooms, app);
    await services.messenger
      .openApp(app, room?.conversation.id)
      .catch(() => {});
  };

  // 바로 보내기 → 보낸 뒤 토스트 + 목록으로. 실패하면 토스트만 (상세에 남음)
  const sendDirectly = async () => {
    if (!sendDialog || sending.current) return;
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
    await services.conversation.markReplied(conversation.id).catch(() => {});
    toast.show("답장을 보냈어요");
    navigation.popToTop();
  };

  // 나중에 답하기: 저장하면 시안대로 상세에 남고 토스트만 ("내일 오전 9시에 다시 알려드릴게요")
  // 알림 예약은 deferReply 안에서 (#91 services.reminders: 대화 키·시각만, 처음이면 앱 알림 권한 팝업)
  const defer = async (remindAt: Date, label: string) => {
    setDeferSaving(true);
    try {
      await services.conversation.deferReply(
        conversation.id,
        remindAt.toISOString()
      );
      toast.show(`${label}에 다시 알려드릴게요`);
    } catch {
      toast.show("잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요", {
        icon: "error",
      });
    } finally {
      setDeferSaving(false);
      setDeferOpen(false);
    }
  };

  const relationLabel = RELATION_OPTIONS.find(
    (o) => o.value === conversation.relation
  )?.label;
  // 잘린 메시지 안내: 같은 친구의 어느 대화방이든 있으면 (누르면 그 방의 D04)
  const truncatedRoom = rooms.find((room) =>
    room.messages.some((m) => m.truncated)
  );
  const truncated = !!truncatedRoom;
  const summaryBody = summaryOf(target);
  // 관련 일정 탭은 같은 친구의 모든 대화방 메시지로 찾음
  const scheduleMessages = linkedRooms
    ? rooms
        .flatMap((room) => room.messages)
        .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
    : messages;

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
  const source = sourceMessagesOf(target);
  const sourceIds = new Set(source.map((m) => m.id));
  const mentionSource = mentions.filter((m) => sourceIds.has(m.id));

  const lastMention = mentions.at(-1);

  return (
    <TabScreen title="연락" onBack={back} divider={false} background="surface">
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Top>
          <ProfileCard
            name={
              linkedRooms
                ? conversation.personName || conversation.title
                : conversation.title
            }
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
            apps={
              contact?.apps ?? [...new Set(rooms.map((r) => r.conversation.app))]
            }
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
            messages={scheduleMessages}
            backRef={scheduleBack}
          />
        )}
        {tab === "recent" && (
          <>
            {truncatedRoom && (
              <Block $top={12}>
                <LongMessageNotice
                  onPress={() =>
                    navigation.navigate("TruncatedMessage", {
                      conversationId: truncatedRoom.conversation.id,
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
              </>
            ) : (
              // 1:1 요약: 메신저·계정마다 카드 하나 (Figma Frame 68, 최근 순, #115)
              // 원문 확인하기는 카드마다 (팀 확정): 펼치면 그 계정의 말풍선만
              rooms.map((room, i) => {
                const label = accountLabelFor(room);
                return (
                  <Block
                    key={room.conversation.id}
                    $top={i > 0 ? 12 : truncated ? 18 : 30}
                  >
                    <SummaryBlock
                      title={i === 0 ? "요약" : ""}
                      titleSize="section"
                      originsName={linkedRooms ? label : undefined}
                      cardTitle={label}
                      body={summaryOf(room)}
                      app={room.conversation.app}
                      receivedAt={room.conversation.lastMessageAt}
                      messages={sourceMessagesOf(room)}
                    />
                  </Block>
                );
              })
            )}

            <Block $top={20}>
              <ReplySection
                flow={flow}
                mode={mode}
                startLabel={
                  replyNeeded ? "답장 필요 건에 답장하기" : "답장 추천 받기"
                }
                onDefer={() => setDeferOpen(true)}
                onCopy={copy}
                onSend={send}
              />
            </Block>
          </>
        )}
      </ScrollView>

      <DeferSheet
        visible={deferOpen}
        onClose={() => setDeferOpen(false)}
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

const BigTitle = styled.Text`
  padding-left: 26px;
  ${({ theme }) => theme.fonts.titleHomeSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export default ConversationDetail;
