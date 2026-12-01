import { useEffect, useState } from "react";
import { useToast } from "@core/ui/toast";
import { ActivityIndicator, FlatList } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useTheme } from "styled-components/native";
import { Button } from "@core/ui/button";
import ContactListControls from "@components/contact/ContactListControls";
import ConversationRow from "@components/contact/ConversationRow";
import SwipeToDismissRow from "@components/contact/SwipeToDismissRow";
import LongMessageNotice from "@components/contact/LongMessageNotice";
import NotificationAccessNotice, {
  isNotificationAccessOff,
} from "@components/contact/NotificationAccessNotice";
import HomeHero from "@components/home/HomeHero";
import TabScreen from "@components/main/TabScreen";
import Notice from "@components/onboarding/Notice";
import {
  filterConversations,
  formatRemind,
  type ContactTab,
  type RelationFilter,
} from "@constants/contact";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { useOpenConversation } from "@hooks/useConversationDetail";
import { useConversations } from "@hooks/useConversations";
import { useHomeHelp } from "@hooks/useHomeHelp";
import { usePermissionStep } from "@hooks/usePermissionStep";
import { NOTIFICATION_ACCESS_COPY } from "@constants/onboarding";
import type { AppParamList } from "@routes/types";
import { services, type ConversationSummary } from "@services";
import * as s from "./ContactsTab_styled";

// 05 연락 D01 연락 목록 (Figma "05 연락 최종")
// 앱바: 탭 첫 화면이라 뒤로가기 없이 가운데 "연락" + 🔔, 구분선 없음
// 오늘의 도움 수준 카드(홈과 같음) → 탭 → 톱니·관계 필터 → 장문 안내 → 목록
// 목록 맨 앞(머리말)부터 보이는 첫 항목의 위치를 지킴 (FlatList는 머리말이 0번)
const MAINTAIN_POSITION = { minIndexForVisible: 0 };

const EMPTY_TEXT: Record<ContactTab, { title: string; body: string }> = {
  all: {
    title: "아직 모인 연락이 없어요",
    body: "선택한 앱에 새 알림이 오면 여기에 조용히 모아 둘게요.",
  },
  mustCare: {
    title: "지금 꼭 챙길 연락은 없어요",
    body: "편한 마음으로 다른 연락을 둘러봐도 괜찮아요.",
  },
  later: {
    title: "미뤄둔 답장이 없어요",
    body: "연락 상세에서 '나중에 답하기'를 고르면 여기에 보관해요.",
  },
};

