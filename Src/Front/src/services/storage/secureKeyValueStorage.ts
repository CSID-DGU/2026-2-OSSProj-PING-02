import * as Keychain from "react-native-keychain";
import type { KeyValueStorage } from "./KeyValueStorage";
import { createKeychainStorage } from "./keychainStorage";

// 기기 저장소 (앱을 껐다 켜도 남음): 키마다 암호화 저장소(react-native-keychain) 한 칸
// - 온보딩에서 고른 친구·AI 메모리, 미뤄 둔 답장, AI 답장 결과처럼 민감한 내용이라 암호화해서 둠
// - prefix로 칸 이름을 나눔 (mock/실서버 데이터가 섞이지 않게 모드를 넣어 씀)
// - jest에서는 __mocks__/react-native-keychain.js (메모리, 테스트마다 비움)
// - 칸(service)마다 Keystore 키가 따로 생기므로 키 이름에 대화방 id처럼 늘어나는 값을 넣지 말 것
//   (여러 개는 칸 하나에 묶어서 저장: ai/AiReplyStore.ts)
// - 메모리 캐시: 칸을 읽고 쓸 때마다 Keystore 작업이 하나씩 드는데, StrongBox가 있는 기기(갤럭시 S24 등)는
//   한 번에 0.2초쯤 걸리고 차례로만 돌아서 화면 하나에 1~2분씩 걸렸음
//   → 한 번 읽은 값은 메모리에 두고, 쓰기는 메모리와 Keystore를 같이 바꿈
//   - 같은 칸을 동시에 읽으면 Keystore는 한 번만
//   - 쓰기가 실패하면 메모리도 이전 값으로 되돌림 (그 사이 다른 쓰기가 없었을 때만)
//   - clearCache: 로그아웃·다른 계정으로 바뀔 때 SessionProvider가 부름
//     (다른 사람 데이터가 메모리에 남지 않게. 비우기 전에 시작한 읽기 결과는 캐시에 넣지 않음)
// TODO(네이티브 연결): 친구 목록·대화 상태가 커지면 기기 안 암호화 DB로 옮기기
export interface CachedKeyValueStorage extends KeyValueStorage {
  /** 메모리 캐시만 비움 (저장된 값은 그대로) */
  clearCache(): void;
}

export const createSecureKeyValueStorage = (
  prefix: string
): CachedKeyValueStorage => {
  const slotPrefix = `${prefix}.`;
  const slot = (key: string) => createKeychainStorage(slotPrefix + key);

  // 읽은 값 (없는 칸은 null로 기억)
  const cache = new Map<string, string | null>();
  // 같은 칸을 읽는 중인 요청 (동시에 읽으면 하나를 같이 기다림)
  const reading = new Map<string, Promise<string | null>>();
  // 칸마다 마지막으로 시작한 쓰기 번호 (실패한 쓰기를 되돌릴 때 그 뒤 쓰기를 덮지 않게)
  const writeSeq = new Map<string, number>();
  let nextSeq = 0;
  // clearCache마다 늘어남 (비우기 전에 시작한 읽기·쓰기 결과를 캐시에 넣지 않게)
  let epoch = 0;

  // 메모리 값을 먼저 바꾸고 Keystore에 반영. 실패하면 메모리를 되돌리고 오류는 그대로 던짐
  const change = async (
    key: string,
    value: string | null,
    persist: () => Promise<void>
  ) => {
    const started = epoch;
    const seq = ++nextSeq;
    const had = cache.has(key);
    const previous = cache.get(key) ?? null;
    writeSeq.set(key, seq);
    cache.set(key, value);
    try {
      await persist();
    } catch (error) {
      if (epoch === started && writeSeq.get(key) === seq) {
        if (had) cache.set(key, previous);
        else cache.delete(key);
      }
      throw error;
    }
  };

  return {
    async getItem(key) {
      if (cache.has(key)) return cache.get(key) ?? null;
      const running = reading.get(key);
      if (running) return running;
      const started = epoch;
      const seqAtStart = writeSeq.get(key);
      const request: Promise<string | null> = slot(key)
        .read()
        .then(value => {
          // 읽는 사이 비웠거나(계정 바뀜) 새로 쓴 값이 있으면 그쪽이 맞으므로 넣지 않음
          if (
            epoch === started &&
            writeSeq.get(key) === seqAtStart &&
            !cache.has(key)
          ) {
            cache.set(key, value);
          }
          return value;
        })
        .finally(() => {
          if (reading.get(key) === request) reading.delete(key);
        });
      reading.set(key, request);
      return request;
    },
    setItem: (key, value) => change(key, value, () => slot(key).write(value)),
    removeItem: key => change(key, null, () => slot(key).remove()),
    // 값은 복호화하지 않고 칸 이름만 읽음 (Keystore 작업 없음, 캐시하지 않음)
    getAllKeys: async () =>
      (await Keychain.getAllGenericPasswordServices())
        .filter(service => service.startsWith(slotPrefix))
        .map(service => service.slice(slotPrefix.length)),
    clearCache() {
      epoch++;
      cache.clear();
      reading.clear();
      writeSeq.clear();
    },
  };
};
