import { useState } from "react";
import { ActivityIndicator, ScrollView } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "styled-components/native";
import { Button } from "@core/ui/button";
import HelpRow from "@components/home/HelpRow";
import HomeAppBar from "@components/home/HomeAppBar";
import { filterConversations, type ContactTab } from "@constants/contact";
import { MODE_SCREENS } from "@constants/homeHelp";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { useConversations } from "@hooks/useConversations";
import type { AppParamList } from "@routes/types";
import {
  mustCheckNames,
  selectDeferredToday,
} from "../../utils/home";
import * as s from "./Help_styled";

// 04 홈 C03 추천 선택 · C04 추천 수정 · C05 직접 쓰기 (같은 구성, 문구만 다름)
// 줄 하나를 고르고 아래 버튼으로 이동 (팀 확정)
// - 새로운 연락(#145, QA 시안 C03 맨 위) → 연락 탭 "전체" (최근 연락 순이라 새 연락이 맨 위)
// - 꼭 챙길 연락 N개 → 연락 탭 "꼭 챙길 연락", 미뤄둔 답장 → 연락 탭 "미뤄둔 답장" (#145)
// - 오랜만에 안부 전하기 → 06 친구 E05 첫마디 보내기
// - 새로운 연락·안부 줄은 항상 보임(개수 없음, 팀 확정), 꼭 챙길·미뤄둔 줄은 0개면 숨김
// 모드에 따른 답장 화면(후보 선택·뼈대 수정·직접 쓰기)은 연락 상세가 useHomeHelp로 정함 (#77)
type RowKey = "newContacts" | "mustCheck" | "deferred" | "reconnect";

// 줄 → 연락 탭(D01)에서 열 탭 (안부는 연락 탭이 아님)
const CONTACT_TAB: Record<Exclude<RowKey, "reconnect">, ContactTab> = {
  newContacts: "all",
  mustCheck: "mustCare",
  deferred: "later",
};

const HelpMode = () => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useAuthNavigation();
  const { params } = useRoute<RouteProp<AppParamList, "HomeHelpMode">>();
  const screen = MODE_SCREENS[params.mode];
  const { state } = useConversations();
  const [picked, setPicked] = useState<RowKey | null>(null);

  const items = state.status === "ready" ? state.items : [];
  // #172 "꼭 챙길 연락 N개"는 누르면 가는 연락 탭 "꼭 챙길 연락" 탭과 같은 목록으로 셈 (숫자·이름이 탭 내용과 맞게)
  const mustCheck = filterConversations(items, "mustCare", "all");
  const deferred = selectDeferredToday(items);

  const rows: { key: RowKey; title: string; description: string }[] = [
    // QA 시안 문구 그대로 (#145)
    {
      key: "newContacts",
      title: "새로운 연락",
      description: "새로왔거나, 새로오는 연락",
    },
    ...(mustCheck.length
      ? [
          {
            key: "mustCheck" as const,
            title: `꼭 챙길 연락 ${mustCheck.length}개`,
            description: mustCheckNames(mustCheck),
          },
        ]
      : []),
    ...(deferred.length
      ? [
          {
            key: "deferred" as const,
            title: "미뤄둔 답장",
            description: `오늘 다시 보기로 한 연락 ${deferred.length}개`,
          },
        ]
      : []),
    {
      key: "reconnect",
      title: "오랜만에 안부 전하기",
      description: "먼저 연락하고 싶은 친구에게 보낼 말을 추천받아요",
    },
  ];
  // 처음에는 맨 위 줄이 선택됨
  const selected = rows.some(r => r.key === picked) ? picked! : rows[0].key;

  const go = () =>
    selected === "reconnect"
      ? navigation.navigate("FirstWordsPick")
      : navigation.navigate("Home", {
          screen: "contacts",
          params: { screen: "ContactsMain", params: { tab: CONTACT_TAB[selected] } },
        });

  return (
    <s.Screen $top={insets.top}>
      <HomeAppBar title="오늘의 도움 수준" />
      <ScrollView contentContainerStyle={s.content}>
        <s.Title accessibilityRole="header">{screen.title}</s.Title>
        <s.Description $top={6 + screen.descriptionGap}>
          {screen.description}
        </s.Description>
        {state.status === "loading" ? (
          <s.Center>
            <ActivityIndicator
              color={theme.colors.iconSubtle}
              accessibilityLabel="연락을 불러오는 중"
            />
          </s.Center>
        ) : (
          <s.List $top={0} accessibilityRole="radiogroup">
            {rows.map(row => (
              <HelpRow
                key={row.key}
                title={row.title}
                description={row.description}
                selected={selected === row.key}
                onPress={() => setPicked(row.key)}
                divider
              />
            ))}
          </s.List>
        )}
        <s.Actions $gap={12}>
          <Button onPress={go} fullWidth typo="labelButtonCompact">
            {screen.action}
          </Button>
          <Button
            variant="secondary"
            onPress={() =>
              navigation.navigate("HomeHelpLevel", { current: params.mode })
            }
            fullWidth
            typo="labelButtonCompact"
            // 시안 보조 버튼 바탕은 surfaceSeed (core secondary의 actionSecondaryBg보다 연함)
            style={{ backgroundColor: theme.colors.surfaceSeed }}
          >
            모드 바꾸기
          </Button>
        </s.Actions>
      </ScrollView>
    </s.Screen>
  );
};

export default HelpMode;
