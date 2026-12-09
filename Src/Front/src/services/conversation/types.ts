// 로컬 DB 구조 기준 타입 (기기 안 암호화 DB에 저장, 서버로 보내지 않음)
// person · account · conversation · message · analysis · event · reply_candidate · deferred_reply
import type { LinkedApp } from "@constants/onboarding";

export type MessengerApp = LinkedApp;

// person: 친구 한 명 (여러 메신저 계정을 가질 수 있음)
export interface Person {
  id: string;
  displayName: string;
  isFriend: boolean;
  // 05 친구: 사용자가 남기는 관계 메모 (평가가 아니라 다시 시작하기 위한 메모)
  memo?: string;
  // 생일 "MM-DD"
  birthday?: string;
  // 태어난 해 (#139, 06 친구 기본 정보에서 고름. 모르면 없음). birthday와 따로 둬서 예전 값("MM-DD")이 그대로 읽힘
  birthYear?: number;
  // 얼려둔 관계: 사용자가 잠시 쉬어 두기로 한 친구
  frozen: boolean;
  // 05 연락 D03 프로필 카드. 연락처에 없는 친구(알림으로만 잡힌 친구)는 없음 → "전화번호가 없어요"
  // 실기기는 온보딩 09에서 가져온 연락처 번호 (deviceFriendService.importContacts)
  phone?: string;
  // 06 친구: 관계 (친구 탭 칩·필터). NEW(아직 친구로 등록 안 한 발신자, isFriend false)는 없음
  relation?: FriendRelation;
  // 06 친구: 별(직장)/하트(그 밖) 색칠 = 중요한 관계. 꼭 챙길 연락 기준 (디자이너 댓글)
  favorite?: boolean;
}

// 관계 (06 친구 칩·필터, 05 연락 D01 관계 필터·D03 관계 탭). #86 리뷰: 연락의 관계 타입(예전 ContactRelation)과 합쳐 하나로
export type FriendRelation = "friend" | "family" | "work" | "etc";

// account: 메신저별 계정 (알림의 발신자 이름으로 구분)
// 같은 사람의 앱별 계정은 personId로 묶음 (합치기 = personId 바꾸기, 분리 = 새 person)
export interface Account {
  id: string;
  personId: string | null; // 아직 친구와 연결 안 된 발신자는 null
  app: MessengerApp;
  senderName: string;
  // 06 친구 E04: 인스타그램 아이디처럼 이름과 따로 보이는 계정 아이디 (없으면 이름만)
  handle?: string;
}

export type ConversationKind = "direct" | "group";

// conversation: 1:1 또는 단톡방
export interface Conversation {
  id: string;
  app: MessengerApp;
  kind: ConversationKind;
  title: string; // 1:1이면 상대 이름, 단톡이면 방 이름
  personId: string | null;
  lastMessageAt: string; // ISO
  // 관계·별/하트·관계 설명 (#86 리뷰: 기준은 친구 정보 하나)
  // - 친구(person)와 연결된 1:1: 서비스가 person의 relation·favorite·memo를 그대로 채움 (저장은 FriendService)
  // - 연결이 없는 대화(단톡·기관·아직 친구와 연결 안 된 기기 대화): 대화방 단위로 저장한 값 (saveRelation)
  relation?: FriendRelation;
  favorite?: boolean;
  relationNote?: string;
}

// message: 알림으로 받은 메시지 (원문은 기기에만)
export interface Message {
  id: string;
  conversationId: string;
  accountId: string | null; // null = 나
  senderName: string;
  text: string;
  receivedAt: string;
  // 알림에 앞부분만 보여 잘린 메시지 (붙여넣기 요약으로 보완)
  truncated: boolean;
  // D04에서 이 메시지에 붙여 넣은 전체 내용의 요약 (#142: 대화방 "전체 대화" 요약과 따로, 이 메시지에만)
  pastedSummary?: string;
}

export type AnalysisTag =
  | "question" // 나에게 묻는 말 (입장 선택 필요)
  | "occasion" // 경조사
  | "deadline" // 마감·약속 임박
  | "greeting" // 안부·축하 (말투 선택)
  | "info"; // 정보 전달 (요약만)

export type AnalysisStatus = "pending" | "done" | "failed";

