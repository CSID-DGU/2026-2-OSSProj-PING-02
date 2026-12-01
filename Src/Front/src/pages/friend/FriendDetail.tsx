import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView } from "react-native";
import { useScrollToFocusedInput } from "@hooks/useScrollToFocusedInput";
import { useRoute, type RouteProp } from "@react-navigation/native";
import styled from "styled-components/native";
import { Button } from "@core/ui/button";
import { Dialog } from "@core/ui/dialog";
import { useToast } from "@core/ui/toast";
import { UnderlineTabs } from "@core/ui/tabs";
import TabScreen from "@components/main/TabScreen";
import LoadState from "@components/contact/LoadState";
import FriendRow from "@components/friend/FriendRow";
import FriendSearchBar from "@components/friend/FriendSearchBar";
import FriendInfoForm from "@components/friend/FriendInfoForm";
import LinkedAccountsPanel from "@components/friend/LinkedAccountsPanel";
import RawMessagesPanel from "@components/friend/RawMessagesPanel";
import SavedRawMessagesPanel from "@components/friend/SavedRawMessagesPanel";
import AccountSheet from "@components/friend/AccountSheet";
import ConnectFriendSheet from "@components/friend/ConnectFriendSheet";
import SameNamePopup from "@components/friend/SameNamePopup";
import { accountAppLabel } from "@components/friend/AccountLine";
import ProfileCard from "@components/contact/ProfileCard";
import { APP_LABEL, RELATION_OPTIONS } from "@constants/contact";
import { FRIEND_INFO_COPY, FRIEND_TABS, type FriendTab } from "@constants/friend";
import { useAndroidBack } from "@hooks/useAndroidBack";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { subscribeConversations } from "@hooks/useConversations";
import { useFocusLoad } from "@hooks/useFocusLoad";
import {
  appsOf,
  services,
  type Account,
  type FriendDetail as Detail,
  type FriendInfoPatch,
  type FriendSummary,
  type MessengerApp,
} from "@services";
import type { AppParamList } from "@routes/types";

// 06 친구 상세 (Figma "06 친구 최종" E02 · E03 · E03-1~4 · E04 · E04-1, 720px ÷2)
// + 05 연락 D06 친구 설정 (라우트 FriendSettings, #133): 앱바 "친구 설정" + D03 프로필 카드 → 하위 탭, 내용은 같음
// 앱바("친구", 뒤로가기, 🔔) → 검색창 → 6개 탭 → 친구 줄 → 하위 탭(기본 정보 · 연결 계정 · 원문 관리)
// - 검색창·6개 탭은 목록으로 가는 길: 탭을 누르면 목록으로 돌아가 그 탭, 검색창을 누르면 목록 검색칸에 포커스
//   (6개 탭에는 이 친구가 속한 탭이 선택돼 보임: NEW · 관계 · 관계가 없으면 전체)
// - NEW(아직 친구로 등록 안 함): 하위 탭과 상관없이 E02 질문 + 버튼 3개 (팀 확정)
//   이름이 같은 친구가 있으면 처음 열 때 E04 팝업을 먼저 띄움
// - 친구: 기본 정보(자동 저장) · 연결 계정(연결 관리 시트) · 원문 관리
//   원문 관리 "저장된 원문 >" → 같은 탭 안 두 번째 단계 "저장된 원문"(#151, 계정별 원문 목록)
//   앱바 ←·안드로이드 뒤로가기는 원문 관리 첫 화면으로, 다른 하위 탭을 누르면 첫 화면으로 돌아감
type SubTab = "info" | "accounts" | "raw";

// 실패 토스트 (기존 문구: 연락 관계 저장 실패·연락 상세 일시 오류와 같음)
const SAVE_FAILED = "저장하지 못했어요. 다시 시도해 주세요";
const LOAD_FAILED = "잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요";

const SUB_TABS: { key: SubTab; label: string }[] = [
  { key: "info", label: "기본 정보" },
  { key: "accounts", label: "연결 계정" },
  { key: "raw", label: "원문 관리" },
];

