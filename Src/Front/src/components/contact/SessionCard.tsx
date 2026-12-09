import { useEffect, useRef } from "react";
import styled from "styled-components/native";
import ReplySection, {
  type ReplySendKind,
} from "@components/contact/ReplySection";
import SummaryBlock from "@components/contact/SummaryBlock";
import { accountLabelOf, formatRelative } from "@constants/contact";
import type { HelpMode } from "@constants/homeHelp";
import { useReplyFlow } from "@hooks/useReplyFlow";
import type {
  AnalysisStatus,
  Conversation,
  ConversationSession,
} from "@services";

// 05 연락 D03 "최근 연락"의 세션 하나 (#143, Figma D03 405:9102)
// 요약 카드(Frame 68, 원문 확인하기는 그 세션 원문만) → 답장하기(답장 추천 받기 / 나중에 답하기 / 이번에는 답장하지 않기)
// 세션마다 답장 단계가 따로 있음 (한 카드에서 답장을 고르는 중이어도 다른 카드는 그대로)
// TODO(디자이너 공유): 세션 카드가 여러 개일 때 배치 (시안은 카드 1개). 지금은 카드 + 답장하기를 세션마다 이어 붙임
interface SessionCardProps {
  conversation: Conversation;
  session: ConversationSession;
  // 화면의 첫 카드에만 "요약" 제목
  first: boolean;
  // 카드가 여러 개면 버튼·원문을 "3시간 전 연락"처럼 구분해 읽어 줌
  multiple: boolean;
  // 대화방 분석 요청 상태: pending이면 가장 최근 세션에 "AI가 요약을 준비하고 있어요", failed면 "요약을 만들지 못했어요 · 다시 시도" (#191)
  roomStatus: AnalysisStatus;
  mode: HelpMode | null;
  // 07 캘린더 F02 "답장 보내기"로 왔을 때 가장 최근 카드의 답장하기를 바로 시작
  autoStart: boolean;
  // 화면 뒤로가기가 이 카드의 답장 단계를 한 단계 되돌리게 등록 (없애면 null)
  registerBack: (sessionId: string, back: (() => boolean) | null) => void;
  onCopy: (text: string) => void;
  onSend: (sessionId: string, text: string, kind: ReplySendKind) => void;
  onDefer: (sessionId: string) => void;
  onSkip: (sessionId: string) => void;
  // #191 요약 다시 시도 (대화방 요청이 실패했을 때)
  onRetrySummary?: () => void;
}

// 카드 본문: 세션 마지막 메시지를 D04에서 보완했으면 그 요약(#142) → 그 세션의 AI 요약 → 상대가 보낸 마지막 메시지
// (#191 요약을 만드는 중이어도 원문을 가리지 않음. 안내는 noteOf가 본문 위에 한 줄로)
const bodyOf = (session: ConversationSession) => {
  const { analysis, messages } = session;
  const pasted = messages[messages.length - 1]?.pastedSummary;
  if (pasted) return pasted;
  if (analysis.status === "done" && analysis.summary) return analysis.summary;
  const incoming = [...messages].reverse().find(m => m.accountId !== null);
  return (incoming ?? messages[messages.length - 1]).text;
};

// #191 요약 안내: 대화방을 열어 보내는 중(pending, 실패 전)이거나 자동 요약 차례(summarizing)면 만드는 중,
// 대화방 요청이 실패했으면 가장 최근 세션(pending이던 세션)에만 실패 + 다시 시도
const noteOf = (session: ConversationSession, roomStatus: AnalysisStatus) => {
  if (session.analysis.status === "pending" && roomStatus === "failed") return "failed";
  if (session.analysis.status === "pending") return "pending";
  // 자동 요약 차례: 말투가 바뀌어 다시 받는 중이라 예전 요약이 보이면 안내 없이
  if (session.summarizing && !session.analysis.summary) return "pending";
  return undefined;
};

const SessionCard = ({
  conversation,
  session,
  first,
  multiple,
  roomStatus,
  mode,
  autoStart,
  registerBack,
  onCopy,
  onSend,
  onDefer,
  onSkip,
  onRetrySummary,
}: SessionCardProps) => {
  const flow = useReplyFlow({
    conversationId: conversation.id,
    sessionId: session.id,
    needsStance: session.analysis.tags.includes("question"),
    startWithWrite: mode === "write",
  });

  // 최신 flow를 뒤로가기에서 쓰도록 등록 (등록은 처음 한 번, 내용은 ref로)
  const flowRef = useRef(flow);
  flowRef.current = flow;
  useEffect(() => {
    registerBack(session.id, () => flowRef.current.back());
    return () => registerBack(session.id, null);
  }, [registerBack, session.id]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    if (flow.step.kind === "start") flow.start();
  }, [autoStart, flow]);

  // 계정 이름 (Frame 68): 그 세션에서 상대가 보낸 마지막 메시지의 계정
  const counterpart =
    [...session.messages].reverse().find(m => m.accountId !== null) ??
    session.messages[session.messages.length - 1];
  const label =
    accountLabelOf(conversation.app, counterpart) || conversation.title;
  const context = multiple ? `${formatRelative(session.lastMessageAt)} 연락` : undefined;

  return (
    <Wrapper $top={first ? 0 : 28}>
      <SummaryBlock
        title={first ? "요약" : ""}
        titleSize="section"
        originsName={context}
        cardTitle={label}
        body={bodyOf(session)}
        note={noteOf(session, roomStatus)}
        onRetry={onRetrySummary}
        app={conversation.app}
        receivedAt={session.lastMessageAt}
        messages={session.messages}
      />
      <Gap />
      <ReplySection
        flow={flow}
        mode={mode}
        startLabel="답장 추천 받기"
        accessibilityContext={context}
        onDefer={() => onDefer(session.id)}
        onCopy={onCopy}
        onSend={(text, kind) => onSend(session.id, text, kind)}
        onSkip={() => onSkip(session.id)}
      />
    </Wrapper>
  );
};

const Wrapper = styled.View<{ $top: number }>`
  margin-top: ${({ $top }) => $top}px;
`;

// 요약 카드 → 답장하기 제목 (시안 요약 블록 아래 18 + 제목 위 2)
const Gap = styled.View`
  height: 20px;
`;

export default SessionCard;
