import type { NavigatorScreenParams } from "@react-navigation/native";
import type { ContactTab } from "@constants/contact";
import type { FriendTab } from "@constants/friend";
import type { HelpMode } from "@constants/homeHelp";
import type { MainTabKey } from "@constants/tabs";
import type { ReplyStance as Stance, ReplyTone as Tone } from "@services";

// 화면 이동 구조
// Root stack: 인증 / 온보딩 / Home(하단 탭) / 개발용
// Home(하단 탭): 탭마다 스택 하나. 상세 화면은 "지금 있는 탭" 스택에 쌓여서 탭바가 계속 보임
//   home·contacts·friends·calendar·settings 스택 = 그 탭 첫 화면 + 공통 상세 화면(TabStackParamList)

// 탭 안 스택에 들어가는 화면들
export type TabStackParamList = {
  // 각 탭의 첫 화면 (자기 탭 스택에만 등록됨)
  HomeMain: undefined;
  // 05 연락 D01 목록. 홈 C03~C05 줄에서 올 때 tab(전체·꼭 챙길 연락·미뤄둔 답장 중 그 탭, #145)
  ContactsMain: { tab?: ContactTab } | undefined;
  // 06 친구 목록. 상세 화면의 6개 탭·검색창에서 돌아올 때 tab(그 탭 선택)·focusSearch(검색칸 포커스)
  FriendsMain: { tab?: FriendTab; focusSearch?: number } | undefined;
  CalendarMain: undefined;
  SettingsMain: undefined;

  // ── 공통 상세 화면 (모든 탭 스택에 등록) ──
  // 앱바 🔔 알림 센터 (자리만)
  Notifications: undefined;
  // 08 설정 (#60): H07 저장된 데이터
  SettingsStoredData: undefined;
  // H02 내 정보 / 비밀번호 재설정, H04 확인할 메신저 앱
  SettingsProfile: undefined;
  SettingsPassword: undefined;
  SettingsLinkedApps: undefined;
  // H05 내 상황과 답장 기준 / H06 알림 설정
  SettingsReplyGuide: undefined;
  SettingsNotifications: undefined;
  // H03 연락처 불러오기 (#125): 온보딩 07 권한 · 08 불러오는 중 · 09 선택 화면을 설정에서 다시 씀
  SettingsContactsImport: undefined;
  SettingsContactsSelect: undefined;
  // #129 약관 보기: 약관 3개 목록, 누르면 GitHub의 약관 전문(Doc/terms)을 브라우저로
  SettingsTerms: undefined;
  // 04 홈: C02 오늘 상태 선택(current: 지금 고른 모드) / C03~C05 모드별 화면
  HomeHelpLevel: { current?: HelpMode } | undefined;
  HomeHelpMode: { mode: Exclude<HelpMode, "rest"> };
  // 07 캘린더 F02 일정 상세·수정 (#80)
  CalendarEvent: { eventId: string };
  // 05 연락 D02 분석 대화방 관리 (D01 톱니)
  AnalysisRooms: undefined;
  // 05 연락 D03 연락 상세(1:1) · D05 단체방: 요약·답장 단계·관계·관련 일정이 한 화면
  //   (#77에서 예전 08·09-A·09-B·09-C·10을 합침)
  // startReply: 들어오자마자 답장하기 시작 (07 캘린더 F02 "답장 보내기")
  ConversationDetail: { conversationId: string; startReply?: boolean };
  // 답장 다듬기: 지금은 05 / 15 첫마디(personId)에서만 씀 (친구 이슈에서 정리)
  // conversationId 형태는 #77 전 연락 흐름용으로 남아 있음
  ReplyEdit:
    | {
        conversationId: string;
        text: string;
        tone?: Tone;
        stance?: Stance;
      }
    | { personId: string; text: string };
  // 08 "메시지가 잘린 상태 보기" (시안 없음)
  // 05 연락 D04 긴 메시지 보완: conversationId 없으면 모든 대화(D01 안내·홈 빠른 기능), 있으면 그 대화만(D03)
  TruncatedMessage: { conversationId?: string } | undefined;
  // 05 친구
  // 06 E02·E03 친구 상세 / 15 첫마디 제안
  FriendDetail: { personId: string };
  // 05 연락 D06 친구 설정 (#133, D03 프로필 ✏️): 친구 상세와 같은 화면, 머리만 "친구 설정" + 프로필 카드
  FriendSettings: { personId: string };
  FirstWords: { personId: string };
  // 06 친구 E05 첫마디 보내기: 친구 고르기 → FirstWords
  FirstWordsPick: undefined;
};

// 하단 탭: 탭 이름 = MainTabKey
export type MainTabParamList = {
  [K in MainTabKey]: NavigatorScreenParams<TabStackParamList> | undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  AccountStart: undefined;
  Login: undefined;
  Signup: undefined;
  // resend: 인증 전 계정으로 로그인했을 때 화면을 열면서 코드를 새로 보냄
  EmailVerify: { email: string; resend?: boolean };
  FindId: undefined;
  FindPassword: undefined;
  ServiceIntro: undefined;
  PrivacyNotice: undefined;
  NotificationAccess: undefined;
  LinkedApps: undefined;
  NotificationTypes: undefined;
  ContactsImport: undefined;
  ContactsSelect: undefined;
  FriendsReady: undefined;
  AiMemory: undefined;
  OnboardingDone: undefined;
  // 메인(하단 탭). 특정 탭으로 보내려면 navigate("Home", { screen: "contacts" })
  Home: NavigatorScreenParams<MainTabParamList> | undefined;
  Playground: undefined;
  NotificationDebug: undefined;
};

// 화면에서 쓰는 전체 이름 (useNavigation 자동완성, RouteProp)
export type AppParamList = RootStackParamList &
  TabStackParamList &
  MainTabParamList;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends AppParamList {}
  }
}
