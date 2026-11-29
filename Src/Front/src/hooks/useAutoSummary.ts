import { useCallback, useEffect } from "react";
import { runAutoSummary, services } from "@services";
import { useAppForeground } from "./useAppForeground";

// #93 앱을 열 때 자동 요약 (팀 확정: 1시간이 안 됐어도 앱을 열면 쌓인 연락을 바로 보냄)
// - 메인 화면에 들어올 때 한 번 + 앱이 뒤에 있다가 다시 앞으로 올 때마다
// - 결과가 저장되면 연락 서비스가 onChange로 알려서 목록·홈이 다시 읽음 (로딩 표시 없음)
// - 실패해도 화면에는 알리지 않음 (대화방을 열면 지금처럼 그때 보냄)
export const useAutoSummary = () => {
  const run = useCallback(() => {
    runAutoSummary(services).catch(() => {});
  }, []);

  useEffect(() => {
    run();
  }, [run]);

  useAppForeground(run);
};
