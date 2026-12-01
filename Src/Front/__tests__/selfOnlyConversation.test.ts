// #169 내 메시지만 있는 대화: 기기 대화 서비스 + 친구 서비스 (deviceFriend.test.ts와 같은 구성)
import type { StoredNotification } from "../src/native/NotificationStore";
import {
  createDeviceConversationService,
  type DeviceMessageSource,
} from "../src/services/conversation/deviceConversationService";
import {
  createDeviceFriendService,
} from "../src/services/friend/deviceFriendService";
import {
  createKeyValueAiReplyStore,
  createMockAiReplyService,
  type FriendService,
} from "../src/services";
import { createMemoryStorage } from "../src/services/storage/memoryStorage";
import type { Contact } from "../src/services/contacts/ContactsService";
import type { KeyValueStorage } from "../src/services/storage/KeyValueStorage";

// 실제 친구 서비스: 기기 알림(1:1 대화를 보낸 사람) + 온보딩 09에서 고른 연락처 → 친구, 기기 저장소에 저장
// 실기기와 같은 구성(가짜 알림 원본 → 기기 대화 서비스 → 친구 서비스)으로 확인

const KAKAO = "com.kakao.talk";
const INSTA = "com.instagram.android";
const MIN = 60_000;
let nextId = 1;

const row = (over: Partial<StoredNotification>): StoredNotification => ({
  id: nextId++,
  packageName: KAKAO,
  appName: "카카오톡",
  conversationId: "room-1",
  conversationTitle: "민지",
  messageId: null,
  isMention: false,
  contentType: "text",
  isPlaceholder: false,
  senderId: null,
  sender: "민지",
  text: "안녕",
  isGroupConversation: false,
  messageTime: Date.now() - 10 * MIN,
  savedAt: Date.now() - 10 * MIN,
  ...over,
});

const setup = (
  rows: StoredNotification[],
  storage: KeyValueStorage = createMemoryStorage(),
  getContacts?: () => Promise<Contact[]>
) => {
  const source: DeviceMessageSource = {
    getNotifications: async () => [...rows].reverse(),
    getConversationMessages: async (pkg, id) =>
      rows.filter(r => r.packageName === pkg && r.conversationId === id).reverse(),
  };
  // index.ts와 같은 순서: 대화 서비스가 친구 서비스로 personId를 찾음
  let friends: FriendService;
  const conversation = createDeviceConversationService({
    source,
    storage,
    ai: createMockAiReplyService(),
    aiReplies: createKeyValueAiReplyStore(storage),
    friendLinks: () => friends.getLinks(),
  });
  friends = createDeviceFriendService({ storage, conversation, getContacts });
  return { friends, conversation, rows, storage };
};

const names = async (friends: FriendService) =>
  (await friends.list()).map(f => `${f.person.displayName}${f.person.isFriend ? "" : "(NEW)"}`);

beforeEach(() => {
  nextId = 1;
});

// #169 상대 메시지 없이 내 메시지만 있는 대화 (실기기: 인스타 바로가기 이름이 내 아이디라 내 아이디 이름의 대화로 보였음)
describe("내 메시지만 있는 대화 (#169)", () => {
  const mine = (over: Partial<StoredNotification>) =>
    row({ fromMe: true, senderId: null, sender: "나", ...over });

  test("친구가 아니면 연락 목록과 친구 NEW에 없음 (예전에 저장된 알림도)", async () => {
    const { friends, conversation } = setup([
      mine({ packageName: INSTA, appName: "Instagram", conversationId: "ig-self", conversationTitle: "test_user", text: "보냈어" }),
      row({ conversationId: "room-1", sender: "민지", text: "안녕" }),
    ]);
    expect((await conversation.list()).map(i => i.conversation.title)).toEqual(["민지"]);
    expect(await names(friends)).toEqual(["민지(NEW)"]);
  });

  test("상대 메시지가 하나라도 있으면 그대로", async () => {
    const { conversation } = setup([
      row({ conversationId: "room-1", sender: "민지", text: "안녕", messageTime: Date.now() - 20 * MIN }),
      mine({ conversationId: "room-1", conversationTitle: "민지", text: "응", messageTime: Date.now() - 5 * MIN }),
    ]);
    expect((await conversation.list()).map(i => i.conversation.title)).toEqual(["민지"]);
  });

  test("등록된 친구의 대화는 내 메시지만 있어도 남김 (먼저 보내고 답을 기다리는 경우)", async () => {
    const { friends, conversation } = setup([
      mine({ conversationId: "room-9", conversationTitle: "김민지", text: "잘 지내?" }),
    ]);
    await friends.importContacts([{ id: "c1", name: "김민지", phone: "010-1234-5678" }]);
    expect((await conversation.list()).map(i => i.conversation.title)).toEqual(["김민지"]);
  });

  test("친구가 아닌 NEW와 이름이 같아도 내 메시지만 있으면 뺌", async () => {
    const rows = [row({ conversationId: "room-1", sender: "민지", text: "안녕", messageTime: Date.now() - 30 * MIN })];
    const { conversation } = setup(rows);
    await conversation.list();
    rows.push(mine({ conversationId: "room-2", conversationTitle: "민지", text: "다른 방", messageTime: Date.now() - 5 * MIN }));
    expect((await conversation.list()).map(i => i.conversation.id)).toEqual([
      expect.stringContaining("room-1"),
    ]);
  });
});
