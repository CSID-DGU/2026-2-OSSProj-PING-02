/**
 * @format
 */

import { AppRegistry } from "react-native";
import App from "./src/App";
import { AUTO_SUMMARY_TASK, runAutoSummary, services } from "./src/services";
import { name as appName } from "./app.json";

AppRegistry.registerComponent(appName, () => App);

// #93 백그라운드 자동 요약: 알림 리스너가 1시간 묶음이 끝나면 깨움 (AutoSummaryTaskService)
AppRegistry.registerHeadlessTask(AUTO_SUMMARY_TASK, () => async () => {
  await runAutoSummary(services);
});