// analysis: 기기 안 모델 + (가린 내용) 외부 AI 분석 결과
export interface Analysis {
  conversationId: string;
  status: AnalysisStatus;
  summary?: string;
  needsReply: boolean;
  mentionsMe: boolean;
  tags: AnalysisTag[];
  priority: "high" | "normal" | "low";
  // 꼭 챙길 연락 카드에 보여 줄 이유 (재촉하지 않는 문장)
  highlight?: string;
  // 단톡: 나를 언급하거나 질문한 메시지 id
  highlightedMessageIds: string[];
}

// event: 메시지에서 뽑은 일정 (캘린더와 연결 예정)
export interface ContactEvent {
  id: string;
  conversationId: string;
  kind: "occasion" | "appointment" | "deadline";
  title: string;
  date: string; // ISO
  place?: string;
}

export type ReplyTone = "short" | "warm" | "polite";
export type ReplyStance = "accept" | "decline" | "hold";

// reply_candidate: 답장 후보 (자동 전송 없음, 사용자가 고르고 다듬음)
export interface ReplyCandidate {
  id: string;
  conversationId: string;
  tone: ReplyTone;
  stance?: ReplyStance;
  text: string;
}

// deferred_reply: 나중에 답하기
export interface DeferredReply {
  id: string;
  conversationId: string;
  remindAt: string | null; // null = 날짜 없이 보관
  topic: string; // 무엇에 대한 답장인지 짧게
  createdAt: string;
}

// 목록·홈 카드에 쓰는 묶음
export interface ConversationSummary {
  conversation: Conversation;
  lastMessage: Message;
  analysis: Analysis;
  deferred?: DeferredReply;
  replied: boolean;
  // 끝나지 않은 세션(#143)에 알림에서 잘린 상대 장문 메시지가 있음 → D01·D03 "인식에 실패한 장문 메시지가 있어요"
  // (끝낸 세션의 장문, D04로 보완한 메시지는 빠짐)
  hasTruncated: boolean;
  // 06 E03에서 상대 계정의 분석을 꺼서 빠진 1:1 (D02에서 체크 해제 + 누를 수 없게, #86 리뷰)
  accountAnalysisOff?: boolean;
  // #191 지금 AI 요약을 보내는 중이거나 이번 자동 요약 차례를 기다리는 중 (앱 메모리, 저장하지 않음)
  // analysis.status와 따로 둠: 목록에 "pending"을 주면 화면이 analyze를 불러 같은 대화방을 한 번 더 보냄
  summarizing?: boolean;
}

// 05 연락 D04 긴 메시지 보완: 알림에서 잘린 메시지 하나
export interface TruncatedItem {
  conversation: Conversation;
  message: Message;
}

// 05 연락 D03 "최근 연락"의 세션 하나 (#143): AI가 한 번에 요약한 메시지 묶음(1시간 묶음 자동 요약 단위)
// + 아직 요약 전인 새 메시지 묶음. 세션마다 요약 카드 하나와 답장하기(답장 추천 받기·나중에 답하기·이번에는 답장하지 않기)
// 답장했거나 "이번에는 답장하지 않기"를 누른 세션은 끝난 것으로 보고 화면에서 뺌 (원문·요약 기록·친구 관계는 그대로)
export interface ConversationSession {
  // 세션 첫 메시지 시각(ms) 문자열. 새 메시지가 붙어도 바뀌지 않음
  id: string;
  // 이 세션의 원문 (오래된 것 → 최근, 내 메시지·안내 문구 포함)
  messages: Message[];
  lastMessageAt: string;
  // 이 세션의 요약·답장 필요·입장 필요("question" 태그). 아직 요약 전이면 status "pending"(대화방을 열 때만)
  analysis: Analysis;
  deferred?: DeferredReply;
  // #191 이 세션의 요약을 만드는 중 (가장 최근 세션에만)
  summarizing?: boolean;
}

export interface ConversationDetail extends ConversationSummary {
  messages: Message[];
  events: ContactEvent[];
  // "원문 확인하기"에 보여 줄 메시지 id (#120): 요약 카드가 본 범위 + 그 요약 뒤 새로 온 메시지.
  // 없으면(mock 등) messages 전부. 화면은 sourceMessagesOf로 읽음
  sourceMessageIds?: string[];
  // 끝나지 않은 세션 (최근 순, #143). 1:1 D03이 세션마다 카드로 나눔. 단톡(D05)은 아직 대화방 단위 그대로
  sessions: ConversationSession[];
}
