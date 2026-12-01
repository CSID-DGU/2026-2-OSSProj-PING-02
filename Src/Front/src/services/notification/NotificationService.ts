import type { ConversationService } from "../conversation/ConversationService";
import { mergeLinkedRooms } from "../conversation/linkedRooms";
import type {
  ConversationKind,
  ConversationSummary,
} from "../conversation/types";
import type { FriendService } from "../friend/FriendService";
import type { KeyValueStorage } from "../storage/KeyValueStorage";

// C09 알림 센터 (#61, Figma 04 HOME Screens "C09 / 알림 센터")
// 서버에 알림 API가 없어서, 기기에 있는 연락·친구 정보로 알림 목록을 만들고 읽음 여부만 기기에 저장함
// - 새 연락: 답장이 필요한데 아직 답장·미루지 않은 연락의 마지막 메시지 (새 메시지가 오면 새 알림)
// - 새 친구: 아직 친구로 등록하지 않은 발신자(NEW, 06 친구 #79). 모아서 알림 하나
// - 미뤄둔 답장: "나중에 답하기"에서 정한 다시 볼 때가 지난 연락
// 최근 NOTIFICATION_DAYS일 안의 것만 보여 줌
// TODO(Figma 문구 확인): 이슈의 하루 요약·알림 수집 중단·일정 알림은 시안 문구가 없어 아직 만들지 않음 (팀 확정)
export type AppNotificationKind = "newContact" | "newFriend" | "deferred";

// 알림을 누르면 갈 곳 (팀 확정): 새 연락·미뤄둔 답장 → 그 연락 상세, 새 친구 → 친구 탭
export type NotificationTarget =
  | { screen: "conversation"; conversationId: string; kind: ConversationKind }
  | { screen: "friends" };

export interface AppNotification {
  id: string;
  kind: AppNotificationKind;
  title: string;
  body: string;
  at: string; // ISO, 알림이 생긴 때
  read: boolean;
  target: NotificationTarget;
}

export interface NotificationService {
  // 최신순
  list(): Promise<AppNotification[]>;
  // 알림을 누르면 그 알림만 읽음 (팀 확정)
  markRead(id: string): Promise<void>;
  // 앱바 🔔 점
  hasUnread(): Promise<boolean>;
  // 새 연락이 쌓이거나 읽음이 바뀌면 알려 줌 (🔔 점 다시 읽기)
  onChange(listener: () => void): () => void;
}

export const NOTIFICATION_DAYS = 7;
// 읽음 기록은 사용자당 한 칸 (칸마다 Keystore 키가 생겨서 알림마다 칸을 만들지 않음)
export const NOTIFICATION_READ_KEY = "malssiat.notifications.read";
// 읽음 기록이 끝없이 늘지 않게 최근 것만 남김
const READ_LIMIT = 300;
const DAY_MS = 24 * 60 * 60_000;

const TITLE: Record<AppNotificationKind, string> = {
  newContact: "새 연락이 도착했어요",
  newFriend: "새 친구를 확인해 주세요",
  deferred: "미뤄둔 답장이 있어요",
};

// 미뤄둔 답장 본문의 때: 알림이 뜬 그날 기준 (시안 "오늘 저녁에 다시 보기로 한 연락이에요.")
// TODO(Figma 문구 확인): 시안에는 "오늘 저녁"만 있어 아침·오후는 같은 꼴로 만듦
const partOfDay = (date: Date) => {
  const hour = date.getHours();
  if (hour < 12) return "오늘 아침";
  if (hour < 18) return "오늘 오후";
  return "오늘 저녁";
};

// 새 연락 본문: 분석 요약(시안 "박지빈 님이 주말에 만날 수 있는지 물었어요.")
// 아직 요약이 없으면(기기 알림은 방을 열 때 AI 요약) 누구에게서 왔는지만
// TODO(Figma 문구 확인): 요약이 없을 때 문구
const contactBody = ({ conversation, analysis }: ConversationSummary) =>
  analysis.summary ??
  (conversation.kind === "group"
    ? `${conversation.title}에 새 연락이 왔어요.`
    : `${conversation.title} 님에게서 새 연락이 왔어요.`);