// E04-1 모양 시트를 여는 이유
type ConnectSheet =
  | { kind: "person" } // E02 "다른 친구에게 연결하기": 이 NEW를 친구에게 합침
  | { kind: "account"; account: Account } // 시트 "다른 친구에게 연결": 계정 하나를 친구에게 옮김
  | { kind: "app"; app: MessengerApp }; // "연결 안 됨" 앱 줄: 다른 NEW의 그 앱 계정을 이 친구에게

type Confirm =
  | { kind: "remove" }
  // #139 친구(E03·D06)를 친구에서 삭제
  | { kind: "removeFriend" }
  | { kind: "disconnect"; account: Account }
  | { kind: "suggestion"; account: Account };

const tabOf = ({ person }: Detail): FriendTab =>
  !person.isFriend ? "new" : person.relation ?? "all";

const FriendDetail = () => {
  const navigation = useAuthNavigation();
  const toast = useToast();
  const route = useRoute<RouteProp<AppParamList, "FriendDetail" | "FriendSettings">>();
  const { personId } = route.params;
  // 05 연락 D06 친구 설정 (#133): 같은 화면, 머리만 "친구 설정" + D03 프로필 카드 (검색창·6개 탭·친구 줄 없음)
  const settings = route.name === "FriendSettings";
  const [subTab, setSubTab] = useState<SubTab>("info");
  // 원문 관리 탭 안 단계 (#151): 첫 화면 / 저장된 원문
  const [rawStep, setRawStep] = useState<"main" | "saved">("main");
  const savedRaw = subTab === "raw" && rawStep === "saved";
  const changeSubTab = (tab: SubTab) => {
    if (tab === subTab) return;
    setSubTab(tab);
    setRawStep("main");
  };
  // 앱바 ←와 같은 동작: 저장된 원문이면 원문 관리 첫 화면으로
  useAndroidBack(
    useCallback(() => {
      if (!savedRaw) return false;
      setRawStep("main");
      return true;
    }, [savedRaw])
  );
  const [connect, setConnect] = useState<ConnectSheet | null>(null);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [accountSheet, setAccountSheet] = useState<Account | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [sameName, setSameName] = useState<FriendSummary | null>(null);
  const [suggestions, setSuggestions] = useState<Account[]>([]);
  const busy = useRef(false);
  // 기본 정보 입력칸을 누르면 키보드 위로 (#158)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealInput = useScrollToFocusedInput(scrollRef);

  const load = useCallback(() => services.friends.get(personId), [personId]);
  // 새 메시지가 저장되면 다시 읽음 (#136). 기본 정보 입력칸은 처음 값만 받아서 쓰던 글자는 그대로
  const { state, retry, reload } = useFocusLoad(load, {
    subscribe: subscribeConversations,
  });
  const detail = state.status === "ready" ? state.data : null;
  const isNew = detail ? !detail.person.isFriend : false;

  // E04: NEW를 처음 열 때 한 번만 확인
  const askedSameName = useRef(false);
  useEffect(() => {
    if (!detail || !isNew || askedSameName.current) return;
    askedSameName.current = true;
    services.friends
      .getSameNameFriend(personId)
      .then(setSameName)
      .catch(() => {});
  }, [detail, isNew, personId]);

  // E03-1 연결이 필요한 계정
  useEffect(() => {
    if (!detail || isNew) return;
    services.friends
      .getConnectSuggestions(personId)
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
  }, [detail, isNew, personId]);

  // 하나씩만 처리 (두 번 눌러도 한 번). 실패하면 오류 토스트 (문구는 다른 저장 실패와 같음)
  const run = async (
    task: () => Promise<void>,
    failMessage = SAVE_FAILED
  ) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await task();
    } catch {
      toast.show(failMessage, { icon: "error" });
    } finally {
      busy.current = false;
    }
  };

  // 목록으로 (지금 친구 탭 스택이면 그 목록으로 돌아가고, 다른 탭이면 친구 탭으로)
  const goToList = (listParams: { tab?: FriendTab; focusSearch?: number }) => {
    const root = navigation.getState()?.routes[0]?.name;
    if (root === "FriendsMain") {
      navigation.popTo("FriendsMain", listParams);
    } else {
      navigation.navigate("Home", {
        screen: "friends",
        params: { screen: "FriendsMain", params: listParams },
      });
    }
  };

  // 이 친구가 다른 친구에 합쳐져 사라지면 그 친구 상세로 바꿔 끼움
  const openFriend = (id: string) =>
    navigation.replace(settings ? "FriendSettings" : "FriendDetail", { personId: id });

  // 고를 친구 목록을 못 읽으면 시트를 열지 않고 안내
  const openConnect = (sheet: ConnectSheet) =>
    run(async () => {
      const all = await services.friends.list();
      setFriends(all);
      setConnect(sheet);
    }, LOAD_FAILED);

  const connectItems = (): FriendSummary[] => {
    if (!connect) return [];
    if (connect.kind === "app") {
      return friends.filter(
        f =>
          f.person.id !== personId &&
          !f.person.isFriend &&
          f.accounts.some(a => a.app === connect.app)
      );
    }
    return friends.filter(f => f.person.id !== personId && f.person.isFriend);
  };

  const onConnectConfirm = (target: FriendSummary) =>
    run(async () => {
      if (!connect || !detail) return;
      setConnect(null);
      if (connect.kind === "person") {
        await services.friends.connectTo(personId, target.person.id);
        openFriend(target.person.id);
      } else if (connect.kind === "account") {
        const last = detail.accounts.length <= 1;
        await services.friends.mergeAccount(target.person.id, connect.account.id);
        if (last) openFriend(target.person.id);
        else await reload();
      } else {
        const account = target.accounts.find(a => a.app === connect.app);
        if (account) await services.friends.mergeAccount(personId, account.id);
        await reload();
      }
    });

  const onSameNameConnect = () =>
    run(async () => {
      if (!sameName) return;
      const target = sameName.person.id;
      setSameName(null);
      await services.friends.connectTo(personId, target);
      openFriend(target);
    });

  const onConfirm = () =>
    run(async () => {
      if (!confirm) return;
      const current = confirm;
      setConfirm(null);
      if (current.kind === "remove" || current.kind === "removeFriend") {
        await services.friends.remove(personId);
        navigation.goBack();
      } else if (current.kind === "disconnect") {
        await services.friends.splitAccount(personId, current.account.id);
        await reload();
      } else {
        await services.friends.mergeAccount(personId, current.account.id);
        await reload();
      }
    });

  // [기본 정보 저장하기] (#139): 저장한 뒤 다시 읽어 위 친구 줄·칩도 바꿈 (입력칸은 그대로)
  const saveInfo = async (patch: FriendInfoPatch) => {
    await services.friends.updateInfo(personId, patch);
    await reload();
  };

  const setAnalysis = (accountIds: string[], on: boolean) =>
    run(async () => {
      await services.friends.setAnalysis(personId, accountIds, on);
      await reload();
    });

  const name = detail?.person.displayName ?? "";

  const body = (() => {
    if (!detail) return null;
    if (isNew) {
      return (
        <NewChoice>
          <Question accessibilityRole="header">
            {"기존 친구에게 연결하거나\n새로운 친구로 등록해볼까요?"}
          </Question>
          <NewActions>
            <Button fullWidth onPress={() => openConnect({ kind: "person" })}>
              다른 친구에게 연결하기
            </Button>
            <Button
              fullWidth
              onPress={() =>
                run(async () => {
                  await services.friends.addFriend(personId);
                  setSubTab("info");
                  await reload();
                })
              }
            >
              새 친구 추가하기
            </Button>
          </NewActions>
          {/* TODO(Figma 스타일 확인): 약 13 → bodySmall 13/19 */}
          <Button
            variant="text"
            typo="bodySmall"
            onPress={() => setConfirm({ kind: "remove" })}
          >
            연결하지 않고 삭제하기
          </Button>
        </NewChoice>
      );
    }
    if (subTab === "info") {
      return (
        <FriendInfoForm
          key={detail.person.id}
          detail={detail}
          onSave={saveInfo}
          onToggleAnalysis={on => setAnalysis(detail.accounts.map(a => a.id), on)}
          onRemove={() => setConfirm({ kind: "removeFriend" })}
        />
      );
    }
    if (subTab === "accounts") {
      return (
        <LinkedAccountsPanel
          detail={detail}
          suggestions={suggestions}
          onOpenAccount={setAccountSheet}
          onLinkApp={app => openConnect({ kind: "app", app })}
          onSuggestion={account => setConfirm({ kind: "suggestion", account })}
        />
      );
    }
    if (rawStep === "saved") {
      return <SavedRawMessagesPanel personId={personId} person={detail.person} />;
    }
    // ">"를 누를 수 있는 조건은 예전 그대로 (최근 1:1 대화가 있을 때)
    return (
      <RawMessagesPanel
        stats={detail.rawStats}
        onOpenMessages={
          detail.lastConversation ? () => setRawStep("saved") : undefined
        }
      />
    );
  })();

  const confirmText = (() => {
    if (!confirm) return null;
    if (confirm.kind === "removeFriend") {
      // 설명·버튼은 NEW 삭제 팝업과 같음 (지우면 그 계정에서 다시 연락이 올 때 NEW로 다시 보임)
      return {
        title: FRIEND_INFO_COPY.removeTitle,
        description: `‘${name}’을 목록에서 지워요. 다시 연락이 오면 NEW로 다시 보여 드릴게요.`,
        confirmLabel: "삭제하기",
      };
    }
    if (confirm.kind === "remove") {
      return {
        title: "연결하지 않고 삭제할까요?",
        description: `‘${name}’을 목록에서 지워요. 다시 연락이 오면 NEW로 다시 보여 드릴게요.`,
        confirmLabel: "삭제하기",
      };
    }
    const { account } = confirm;
    const label = `${APP_LABEL[account.app]} ‘${account.senderName}’`;
    return confirm.kind === "disconnect"
      ? {
          title: "연결을 해지할까요?",
          description: `${label} 계정을 ${name}에게서 떼어 NEW로 옮겨요. 나중에 다시 연결할 수 있어요.`,
          confirmLabel: "연결 해지하기",
        }
      : {
          title: "이 친구의 계정으로 연결할까요?",
          description: `${label} 계정을 ${name}의 계정으로 함께 볼게요.`,
          confirmLabel: "연결하기",
        };
  })();

  const sheetAccount = accountSheet
    ? detail?.accounts.find(a => a.id === accountSheet.id) ?? null
    : null;

  return (
    <TabScreen
      title={settings ? "친구 설정" : "친구"}
      divider={false}
      background="surface"
      onBack={() => (savedRaw ? setRawStep("main") : navigation.goBack())}
    >
      <ScrollView
        ref={scrollRef}
        onLayout={revealInput}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={scrollContent}
      >
        {settings ? (
          // D06: D03과 같은 프로필 카드 (✏️는 이 화면이라 숨김)
          detail && (
            <ProfileTop>
              <ProfileCard
                name={detail.person.displayName}
                relationLabel={
                  RELATION_OPTIONS.find(o => o.value === detail.person.relation)?.label
                }
                apps={appsOf(detail.accounts)}
                contact={{
                  phone: detail.person.phone ?? null,
                  birthday: detail.person.birthday ?? null,
                }}
              />
            </ProfileTop>
          )
        ) : (
          <Top testID="friend-detail-top">
            <FriendSearchBar onPress={() => goToList({ focusSearch: Date.now() })} />
            <Tabs>
              <UnderlineTabs
                tabs={FRIEND_TABS}
                value={detail ? tabOf(detail) : "all"}
                onChange={tab => goToList({ tab })}
              />
            </Tabs>
          </Top>
        )}

        {!detail ? (
          <LoadState
            status={state.status === "error" ? "error" : "loading"}
            loadingLabel="친구 정보를 불러오는 중"
            errorTitle="친구 정보를 불러오지 못했어요"
            onRetry={retry}
          />
        ) : (
          <>
            {!settings && (
              <RowSlot>
                <FriendRow item={detail} />
              </RowSlot>
            )}
            <SubTabs $settings={settings}>
              {/* D06 하위 탭은 D03 탭(최근 연락·관계·관련 일정)과 같은 글자·자리 */}
              <UnderlineTabs
                tabs={SUB_TABS}
                value={subTab}
                onChange={changeSubTab}
                {...(settings ? {} : { typo: "labelRelationChip" as const })}
              />
            </SubTabs>
            {body}
          </>
        )}
      </ScrollView>

      <AccountSheet
        account={sheetAccount}
        phone={detail?.person.phone}
        analysisOn={!!sheetAccount && !detail?.analysisOff.includes(sheetAccount.id)}
        canDisconnect={(detail?.accounts.length ?? 0) > 1}
        onToggleAnalysis={on => sheetAccount && setAnalysis([sheetAccount.id], on)}
        onConnectOther={() => {
          if (!sheetAccount) return;
          setAccountSheet(null);
          openConnect({ kind: "account", account: sheetAccount });
        }}
        onDisconnect={() => {
          if (!sheetAccount) return;
          setAccountSheet(null);
          setConfirm({ kind: "disconnect", account: sheetAccount });
        }}
        onClose={() => setAccountSheet(null)}
      />

      <ConnectFriendSheet
        visible={!!connect}
        // TODO(Figma 문구 확인): "연결 안 됨" 앱 줄에서 여는 시트 제목은 시안 없음
        title={
          connect?.kind === "app"
            ? `${accountAppLabel(connect.app)} 계정 연결`
            : "기존 친구에게 연결"
        }
        items={connectItems()}
        onConfirm={onConnectConfirm}
        onClose={() => setConnect(null)}
      />

      <SameNamePopup
        visible={!!sameName}
        account={detail?.accounts[0]}
        friendName={sameName?.person.displayName ?? ""}
        onConnect={onSameNameConnect}
        onDifferent={() => {
          setSameName(null);
          services.friends.dismissSameName(personId).catch(() => {});
        }}
        onClose={() => setSameName(null)}
      />

      {confirmText && (
        <Dialog
          visible
          icon={null}
          title={confirmText.title}
          description={confirmText.description}
          confirmLabel={confirmText.confirmLabel}
          onConfirm={onConfirm}
          closeLabel="취소"
          onClose={() => setConfirm(null)}
        />
      )}
    </TabScreen>
  );
};

