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
  // 친구(person)와 연결된 1:1: 친구 이름. 같은 친구의 여러 대화방을 한 줄로 묶을 때 제목으로 씀 (#115)
  personName?: string;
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
  // 06 E03에서 상대 계정의 분석을 꺼서 빠진 1:1 (D02에서 체크 해제 + 누를 수 없게, #86 리뷰)
  accountAnalysisOff?: boolean;
  // 이 대화방에 아직 보완하지 않은 잘린 메시지가 있는지 (#142: 마지막 메시지만이 아니라 대화의 모든 메시지 기준, D03과 같게)
  hasTruncated?: boolean;
  // 같은 친구의 여러 1:1 대화방(메신저·계정)을 한 줄로 묶은 경우 그 대화방들 (최근 순, 자신 포함, #115).
  // 대화방이 하나면 없음. 묶음은 화면 목록·알림 센터에서만 (mergeLinkedRooms), 서비스 list()는 대화방마다 한 줄
  rooms?: ConversationSummary[];
}

// 05 연락 D04 긴 메시지 보완: 알림에서 잘린 메시지 하나
export interface TruncatedItem {
  conversation: Conversation;
  message: Message;
}

// 한 대화방의 요약 (같은 친구의 대화방 묶음 rooms가 없는 것)
export type RoomSummary = Omit<ConversationSummary, "rooms">;

export interface ConversationDetail extends RoomSummary {
  messages: Message[];
  events: ContactEvent[];
  // "원문 확인하기"에 보여 줄 메시지 id (#120): 요약 카드가 본 범위 + 그 요약 뒤 새로 온 메시지.
  // 없으면(mock 등) messages 전부. 화면은 sourceMessagesOf로 읽음
  sourceMessageIds?: string[];
  // 같은 친구의 다른 1:1 대화방이 있으면 이 대화방을 포함한 전부 (최근 순, #115). D03이 계정마다 카드로 나눔
  rooms?: ConversationDetail[];
}
