import { Button } from "@core/ui/button";
import AuthLayout from "@components/auth/AuthLayout";
import AuthIntro from "@components/auth/AuthIntro";
import Illustration from "@components/onboarding/Illustration";
import PermissionGuide from "@components/onboarding/PermissionGuide";
import SkipButton from "@components/onboarding/SkipButton";
import { NOTIFICATION_ACCESS_COPY } from "@constants/onboarding";
import { ONBOARDING_IMAGES } from "@constants/onboardingImages";
import { useOnboardingStep } from "@hooks/useOnboardingStep";
import {
  permissionActionLabel,
  usePermissionStep,
} from "@hooks/usePermissionStep";

const LABEL = NOTIFICATION_ACCESS_COPY.label;

// 04 / 알림 접근 권한 (NotificationListenerService → 설정 화면으로 이동)
// Figma에 없는 상태(거절·설정 복귀·나중에 하기·로딩·오류)는 PermissionGuide + 텍스트 버튼
const NotificationAccess = () => {
  const { goNext } = useOnboardingStep("NotificationAccess");
  const state = usePermissionStep("notificationListener", LABEL);

  const handlePrimary = () => {
    if (state.granted) goNext();
    else state.request();
  };

  return (
    <AuthLayout backOnly
      centered
      gap={32}
      footer={
        <>
          <Button
            variant="primary"
            fullWidth
            onPress={handlePrimary}
            disabled={state.requesting || state.load === "loading"}
            accessibilityState={{
              busy: state.requesting,
              disabled: state.requesting || state.load === "loading",
            }}
          >
            {state.granted
              ? "다음"
              : permissionActionLabel(state, NOTIFICATION_ACCESS_COPY.action)}
          </Button>
          {/* Figma 04에는 없지만 유지하기로 확인함 (#59 Q5). 텍스트 버튼은 주 버튼 아래 */}
          {!state.granted && (
            <SkipButton onPress={goNext}>나중에 할게요</SkipButton>
          )}
        </>
      }
    >
      <AuthIntro
        variant="onboarding"
        title={"알림에 온 연락을\n함께 살펴볼게요"}
        description={
          "선택한 앱의 알림에 표시된 메시지를 확인하고,\n필요한 순간에 부담 없는 답장을 도와드려요"
        }
      />
      <Illustration image={ONBOARDING_IMAGES.sittingSeeds} />
      <PermissionGuide
        state={state}
        label={LABEL}
        consequence={NOTIFICATION_ACCESS_COPY.consequence}
      />
    </AuthLayout>
  );
};

export default NotificationAccess;