const scrollContent = { paddingBottom: 12 };

// 목록과 같은 자리: 앱바 아래 18 → 검색창 → 탭(양옆 16)
const Top = styled.View`
  padding-top: 18px;
`;

const Tabs = styled.View`
  padding: 0px 16px;
`;

// 탭 아래 12 → 친구 줄(72)
const RowSlot = styled.View`
  margin-top: 12px;
`;

// 친구 줄 아래 13 → 하위 탭 / D06은 D03처럼 프로필 카드 아래 16
const SubTabs = styled.View<{ $settings: boolean }>`
  margin-top: ${({ $settings }) => ($settings ? 16 : 13)}px;
  padding: 0px 16px;
`;

// D06: 앱바 아래 프로필 카드 (D03 ConversationDetail Top과 같음)
const ProfileTop = styled.View`
  padding-top: 2px;
`;

// E02: 하위 탭 아래 약 49 → 질문 2줄(headingDialog 18/26) → 30 → 버튼 2개(사이 4, 양옆 16) → 텍스트 버튼
const NewChoice = styled.View`
  padding: 49px 16px 24px;
  align-items: center;
`;

const Question = styled.Text`
  ${({ theme }) => theme.fonts.headingDialog};
  color: ${({ theme }) => theme.colors.textPrimary};
  text-align: center;
`;

const NewActions = styled.View`
  align-self: stretch;
  gap: 4px;
  margin-top: 30px;
  margin-bottom: 6px;
`;

export default FriendDetail;
