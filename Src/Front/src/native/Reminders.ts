import { NativeModules } from "react-native";

// Kotlin 네이티브 모듈 래퍼 (#91 나중에 답하기 알림)
// 구현: android/app/src/main/java/com/malssiat/reminder/ReminderModule.kt
// 대화 키와 시각만 넘김. 이름은 알림을 띄울 때 Kotlin이 암호화된 알림 DB에서 읽음

export interface RemindersNative {
  /** atMillis(epoch ms)에 알림 예약. 같은 대화는 시각만 바뀜. 실패하면 code "SCHEDULE_FAILED" */
  schedule(conversationKey: string, atMillis: number): Promise<void>;
  /** 예약 취소 */
  cancel(conversationKey: string): Promise<void>;
}

const native = NativeModules.Reminders as RemindersNative | undefined;

/** 네이티브 모듈이 있는지 (Jest·옛 빌드에는 없음) */
export const isRemindersAvailable = () => native != null;

const getNative = (): RemindersNative => {
  if (!native) {
    throw new Error(
      "Reminders 네이티브 모듈이 없습니다. `yarn android`로 앱을 다시 빌드하세요."
    );
  }
  return native;
};

const Reminders: RemindersNative = {
  schedule: (key, atMillis) => getNative().schedule(key, atMillis),
  cancel: key => getNative().cancel(key),
};

export default Reminders;
