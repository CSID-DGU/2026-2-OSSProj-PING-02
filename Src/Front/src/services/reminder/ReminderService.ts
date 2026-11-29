import type { RemindersNative } from "@native/Reminders";

// "나중에 답하기" 알림 예약 (#91, 팀 확정)
// - 대화 키·시각만 Kotlin에 넘김 (이름은 알림을 띄울 때 암호화된 알림 DB에서 읽고, 못 읽으면 이름 없는 문구)
// - 대략 그 시각에 울림 (정확한 시각 알람 권한은 쓰지 않음, 몇 분 늦을 수 있음). 폰을 다시 켜도 다시 예약됨
// - Android 13+ 앱 알림 권한이 없으면 처음 미룰 때 시스템 팝업. 거절해도 미루기 저장은 그대로(알림만 안 뜸)
// - 온보딩 06-1(앱 알림)은 아직 mock이라 여기서 따로 물어봄
export interface ReminderService {
  schedule(conversationId: string, remindAt: string): Promise<void>;
  cancel(conversationId: string): Promise<void>;
}

export const POST_NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS";

/** PermissionsAndroid에서 쓰는 부분만 (테스트에서 가짜로 바꿀 수 있게) */
export interface NotificationPermissionApi {
  /** Android 13(API 33) 미만은 권한이 없어 묻지 않음 */
  needsRuntimePermission: boolean;
  check(permission: string): Promise<boolean>;
  request(permission: string): Promise<string>;
}

export const createDeviceReminderService = (
  native: RemindersNative,
  permission: NotificationPermissionApi,
  // 기기 대화방 키만 예약 (mock 대화 id 등은 무시)
  isDeviceConversation: (conversationId: string) => boolean
): ReminderService => {
  const ensurePermission = async () => {
    if (!permission.needsRuntimePermission) return;
    try {
      if (await permission.check(POST_NOTIFICATIONS)) return;
      // "다시 묻지 않음"이면 시스템이 팝업 없이 바로 거절을 돌려줌
      await permission.request(POST_NOTIFICATIONS);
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
