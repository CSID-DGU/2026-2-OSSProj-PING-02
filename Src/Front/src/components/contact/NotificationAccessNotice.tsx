import styled from "styled-components/native";
import { Button } from "@core/ui/button";
import Notice from "@components/onboarding/Notice";
import PermissionGuide from "@components/onboarding/PermissionGuide";
import { NOTIFICATION_ACCESS_COPY as COPY } from "@constants/onboarding";
import {
  permissionActionLabel,
  type PermissionStepState,
} from "@hooks/usePermissionStep";

// 05 연락 D01: 알림 접근 권한이 꺼져 있을 때 안내 (#119, 시안 없음)
// 꺼져 있으면 새 연락이 모이지 않아서 "아직 모인 연락이 없어요" 대신 이 안내 + 설정으로 가는 버튼
// 문구·버튼은 온보딩 04 알림 접근 화면과 같음 (설정에 다녀온 뒤·거절 안내는 PermissionGuide 그대로)
// 앱으로 돌아오면 usePermissionStep이 다시 확인해서, 켜졌으면 이 안내가 사라지고 목록이 보임

// 권한이 꺼져 있어 안내를 보여야 하는지 (확인 중이면 아직 모름 → false)
export const isNotificationAccessOff = (state: PermissionStepState) =>
  state.load === "error" || (state.load === "ready" && !state.granted);

const NotificationAccessNotice = ({ state }: { state: PermissionStepState }) => {
  if (!isNotificationAccessOff(state)) return null;
  // 처음(설정에 다녀오기 전): PermissionGuide는 안내가 없는 상태라 제목만 새로 씀
  const first = state.load === "ready" && !state.guide;
  return (
    <Wrap>
      {first ? (
        // TODO(Figma 문구 확인): 연락 탭 권한 안내 제목은 시안 없음 (설명은 온보딩 04 문구)
        <Notice align="center" title={`${COPY.label} 권한이 꺼져 있어요`}>
          {COPY.consequence}
        </Notice>
      ) : (
        <PermissionGuide
          state={state}
          label={COPY.label}
          consequence={COPY.consequence}
          showGranted={false}
        />
      )}
      {state.load === "ready" && (
        // 시안에 없는 상태라 CLAUDE.md 규칙대로 안내 상자 + 텍스트 버튼
        <Button
          variant="text"
          onPress={state.request}
          disabled={state.requesting}
          accessibilityState={{ busy: state.requesting, disabled: state.requesting }}
        >
          {permissionActionLabel(state, COPY.action)}
        </Button>
      )}
    </Wrap>
  );
};

// D01 좌우 16 (장문 안내 상자와 같음), 필터 줄 아래 15
const Wrap = styled.View`
  gap: 4px;
  align-items: stretch;
  margin: 15px 16px 2px;
`;

export default NotificationAccessNotice;
