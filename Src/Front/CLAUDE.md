# 말씨앗 Front 작업 안내

새 대화(Claude)와 팀원이 같이 보는 요약입니다. 실행 방법은 [README.md](README.md)를 보세요.

## 작업 규칙

### [Figma 일치 최우선] (다른 모든 규칙보다 우선)

- 화면은 Figma 초록 배경 프레임과 똑같이 만드는 게 1순위. 배치·문구·크기·색·간격을 시안 그대로.
- 아래 경우엔 만들지 말고 멈춘 뒤 먼저 물어볼 것:
  - 시안에 없는 화면·버튼·문구·상태(빈 상태, 오류 등)를 새로 넣어야 할 때
  - 시안과 다르게 만들어야 할 때(48dp, 글자 잘림, 토큰에 없는 색 등 이유가 있어도)
  - 시안이 미완성이거나 서로 다른 버전이 있어 어느 쪽인지 애매할 때
  - 기능·흐름을 정해야 할 때(버튼 누르면 어디로 가는지 등)
- 물어볼 때는 한 번에 모아서, 각 항목마다 "시안 상태 / 내 제안 / 선택지"로.
- 덩어리(화면 1~2개) 끝날 때마다 시안과 나란히 비교한 결과를 보고하고 확인받은 뒤 다음으로.
- 시안에 없는 걸 임의로 만들어 둔 곳은 없어야 함. 이미 있는 건 보고만 하고 지우지 말 것.

### 그 밖의 작업 규칙

- 덩어리마다 `yarn typecheck && yarn lint && yarn test` 통과 후 커밋
- 테스트: `test-utils/app.tsx` 공통 도구, jest는 안드로이드 플랫폼(`jest.config.js`)이라 하드웨어 뒤로가기 테스트 가능

## 프로젝트

- **말씨앗**: 고립·은둔 청년의 연락 부담을 덜어 주는 안드로이드 앱. 알림으로 받은 메시지를 정리하고 답장 후보를 제안합니다.
- **스택**: React Native 0.88 + TypeScript, styled-components, React Navigation(native-stack), 시스템 기능은 Kotlin 네이티브 모듈(예정)
- **AI 구조**: 원문은 기기에만 저장 → 기기에서 **규칙 기반 마스킹**([src/utils/masking](src/utils/masking/README.md), 정규식 + 사용자·친구 이름 목록)으로 이름·전화번호 같은 민감한 내용을 먼저 가림 → **가린 내용만 중간 서버를 거쳐 외부 AI**(OpenRouter의 데이터 미보관(ZDR) 모델)로. 서버는 원문을 저장하지 않음. 기기 안 AI 모델은 쓰지 않음

## 디자인 규칙

