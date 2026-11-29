import { useEffect, useState } from "react";
import { Keyboard } from "react-native";
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import TabBar from "@components/main/TabBar";
import { DEFAULT_TAB, MAIN_TABS, type MainTabKey } from "@constants/tabs";
import { useAuthNavigation } from "@hooks/useAuthNavigation";
import { services } from "@services";
import { useSession } from "@stores/SessionProvider";
import { useAutoSummary } from "@hooks/useAutoSummary";
import { useReminderLaunch } from "@hooks/useReminderLaunch";
import { createTabStack } from "@routes/tabStacks";
import type { MainTabParamList } from "@routes/types";
import HomeTab from "./HomeTab";
import ContactsTab from "./ContactsTab";
import FriendsTab from "./FriendsTab";
import SettingsMain from "@pages/settings/SettingsMain";
import CalendarHome from "@pages/calendar/CalendarHome";

// 메인 화면: 하단 탭 5개 (@react-navigation/bottom-tabs + 기존 TabBar 디자인)
// 탭마다 스택이 있어 상세 화면에서도 탭바가 보임 (Figma 05 연락·06 친구 Screens)
// 뒤로가기: 탭 안 스택 → 홈이 아닌 탭이면 홈 탭으로(backBehavior) → 홈이면 앱 종료
const tabConfig = (key: MainTabKey) => MAIN_TABS.find((t) => t.key === key)!;

const HomeRoot = () => {
  const navigation = useAuthNavigation();
  return (
    <HomeTab
      onOpenTab={(key) => navigation.navigate("Home", { screen: key })}
    />
  );
};
const ContactsRoot = () => <ContactsTab title={tabConfig("contacts").title} />;
const FriendsRoot = () => <FriendsTab title={tabConfig("friends").title} />;
const CalendarRoot = () => <CalendarHome title={tabConfig("calendar").title} />;

const STACKS: Record<MainTabKey, ReturnType<typeof createTabStack>> = {
  home: createTabStack("HomeMain", HomeRoot),
  contacts: createTabStack("ContactsMain", ContactsRoot),
  friends: createTabStack("FriendsMain", FriendsRoot),
  calendar: createTabStack("CalendarMain", CalendarRoot),
  settings: createTabStack("SettingsMain", SettingsMain),
};

const Tab = createBottomTabNavigator<MainTabParamList>();

const renderTabBar = (props: BottomTabBarProps) => <MainTabBar {...props} />;

// 원문 보관 주기(30일마다 전체 삭제)의 첫 시작을 가입일로 맞춤 (#60). 가입일은 내 정보(GET /users/me)에 있음
// 한 번이라도 전체 삭제를 했으면 네이티브가 무시함 (그 뒤로는 삭제한 날부터 셈)
const useRawMessageCycle = () => {
  const { session } = useSession();
  const createdAt =
    session.status === "signedIn" ? session.user.createdAt : undefined;
  useEffect(() => {
    const startAt = createdAt ? Date.parse(createdAt) : NaN;
    if (Number.isNaN(startAt)) return;
    services.rawMessages.startCycle(startAt).catch(() => {});
  }, [createdAt]);
};

const MainTabs = () => {
  // #60 원문 보관 주기 시작일
  useRawMessageCycle();
  // #93 앱을 열 때(메인 화면에 들어올 때·다시 앞으로 올 때) 쌓인 새 연락을 바로 자동 요약
  useAutoSummary();
  // 나중에 답하기 알림을 눌러 열었으면 그 대화 상세로 (#91)
  useReminderLaunch();
  return <MainTabNavigator />;
};
const MainTabNavigator = () => (
  <Tab.Navigator
    initialRouteName={DEFAULT_TAB}
    backBehavior="initialRoute"
    screenOptions={{ headerShown: false }}
    tabBar={renderTabBar}
  >
    {MAIN_TABS.map(tab => (
      <Tab.Screen key={tab.key} name={tab.key} component={STACKS[tab.key]} />
    ))}
  </Tab.Navigator>
);

// bottom-tabs의 tabBar 자리에 기존 TabBar를 그대로 씀
// 키보드가 올라오면 숨김 (답장 입력 등에서 입력창을 가리지 않게)
const MainTabBar = ({ state, navigation, insets }: BottomTabBarProps) => {
  const keyboardOpen = useKeyboardOpen();
  if (keyboardOpen) return null;

  const current = state.routes[state.index].name as MainTabKey;
  const handleChange = (key: MainTabKey) => {
    const route = state.routes.find((r) => r.name === key);
    if (!route) return;
    // tabPress: 이미 선택된 탭을 다시 누르면 그 탭 스택이 첫 화면으로 돌아감
    const event = navigation.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (key !== current && !event.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  };

  return (
    <TabBar
      current={current}
      onChange={handleChange}
      bottomInset={insets.bottom}
    />
  );
};

const useKeyboardOpen = () => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
};

export default MainTabs;
