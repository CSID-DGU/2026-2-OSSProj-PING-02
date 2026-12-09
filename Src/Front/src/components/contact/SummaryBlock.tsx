import { Fragment, useState } from "react";
import styled, { useTheme } from "styled-components/native";
import { ChevronDownIcon } from "@core/ui/icon";
import {
  accountLabelOf,
  APP_ICON,
  APP_LABEL,
  formatRelative,
  PASTED_SUMMARY_LABEL,
  SUMMARY_FAILED_NOTE,
  SUMMARY_PENDING_NOTE,
} from "@constants/contact";
import SummaryPendingNote from "./SummaryPendingNote";
import { RawBubble, TAIL_WIDTH } from "./RawBubble";
import type { Message, MessengerApp } from "@services";
import { withTruncatedEllipsis } from "../../utils/truncated";

// 05 연락 D03 "요약" / D05 "전체 대화"·"나를 언급한 내용"·"답장 필요" 구역 (시안 ÷2)
// 제목 줄 오른쪽 "원문 확인하기 ∨": 누르면 카드 위에 원문 말풍선(연한 파랑 영역)을 펼침
// 메시지 카드 (Figma "05 연락 최종" Frame 68, 2026-11-28 수정): 328×78 · 모서리 16 · 테두리 borderDefault · 바탕 backgroundBase
//   앱 아이콘 37 (왼쪽 23) → 15 → 계정 이름(titleSection 14/20) + 내용(captionRegular 12/17 두 줄)
//   / 오른쪽 위 받은 시각(captionHero 11/17, 위 14 · 오른쪽 27)
interface SummaryBlockProps {
  // 구역 제목. 빈 문자열이면 제목 없이 "원문 확인하기"만 (D03 계정별 카드의 두 번째부터, #115)
  title: string;
  // "section": D03 "요약"(16/22 Bold) / "sub": D05 소제목 "전체 대화" 등
  titleSize: "section" | "sub";
  // 카드 맨 위 이름 줄: D03은 계정 이름(accountLabelOf), D05는 방 이름·보낸 사람, D04는 보낸 사람
  cardTitle?: string;
  body: string;
  app: MessengerApp;
  receivedAt: string;
  // 원문 확인하기로 보여 줄 메시지 (없으면 버튼 없음)
  messages: Message[];
  // "message": D04 "확인된 내용" 잘린 메시지 카드
  //   보낸 사람(cardTitle, titleSection 14/20 SemiBold) · 본문 captionDense 11/12 두 줄 ·
  //   시각은 받은 시각(captionHero 11/17, 오늘이면 "8:45")을 이름 줄 높이에
  variant?: "summary" | "message";
  // 단톡(D05, #107): 원문 말풍선 위에 보낸 사람 이름(내 메시지는 "나"). 1:1은 그대로
  group?: boolean;
  // 원문 버튼·영역 접근성 이름 (계정별 카드는 계정 이름, #115). 없으면 title
  originsName?: string;
  // #191 AI 요약 안내: "pending" 만드는 중(카드 안 본문 위) / "failed" 만들지 못함(카드 바로 위, 다시 시도)
  // 실패 줄은 카드 밖: 카드는 통째로 한 번 읽히는 묶음(accessible)이라 안의 버튼을 따로 누를 수 없음
  note?: "pending" | "failed";
  onRetry?: () => void;
}

// 단톡 원문에서 내 메시지의 이름 줄 (시안에 없어 정함, #107)
const MY_NAME = "나";