- 색·글자: [UI/docs/design-system.md](../../UI/docs/design-system.md) 토큰(`theme.colors`, `theme.fonts`)만. hex·폰트 크기 직접 입력 금지
- #59에서 추가·수정: `TextArea`(field, 라벨·여러 줄 입력·글자 수가 한 상자 안), 글자 토큰 `captionDense`·`titleSubsection`·`bodySmallRelaxed`·`labelField`·`captionChip`, `Switch` 꺼짐 색 `brandBrown`, `ChoiceGroup` chip 모양
- 컴포넌트: `@core/ui` 공통 컴포넌트만. 비슷한 컴포넌트를 화면 폴더에 새로 만들지 말고 **조합**으로 해결
- `@core/ui`에 **새 공통 컴포넌트 추가는 가능** (공통 컴포넌트 담당 팀원 허락, #44). 여러 화면에서 쓰는 것만, 폴더 하나 + `index.ts` + `core/index.ts` export + Playground 예시 + `__tests__/CommonUi.test.tsx`
- **기존** `src/core` 컴포넌트는 최소한으로만 수정. 예외: 터치 영역 48dp용 `hitSlop`(Header·ChoiceGroup·Checkbox·Dialog·Button(text)·Select), 아이콘 등록
- 글꼴 (#127): 조선굴림체(`android/app/src/main/assets/fonts/ChosunGu.ttf`, 파일 이름이 `fontFamily.brand`)는 Brand/Logo(`brandLogo` 28/36: 스플래시·계정 시작 "말씨앗")·Brand/Accent(`brandAccent` 14/20: 02-2 서비스 소개 ❶❷❸ 줄)와 디자인 시스템에 적힌 예외(홈 로고·일정 날짜)만. 나머지는 Pretendard
- #150 core `Calendar`: 날짜 버튼은 `focusable={false}`(안드로이드 시스템 포커스 네모 하이라이트 방지), 누르는 동안은 선택 원과 같은 지름의 연한 원(`stateSelectedBg`)
- #113: 실패 토스트는 모두 `icon: "error"`(문구는 그대로). Modal로 따로 만든 팝업의 그림자는 `@core/ui/dialog`의 `dialogShadow`
- #60에서 추가: `Button` `variant="danger"`(되돌릴 수 없는 행동, 연한 빨강), `Toast` `icon: "error"`(저장 실패 등), `Dialog` `showCloseIcon`·`onDismiss`(오른쪽 위 X, 아래 글자 버튼이 닫기가 아닐 때), `TextField` `success`(초록 확인 문구), `BottomSheet` 키보드 높이만큼 올림, 아이콘 `PersonCircleIcon`·`IdCardIcon`·`BirthdayHatIcon`·`CloseIcon`·`ErrorCircleIcon`
- #44에서 추가: `BottomSheet`·`BottomSheetActions`(sheet), `Toast`·`ToastProvider`·`useToast`(toast, App에 Provider 있음), `Switch`·`SwitchRow`(switch), `UnderlineTabs`(tabs, `scrollable`), `Calendar`·`TimeSelect`·`DateTimeSheet`·날짜 도우미(calendar, 패키지 없이 구현), `FooterLayout`(layout, 목록 + 아래 고정 버튼), 아이콘 `ChevronRightIcon`·`BellIcon`
- 아이콘: `UI/assets/icons/ui` SVG를 `@core/ui/icon`에 등록해서 사용
- 토큰에 없는 Figma 색은 쓰기 전에 "시안 색 / 가장 가까운 토큰" 후보를 보여주고 물어봄 (새 토큰 추가 금지)

## Figma 사용법

- 기준 우선순위: **디자인 화면**(02 Auth, 03 Onboarding, 04 연락, 05 친구 등) > **통합본 와이어프레임**(01 Wireframes, 초안)
- 디자인 화면이 없는 기능(홈, 설정, 캘린더 등)만 통합본을 흐름·구성 참고용으로 쓰고, 스타일은 design-system 기준
- 통합본과 백엔드가 다르면 **백엔드 기준**
- 온보딩은 Figma "03 온보딩" 최종 시안(초록 배경) 기준으로 반영 중 (#59, `docs/figma/onboarding`)
- Figma 시안은 각자 PC에서 내보내서 `docs/figma/<영역>/*.png`(gitignore)에 넣어 사용. 이름은 `번호_이름.png`
- 한 페이지에 여러 버전이 있으면 **초록 배경 프레임이 최종본**
- PNG는 2x(720×1600) → **수치를 2로 나눠** dp로 읽기
- Figma에 없는 상태(권한 거부·설정 복귀·로딩·오류·빈 상태)는 먼저 제안하고 물어본 뒤, 확인받으면 **부드러운 안내 상자(Notice) + 텍스트 버튼**으로
- Figma와 다르게 가야 하면 만들기 전에 먼저 물어봄. 확인받고 다르게 만든 곳만 코드에 `TODO(디자이너 공유)` / `TODO(Figma 문구 확인)`으로 남김

## 화면 이동 구조 (#44)

- Root stack(`routes/router.tsx`): 인증 / 온보딩 / `Home`(하단 탭) / 개발용. 타입은 `routes/types.ts`
- `Home` = `@react-navigation/bottom-tabs`(7.21, JS만이라 네이티브 재빌드 불필요) + 기존 `TabBar` 디자인(`tabBar` 옵션). 탭 이름 = `MainTabKey`
- **탭마다 스택**(`routes/tabStacks.tsx`): 그 탭 첫 화면(`HomeMain` 등) + 공통 상세 화면(연락·친구·`Notifications`). 상세는 **지금 있는 탭 안에** 쌓여서 탭바가 계속 보임
- 새 상세 화면은 `TabStackParamList` + `createTabStack`에 추가. `RouteProp<AppParamList, "...">`
- 목록으로 돌아가기는 `navigation.popToTop()` (예전 `popTo("Home")` 대신). 다른 탭으로: `navigate("Home", { screen: "contacts" })`. 로그아웃처럼 앱 전체를 바꿀 때는 `getRootNavigation(navigation).reset(...)`
- 뒤로가기: 탭 안 스택 → 홈이 아닌 탭이면 홈 탭(`backBehavior="initialRoute"`) → 앱 종료. 선택된 탭을 다시 누르면 그 탭 첫 화면으로. 키보드가 올라오면 탭바 숨김
- 앱바 오른쪽 🔔(`NotificationBell`): 탭 첫 화면(`TabScreen`)과 탭 안 `AuthLayout` 화면에 자동으로 붙음. 안 읽은 알림이 있으면 점(`BellIcon dot`, 접근성 값 "안 읽은 알림 있음")
- **C09 알림 센터 (#61)** `pages/main/Notifications`: 서버 알림 API가 없어 `services.notifications`(`services/notification/NotificationService.ts`)가 연락·친구 정보로 알림을 만들고 읽음 기록만 `userStorage` 한 칸(`malssiat.notifications.read`)에 둠. 최근 7일, 시안 3종만(팀 확정)
  - 새 연락: 답장 필요 + 답장·미루기 안 함 + 마지막 메시지가 상대 것 (본문은 분석 요약, 없으면 "{이름} 님에게서 새 연락이 왔어요." `TODO(Figma 문구 확인)`). 새 메시지가 오면 새 알림
  - 새 친구: 친구 목록의 NEW(`isFriend` false, #79부터 목록에 옴)를 모아 하나. 새 발신자가 늘면 다시 안 읽음
  - 미뤄둔 답장: 다시 볼 때가 지난 것, 본문 "오늘 아침/오후/저녁에 다시 보기로 한 연락이에요."
  - 누르면 그 알림만 읽음 → 새 연락·미뤄둔 답장은 연락 상세(단톡 09-C), 새 친구는 친구 탭(#79 머지 후 NEW 탭으로 `TODO`). 빈 상태·오류는 Notice(시안 없음)
  - 하루 요약·알림 수집 중단·일정 알림은 시안 문구가 없어 아직 없음
- 앱바 제목: 최종 시안의 탭 안 상세 화면은 모두 ← + **가운데 제목** + 🔔 (Figma `Appbar_back`). `TabScreen`·`Header titleAlign="center"`, `AuthLayout`은 `titleAlign="center"`(#61). 예전 #44 화면(왼쪽 정렬)은 각 영역 최종 시안 반영 때 맞춤
- 탭 안 `AuthLayout`은 아래 안전 영역을 빼고(탭바가 맡음) 버튼 아래 여백 12dp
- 키보드 (#132): edge-to-edge라 adjustResize만으로는 안 밀려서 `AuthLayout`·`TabScreen`(본문)·`SettingsLayout`(스크롤 + 아래 버튼) 모두 `KeyboardAvoidingView` behavior="padding". 키보드가 올라오면 탭바가 숨어 본문 높이가 바뀌는데 KAV가 높이 변화 때 다시 계산함. 새 입력 화면도 이 세 틀 중 하나 안에 둘 것. 본문이 줄어든 뒤 입력칸이 키보드 뒤에 남지 않게 입력칸이 든 ScrollView에 `useScrollToFocusedInput(ref)`의 onLayout을 붙임(#158: `SettingsLayout`·D03·D04·E03/D06, #162: `AuthLayout`(회원가입·로그인·찾기), 키보드가 올라온 뒤·높이가 바뀔 때 가려졌으면 아래 여백 48까지 스크롤)

## UX 원칙

- 압박하지 않는 문구 ("N일째 답장 안 함" 금지, 미뤄도 괜찮다는 톤, 선택권 강조)
- **자동 전송 없음**. 바로 보내기는 **확인 팝업 필수**
- 터치 영역 48dp 이상, 접근성 라벨, 선택·오류 상태는 색만으로 구분하지 않음
- 보이는 뒤로가기(온보딩도 왼쪽 위 화살표) + 안드로이드 뒤로가기가 같은 동작
- 상태(로딩 / 빈 상태 / 오류 / AI 분석 중·분석 실패)는 시안에 있으면 그대로, 없으면 필요한지 먼저 물어봄

## 데이터

- **관계·별/하트·분석 끄기 (#86 리뷰, 팀 결정)**: 관계 타입은 `FriendRelation` 하나(예전 `ContactRelation` 합침). 친구(person)와 연결된 1:1은 person의 relation·favorite·memo가 기준이고 D03 관계 탭도 `services.friends.updateInfo`로 저장. 연결이 없는 대화(단톡·기관·아직 연결 안 된 기기 대화)만 대화방 단위 관계(`services.conversation.saveRelation`). 연결은 상대 계정(메시지 accountId)의 personId → 대화의 personId 순 (`services/conversation/personLink.ts`). 분석은 대화방(D02)과 상대 계정(06 E03)이 모두 켜져 있을 때만, 계정을 끄면 그 계정의 1:1만 빠짐(단톡 그대로). D02에서는 그 1:1이 체크 해제·누를 수 없음 + "친구 설정에서 분석을 껐어요"(`TODO(Figma 문구 확인)`, captionQuick), 전체 선택·저장은 그 줄의 대화방 설정을 그대로 둠. 연락 서비스는 `friendLinks`(index.ts가 `services.friends.getLinks`로 연결)로 읽어서 친구에서 바꾸면 바로 반영
- **메신저(대화방)마다 따로 (#143, Figma D01·D03, #115 되돌림)**: 같은 친구라도 카톡·인스타·문자는 목록 한 줄씩(로고 하나), D01에서 누르면 그 대화방의 D03으로 바로. D03은 누른 대화방 연락만(프로필 카드의 연결 앱 로고는 친구 정보라 그대로). 답장함·확인함·미루기도 그 대화방만
- **D03 세션 카드 (#143, 팀 확정)**: 1:1 "최근 연락"은 세션마다 요약 카드 + 답장하기(답장 추천 받기 / 나중에 답하기 / 이번에는 답장하지 않기, `SessionCard`). 세션 = AI가 한 번에 요약한 메시지 묶음(1시간 묶음 자동 요약 단위, 경계는 `SavedAiReply.lastMessageTime`) + 아직 요약 전인 새 메시지 묶음 (`splitSessions`, `get().sessions` 최근 순). 원문 확인하기·카드 본문·입장 필요는 그 세션 것, 앞 세션의 답장 후보는 그 세션을 요약할 때 받은 결과를 다시 씀(`getReplyCandidates`의 `sessionId`, 없어졌으면 실패 안내)
  - 세션 끝: 답장함(바로 보내기·"답장을 보내셨나요? → 보냈어요", 세션 id를 같이 기억)·"이번에는 답장하지 않기"(`markChecked(id, sessionId)`) → 카드를 뺌, 끝낸 세션의 마지막 상대 메시지 시각을 `endedSessions`에 남겨 경계로도 씀(끝낸 뒤 온 메시지는 새 세션, AI에는 새 세션만 + 앞 대화는 참고 메시지). 원문·요약 기록·친구 관계는 그대로. 알림에 잡힌 내 메시지(from_me) 앞의 세션, 세션 id 없이 부른 답장함·확인함(단톡·예전 기록)은 그때까지 전부 끝
  - 나중에 답하기는 세션마다(`sessionDeferred`, 예전 대화방 단위 `deferred`는 그때까지의 세션에 적용), 다시 알림은 대화방마다 하나(끝나지 않은 세션 중 가장 이른 시각, `ReminderStore` 키 그대로). 목록 `deferred`도 가장 이른 것, `replied`는 끝나지 않은 세션이 없을 때
  - 남은 세션이 없으면 06 친구 E02 빈 상태(Figma 786:18885) 모양 그대로 문구 "새로 온 연락이 없어요. / 답장했거나 넘긴 연락은 여기서 정리돼요." + 캐릭터(친구 탭 빈 상태와 같은 `malssi-new-empty` 120×110, 버튼 없음, 사용자 확인), 카드가 여러 개일 때 배치도 `TODO(디자이너 공유)`(지금은 카드 + 답장하기를 이어 붙임, 버튼 접근성 이름에 "3시간 전 연락"). 단톡(D05)은 대화방 단위 그대로
  - "인식에 실패한 장문 메시지가 있어요"(D01·D03)와 D04 목록은 끝나지 않은 세션 안의 상대 장문만 (`ConversationSummary.hasTruncated`, `listTruncated`). D01은 마지막 메시지가 아니어도 보이고, 세션을 끝내면 D01·D03·D04에서 모두 빠짐
  - "이번에는 답장하지 않기"(Figma 405:9102 "Action / 취소"): 11/20 Medium textSecondary → `labelLink` 11/17, 토스트 "이번 연락은 답장하지 않고 넘겼어요"(`TODO(Figma 문구 확인)`)
  - **앱에서 보낸 내 답장**: 바로 보내기 성공·복사하고 메신저 열기 때 `recordSentReply`로 연락 상태(`sentReplies`, 대화방마다 10개·30일)에 남김, "아직 보내지 않았어요"면 `forgetSentReply`, 설정 H07 원문 지금 삭제 때 `clearSentReplies`. AI 요청의 참고 메시지(`context`)에만 "나"로 넣음(화면 원문·목록에는 안 보임). 메신저가 같은 답장을 알림(from_me)으로 다시 주면 10분 안 같은 글자는 한 줄로. 로그(logcat)에는 남기지 않음(#91 규칙)
- **기관 문자 챙기기 (#166)**: 기관(번호 발신자·기관 이름, "info") 대화는 답장 필요·우선순위와 상관없이 마지막 메시지가 중요하면 홈 "오늘 챙길 연락"(`selectMustCheck`)에. `services/ai/institutionKeywords.ts` 한 파일: 뺄 것(인증·돈·쇼핑배송·광고·구직 사이트 홍보)이 먼저, 단체 안내(개인 호칭 "님·귀하" 없이 "여러분·학우·재학생·선착순·수강생·모집(모집중·모집 안내 포함)·프로그램 안내"나 링크)도 제외, 그다음 점수 A 상황 표현·B 할 일 신호·C 날짜시간(내일·○요일 포함, "오늘" 제외)·D 맨 앞 [기관명] 각 1점 → 2점 이상. AI로 보내지 않음
- **광고·기관 발신자 (#163)**: 친구 NEW는 마지막 메시지가 "(광고)"로 시작하는 쪽(앞의 "<제목: …>"·"[Web발신]" 머리 줄은 빼고 봄, `startsWithAd`)은 만들지 않음. 연락 목록에는 그대로. 번호·기관 이름 판정(`looksLikeInstitution`)은 보이지 않는 방향 표시 문자를 지우고 봄(#42 전 문자 이름). 홈 카드 미리보기(`summaryOf`)는 요약이 없을 때 머리 줄을 빼고 본문부터(`stripMessageHeader`). 네이티브 #106은 "(광고)"·"[Web발신] (광고)"로 시작하는 카톡·문자를 저장하지 않음(이건 그 앞에 저장된 데이터·"<제목:…>" 광고 보완). "(광고)" 없이 오는 카톡 채널 글은 사람과 구분할 알림 단서가 없어 그대로(NEW가 됨)
- **친구 화면 보완 (#133)**: D03 프로필 ✏️(친구와 연결된 1:1만, 단톡·연결 안 된 대화는 숨김) → D06 친구 설정(라우트 `FriendSettings`, 화면은 `FriendDetail`을 같이 씀: 앱바 "친구 설정" + ProfileCard → 하위 탭, 검색창·6개 탭·친구 줄 없음, 카드 ✏️ 숨김). 전화번호는 `person.phone`이 없으면 문자 계정 id(`SMS:tel:…`)의 번호(`phoneOf`, 친구 서비스 summarize에서 채움, 꺼낸 번호는 저장하지 않음). 연락처에 저장된 사람은 문자 알림에 이름만 와서 계정이 `SMS:name:이름` → 기기 연락처에서 그 이름이 한 명뿐이면 그 번호(#158, `getContacts`, 권한 없으면 번호 없음, 1분 캐시, 이름 계정이 있을 때만 읽음). 이름은 `nameKey`로 보이지 않는 방향 표시 문자(네이티브 `NotificationParser.clean`과 같은 범위)를 지우고 비교 — #42 전에 저장된 문자 이름·계정 id에는 U+2068/U+2069가 남아 있음(#158 후속). 친구 0명(친구 탭)은 Figma "E02 / 연락처 연동 전(친구없음 상태)"(#137): 문구 "아직 친구가 없어요.\n연락처를 연동해볼까요?" + 캐릭터(`malssi-new-empty`, NEW 빈 상태와 같은 그림) + [연락처 연동하기] → `SettingsContactsImport`, 자리는 NEW 빈 상태와 같은 틀, 문구 bodySmallMedium 13/20(디자이너 확인). 0명이어도 검색창·탭은 보이고 검색하면 "찾지 못했어요". E05 친구 고르기의 0명은 예전 안내 그대로. E03/D06 스크롤 아래(저장 버튼 등)는 #139에서 반영
- **원문 확인하기 범위 (#120)**: 기기 서비스가 대화방마다 `sourceMessageIds`를 줌(`sourceRowsOf`) = 가장 최근 요약(`SavedAiReply.lastMessageTime`)이 본 범위(그 앞 요약의 lastMessageTime 뒤 ~ 이번 lastMessageTime, 앞 기준이 없거나 그 범위에 글 메시지가 없으면 이번까지의 최근 20개) + 그 뒤 새 메시지 전부, 요약 기준이 없으면 최근 20개. 화면은 `sourceMessagesOf`로 읽음(없으면 전부, mock). D03 1:1은 세션 카드마다 그 세션 원문(#143), D05 전체 대화는 그대로·나를 언급한 내용·답장 필요는 펼치는 원문만 거름(카드 본문·답장 필요 판단은 그대로). 새 메시지 따로 표시는 없음(시안 없음)
- **홈 꼭 챙길 연락 (#172)**: 홈 "오늘 챙길 연락"(`selectMustCheck`)은 답장 필요 + (우선순위 high(경조사·마감 말) **또는** 관계 "직장"·별/하트 친구의 최근 3일(`MUST_CHECK_RELATION_DAYS`) 연락) + 답장함·미룸 아님·광고 아님. 기관 문자(#166)도 같은 목록. **#174: 한 규칙(`isMustCheckItem`)** — 연락 탭 "꼭 챙길 연락" 탭(`isMustCare`·`filterConversations(…, "mustCare")`)·모드 화면 "꼭 챙길 연락 N개"는 전체(`selectMustCheckAll`), 홈 카드는 그중 최신 3개(`MUST_CHECK_MAX`) → 3개 이하면 홈 카드 수 = N. 홈 "오늘 챙길 연락" 전체 보기 → 연락 탭 "꼭 챙길 연락" 탭(`ContactsMain` params `tab: "mustCare"`). 예전 탭 기준(별/하트·직장·경조사면 답장함·오래된 것도 전부)은 없앰. 사람 1:1에 #167 점수 쓰기는 후속
- **홈 C03~C05 모드 화면 줄 (#145, 팀 확정)**: 맨 위 "새로운 연락 / 새로왔거나, 새로오는 연락"(QA 시안, 개수 없이 항상 보임) → 연락 탭 "전체". 꼭 챙길 연락 N개 → 연락 탭 "꼭 챙길 연락", 미뤄둔 답장 → "미뤄둔 답장"(`ContactsMain` params `tab`, `FriendsMain`과 같은 방식), 안부 → E05. C03·C04·C05가 같은 화면(`HelpMode`)이라 셋 다 같은 줄
- **친구 기본 정보 (#139)**: E03·D06 기본 정보는 이름·분석 체크·관계·관계 설명·**전화번호(입력)·생일(년·월·일, 해는 선택 `birthYear`)** → [기본 정보 저장하기] → "친구에서 삭제하기"(확인 팝업). 자동 저장 대신 저장 버튼, 저장 안 하고 떠나면 버림(H02·F02와 같게), 분석 체크는 바로 반영. 고치기는 `applyInfoPatch`(기기·mock 공통). 연락처 다시 불러오기(H03)는 예전에 가져온 연락처에 번호가 생기면 그 친구의 빈 번호만 채움(`contactPersons` 기록, 없으면 그때 만든 친구를 이름으로), 다른 사람과 이름만 같으면 합치지 않음
- **친구 원문 관리 → 저장된 원문 (#151)**: E03·D06 원문 관리 "저장된 원문 >"(누를 수 있는 조건은 예전 그대로 최근 1:1 대화가 있을 때) → 같은 하위 탭 안 두 번째 단계(`SavedRawMessagesPanel`, 별도 화면 아님). 앱바 ←·안드로이드 뒤로가기는 원문 관리 첫 화면으로, 다른 하위 탭을 누르면 첫 화면으로. 연결된 계정마다 계정 줄(체크·앱 로고·이름/보조 줄·"N개": 카카오톡·문자 = 이름/전화번호, 인스타 = @아이디(없으면 이름)/친구 이름) + 연한 파랑 상자에 원문 말풍선(`RawBubble`, 연락 상세 원문 확인하기와 같음, 보낸 시각 순, 0개면 상자 없음). 데이터는 `services.friends.getRawMessages` — 기기는 `rawMessagesOf`를 `rawStatsOf`와 같이 써서 계정별 개수 합 = "최근 한 달 간 N개". 체크는 처음 모두 선택·계정 체크 = 그 계정 전체(일부만이면 해제 모양), 화면 안에서만(삭제가 생기면 이어서 씀)

- [src/services/index.ts](src/services/index.ts)가 교체 지점: 인터페이스 + mock. 실제 API·네이티브 모듈이 준비되면 여기만 바꿈
- mock 테스트 계정: **아이디 `malssiat` / 비밀번호 `abcd1234`** (이메일 `demo@malssiat.app`), 인증 코드 `123456`
- 인증 API: [src/services/config.ts](src/services/config.ts) 한 곳에서 설정. 모드는 빌드별: **release 빌드는 항상 `http`(실서버)**, 테스트(jest)는 항상 `mock`, debug 빌드는 `DEV_API_MODE`(기본·커밋은 `"mock"`, 실서버로 확인할 때만 `"http"`). 팀 테스트용 APK: `cd android && ./gradlew assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk` (Metro 없이 실행, debug 키 서명). `baseUrl`은 실서버 `https://malssiat.koreacentral.cloudapp.azure.com/v1`. `AUTH_FEATURES`(`emailVerification` false: 백엔드에 없음·화면 숨김 / `accountRecovery` true). 기준 문서는 백엔드 main의 `Doc/API_목록.md`
- **자동 로그인 (팀 확정)**: 토큰은 `services.tokens`(메모리 + react-native-keychain 암호화 저장소, 모드별 service `malssiat.auth.mock|http`). 앱 시작 때 `SessionProvider`가 "loading"으로 시작해 `auth.restoreSession()`(refresh → `GET /users/me`)으로 복구, 저장 토큰이 없거나 실패하면 로그인 화면. 세션 만료(401 등)면 저장 토큰도 지우고, 네트워크 오류면 남겨 다음 실행에서 다시 시도. 로그아웃·비밀번호 재설정 시 저장 토큰 삭제
- 401이면 `httpClient`가 `/auth/refresh`를 한 곳에서 한 번만 보내 갱신 (자동 로그인도 같은 함수)
- 테스트: keychain은 `__mocks__/react-native-keychain.js`(메모리), `test-utils`가 테스트마다 비움. 로그인 상태로 시작하려면 `services.tokens.set(login.tokens)` 후 `renderApp()`, 앱 재시작은 `closeApp()`
- 개발 옵션 (services/index.ts): 권한 `DEV_PERMISSION_SCENARIO = "deny"`로 거부 흐름, 네트워크 `"none"`(오프라인이면 AI 답장을 부르지 않음)
- 온보딩 단계는 `constants/onboarding.ts`의 `ONBOARDING_STEPS`. 없어진 단계(#59: `ModelDownload`·`BatteryOptimization`)가 저장돼 있으면 `resolveSavedStep`이 그다음 단계로 이어 줌
- **연락 데이터는 기기 알림(로컬 DB)**: `services/conversation/deviceConversationService.ts`가 Kotlin 알림 수집 모듈(#42)의 메시지로 연락 목록·상세를 만듦. 네이티브 모듈이 없으면(Jest) mock을 씀. 화면만 작업하면서 예시 대화를 보려면 `services/index.ts`의 `USE_DEVICE_CONVERSATIONS = false` (커밋 전에 되돌리기)
  - 목록 분석(질문·멘션·답장 필요)은 기기 안 규칙만. AI 결과는 대화방마다 한 번 받아 저장해 답장 화면에서 다시 씀. 기관·번호 발신자, 안내 문구(`isPlaceholder`)만 있는 대화는 보내지 않음
  - **새 연락 자동 요약 (#93, 팀 확정)**: 대화방을 열기 전에 미리 AI 요약·답장 후보를 받아 둠 (`ConversationService.summarizePending`, `services/conversation/autoSummary.ts`)
    - 백그라운드: 알림 리스너가 새 메시지를 저장하면 1시간 묶음 시작 → 1시간이 되면(그사이 메시지는 같은 묶음) `AutoSummaryScheduler`가 `AutoSummaryTaskService`(Headless JS `MalssiatAutoSummary`, `index.js`)를 띄움. 화면이 없으면 저장 토큰으로 세션을 복구해 `userStorage`·마스킹 이름을 맞춘 뒤 보냄
    - 앱을 열 때: 1시간이 안 됐어도 바로 (`useAutoSummary`, `MainTabs`에 들어올 때·다시 앞으로 올 때)
    - 대상: 마지막 메시지 뒤 AI 결과가 없는 대화방, 최근 연락부터 한 번에 최대 8개(`AUTO_SUMMARY_MAX`, 서버 분당 10회 아래), 마지막 메시지가 7일 안, 답장·확인 뒤 새 메시지가 없는 대화와 분석을 끈 대화방(#77 D02)은 뺌. 429·오프라인이면 멈추고 다음 차례에. 결과가 저장되면 `onChange`로 목록이 다시 읽음
    - 백그라운드 서비스 시작이 막히면(Android 8+ 제한) 그 묶음은 건너뛰고 앱을 열 때 보냄
    - TODO: 분석을 끈 친구(#79)는 머지 후 빼기, AI 전송 동의(`AI_TRANSFER`) 확인은 지금처럼 아직 없음
    - 아직 보내지 못한 대화방은 예전처럼 대화방을 열 때 보냄
    - **요약 중 표시 (#191, 팀 P0)**: `summarizePending`(이번 실행 대상 최대 8개, 대기 포함)과 `analyze`(대화방 열 때)가 보내는 동안 서비스 메모리 카운트 맵에 표시 → `build()`가 목록·상세·가장 최근 세션에 `summarizing: true`. 목록에는 `analysis.status = "pending"`을 쓰지 않음(`useConversations`가 analyze를 불러 AI 요청이 늘어남). 결과 알림은 한 건마다(시작 1 + 건마다 1), 멈춤·예외면 finally에서 남은 표시를 지움. 앱이 켜져 있으면 Headless 실행도 표시(사람 결정)
    - 화면: 원문은 가리지 않고 그 위에 "AI가 요약을 준비하고 있어요" 한 줄(`SummaryPendingNote`, 스피너 없음). 목록 줄은 안내 1줄 + 원문 1줄(높이 72 그대로), 홈 카드는 안내 1줄 + 원문 1줄(captionCard, 높이 116 그대로), D03·단톡 상세는 카드 안 본문 위(상세는 `analysis.status === "pending"` 기준). 상세 실패면 카드 위에 "요약을 만들지 못했어요 · 다시 시도"(`useConversationDetail.retryAnalyze`, 실패 문구는 버튼 라벨에서만 읽음). 시안 없는 자리라 `TODO(디자이너 공유)`
  - **AI로 보내는 내용 (#108)**: 처음 요약하는 대화방은 최근 메시지 20개(`AI_MESSAGE_LIMIT`), 그 뒤로는 **이전 요약 뒤에 온 메시지만** 보냄 (이미 요약한 메시지가 새 요약에 섞이지 않게). 기준은 결과에 같이 저장하는 `SavedAiReply.lastMessageTime`(`summarizedUntil`). 자동 요약·대화방 열기·답장 후보 요청이 모두 `aiReplyFor` 하나를 지남
    - 줄마다 시각: `(12/1 14:05) [이름1]: 내용`, 같은 날은 `(14:40)`만 (`toLines`, 기기 시간대). 2,000자(`AI_MAX_INPUT_CHARS`, #116 전 1,000자)를 넘어 앞 줄을 빼면 남은 첫 줄에 날짜가 다시 붙음
    - 말투만 바뀌어 다시 받을 때는 같은 새 메시지를 다시 보냄. 말투(relation)는 보내는 메시지가 아니라 최근 대화 전체로 정함(`relationMessages`, 캐시 확인과 같은 기준)
    - 예외로 최근 메시지를 보냄: 새 메시지가 안내 문구뿐일 때, 기준이 없을 때(#108 전 결과·보관 기간이 지나 지워짐)
    - **참고 메시지 (#116, 백엔드 #111)**: 새 메시지 바로 앞 메시지 3개(`AI_CONTEXT_LIMIT`, 내 메시지 포함·안내 문구 제외)를 `context`로 보냄. AI는 흐름 이해에만 쓰고 요약·답장하지 않음. 처음 요약·최근 메시지로 보낼 때는 보내지 않음
      - `text`와 `context`는 **한 번에 가린 뒤 경계(`\n\0\n`)에서 나눔** (`maskConversation`의 `context` 옵션). 따로 가리면 같은 사람이 다른 자리표시가 됨. mapping 하나로 둘 다 되돌림
      - `context` 500자(`AI_MAX_CONTEXT_CHARS`)를 넘으면 오래된 줄부터 빼고, 다 빠지면 보내지 않음. `text` 상한과 따로 셈
    - **단톡 구분 (#116)**: 단톡방이면 `conversationType: "GROUP"`(붙여 넣은 글 요약 포함). 1:1은 보내지 않음(서버 기본 DIRECT)
  - **자동 갱신 (#71)**: 알림 리스너가 새 메시지를 저장하면 `NotificationEvents` → `NotificationStoreModule`이 JS 이벤트(`malssiat.notificationsSaved`, 내용 없음)를 보냄 → `ConversationService.onChange` → `useConversations`가 화면이 보이는 동안 0.5초 안의 이벤트를 묶어 다시 읽음. 앱이 앞으로 올 때도 다시 읽음. 로딩 표시 없이 내용만 바뀌고 AI는 부르지 않음. 연락 탭 목록은 `maintainVisibleContentPosition`으로 보던 자리 유지. 당겨서 새로고침은 없음
  - **다른 화면도 바로 반영 (#136)**: `useFocusLoad(load, { subscribe })`가 화면에 올 때 + 보이는 동안 앱이 앞으로 올 때 + subscribe 신호(0.5초 묶음) 때 다시 읽음. 알림 센터는 `services.notifications.onChange`, 친구 목록·상세·홈 다가오는 일정은 `subscribeConversations`(연락 onChange). 새 목록 화면도 `useFocusLoad` + 알맞은 구독을 쓸 것
  - **연락 탭 알림 접근 안내 (#119)**: D01이 `usePermissionStep("notificationListener")`로 확인해 꺼져 있으면 빈 상태 대신 `NotificationAccessNotice`(안내 상자 + 텍스트 버튼 "알림 접근 허용하기", 문구는 온보딩 04 `NOTIFICATION_ACCESS_COPY`, 제목 "알림 접근 권한이 꺼져 있어요"만 `TODO(Figma 문구 확인)`). 설정에서 돌아오면 다시 확인해 켜졌으면 목록. 연락이 있어도 머리말에 안내
  - **알림 수집 켜기 (#83)**: 알림 리스너는 알림 접근 허용 + 수집 앱 목록(`services.collection`, 네이티브 `MonitoredAppsStore`)에 있는 앱만 저장. 온보딩 04가 알림 접근 설정을 실제로 열고(`devicePermissionService`의 `notificationListener`), 05 연동 앱이 수집 목록이 됨(`collectPackagesFor`, 문자는 삼성·Google 메시지 둘 다). `OnboardingProvider`가 진행 상황을 읽을 때·연동 앱을 바꿀 때 맞추고(연동 앱이 비면 그대로), 로그인하지 않은 상태면 비움(쌓인 알림은 그대로). 개발용 `NotificationDebug` 화면에서 직접 바꿀 수도 있음(다음 로그인 때 연동 앱 기준으로 다시 맞춰짐)
  - 알림 DB는 SQLCipher로 암호화돼 있음 (암호는 Android Keystore로 감싸 보관, 예전 평문 DB는 처음 열 때 옮김). DB는 다시 열 수 없는 게 확실할 때(키 없음·영구 무효·AEADBadTag, SQLITE_NOTADB·CORRUPT)만 지우고, 일시적인 실패는 지우지 않고 다시 시도. 원문은 **가입일부터 30일마다 전체 삭제**, 설정에서 지금 삭제하면 그날부터 다시 셈(#60) → `services.rawMessages`(`RawMessageService`, 네이티브 `getRetentionInfo`·`startRetentionCycle`·`deleteAllNow`). 자세한 내용은 README "알림 수집"
- **복사하고 메신저 열기 (#69)**: `services.messenger`는 Kotlin `Messenger` 모듈(`android/.../messenger/MessengerModule.kt`, JS `src/native/Messenger.ts`) 위의 `deviceMessengerService`. 네이티브 모듈이 없으면(Jest) mock
  - 복사는 `ClipboardManager`(라이브러리 없음). 앱 열기 순서: 알림에 담긴 동작으로 그 대화방(`ConversationIntents`, 메모리에만, 앱 재시작하면 남은 알림으로 다시 채움) → 알림 보낸 앱 첫 화면 → (첫마디) 문자는 기본 문자 앱, 나머지는 `LINKED_APP_OPTIONS` 패키지. 못 열면 `APP_NOT_INSTALLED`
  - 복사가 되면 앱이 안 열려도 "복사했어요" 안내를 보여 줌. 바로 답장(RemoteInput)은 아직 없음 → `canReplyDirectly`는 `false`
- AI 마스킹 이름 (#88): 사용자 본인(`services.maskNames`) + 친구 이름(`services.friends.getMaskNames`: 친구·NEW 이름, 계정 이름, 인스타 아이디, 성 뺀 이름) + 그 대화방 이름 + 보낸 사람 이름(성 뺀 이름 포함). 기관·번호 발신자 이름은 요약에 필요해 가리지 않음. 전화번호는 마스킹 모듈이 가림. 모든 AI 요청은 `requestAiReply`를 거침
- **친구 (실제, feat/real-friends)**: 실기기에서 `services.friends`는 `deviceFriendService` (예시 친구 mock은 Jest·네이티브 모듈이 없을 때만). 1:1 대화를 보낸 사람(단톡·기관·번호 발신자 제외)은 NEW로, 온보딩 09에서 고른 연락처는 친구 + 문자 계정(전화번호)으로 만들어 `userStorage`의 `malssiat.friends` 한 칸에 저장. 계정 id = "앱:보낸 사람 id"(문자 `tel:번호`(+82 → 0), 인스타 `ig:id`, 카카오톡은 사람 id가 없어 `name:이름`). 한 번 가져온 연락처는 다시 가져오지 않고, 지운 NEW는 그 뒤에 새 메시지가 와야 다시 생김. 기기 대화의 1:1 `personId`는 친구 서비스로 채움(연락 상세 "친구 정보 보기"). 친구 화면에서 연락 분석을 끈 계정(#88 C8)은 1:1이면 대화방 분석(답장 필요·태그·요약)과 AI 요청(답장 후보·긴 메시지 요약 → `ANALYSIS_OFF` 오류)을 하지 않고, 단톡이면 그 사람 메시지만 분석·AI 본문에서 뺌. 메시지는 그대로 보임 연락처 가져오기는 `OnboardingProvider`가 `friends`를 저장·불러올 때(`syncFriends`)
- 연락 mock (`services/conversation`): 목록 `{ empty: true }` / `{ failList: true }`, 메신저 `createMockMessengerService({ directReplyIds, failSend })`. 바로 답장 가능한 대화는 `mockConversationData.ts`의 `DIRECT_REPLY_IDS` (하늘·대학교 친구들은 불가)
- **바로 답장 (#91)**: 알림 리스너가 대화방별로 알림의 답장 동작(자유 입력 RemoteInput, "답장" 의미 표시 우선, 없으면 워치용 동작)을 메모리에 보관(`ReplyActions`, `ConversationIntents`와 같은 키). 알림이 사라지면(`onNotificationRemoved`)·새 알림에 답장 동작이 없으면 지움 → `canReplyDirectly`는 그 대화방 알림이 남아 있을 때만 true. `sendReply`는 확인 팝업에서 누를 때만, 실패는 `REPLY_UNAVAILABLE`(알림 사라짐)/`SEND_FAILED`. 보낸 글자는 로그에 남기지 않음
- **쌓이는 목록 비우기 (#170)**: 왼쪽으로 밀거나 길게 누르면 오른쪽 쓰레기통(`SwipeToDismissRow`, RN 기본 PanResponder+Animated, 가로로 확실히 밀 때만·한 줄만 열림, 스크린리더는 "목록에서 치우기" 동작) → 5초 "되돌리기" 토스트. 두 곳에만: ① 연락 탭 "미뤄둔 답장" 탭 줄 → `cancelDeferred`(미룸 해제, 되돌리기는 같은 시각으로 `deferReply`) ② D04 "확인된 내용" 카드 → `skipTruncated`("붙여넣기 안 하고 넘기기": `resolvedTruncated`에 요약 없이 넣어 "!"·D04에서 빠짐, 되돌리기 `undoSkipTruncated`). 최근 연락(전체·꼭 챙길 연락) 줄에는 없음. 연락 목록·원문은 그대로, 다시 미루거나 새 장문이 오면 다시 나타남. core 추가: `Toast` `action`, 아이콘 `TrashIcon`(에셋 없음). 시안 없음 `TODO(디자이너 공유)`
- **내 메시지만 있는 대화 (#169)**: 상대 메시지 없이 from_me만 있는 대화는 연락 목록(`list`)에서 뺌(저장된 예전 알림에도, 친구 NEW도 목록으로 만들어서 같이 빠짐). 등록된 친구의 대화는 남김(연결된 사람 → "앱:name:대화방 이름" 계정 → 같은 표시 이름 친구 순으로 찾음). 실기기에서 인스타 바로가기 이름이 내 아이디라 내 메시지만 담긴 대화가 내 아이디로 보였음. 네이티브에서 내 아이디를 이름 후보로 거르는 건 다음 APK 빌드 때
- **내가 보낸 메시지 `from_me` (#91, 알림 DB v7)**: MessagingStyle에서 person이 없거나 본인(key·uri 같음)이면 from_me(보낸 사람 내 이름, senderId 없음). 내 이름과 같은 값은 대화방 이름으로 안 씀. 인스타 1:1 이름은 바로가기 이름 → 나 아닌 최근 보낸 사람 (conversationTitle·"내아이디: 상대" 제목은 안 씀). JS: 내 메시지 `accountId: null`, 내 마지막 메시지까지는 답장한 것으로 보고 분석, AI에는 보낸 사람 "나"
  - v7 마이그레이션이 예전 인스타 1:1 행을 추정해서 정리(팀 결정): sender_id 빈 행 = 나, 방 이름이 비었거나 내 아이디거나 "내아이디: 상대"면 나 아닌 최근 보낸 사람으로. MessagingStyle이 아닌 예전 인스타 행은 나로 잘못 표시될 수 있음
- **카카오톡 잘린 메시지 (#91, 팀 확정)**: 실기기 샘플에서 원래 104자보다 긴 메시지가 알림에 끝 표시·전용 키 없이 104자로 옴 → `isTruncatedInNotification`: 카카오톡 글자 메시지(내 메시지·안내 문구 제외). **#162 실기기 측정으로 기준 변경**: 길이는 UTF-16(`text.length`), 495자 이상이면 잘림(1:1 사람·단톡이 500자에서 잘림, 끝 공백은 네이티브가 자름), 1:1은 198~200자도 잘림(채널이 200자에서 잘림, 단톡 198자는 끝까지 옴). 끝 "…" 규칙은 없앰(실제 잘린 5건 모두 끝 표시 없음). 기기 서비스가 `truncated`·`listTruncated`를 채우고, D04 붙여넣기로 보완한 메시지 id는 대화 상태 `resolvedTruncated`(최근 500개)에 저장. 판별은 JS에서만(알림 DB 형식 그대로)
  - **#142 보완**: 잘림 판별 길이는 글자 수(`Array.from`, 이모지 한 글자), 끝이 "…"여도 기준-5 이상일 때만. D04 붙여넣기(`summarizePasted`)는 messageId로 그 행을 직접 찾고(상세 200개보다 오래돼도 최대 1000개까지), 보낸 사람은 그 메시지의 보낸 사람(단톡 빈 이름은 #107 임시 이름), 찾은 게 0건이면 AI를 부르지 않고 오류. 요약은 그 메시지에만(`pastedSummaries` → `Message.pastedSummary`) 남기고 대화방 AI 결과(전체 대화 요약)에는 넣지 않음. D01 장문 안내는 `ConversationSummary.hasTruncated`(대화의 모든 메시지 기준, D03과 같게). 화면: D03·D05 원문 확인하기에서 보완한 메시지 말풍선은 끝의 "…"이 사라지고 바로 아래에 "보완한 내용 · 요약" 한 줄(captionRegular·textSecondary, 표시 문구 `TODO(Figma 문구 확인)`). 잘린 글 끝 "…"은 `utils/truncated.ts` `withTruncatedEllipsis`(끝의 점·말줄임표를 빼고 하나만, #158). D04 붙여넣기 칸은 2,000자(`AI_MAX_INPUT_CHARS`, #158), 요약 카드 범위(#120)의 마지막 메시지를 보완했으면 카드 본문도 그 요약(`summaryOf`)
- **나중에 답하기 알림 (#91, 팀 확정)**: `services.reminders`(Kotlin `Reminders` 모듈, Jest는 mock)를 `deviceConversationService`가 부름 — 미루면 예약, 답장함·확인함·미룬 것 취소·날짜 없이 보관이면 지움(실패해도 미루기 저장은 그대로)
  - 예약 목록(`ReminderStore`, SharedPreferences)에는 **대화 키·시각만** (이름 저장 금지). 이름은 알림을 띄울 때 암호화된 알림 DB에서 읽고, 못 읽으면 "다시 보기로 한 대화가 있어요". 잠금 화면은 publicVersion으로 이름 없는 문구
  - 문구: 1:1 "{이름}님에게 답장해 볼까요?" / 단톡 "{방 이름}에 답장해 볼까요?" + "나중에 답하기로 한 대화예요. 오늘도 미뤄도 괜찮아요." (`TODO(Figma 문구 확인)`)
  - `setAndAllowWhileIdle`(정확한 시각 권한 안 씀, 몇 분 늦을 수 있음), 재부팅·앱 업데이트 뒤 다시 예약. Android 13+ 앱 알림 권한은 `services.permission`으로: 꺼져 있으면(denied) 처음 미룰 때 시스템 팝업, 다시 묻지 않음(blocked)이면 안 물음(거절해도 저장)
  - 알림을 누르면 `malssiat://reminder?conversationId=…` → `reminderLaunch`(App에서 받아 둠) → 메인 탭이 열리면 `useReminderLaunch`가 연락 탭 안 D03으로, 대화가 없으면 연락 목록
- **기기 저장소 (앱을 껐다 켜도 남음)**: `services.storage`는 keychain 암호화 저장소(`storage/secureKeyValueStorage.ts`, 키마다 한 칸, 모드별 `malssiat.kv.mock|http.<키>`). 새 패키지·네이티브 빌드 없음
  - 온보딩 진행 상황·선택 값(연동 앱·받을 알림·친구·AI 메모리): `services.storage`에 사용자 id를 붙인 키 (`OnboardingProvider`)
  - 연락 상태(답장함·확인함·나중에 답하기)·AI 답장 결과: `services.userStorage`(사용자별로 나눔). `SessionProvider`가 세션을 바꿀 때 `setUserId`로 사용자를 지정, 로그인 전·로그아웃 뒤에는 읽어도 없고 쓰기는 버림
  - 로그아웃해도 지우지 않음 (같은 계정으로 다시 로그인하면 이어서 씀)
  - **칸(키)마다 Keystore 키가 따로 생김** → 키 이름에 대화방 id처럼 늘어나는 값을 넣지 말고 칸 하나에 묶음. AI 답장은 사용자당 `malssiat.aiReplies` 한 칸(30일·대화방당 5개·전체 100개, 예전 대화방별 칸은 처음 읽을 때 옮기고 지움). #47(SQLCipher 알림 DB)이 머지되면 그 DB로 옮김 (`AiReplyStore.ts` TODO)
  - **메모리 캐시 (#95)**: StrongBox 기기(갤럭시 S24 등)는 칸 하나 읽고 쓸 때마다 Keystore 작업이 0.2초쯤, 차례로만 돌아 화면 로딩이 1~2분 걸렸음 → `services.storage`가 읽은 값을 메모리에 두고(같은 칸 동시 읽기는 한 번, 쓰기 실패면 되돌림), 로그아웃·다른 계정으로 바뀌면 `SessionProvider`가 `clearCache`. 연락 상태(`updateState`)는 바뀐 게 없으면 쓰지 않음. 테스트는 `test-utils`가 테스트마다·`closeApp` 때 캐시를 비움
  - 온보딩 진행 상황을 못 읽으면 다시 시도(0.5·1.5·3초), 그래도 못 읽으면 저장하지 않음 (저장된 완료 상태를 덮어쓰지 않게)
- mock 회원·친구 편집 등 mock 서비스 안의 데이터는 여전히 메모리라 앱을 완전히 끄면 초기화됨 (자동 로그인은 테스트 계정만 복구, 새로 가입한 mock 계정은 로그인 화면으로)
- 서버·외부 AI로 보내는 대화는 반드시 `maskPii`를 거친 `text`만 보냄. `mapping`(자리표시↔원래 값)은 기기 밖으로 보내지 않고, 답장은 `unmaskPii`로 되돌림
- **기기 연락처 (#70)**: `services.contacts`는 Kotlin `Contacts` 모듈(`android/.../contacts/ContactsModule.kt`, JS `src/native/Contacts.ts`)로 `ContactsContract`에서 id·이름·전화번호만 읽음(대표 번호 하나, 가나다순). 네이티브 모듈이 없으면(Jest) mock 42명. 연락처와 고른 친구는 기기에만 두고 서버로 보내지 않음
  - 권한: `services.permission`은 연락처(`READ_CONTACTS`)·앱 알림(`POST_NOTIFICATIONS`, #88, Android 12 이하는 묻지 않고 granted, Manifest에 선언)이 실제(`devicePermissionService`, RN `PermissionsAndroid` + `Linking.openSettings`), 알림 접근은 #83에서 실제(`NotificationStore` 설정 화면). "다시 묻지 않음"은 요청 결과로만 알 수 있어 켜질 때까지 `blocked`로 기억
- AI 답장은 화면에서 `requestAiReply`(src/services/ai)만 부르면 됨: 관계 규칙 판별 → 마스킹 → `services.ai` 호출 → 되돌리기 → `services.aiReplies`에 로컬 저장. `services.ai`는 API 모드가 `http`면 실서버(`createHttpAiReplyService`, 인증과 같은 `httpClient`로 토큰 갱신), 아니면 mock
  - **결정 여부는 AI가 판단**: 응답의 `needsDecision`이 true면 답장 9개(입장 `ACCEPT/HOLD/DECLINE` × 말투 `SHORT/WARM/POLITE`), false면 말투 3개. AI 결과가 있으면 그 판단으로 `question` 태그를 정해 답장 화면 갈래(09-A 입장 먼저 / 09-B 말투 바로)가 AI를 따름. 목록처럼 AI 결과가 없을 때만 기기 규칙(`classifyNeedsDecision`)
  - **갈래가 엇갈리면 (#81)**: AI 분석 전에 기기 규칙으로 들어간 화면과 AI 판단이 다르면 `getReplyCandidates`가 `REPLY_STEP_MISMATCH`를 던지고, `ReplyStance`/`ReplyTone`이 `navigation.replace`로 반대쪽 화면으로 감(뒤로가기는 이전 화면). 단톡(`ReplyGroup`)은 분석 전에도 "답장 만들기"를 누를 수 있어 이 경로로 처리
  - **말투 결정 순서 (#102 #104, `classifyRelation`)**: 기관·번호 발신자·기관 문자 → 격식체(`INSTITUTION`) / 관계 설명(연결된 1:1은 친구 memo, 아니면 대화방 설명)에 "존댓말" → 존댓말, "반말" → 반말(둘 다 있으면 나중에 나온 것, #104) / 관계 칩 `work` → 존댓말(`SUPERIOR`) / 내가 그 대화(단톡이면 그 단톡)에서 보낸 메시지 말투(존댓말 끝이 절반 넘으면 존댓말, 한글 음절 없는 문장은 안 셈) / 상대 호칭·직함·상대 존댓말 → 존댓말 / 기본 반말(`FRIEND`). 관계 칩·관계 설명은 연결된 1:1은 친구 정보, 아니면 대화방 관계로 `requestAiReply`의 `relation`·`relationNote`에 넘김(설명 원문은 서버로 보내지 않음). 저장된 결과의 `relation`이 지금 말투(`relationFor`)와 다르면 그 결과로 답장을 쓰지 않고 다시 받음(요약은 다시 받을 때까지 예전 것을 보여 주고, 자동 요약 대상에도 들어감). 붙여 넣은 글 요약은 그 대화 메시지로 말투를 정함(`relationMessages`)
  - **응답 형식 검사 (#81)**: `parseAiReplyResponse`가 9개(입장×말투 빠짐·겹침 없이)/3개(입장 없음)와 빈 문장을 확인. 서버 응답이 JSON이 아니거나 틀리면 저장하지 않고 `AI_RESPONSE_INVALID`. 예전 형식(`label`)으로 저장된 결과는 없는 것으로 보고 다시 받음. AI 요청의 401 갱신은 `httpClient.refreshAfterUnauthorized`(이미 갱신됐으면 다시 갱신하지 않음)
- AI 답장은 화면에서 `requestAiReply`(src/services/ai)만 부르면 됨: 관계·결정 여부 규칙 판별 → 마스킹 → `services.ai` 호출 → 되돌리기 → `services.aiReplies`에 로컬 저장. 지금 `services.ai`는 mock

## 팀 Git 규칙

- **작업마다 GitHub 이슈가 있어야 함.** Claude는 이슈를 직접 만들지 못하므로, 새 작업을 시작할 때 이슈 제목·내용 초안(`.github/ISSUE_TEMPLATE` 형식)을 쓰고 번호를 물어봄. 팀원이 GitHub에 만들고 번호를 알려 줌
- 브랜치: `feat/#이슈번호-짧은설명` (예: `feat/#27-auth-api`)
- 커밋: `[feat] #이슈번호 내용` (`fix`, `docs`, `refactor`, `test`도 같은 형식)
- PR: 제목 `[feat] #이슈번호 내용`, 본문은 `.github/PULL_REQUEST_TEMPLATE.md` 형식, "관련 이슈"에 `#이슈번호`. 팀원이 GitHub에서 직접 만들 수 있게 Claude가 제목과 본문을 써 줌
- push는 **현재 브랜치만**. main에 push·머지 금지. PR은 팀원 리뷰 후 머지


## 남은 TODO

디자이너 확인 필요
- #44 토큰에 없는 시안 색 → 가까운 토큰으로 대체 (시안 PNG에서 읽은 근사값)
  - 토스트 진한 갈색 #4F3832 → `actionPrimaryBg`(brown700 #4D3932), 체크 원 #7A6560 → `brandBrown`(brown600 #644B40)
  - "연결됨" 연한 초록 칩 바탕 ≈#EEF5EA·글자 ≈#6B9A5B → `feedbackSuccessBg`(green50 #F5F9F2)·`feedbackSuccessText`(green600 #527A40) (화면 구현 때 적용)
  - 원문 말풍선 영역 연한 파랑 ≈#EBF2F9 → `feedbackInfoBg`(info50 #EEF5FA) (화면 구현 때 적용)
  - 스위치 켜짐 #F7D876 = `brandSeed`(seed300), 꺼짐 #644B40 = `brandBrown`(brown600) (#59에서 시안이 생겨 회색 → 갈색, core 수정)
  - 밑줄 탭 바탕선 ≈#F3EEEB → `borderDefault`(neutral200), 선택 밑줄 ≈#3A2B27 → `textPrimary`, 시트 손잡이 → `borderDefault`
- #44 달력 날짜 칸은 시안대로 세로 32(선택 원 지름 32). 줄이 붙어 있어 터치 영역은 세로 약 36dp(줄 간격 절반씩 `hitSlop`)로 48dp 미만, 디자이너 요청으로 시안 우선
- #44 Figma와 다르게 간 부분: 시간 드롭다운 폭 88→148dp("오전 10시 30분"), 시간 칩은 알약 대신 `ChoiceGroup` option 모양, 🔔는 `BellIcon`(C09 시안 bell SVG와 같은 모양)
- 연동 앱 아이콘 2x·3x (지금 60px 한 장), 탭바 아이콘 SVG 5개, 홈·탭바 시안
- Figma와 다르게 간 부분: 온보딩 뒤로가기 화살표 추가, 04 "나중에 할게요"·권한 안내 상자 유지 (05 버튼 "다음"은 디자이너 확인 완료, #59)
- #59 Figma와 다르게 간 부분 (PR 본문에 적기): 11 "먼저 꺼내지 않을 이야기" 칩은 상자 폭에 맞춰 자연스럽게 줄바꿈 (시안은 첫 줄 5개, 앱은 화면 폭에 따라 6~7개), 06 "전체 알림"은 항목이 모두 켜져 있으면 켜짐으로 표시 (시안은 꺼짐 모양), 06-1은 안드로이드 시스템 팝업이라 시안 문구·모양을 쓸 수 없음
- 에뮬레이터 비교 주의: `adb shell wm density`로 밀도를 바꾼 채 오래 쓰면 Android 17 에뮬레이터에서 Modal(바텀시트·팝업) 창이 화면에 안 올라오고 터치만 받음 (#59에서 11-1이 안 보인 원인). 이상하면 `wm density reset` 후 에뮬레이터를 cold boot
- #59 공통 칩(`ChoiceGroup` chip)을 온보딩 11·02-4 시안 값으로 바꿈 (높이 28 · 바탕 seed100 · 테두리 brown700 · 가로 3 세로 4 · 글자 `captionChip` 10/13.5). 연락 말투·미루기·필터 칩도 같이 바뀜. 터치 영역은 세로로만 48dp
- #59 글자 크기는 PNG로 재지 말고 Figma 텍스트 스타일 이름으로 확인 (06·10·11·12 반영 완료)
- 04 연락: 앱바 햄버거·프로필 생략, "Label" 자리는 화면 이름, ○/● 카드는 `RadioCard`(Card 조합), 09-C는 ○ 3줄+버튼 2개 → 안내 줄 + ○ 2개 + 버튼 1개로 합침, 09-C 질문 있을 때 제목·설명(임시), 10 "복사하고 메신저 열기" 추가, 08 "친구 정보 보기" 텍스트 버튼 추가
- 05 친구: 15 "직접 쓰기" 버튼, 15 두 번째 후보 "연락이 늦었어…" → 사과 없는 문장으로 바꿈, 16(잘린 메시지) "{앱} 열어서 복사하기" 추가 (#79에서 예전 14 상세의 합치기·따로 보기 카드·얼려두기·생일은 화면에서 뺌, 서비스는 남김)
- #79 06 친구 시안 없는 부분(제안 확인받음): E02 "새 친구 추가하기" → 친구로 등록 후 기본 정보, "다른 친구에게 연결하기"·시트 "다른 친구에게 연결" → E04-1 시트, "연결 해지하기" → 확인 팝업 후 NEW로(계정 하나면 비활성), "연결 안 됨" 앱 줄 → 다른 NEW의 그 앱 계정 연결(시트 제목 "{앱} 계정 연결" 임시), "연결이 필요한 계정" 후보 줄 모양, 원문 ">" → 최근 대화(08), 원문 없을 때 문구, 상세 검색창 → 목록 검색칸 포커스, E04 "다른 사람이에요"는 다시 묻지 않음("모르겠어요"·X는 다음에 다시), E04 팝업은 공통 Dialog 배치와 달라 Modal + Button 조합(`components/friend/SameNamePopup`)
- #79 상태 칩 색(토큰에 없음): 연결 안 됨 → `backgroundSubtle`/`textPrimary`, 연락처 기반 → `surfaceBrown`/`textSecondary`
- 인증(백엔드 기준): 01-3 이메일 칸 도움말 "찾기에 쓰여요", 01-4 아이디 찾기는 이메일만 받고 메일로 아이디(다이얼로그에 아이디 표시 안 함), 01-5 비밀번호 찾기는 임시 비밀번호 대신 코드 + 새 비밀번호 2단계

- #151 저장된 원문: 삭제 버튼 시안 없음 → 삭제(팝업 -2·토스트 -1·네이티브 id 삭제) 보류. 체크 선택은 지금 쓰는 곳 없음. 말풍선 줄은 시안대로 높이 39·사이 5라 터치 영역 48dp 미만, 로딩·오류는 LoadState(`TODO(Figma 문구 확인)`)

팀 결정 필요
- 오프라인으로 앱을 켰을 때: 지금은 로그인 화면(저장 토큰은 남김). "다시 시도" 안내를 둘지 (`TODO(디자이너 공유)` in SessionProvider)
- 로그인 `deviceId`(선택)를 보낼지 (기기별 세션 구분)
- 얼려둔 관계를 알림·제안(홈 작은 행동 등)에서도 뺄지
- 원문 전체 삭제 주기 (지금 30일, `NotificationRetention.DEFAULT_DAYS`)를 설정 화면에서 바꿀 수 있게 할지
- 단톡 AI 요약: 지금은 1:1처럼 방을 열면 자동으로 보냄. "요약하기 버튼을 누를 때만" 제안(PR #43 리뷰)은 보류 (버튼 시안도 없음)

기능 추가
- 09 연락처 검색창

네이티브·API 연결
- 권한·연락처: Kotlin 모듈로 교체 (클립보드 읽기·바로 답장·나중에 답하기 알림은 #91 완료)
- 연락: 공유 인텐트, 카카오톡 잘린 메시지 기준 길이를 99·100·101·150자 샘플로 다시 맞추기 (`KAKAO_TRUNCATED_MIN_LENGTH` TODO), 다른 앱 잘림 판별(샘플 없음)
- 나중에 답하기 알림 아이콘: 흰색 단색 알림 아이콘 에셋 필요 (지금은 앱 아이콘, `ReminderReceiver` TODO(에셋))
- 친구: `services.friends`(`FriendService`)를 기기 안 암호화 DB의 person·account로 교체, 15 첫마디 후보는 가린 메모로 외부 AI
- 저장소: 친구 목록·대화 상태가 커지면 기기 안 암호화 DB로 (로그인 토큰·온보딩·연락 상태·AI 답장은 keychain 완료)

## 다음 작업

- 진행: **실기기에서 실제로 동작 (#88)** `feat/real-friends` (worktree `C:\dev\ping-real`, `feat/#79-friends` 기준, `node_modules`는 ping-friends 것을 junction으로 연결). 끝난 것: 실제 친구 서비스(A1)·연락 1:1 ↔ 친구 연결(C2)·AI 마스킹에 친구 이름(C3)·앱 알림 권한 POST_NOTIFICATIONS(A3)·친구 분석 끄기(C8). 내일: ① C8 분석을 끈 친구의 답장 화면 안내 — Notice "이 친구는 연락 분석을 꺼 두었어요" + 직접 쓰기 안내 (지금은 공통 오류 "답장 후보를 준비하지 못했어요", 오류 코드 `ANALYSIS_OFF`) ② #77 머지 뒤: C5 연락 상세 프로필 ✏️ → 친구 상세, C1 연락 관계·별/하트·관계 설명을 친구 정보로 합치기, C4는 #143에서 하지 않기로(메신저마다 따로). 네이티브 필요(만들지 않음): 친구 빨간 점 "안 읽음"(알림 DB 읽음 표시), 원문 "최근 자동 삭제 날짜"(삭제 기록), 카카오톡 같은 이름 구분. 11-29 #86 머지 후 origin/main merge(merge로, rebase 아님): 분석 끈 1:1 AI 막기(`ANALYSIS_OFF`)·단톡 AI 요청에서 분석 끈 친구 메시지 빼기 들어 있음, 자동 요약(#96)도 끈 친구 메시지만 있는 단톡은 보내지 않음. 11-29 #91·#92 머지 후 origin/main merge: 앱 알림 권한을 permission 서비스 하나로 합침 (아래)
  - **앱 알림 권한(`POST_NOTIFICATIONS`) 합침 (#88·#91, 팀 결정 "다시 묻기")**: manifest는 한 줄. 온보딩 06-1과 나중에 답하기(`ReminderService`)가 모두 `services.permission`(`devicePermissionService`)으로 물음 → "다시 묻지 않음"(blocked)을 한 곳에서 기억. 처음 미룰 때 `denied`(온보딩에서 거절 포함)면 한 번 더 팝업, `blocked`·`granted`면 묻지 않음, Android 12 이하는 granted. 상수 `POST_NOTIFICATIONS`는 `devicePermissionService.ts`에만
- 머지됨: **07 캘린더** `feat/#80-calendar` (PR #92, worktree `C:\dev\ping-calendar`, 시안 `docs/figma/calendar`). F01 월 화면·F02 일정 상세(수정·삭제)·F03 새 일정 추가·인원 설정 시트, 홈 다가오는 일정, **05 연락 D03 관련 일정 탭**(`ConversationSchedule`: 새 일정 발견 카드 → 채운 새 일정 추가 시트/무시, 다가오는·지난(연도별) 일정 + 연결된 친구 생일, 카드는 탭 안 일정 상세, "+ 일정 추가"는 그 사람을 인원으로·인원은 한 줄 요약) 완료. 남은 것: 머지
  - 데이터(팀 확정): 백엔드에 일정 API가 없어 `services.calendar`가 사용자별 암호화 저장소(`userStorage`)에 저장. 친구 생일은 `services.friends`의 생일로 만든 읽기 전용 일정(연도가 없어 "생일"만, #79가 실제 데이터가 되면 따라감). 새 일정 발견은 `findEventsInMessages`(기기 안 규칙, `TODO(AI 일정)`: AI 응답에 일정이 생기면 이 함수만 교체)
  - 인원은 친구 id (#140, 인원 설정 시트 = 친구 탭과 같은 친구·NEW 목록, 같은 친구의 여러 대화방 D03에서 같은 일정이 보임). 예전 일정의 대화방 id 인원도 관련 일정으로 인정(데이터 이전 없음)
  - 점 색 토큰 `eventOccasion` #295CB8 · `eventBirthday` #E2425C · `eventOther` = brandSprout (팀 확정). 직접 추가한 일정 종류는 제목 낱말로(`eventKindOf`)
  - core 변경(PR에 적기): `Calendar` size="month"·marks, 아이콘 `PlusIcon` (`AvatarDefaultIcon`·`SearchIcon`·`CloseIcon`은 #86에 같은 정의가 들어가 main 것을 씀), 색 토큰 3개
  - #77 머지 뒤 맞춘 것: F01 앱바 구분선 없음·흰 바탕, F02 앱바 가운데 제목, F02 "답장 보내기" → `ConversationDetail` `startReply`로 답장하기 바로 시작, 인원 설정 "!"(#143에서 뺌, 시안에 없음)
  - Figma와 다르게 간 부분(PR에 적기): 탭 첫 화면 뒤로가기 화살표 없음, + 버튼을 일정이 있는 날에도 보여 줌, "일정 삭제" 텍스트 버튼 + 확인 팝업, 생일 일정 "22살 생일" 대신 "생일"

- 머지됨: **#91 실기기 네이티브 기능** (PR #98) `feat/#91-native` (worktree `C:\dev\ping-native`, #77 위, push 완료 560632c). 끝난 것: 클립보드 읽기·바로 답장·나중에 답하기 알림·카톡 잘린 메시지 판별·인스타 from_me(알림 DB v7). 11-29 origin/main(#85·#94·#96·#97, #86) merge 완료: D04 잘린 메시지 목록도 분석 끈 친구 계정의 1:1은 빼고 친구 정보(관계·별)를 씀(#86 mock과 같게), #97 `updateState`(바뀐 게 없으면 안 씀)를 그대로 쓰고, #96 자동 요약은 마지막이 내 메시지(from_me)인 대화도 보내지 않음. PR 본문은 써 둠 → main 기준으로 올리기. 남은 것: 실기기 확인(PR 본문 목록), 카톡 기준 길이 99·100·101·150자 샘플로 다시 맞추기
- 머지됨: **06 친구 최종 시안 반영** `feat/#79-friends` → PR #86 (분석 끈 1:1을 원문 ">"로 열 때 AI 요약 막기·단톡에서 분석 끈 친구 메시지 빼기는 real-friends PR에서)
- 머지됨: **온보딩 07~09 연락처** (PR #87) `feat/#59-onboarding-contacts` (worktree `C:\dev\ping-59`). 07 연락처 책 그림·08 불러오는 중(막대가 천천히 차다가 다 받으면 꽉 채우고 09, 실패하면 이 화면에 Notice + 다시 불러오기, 실패 때만 화살표)·09 친구 선택(검색은 목록만 거름, 전체 선택은 전체 기준, 0명이면 저장 비활성 + 아래 건너뛰기, 연락처가 없으면 예전 안내 유지). 아이콘(`SearchIcon`·`AvatarDefaultIcon` 등 6개)·`FriendAvatar`는 #79와 같은 코드. 남은 것: 실기기 APK로 시안 비교
- 머지됨: **온보딩 최종 시안 반영 + AI 모델·배터리 단계 제거** `feat/#59-onboarding` (PR #76, squash). 03·04·05·06·06-1·10·11·11-1·12. 11은 공통 `TextArea`(core/ui/field) 사용, 칩은 여러 개 선택 + "직접 입력"을 고르면 입력칸, 비어 있으면 저장하기도 11-1 시트
- **2026-11-29 상태 (내일 이어서)**
  - **push 대기 (로컬 커밋만)**: `feat/#77-contact`는 #85로 머지됨, `feat/real-friends`는 origin/main merge 후 push함. `feat/#59-onboarding-contacts`는 push 완료(8a601fd, PR #87)
  - **PR용 스크린샷 완료** (실기기 갤럭시 S24, mock 데이터, gitignore): `docs/figma/screenshots/85-contact`(8) · `86-friends`(5) · `87-onboarding`(3) · `80-calendar`(4). 캘린더 F02는 친구 생일(읽기 전용) 화면, F03은 빈 폼(adb로 한글 입력 불가)
  - **분석 끄기 팀 확정 (#86 PR 주의사항)**: 계정 분석을 끄면 그 계정의 1:1은 연락 목록에서 빠지고 분석·AI 요청 없음(`ANALYSIS_OFF`). 단톡은 목록·분석 그대로, 분석 끈 친구가 보낸 메시지만 AI 요청에서 뺌
  - **real-friends ↔ #79 합치는 방법** (real-friends·test/all-in-one에 적용함): 친구 정보는 `friendLinks`(`FriendService.getLinks`) 하나로, `deviceFriendService.getLinks` 추가. 연락은 메시지 id(`name:민지`)와 `accountIdOf` 모양(`KAKAOTALK:name:민지`)을 함께 봐서 연결. `getPersonLookup`·`getAnalysisOffLookup` 연결은 뺌
  - **`test/all-in-one`** (`C:\dev\ping-apk-latest`, 로컬 전용·push 안 함): #77·real-friends·#80(586e707)·#59-contacts·#91(560632c)·#79(6ed21fa) merge, 테스트 360개 통과. 충돌 정리 기록은 각 merge 커밋 메시지·이 섹션. 폰에는 arm64 debug APK 설치, Metro는 꺼 둠 (다시 볼 때 `ping-apk-latest`에서 `yarn start` + `adb reverse tcp:8081 tcp:8081`)
  - **기기 저장소 캐시 fix**: #97로 main에 머지됨
  - **모아 둔 버그 (안 고침)**: 인스타 1:1 상대가 내 아이디(#91에서 수정됨), 보냈다고 표시하기 피드백(→ 11-28 답장 확인 팝업으로 대체), 메신저 열기가 앱 첫 화면(알림이 남아 있을 때 `adb logcat | grep "START u0"`로 확인 필요)


- 진행: **05 연락 최종 시안 반영** `feat/#77-contact` (시안 `docs/figma/contact`). 끝난 것: D01 목록·D02 분석 대화방 관리·D03 상세(최근 연락·관계·관련 일정 빈 상태)·답장 단계·D05 단체방, 아이콘 교체. D01·D02·D03 에뮬레이터 비교 완료. 연락 본문 바탕 흰색(`TabScreen`·`FooterLayout` `background="surface"`), 나중에 답하기 시트(`DeferSheet`, ReplyDefer 삭제)·보내기 팝업 완료, D04 긴 메시지 보완 완료 (시트·팝업·D04 에뮬레이터 비교는 06 작업이 끝난 뒤, 사용자가 알려 줌). "친구 정보 보기"·"미뤄두기 그만하기"는 삭제(팀 확정)
  - D04(팀 확정): D01 안내·홈 빠른 기능 → 모든 대화의 잘린 메시지를 시작 화면부터 / D03 안내 → 그 대화만 2단계부터. 씨앗(`SeedProgress`, seed-gray·seed-color, 1x는 2x 복사)은 지금 보완하는 건까지 색, 많으면 줄바꿈. "붙여넣기"는 `services.messenger.readClipboard`(#91: Kotlin `MessengerModule.readText`, 글자 항목만·HTML은 보이는 글자, 읽기 실패는 `PASTE_FAILED`), 확인 완료 → `listTruncated`/`summarizePasted(…, messageId)`로 보완 표시 → 다음 건, 끝나면 토스트 + 돌아감. 없으면 안내 상자. "메신저 열어서 복사하기"는 #142부터 시안대로 입력칸 아래 첫 번째 노란 큰 버튼(누르면 그 대화방 메신저, #72). 글자: 제목 titleSubsection, 설명 bodyCompact, 카드 이름 titleSection, 본문 captionDense, 시간 captionHero (`SummaryBlock` variant="message")
  - mock 잘린 메시지 5건: 민지·서연 선배·상담센터·하늘·대학교 친구들(첫 메시지). 클립보드 mock은 `createMockMessengerService({ clipboard })`
  - 나중에 답하기(팀 확정): 칩 오늘 저녁(오후 6시, 지나면 못 고름)·내일(기본)·3일 뒤·1주일 뒤(오전 9시), 버튼 "{칩} 다시 알려주기", 토스트 "오늘/내일/11월 30일 오전 9시에 다시 알려드릴게요"(직접 선택은 항상 날짜), 저장 후 상세에 남음. 직접 선택에서 취소·뒤로가기면 첫 시트로
  - 보내기 팝업(팀 확정): `canReplyDirectly`면 "…바로 보내볼까요?"+바로 보내기 → 토스트 "답장을 보냈어요"+목록 / 실패 토스트 "보내지 못했어요. 복사해서 메신저에서 보내 주세요" (바로 보내기 팝업은 예전 시안 그대로). 아니면 누를 때 복사 → `SendMessengerDialog`(아래). 닫기는 그대로. 토스트 문구는 `TODO(Figma 문구 확인)`
  - **11-28 시안 수정 반영** (`docs/figma/contact/수정_1128`, Figma 초록 표시): ① D03·D05·D04 메시지 카드(Frame 68) 앱 아이콘 37 · 계정 이름(`accountLabelOf`: 카톡·문자는 보낸 사람 이름, 인스타는 id가 사용자 이름 모양이면 "@아이디" 아니면 표시 이름 — 실기기 `NotificationDebug`에서 확인 필요) · 내용 · 시간 ② 보내기 팝업(`SendMessengerDialog`, 공통 Dialog + 메신저 3칸): 선택한·수정한·작성한 모두 설명 없음, 메신저는 하나만(기본 = 그 대화 앱, 같은 앱이면 대화방·다른 앱이면 첫 화면) ③ "답장을 보내셨나요?"(Frame 66, `ReplyConfirmDialog` + `stores/ReplyConfirmProvider`): 메신저 열기 때 기억 → 앱이 앞으로 오면 어느 화면이든 한 번 물어봄, 앱을 껐다 켜도 물어봄(`userStorage` `malssiat.pendingReplyConfirm`, 마지막 대화 하나). 보냈어요 → 답장함 + 토스트 "답장한 것으로 표시했어요" / 아직 보내지 않았어요 → 내일 오전 9시 미뤄둔 답장 + 토스트 / X·딤·뒤로가기 → 닫기만. "보냈다고 표시하기"(D03)는 삭제. 설명 글자 `bodyCompact` 13/15 (Figma Body/Small 행간 15, 디자이너 확인), "말씨앗 한 개가 심어져요"는 시안 그대로 `TODO(디자이너 확인)` (씨앗은 MVP 제외), 팝업은 공통 Dialog(`showCloseIcon`·`closeVariant="secondary"`·`onDismiss`)로 교체함(#113, 설명만 children으로 bodyCompact) ④ "최근 대화" 계정별 나누기는 `TODO(06 친구)`만
  - 글자(팀 확정): 시트 칩 = `labelChip` 12/18 Medium(공통 pill 칩 전체), "날짜와 시간 직접 선택" = `captionRelaxed` 12/20 Regular
  - 구조: 상세는 한 화면(`ConversationDetail`), 답장 단계는 `useReplyFlow`(뒤로가기 한 단계씩). ReplyStance·ReplyTone·ReplyGroup 삭제, ReplyEdit은 친구 첫마디용으로만
  - 답장 준비 진행 막대 (#189, Figma D03 미완료·실패 222×9 brandSeed/surfaceBrown): `ReplyProgress`(Animated, 네이티브 드라이버). 서버 진행률이 없어 시간 기반 예상치 0.9(1−e^(−t/4.5초)), 숫자 표시·읽기 없음(팀 P0). 실패면 그 자리에 멈춤(시안이 미완료와 같음), 다시 시도면 0부터. 0.3초 넘게 걸린 결과는 `useReplyFlow`가 loading에 `finishing`을 달고 막대를 채운 뒤(onDone, 안전장치 1초) 넘어감. 결과는 요청 id의 loading 자리에 들어감(직접 쓰기 중 결과가 와도 쓰던 글을 덮지 않음), 뒤로가기는 loading을 꺼낼 때만 요청을 버림
  - 꼭 챙길 연락 탭 = 별/하트 친구 + 직장 + 경조사 (#174부터 홈 "오늘 챙길 연락"과 같은 규칙, 위 "홈 꼭 챙길 연락"). 관계 필터 단일 선택. 목록 줄 이름 앞 노란 "!"는 꼭 챙길 연락 표시가 아니라 그 대화방에 인식 못 한 장문이 있다는 표시(팀 확정, #143 `hasTruncated`). 꼭 챙길 연락은 탭이 따로 있어 줄에 표시하지 않음. 캘린더 인원 설정 시트에는 "!" 없음(시안)
  - 도움 수준별 버튼: 추천 선택(미루기·안 고름 포함) 복사/수정, 추천 수정 수정/직접 쓰기, 직접 쓰기는 처음부터 작성 상자
  - core 변경(PR에 적기): `UnderlineTabs` 글자 labelTab·칸 32+hitSlop, `ChoiceGroup` shape="pill"(글자 labelChip)·항목별 `disabled`, `DateTimeSheet` 시간 칩 pill·`minDateTime`(지난 시간 막기), `FooterLayout` background, `TextArea` typo, `TabScreen` onBack·divider·background, 토큰 labelNotice·labelMenu·titleProfile·bodyReply·labelChip·captionRelaxed, 아이콘 10개(Avatar·WarningBadge·SettingsSmall·Filter·Edit·Phone·Birthday·Copy·CalendarSmall·Close — Close는 #79·#80과 같은 정의), `Checkbox` `accessibilityRole`("radio"면 selected로 알림)
  - Figma와 다르게 간 부분(PR에 적기): D02 버튼 영역 흰 바탕(시안은 목록이 비침, 글자가 겹쳐 읽기 힘듦), D04 씨앗 1x 파일은 2x를 그대로 씀, 관계 메뉴 항목 높이 31(48dp 미만, 시안 우선), 직접 쓰기 시작 화면의 "나중에 답하기" 텍스트 버튼, "친구 정보 보기" 텍스트 버튼 유지, 보내기 팝업 메신저는 하나만 고름(시안은 체크 두 개가 켜진 모양 · 스크린리더는 라디오, `Checkbox` 간격 10은 공통 그대로·시안 8), 입장 설명 고정 문구(`TODO(디자이너 문구 확인)`), 로고 1x 파일은 2x를 그대로 씀

- 진행: **공통 컴포넌트 + 탭 안 스택** `feat/#44-common` (시안: Figma "05 연락 Screens", "06 친구 Screens"). 다음은 새 컴포넌트로 연락·친구 새 시안 화면 반영
- 대기: `feat/#45-real-server` (서버 확인 대기, 건드리지 않음)

- 완료: **인증 API 연결 + 자동 로그인** `feat/#27-auth-api` (PR #38 리뷰 반영, #37까지 들어간 origin/main 위로 rebase). 실기기 확인: `DEV_API_MODE = "http"` → 앱 재빌드(keychain 네이티브 모듈) → 회원가입 → 앱 껐다 켜서 자동 로그인 → 로그아웃 → 로그인
- 머지됨: **05 친구** 13 목록·14 상세·15 첫마디 + 16 시안을 잘린 메시지 화면에 적용 → `feat/#30-friends` (PR #37)
- 머지됨: 하단 탭바·홈(임시)·04 연락 전체(07·08·09-A·B·C·10·11·12·잘린 메시지) → `feat/#29-contacts` (PR #31)
- 진행: **08 설정** `feat/#60-settings` (Figma "08 설정 · 개인정보 · 계정", 연두 배경 = 완료 시안). H01 설정 메인·H02 내 정보(+비밀번호 재설정)·H04 확인할 메신저 앱·H05 내 상황과 답장 기준·H06 알림 설정·H07 저장된 데이터·H08 로그아웃·회원 탈퇴 완료(`pages/settings`, `components/settings`(`SettingsLayout` 공통 틀), 메뉴·문구 `constants/settings.ts`). 화면이 없는 메뉴는 누를 수 없음(`NOT_READY`)
  - H07: 원문 개수·마지막/다음 전체 삭제일(`services.rawMessages`), 요약·답장 기록 = AI 결과가 있는 대화 수(`aiReplies.stats/clearAll`, 연락 상태는 안 지움). 친구별 원문 캐시는 친구 탭으로(별도 화면은 #77·#79 머지 후)
  - H05·H06: 온보딩 11·06과 같은 입력(`components/onboarding/AiMemoryForm`, `NotificationPrefList`)으로 온보딩 값(memory·notificationPrefs)을 그대로 고침. H06은 설정 전용 "재연결 제안"(RECONNECT) 포함 7개
  - H02: `services.auth.verifyPassword·updateProfile·changePassword`(#62), 생년월일·성별·이메일 입력은 회원가입과 같은 `components/auth/ProfileInputs`. 고치면 `SessionProvider.updateUser`
  - H03 연락처 불러오기 (#125): 온보딩 07·08·09 화면을 설정 탭 스택에 `SettingsContactsImport`·`SettingsContactsSelect`로 다시 등록(화면은 라우트 이름으로 설정 흐름인지 앎). 연락처 권한이 켜져 있으면 바로 09. 이미 친구인 연락처(친구 전화번호·문자 계정 번호, 번호 없으면 예전 선택 `friendContactIds`)만 선택된 채, 새 연락처는 고르지 않음. 저장은 `importContacts`를 기다려 실패하면 오류 토스트, 성공하면 "저장했어요" + 설정으로. 선택을 풀어도 기존 친구는 지우지 않음. 설명 문구만 `TODO(Figma 문구 확인)`
  - 약관 보기 (#129): 약관 글은 저장소 `Doc/terms/`(service·privacy·ai-transfer.md), 주소는 `constants/terms.ts`의 GitHub blob 주소(공개 저장소 main). 설정 "데이터 및 개인정보" 맨 아래 "약관 보기" → `SettingsTerms`(메뉴 줄 모양, 누르면 브라우저). 회원가입 "보기"는 서버가 준 url이라 실서버 DB도 같은 주소여야 함(백엔드 `seed.ts`를 다시 실행하면 바뀜). 시안 없음 `TODO(디자이너 공유)`
  - 외부 AI 전송 동의 필수 (#149, 팀 결정): 서버 seed·mock 모두 `AI_TRANSFER` required. 회원가입은 서버 값대로 [필수]·가입 버튼 비활성, "선택 항목은 동의하지 않아도…" 안내와 전체 동의의 "(선택 항목 포함)"은 선택 약관이 있을 때만(#158 후속, 피그마에 별도 문구 없음 → "모두 동의해요" 확정). 철회는 회원 탈퇴(약관 8번). 실서버 DB는 seed를 다시 돌려야 바뀜
  - 회원 탈퇴: `services.auth.deleteAccount(password)` → `clearLocalAccountData`(온보딩·도움 수준·알림 DB) → 스플래시
- 다음 후보: 캘린더 탭, 알림 센터 C09(#61)
- 진행: **C09 알림 센터** `feat/#61-notification-center` (Figma 04 HOME Screens "C09 / 알림 센터"). 화면·🔔 점·테스트 완료, 실기기 시안 비교 남음
- 머지 순서 주의: CLAUDE.md는 브랜치마다 고치므로 뒤에 머지하는 쪽에서 충돌이 날 수 있음 (두 쪽 내용을 합치면 됨)
- 시안: `docs/figma/home` (04 연락은 와이어프레임 → 구조·문구만 따르고 색·컴포넌트는 design-system), `docs/figma/friends` (05 친구 Screens 13~16, 디자인 화면이 기준), `docs/figma/auth` (01 인증)
- 친구 mock: `createMockFriendService({ empty: true })` / `({ failList: true })`. 민지는 카카오톡+인스타그램이 합쳐진 상태, 문자 "김민지"는 합치기 후보, 지연은 얼려둔 관계
