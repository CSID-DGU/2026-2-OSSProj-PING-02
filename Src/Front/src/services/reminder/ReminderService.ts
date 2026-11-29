import type { RemindersNative } from "@native/Reminders";
import type { PermissionService } from "../permission/PermissionService";

// "나중에 답하기" 알림 예약 (#91, 팀 확정)
// - 대화 키·시각만 Kotlin에 넘김 (이름은 알림을 띄울 때 암호화된 알림 DB에서 읽고, 못 읽으면 이름 없는 문구)
// - 대략 그 시각에 울림 (정확한 시각 알람 권한은 쓰지 않음, 몇 분 늦을 수 있음). 폰을 다시 켜도 다시 예약됨
// - 앱 알림 권한은 services.permission(#88)으로 묻기 (온보딩 06-1과 같은 곳에서 "다시 묻지 않음" 상태를 기억)
//   팀 결정 "다시 묻기": 처음 미룰 때 꺼져 있으면(denied, 온보딩에서 거절 포함) 한 번 더 시스템 팝업,
//   blocked(다시 묻지 않음)·granted면 묻지 않음. Android 12 이하는 permission 서비스가 granted로 봄.
//   거절해도 미루기 저장은 그대로(알림만 안 뜸)
export interface ReminderService {
  schedule(conversationId: string, remindAt: string): Promise<void>;
  cancel(conversationId: string): Promise<void>;
}

/** 알림 예약에서 쓰는 권한 서비스 부분 (services.permission) */
export type ReminderPermission = Pick<PermissionService, "checkAll" | "request">;

export const createDeviceReminderService = (
  native: RemindersNative,
  permission: ReminderPermission,
  // 기기 대화방 키만 예약 (mock 대화 id 등은 무시)
  isDeviceConversation: (conversationId: string) => boolean
): ReminderService => {
  const ensurePermission = async () => {
    try {
      if ((await permission.checkAll()).postNotifications !== "denied") return;
      await permission.request("postNotifications");
    } catch {
      // 권한을 못 물어도 예약은 함 (나중에 설정에서 켜면 그때부터 뜸)
    }
  };

  return {
    async schedule(conversationId, remindAt) {
      if (!isDeviceConversation(conversationId)) return;
      const at = new Date(remindAt).getTime();
      if (Number.isNaN(at)) return;
      await ensurePermission();
      await native.schedule(conversationId, at);
    },

    async cancel(conversationId) {
      if (!isDeviceConversation(conversationId)) return;
      await native.cancel(conversationId);
    },
  };
};

/** Jest·네이티브 모듈이 없는 빌드용. 예약 목록만 메모리에 둠 */
export const createMockReminderService = () => {
  const scheduled = new Map<string, string>();
  const service: ReminderService & { scheduled: Map<string, string> } = {
    scheduled,
    async schedule(conversationId, remindAt) {
      scheduled.set(conversationId, remindAt);
    },
    async cancel(conversationId) {
      scheduled.delete(conversationId);
    },
  };
  return service;
};