const toTarget = ({ conversation }: ConversationSummary): NotificationTarget => ({
  screen: "conversation",
  conversationId: conversation.id,
  kind: conversation.kind,
});

interface Deps {
  conversation: Pick<ConversationService, "list" | "onChange">;
  friends: Pick<FriendService, "list">;
  storage: KeyValueStorage;
  now?: () => Date;
}

export const createNotificationService = ({
  conversation,
  friends,
  storage,
  now = () => new Date(),
}: Deps): NotificationService => {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(listener => listener());

  const readIds = async (): Promise<string[]> => {
    const raw = await storage.getItem(NOTIFICATION_READ_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(v => typeof v === "string") : [];
    } catch {
      return [];
    }
  };

  const build = async (): Promise<Omit<AppNotification, "read">[]> => {
    const current = now();
    const since = current.getTime() - NOTIFICATION_DAYS * DAY_MS;
    const recent = (iso: string) => {
      const t = new Date(iso).getTime();
      return t >= since && t <= current.getTime();
    };

    const [summaries, people] = await Promise.all([
      // 같은 친구의 여러 대화방은 연락 목록처럼 한 연락으로 (#115: 미뤄둔 답장이 방마다 겹치지 않게)
      conversation.list().then(mergeLinkedRooms),
      // 친구 정보를 못 읽어도 연락 알림은 보여 줌
      friends.list().catch(() => []),
    ]);
    const items: Omit<AppNotification, "read">[] = [];

    summaries.forEach(summary => {
      const { analysis, lastMessage, deferred, replied } = summary;
      if (
        analysis.needsReply &&
        !replied &&
        !deferred &&
        lastMessage &&
        // 내가 마지막으로 보낸 대화는 새 연락이 아님
        lastMessage.accountId !== null &&
        recent(lastMessage.receivedAt)
      ) {
        items.push({
          id: `contact:${summary.conversation.id}:${lastMessage.id}`,
          kind: "newContact",
          title: TITLE.newContact,
          body: contactBody(summary),
          at: lastMessage.receivedAt,
          target: toTarget(summary),
        });
      }
      if (deferred?.remindAt && recent(deferred.remindAt)) {
        items.push({
          id: `deferred:${deferred.id}:${deferred.remindAt}`,
          kind: "deferred",
          title: TITLE.deferred,
          body: `${partOfDay(new Date(deferred.remindAt))}에 다시 보기로 한 연락이에요.`,
          at: deferred.remindAt,
          target: toTarget(summary),
        });
      }
    });

    // NEW(isFriend false): 06 친구(#79)부터 친구 목록에 함께 옴. 새 발신자가 늘면 새 알림
    const newcomers = people
      .filter(
        p => !p.person.isFriend && !!p.lastContactAt && recent(p.lastContactAt)
      )
      .sort((a, b) => a.person.id.localeCompare(b.person.id));
    if (newcomers.length > 0) {
      const times = newcomers.map(p => p.lastContactAt as string).sort();
      const latest = times[times.length - 1];
      items.push({
        id: `friend:${newcomers.map(p => p.person.id).join(",")}`,
        kind: "newFriend",
        title: TITLE.newFriend,
        body: `새로운 발신자 ${newcomers.length}명을 발견했어요.`,
        at: latest,
        target: { screen: "friends" },
      });
    }

    return items.sort((a, b) => b.at.localeCompare(a.at));
  };

  const service: NotificationService = {
    async list() {
      const [items, read] = await Promise.all([build(), readIds()]);
      const readSet = new Set(read);
      return items.map(item => ({ ...item, read: readSet.has(item.id) }));
    },

    async markRead(id) {
      const read = await readIds();
      if (read.includes(id)) return;
      await storage.setItem(
        NOTIFICATION_READ_KEY,
        JSON.stringify([...read, id].slice(-READ_LIMIT))
      );
      emit();
    },

    async hasUnread() {
      return (await service.list()).some(item => !item.read);
    },

    onChange(listener) {
      listeners.add(listener);
      const unsubscribe = conversation.onChange(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },
  };

  return service;
};
