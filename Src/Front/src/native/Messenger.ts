import { NativeModules } from "react-native";

// Kotlin 네이티브 모듈 래퍼 (#69 복사하고 메신저 열기)
// 구현: android/app/src/main/java/com/malssiat/messenger/MessengerModule.kt

export interface MessengerNative {
  /** 클립보드에 복사. 실패하면 code "COPY_FAILED" */
  copyText(text: string): Promise<void>;
  /** 클립보드 글자 읽기 (비어 있거나 글자가 아니면 ""). 실패하면 code "READ_FAILED" */
  readText(): Promise<string>;
  /** 앱 첫 화면 열기. 설치되지 않았으면 code "APP_NOT_INSTALLED" */
  openApp(packageName: string): Promise<void>;
  /**
   * 알림에 담겨 있던 동작으로 그 대화방 열기. 열었으면 true
   * 기억해 둔 동작이 없으면(알림을 받은 뒤 앱이 다시 시작됨 등) false
   */
  openConversation(packageName: string, conversationId: string): Promise<boolean>;
  /** 기기의 기본 문자 앱 패키지 (없으면 null) */
  getDefaultSmsPackage(): Promise<string | null>;
  /** 그 대화방 알림에 바로 답장(RemoteInput) 동작이 남아 있는지 (#91) */
  canReply(packageName: string, conversationId: string): Promise<boolean>;
  /**
   * 알림의 바로 답장으로 보냄 (#91). 사용자가 확인 팝업에서 누른 뒤에만 부를 것
   * 동작이 없거나 알림이 사라졌으면 code "REPLY_UNAVAILABLE", 그 밖의 실패는 "SEND_FAILED"
   */
  sendReply(packageName: string, conversationId: string, text: string): Promise<void>;
}

const native = NativeModules.Messenger as MessengerNative | undefined;

/** 네이티브 모듈이 있는지 (Jest·옛 빌드에는 없음) */
export const isMessengerAvailable = () => native != null;

const getNative = (): MessengerNative => {
  if (!native) {
    throw new Error(
      "Messenger 네이티브 모듈이 없습니다. `yarn android`로 앱을 다시 빌드하세요."
    );
  }
  return native;
};

const Messenger: MessengerNative = {
  copyText: text => getNative().copyText(text),
  readText: () => getNative().readText(),
  openApp: packageName => getNative().openApp(packageName),
  openConversation: (packageName, conversationId) =>
    getNative().openConversation(packageName, conversationId),
  getDefaultSmsPackage: () => getNative().getDefaultSmsPackage(),
  canReply: (packageName, conversationId) =>
    getNative().canReply(packageName, conversationId),
  sendReply: (packageName, conversationId, text) =>
    getNative().sendReply(packageName, conversationId, text),
};

export default Messenger;