const ContactsTab = ({ title }: { title: string }) => {
  const theme = useTheme();
  const navigation = useAuthNavigation();
  const { state, retry, reload } = useConversations();
  const toast = useToast();
  // #170 왼쪽으로 민(또는 길게 누른) 줄 하나만 열림
  const [openId, setOpenId] = useState<string | null>(null);
  const { mode } = useHomeHelp();
  // 알림 접근이 꺼져 있으면 새 연락이 모이지 않음 → 빈 상태 대신 권한 안내 (#119)
  // 설정에서 돌아오면(앱이 앞으로 오면) 다시 확인
  const access = usePermissionStep(
    "notificationListener",
    NOTIFICATION_ACCESS_COPY.label
  );
  const accessOff = isNotificationAccessOff(access);
  const { params } = useRoute<RouteProp<AppParamList, "ContactsMain">>();
  const [tab, setTab] = useState<ContactTab>(params?.tab ?? "all");
  const [relation, setRelation] = useState<RelationFilter>("all");

  // 탭을 바꾸면 열린 줄은 닫음 (#170)
  useEffect(() => setOpenId(null), [tab]);

  // 홈 C03~C05 줄에서 올 때 그 탭으로 (#145). 같은 탭을 다시 골라도 반영되게 params가 새로 올 때마다
  useEffect(() => {
    if (params?.tab) setTab(params.tab);
  }, [params]);

  // 단톡은 09-C로, 1:1은 08 연락 상세로
  const open = useOpenConversation();

  // #170 미뤄둔 답장 탭에서만: 쓰레기통 → 미룬 상태를 풀어 이 탭에서 뺌 (최근 연락에는 그대로, 원문·세션도 그대로)
  // 5초 안에 되돌리기 → 같은 시각으로 다시 미룸. 시안 없음 TODO(Figma 문구 확인)
  const clearDeferred = async (item: ConversationSummary) => {
    const id = item.conversation.id;
    const remindAt = item.deferred?.remindAt ?? null;
    setOpenId(null);
    try {
      await services.conversation.cancelDeferred(id);
    } catch {
      toast.show("미뤄둔 답장에서 빼지 못했어요. 다시 시도해 주세요", { icon: "error" });
      return;
    }
    await reload();
    toast.show("미뤄둔 답장에서 뺐어요", {
      duration: 5000,
      action: {
        label: "되돌리기",
        onPress: () => {
          services.conversation
            .deferReply(id, remindAt)
            .then(reload)
            .catch(() => toast.show("되돌리지 못했어요. 다시 시도해 주세요", { icon: "error" }));
        },
      },
    });
  };

  if (state.status === "loading") {
    return (
      <TabScreen title={title} divider={false} background="surface">
        <s.Center>
          <ActivityIndicator
            color={theme.colors.iconSubtle}
            accessibilityLabel="연락을 불러오는 중"
          />
        </s.Center>
      </TabScreen>
    );
  }

  if (state.status === "error") {
    return (
      <TabScreen title={title} divider={false} background="surface">
        <s.Center>
          <Notice tone="danger" align="center" title="연락을 불러오지 못했어요">
            <Button variant="text" onPress={retry}>
              다시 불러오기
            </Button>
          </Notice>
        </s.Center>
      </TabScreen>
    );
  }

  const { items } = state;
  const laterCount = items.filter(i => i.deferred).length;
  const data = filterConversations(items, tab, relation);
  // 알림에 앞부분만 온 메시지 → 모든 대화의 긴 메시지 보완(D04)으로
  // 끝나지 않은 세션 안의 상대 장문이면 (마지막 메시지가 아니어도, #142 대화 전체 기준 → #143 끝낸 세션은 뺌)
  const truncated = items.some(i => i.hasTruncated);

  const header = (
    <>
      <s.HeroSlot>
        <HomeHero
          mode={mode}
          onChange={() =>
            navigation.navigate("HomeHelpLevel", { current: mode ?? undefined })
          }
        />
      </s.HeroSlot>
      <ContactListControls
        tab={tab}
        onTabChange={setTab}
        laterCount={laterCount}
        relation={relation}
        onRelationChange={setRelation}
        onSettings={() => navigation.navigate("AnalysisRooms")}
      />
      <NotificationAccessNotice state={access} />
      {truncated && (
        <s.NoticeSlot>
          <LongMessageNotice
            onPress={() => navigation.navigate("TruncatedMessage")}
          />
        </s.NoticeSlot>
      )}
    </>
  );

  // 권한 안내가 머리말에 있거나 아직 확인 중이면 빈 상태 문구는 보이지 않음
  const empty = accessOff || access.load === "loading" ? undefined : (
    <s.Empty>
      <Notice align="center" title={EMPTY_TEXT[tab].title}>
        {EMPTY_TEXT[tab].body}
      </Notice>
    </s.Empty>
  );

  return (
    <TabScreen title={title} divider={false} background="surface">
      <FlatList
        data={data}
        keyExtractor={item => item.conversation.id}
        // 새 메시지로 목록이 자동으로 바뀔 때(#71) 보던 자리를 유지
        // 맨 위(머리말이 보임)면 새 카드가 머리말 아래에 보이고, 내려서 보는 중이면 보던 카드가 제자리에 있음
        maintainVisibleContentPosition={MAINTAIN_POSITION}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={s.listContent}
        // 목록을 움직이면 열린 줄은 닫음
        onScrollBeginDrag={() => setOpenId(null)}
        renderItem={({ item }) => {
          // 미뤄둔 답장 탭: 시간 자리에 "3일 뒤 다시 보기"
          const meta =
            tab === "later" && item.deferred ? formatRemind(item.deferred.remindAt) : undefined;
          // 최근 연락(전체·꼭 챙길 연락) 줄에는 스와이프 없음 (#170)
          if (tab !== "later" || !item.deferred) {
            return (
              <ConversationRow item={item} onPress={() => open(item.conversation)} meta={meta} />
            );
          }
          return (
            <SwipeToDismissRow
              open={openId === item.conversation.id}
              onOpenChange={next => setOpenId(next ? item.conversation.id : null)}
              onDismiss={() => clearDeferred(item)}
            >
              {row => (
                <ConversationRow
                  item={item}
                  onPress={() => {
                    if (row.consumePress()) return;
                    setOpenId(null);
                    open(item.conversation);
                  }}
                  onLongPress={row.onLongPress}
                  accessibilityActions={row.accessibilityActions}
                  onAccessibilityAction={row.onAccessibilityAction}
                  meta={meta}
                />
              )}
            </SwipeToDismissRow>
          );
        }}
      />
    </TabScreen>
  );
};

export default ContactsTab;
