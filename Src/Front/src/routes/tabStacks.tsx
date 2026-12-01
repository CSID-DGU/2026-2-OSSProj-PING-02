import type { ComponentType } from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import AnalysisRooms from "@pages/contact/AnalysisRooms";
import ConversationDetail from "@pages/contact/ConversationDetail";
import ReplyEdit from "@pages/contact/ReplyEdit";
import TruncatedMessage from "@pages/contact/TruncatedMessage";
import FriendDetail from "@pages/friend/FriendDetail";
import FirstWords from "@pages/friend/FirstWords";
import FirstWordsPick from "@pages/friend/FirstWordsPick";
import Notifications from "@pages/main/Notifications";
import StoredData from "@pages/settings/StoredData";
import ProfileInfo from "@pages/settings/ProfileInfo";
import PasswordChange from "@pages/settings/PasswordChange";
import LinkedAppsSettings from "@pages/settings/LinkedAppsSettings";
import ReplyGuide from "@pages/settings/ReplyGuide";
import NotificationSettings from "@pages/settings/NotificationSettings";
import TermsSettings from "@pages/settings/TermsSettings";
import HelpLevel from "@pages/home/HelpLevel";
import HelpMode from "@pages/home/HelpMode";
import CalendarEventDetail from "@pages/calendar/CalendarEventDetail";
import ContactsImport from "@pages/onboarding/ContactsImport";
import ContactsSelect from "@pages/onboarding/ContactsSelect";
import type { TabStackParamList } from "./types";

// 탭 하나 = 스택 하나: 그 탭 첫 화면 + 공통 상세 화면
// 상세 화면을 모든 탭에 등록해서, 홈에서 연락 상세를 열어도 홈 탭 안에 쌓이고 탭바가 보임
// 탭을 다시 누르면 그 탭 첫 화면으로 (native-stack 기본 동작)
const Stack = createNativeStackNavigator<TabStackParamList>();

type TabRootName =
  | "HomeMain"
  | "ContactsMain"
  | "FriendsMain"
  | "CalendarMain"
  | "SettingsMain";

export const createTabStack = (
  rootName: TabRootName,
  RootComponent: ComponentType
) => {
  const TabStack = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={rootName} component={RootComponent} />

      {/* 공통: 앱바 🔔 */}
      <Stack.Screen name="Notifications" component={Notifications} />

      {/* Settings (08 설정, #60) */}
      <Stack.Screen name="SettingsProfile" component={ProfileInfo} />
      <Stack.Screen name="SettingsPassword" component={PasswordChange} />
      <Stack.Screen name="SettingsLinkedApps" component={LinkedAppsSettings} />
      <Stack.Screen name="SettingsStoredData" component={StoredData} />
      <Stack.Screen name="SettingsReplyGuide" component={ReplyGuide} />
      <Stack.Screen
        name="SettingsNotifications"
        component={NotificationSettings}
      />
      {/* H03 연락처 불러오기 (#125): 온보딩 07·08·09 화면을 설정 흐름으로 */}
      <Stack.Screen name="SettingsContactsImport" component={ContactsImport} />
      <Stack.Screen name="SettingsContactsSelect" component={ContactsSelect} />
      {/* #129 약관 보기 */}
      <Stack.Screen name="SettingsTerms" component={TermsSettings} />

      {/* Home (04 홈 오늘의 도움 수준) */}
      <Stack.Screen name="HomeHelpLevel" component={HelpLevel} />
      <Stack.Screen name="HomeHelpMode" component={HelpMode} />

      {/* Calendar (07 캘린더 #80) */}
      <Stack.Screen name="CalendarEvent" component={CalendarEventDetail} />

      {/* Contact (04·05 연락) */}
      <Stack.Screen name="AnalysisRooms" component={AnalysisRooms} />
      <Stack.Screen name="ConversationDetail" component={ConversationDetail} />
      <Stack.Screen name="ReplyEdit" component={ReplyEdit} />
      <Stack.Screen name="TruncatedMessage" component={TruncatedMessage} />

      {/* Friend (05 친구) */}
      <Stack.Screen name="FriendDetail" component={FriendDetail} />
      {/* 05 연락 D06 친구 설정 (#133): 같은 화면을 머리만 바꿔 씀 */}
      <Stack.Screen name="FriendSettings" component={FriendDetail} />
      <Stack.Screen name="FirstWords" component={FirstWords} />
      <Stack.Screen name="FirstWordsPick" component={FirstWordsPick} />
    </Stack.Navigator>
  );
  TabStack.displayName = `${rootName}Stack`;
  return TabStack;
};
