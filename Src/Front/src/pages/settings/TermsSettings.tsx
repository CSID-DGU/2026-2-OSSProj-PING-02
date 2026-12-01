import { Linking } from "react-native";
import { useToast } from "@core/ui/toast";
import SettingsLayout from "@components/settings/SettingsLayout";
import { SettingsMenuGroup } from "@components/settings/SettingsMenu";
import { TERMS_DOCS, TERMS_URLS, type TermsDocKey } from "@constants/terms";

// 08 설정 "약관 보기" (#129, 시안 없음)
// TODO(디자이너 공유): 약관 화면 시안이 없어 설정 메뉴 줄(SettingsMenuGroup)과 같은 모양으로 약관 3개를 보여 줌
// 누르면 GitHub의 약관 전문(저장소 Doc/terms/*.md)을 브라우저로 엶 (회원가입 "보기"와 같은 주소)
// TODO(Figma 문구 확인): 묶음 이름 "약관"은 시안에 없음
const SECTION = {
  title: "약관",
  items: TERMS_DOCS,
};

// 브라우저를 못 열 때 (다른 화면의 일시 오류와 같은 문구)
const OPEN_FAILED = "잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요";

const TermsSettings = () => {
  const toast = useToast();

  const open = (key: TermsDocKey) =>
    Linking.openURL(TERMS_URLS[key]).catch(() =>
      toast.show(OPEN_FAILED, { icon: "error" })
    );

  return (
    <SettingsLayout title="약관 보기">
      <SettingsMenuGroup section={SECTION} onPress={item => open(item.key)} />
    </SettingsLayout>
  );
};

export default TermsSettings;
