import { useEffect, useState } from "react";
import styled from "styled-components/native";
import { Checkbox } from "@core/ui/checkbox";
import { Dialog } from "@core/ui/dialog";
import { APP_ICON, APP_LABEL } from "@constants/contact";
import type { MessengerApp } from "@services";

// 05 연락 보내기 팝업 (Figma "Dialog_작성한 답장 복사하기 이후 메신저 열기 팝업창", 2026-11-28 수정, ÷2)
// 320×328: ✓ 원 44 → 제목 → 메신저 3칸(체크 20 + 이름, 아래 앱 아이콘 52) → 메신저 열기 → 닫기
// - 선택한·수정한·작성한 모두 설명 없음 (팀 확정)
// - 메신저는 하나만 고름 (팀 확정). 시안은 체크 두 개가 켜진 모양이지만 앱은 한 번에 하나만 열 수 있음
//   → "Figma와 다르게 간 부분": 보기는 체크박스, 스크린리더는 라디오로 읽음
// - 기본은 그 대화의 앱. 고른 앱을 부모가 엶 (같은 앱이면 그 대화방, 다른 앱이면 첫 화면)
// TODO(에셋): 앱 아이콘 2x·3x (지금 60px 한 장을 52로 줄여 씀)
const APPS: MessengerApp[] = ["KAKAOTALK", "INSTAGRAM", "SMS"];

interface SendMessengerDialogProps {
  visible: boolean;
  title: string;
  defaultApp: MessengerApp;
  onOpen: (app: MessengerApp) => void;
  onClose: () => void;
}

const SendMessengerDialog = ({
  visible,
  title,
  defaultApp,
  onOpen,
  onClose,
}: SendMessengerDialogProps) => {
  const [app, setApp] = useState<MessengerApp>(defaultApp);

  // 팝업을 열 때마다 그 대화의 앱으로
  useEffect(() => {
    if (visible) setApp(defaultApp);
  }, [visible, defaultApp]);

  return (
    <Dialog
      visible={visible}
      title={title}
      confirmLabel="메신저 열기"
      onConfirm={() => onOpen(app)}
      onClose={onClose}
    >
      <Columns accessibilityRole="radiogroup" accessibilityLabel="보낼 메신저">
        {APPS.map(value => (
          <Column key={value}>
            <Checkbox
              label={APP_LABEL[value]}
              checked={value === app}
              // 켜진 것을 다시 눌러도 그대로 (하나는 꼭 골라 둠)
              onChange={() => setApp(value)}
              accessibilityRole="radio"
            />
            <Icon source={APP_ICON[value]} accessible={false} />
          </Column>
        ))}
      </Columns>
    </Dialog>
  );
};

// 시안: 칸 왼쪽이 카드 안쪽(20)보다 7 바깥, 칸 폭 약 101 → 세 칸을 고르게 나눔
// 체크 줄과 아이콘 사이 2, 아이콘과 메신저 열기 사이 18 (Dialog 간격 12 + 6)
const Columns = styled.View`
  flex-direction: row;
  align-self: stretch;
  margin: 0px -7px 6px;
`;

const Column = styled.View`
  flex: 1;
  gap: 2px;
`;

// 시안: 아이콘은 칸 왼쪽에서 31
const Icon = styled.Image`
  width: 52px;
  height: 52px;
  margin-left: 31px;
  border-radius: 12px;
`;

export default SendMessengerDialog;