// "8:45" (오늘) / 그 전은 "11월 25일"
const formatClock = (iso: string, now = new Date()) => {
  const d = new Date(iso);
  return d.toDateString() === now.toDateString()
    ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`
    : `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

const SummaryBlock = ({
  title,
  titleSize,
  cardTitle,
  body,
  app,
  receivedAt,
  messages,
  variant = "summary",
  group = false,
  originsName,
  note,
  onRetry,
}: SummaryBlockProps) => {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const message = variant === "message";
  const time = message ? formatClock(receivedAt) : formatRelative(receivedAt);
  // 원문 버튼·영역을 읽어 줄 이름: 계정별 카드는 계정 이름("민지 원문 확인하기"), 아니면 구역 제목
  const originalsLabel = originsName ?? title;

  return (
    <Wrapper>
      <HeaderRow>
        {!title ? (
          // 같은 구역의 두 번째 카드부터는 제목 없이 "원문 확인하기"만 오른쪽에 (#115 계정별 카드)
          <Spacer />
        ) : titleSize === "section" ? (
          <SectionTitle accessibilityRole="header">{title}</SectionTitle>
        ) : (
          <SubTitle accessibilityRole="header">{title}</SubTitle>
        )}
        {messages.length > 0 && (
          <Toggle
            onPress={() => setOpen(o => !o)}
            accessibilityRole="button"
            accessibilityLabel={`${originalsLabel} 원문 확인하기`}
            accessibilityState={{ expanded: open }}
            hitSlop={14}
          >
            {/* TODO(Figma 스타일 확인): 가장 가까운 labelLink 11/17 */}
            <ToggleText>원문 확인하기</ToggleText>
            <Flip $open={open}>
              <ChevronDownIcon size={9} color={theme.colors.textSecondary} />
            </Flip>
          </Toggle>
        )}
      </HeaderRow>

      {open && (
        <Originals accessibilityLabel={`${originalsLabel} 원문`}>
          {messages.map((m, i) => {
            // 단톡(D05 원문 시안 12/1, #107): 말풍선은 1:1과 같고 모두 왼쪽, 위에 보낸 사람 이름
            // 내 메시지는 "나". 같은 사람이 이어 보내면 첫 말풍선에만, 이름이 빈 메시지(카톡 미리보기 "표시 안 함")는 생략
            const sender = !group
              ? ""
              : m.accountId === null
              ? MY_NAME
              : accountLabelOf(app, m).trim();
            const showName = !!sender && messages[i - 1]?.accountId !== m.accountId;
            return (
              <Fragment key={m.id}>
                {showName && <SenderName numberOfLines={1}>{sender}</SenderName>}
                <BubbleRow>
                  <RawBubble text={m.truncated ? withTruncatedEllipsis(m.text) : m.text} />
                </BubbleRow>
                {/* D04에서 보완한 잘린 메시지: 말풍선 바로 아래 한 줄 (#142, 시안 없음 → 이름 줄과 같은 캡션 토큰) */}
                {m.pastedSummary && (
                  <PastedSummary
                    numberOfLines={1}
                    accessibilityLabel={`${PASTED_SUMMARY_LABEL}. ${m.pastedSummary}`}
                  >
                    {`${PASTED_SUMMARY_LABEL} · ${m.pastedSummary}`}
                  </PastedSummary>
                )}
              </Fragment>
            );
          })}
        </Originals>
      )}

      {note === "failed" && (
        <NoteSlot>
          <SummaryPendingNote kind="failed" onRetry={onRetry} />
        </NoteSlot>
      )}

      <Card
        accessible
        accessibilityLabel={joinSentences([
          title,
          cardTitle,
          note === "pending" ? SUMMARY_PENDING_NOTE : note === "failed" ? SUMMARY_FAILED_NOTE : null,
          body,
          time,
          APP_LABEL[app],
        ])}
        $titled={!!cardTitle}
      >
        <Logo source={APP_ICON[app]} accessible={false} />
        <Texts>
          {cardTitle && <CardTitle numberOfLines={1}>{cardTitle}</CardTitle>}
          {note === "pending" && <SummaryPendingNote kind="pending" />}
          {message ? (
            <MessageBody numberOfLines={2}>{body}</MessageBody>
          ) : (
            <Body>{body}</Body>
          )}
        </Texts>
        <Time $top={message ? 17 : 9}>{time}</Time>
      </Card>
    </Wrapper>
  );
};

const Wrapper = styled.View`
  gap: 4px;
`;

const HeaderRow = styled.View`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 0px 18px 0px 26px;
`;

const Spacer = styled.View`
  flex: 1;
`;

const SectionTitle = styled.Text`
  ${({ theme }) => theme.fonts.titleHomeSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

// TODO(Figma 스타일 확인): D05 소제목은 가장 가까운 titleSection 14/20
const SubTitle = styled.Text`
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Toggle = styled.Pressable`
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const ToggleText = styled.Text`
  ${({ theme }) => theme.fonts.labelLink};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const Flip = styled.View<{ $open: boolean }>`
  transform: ${({ $open }) => ($open ? "rotate(180deg)" : "rotate(0deg)")};
`;

const Originals = styled.View`
  margin: 0px 16px;
  padding: 20px 20px 20px 20px;
  gap: 5px;
  border-radius: 20px;
  background-color: ${({ theme }) => theme.colors.feedbackInfoBg};
`;

const BubbleRow = styled.View`
  flex-direction: row;
  align-items: center;
`;

// 단톡 보낸 사람 이름 (D05 원문 시안 12/1, #107): Caption/Regular 12/17 · text/primary
// 보완한 내용 한 줄: 말풍선 꼬리 폭만큼 들여 말풍선과 같은 줄에서 시작, 보조 글자색
const PastedSummary = styled.Text`
  padding-left: ${TAIL_WIDTH}px;
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const SenderName = styled.Text`
  padding-left: ${TAIL_WIDTH}px;
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

// 실패 줄: 제목 줄과 같은 왼쪽(26), 카드와의 간격은 Wrapper gap(4)
const NoteSlot = styled.View`
  padding: 0px 18px 0px 26px;
`;

const Card = styled.View<{ $titled: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 15px;
  min-height: 77px;
  margin: 0px 16px;
  padding: ${({ $titled }) => ($titled ? 11 : 21)}px 27px
    ${({ $titled }) => ($titled ? 11 : 21)}px 22px;
  border-radius: 16px;
  border-width: 1px;
  border-color: ${({ theme }) => theme.colors.borderDefault};
  background-color: ${({ theme }) => theme.colors.backgroundBase};
`;

const Logo = styled.Image`
  width: 37px;
  height: 37px;
  border-radius: 8px;
`;

const Texts = styled.View`
  flex: 1;
`;

// 긴 이름이 오른쪽 위 시각("3시간 전"·"11월 25일")과 겹치지 않게 그 폭만큼 비움
const CardTitle = styled.Text`
  padding-right: 44px;
  ${({ theme }) => theme.fonts.titleSection};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

const Body = styled.Text`
  ${({ theme }) => theme.fonts.captionRegular};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const MessageBody = styled.Text`
  ${({ theme }) => theme.fonts.captionDense};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

// 받은 시각 captionHero 11/17 (D04에서 디자이너 확인)
const Time = styled.Text<{ $top: number }>`
  position: absolute;
  top: ${({ $top }) => $top}px;
  right: 27px;
  ${({ theme }) => theme.fonts.captionHero};
  color: ${({ theme }) => theme.colors.textSecondary};
`;


// 접근성 라벨: 조각을 ". "로 잇되, 이미 문장부호로 끝난 조각(요약 "…했어요.")에는 공백만 (#162: "했어요.." 방지)
export const joinSentences = (parts: (string | null | undefined | false)[]) =>
  parts
    .filter((p): p is string => !!p && !!p.trim())
    .map(p => p.trim())
    .reduce((acc, p, i) => (i === 0 ? p : `${acc}${/[.!?…]$/.test(acc) ? " " : ". "}${p}`), "");

export default SummaryBlock;
