const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  AlignmentType, WidthType, ShadingType, BorderStyle, LevelFormat, HeadingLevel,
} = require("docx");

const IMG = path.join(__dirname, "..");
const OUT = process.argv[2];
const FONT = "맑은 고딕";
const CONTENT_W = 9638; // A4 - 20mm margins (DXA)
const MAX_PX = 620;

let fig = 0, tbl = 0;

const run = (t, o = {}) => new TextRun({ text: t, font: FONT, size: 20, ...o });
function rich(s, o = {}) {
  // **굵게** 지원
  return s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(p =>
    p.startsWith("**") ? run(p.slice(2, -2), { bold: true, ...o }) : run(p, o));
}
const P = (s, o = {}) => new Paragraph({ children: rich(s), spacing: { after: 100, line: 300 }, alignment: AlignmentType.JUSTIFIED, ...o });
const B = (s, lvl = 0) => new Paragraph({ children: rich(s), numbering: { reference: "bul", level: lvl }, spacing: { after: 60, line: 290 } });
const H1 = s => new Paragraph({ keepNext: true, spacing: { before: 280, after: 120 }, children: [run(s, { size: 24, bold: true })] });
const H2 = s => new Paragraph({ keepNext: true, spacing: { before: 200, after: 80 }, children: [run(s, { size: 21, bold: true })] });
const H3 = s => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [run(s, { size: 20, bold: true })] });

function image(file, caption, maxPx = MAX_PX) {
  const buf = fs.readFileSync(path.join(IMG, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const width = Math.min(maxPx, w / 2);
  const height = Math.round(width * h / w);
  fig += 1;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext: true,
      children: [new ImageRun({ type: "png", data: buf, transformation: { width, height } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [run(`[그림 ${fig}] ${caption}`, { bold: true, size: 18 })] }),
  ];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
const borders = { top: border, bottom: border, left: border, right: border };
function table(caption, header, rows, widths) {
  tbl += 1;
  const total = widths.reduce((a, b) => a + b, 0);
  const ws = widths.map(w => Math.round(w * CONTENT_W / total));
  ws[ws.length - 1] = CONTENT_W - ws.slice(0, -1).reduce((a, b) => a + b, 0);
  const cell = (t, i, head, keep = true) => new TableCell({
    borders, width: { size: ws[i], type: WidthType.DXA },
    shading: head ? { fill: "E8EEF0", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(t).split("\n").map(line => new Paragraph({
      alignment: head ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { line: 260 }, keepNext: keep,
      children: rich(line, { size: 18, bold: head || undefined }) })),
  });
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 60 }, keepNext: true,
      children: [run(`[표 ${tbl}] ${caption}`, { bold: true, size: 18 })] }),
    new Table({
      width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: ws,
      rows: [new TableRow({ tableHeader: true, cantSplit: true, children: header.map((h, i) => cell(h, i, true)) }),
        ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false, ri < rows.length - 1)) }))],
    }),
    new Paragraph({ spacing: { after: 120 }, children: [] }),
  ];
}

const C = [];
const add = (...xs) => xs.flat().forEach(x => C.push(x));

// ───────────────────────────────────────────────
add(new Paragraph({ spacing: { after: 160 }, children: [run("3. 프로젝트 추진 내용 — 2. 프로젝트 구현과정", { size: 28, bold: true })] }));
add(P("중간보고서의 설계를 바탕으로 실제 구현한 내용을 개념설계 → 상세설계 → 구현 방법 순으로 정리한다. 중간보고서와 달라진 점은 1.4에 모았다."));

// 1. 개념설계
add(H1("1. 개념설계"));
add(H2("1.1 문제 정의와 설계 원칙"));
add(P("고립·은둔 청년은 쌓인 메시지를 확인하고 답장을 고민하는 일 자체가 부담이 되어 연락을 미루고, 이것이 반복되면 관계가 끊어진다. 말씨앗은 메신저 알림을 대화방별로 요약하고 상황에 맞는 답장 후보를 제안해 이 부담을 줄인다."));
add(B("**원문은 기기에만:** 외부 AI에는 개인정보를 가린 글만 보내고, 서버는 아무것도 저장하지 않는다."));
add(B("**규칙과 AI의 분담:** 분류·우선순위는 기기 안 규칙이, 요약·답장 문장은 AI가 맡는다."));
add(B("**전송은 사용자가:** 자동 전송 없이, 복사하거나 확인 팝업을 거쳐 보낸다."));
add(B("**압박하지 않는 화면:** 홈에는 챙길 연락을 최대 3개만 보이고, 미루거나 넘길 수 있다."));

add(H2("1.2 MVP 정의"));
add(P("MVP는 \"알림 수신 → 마스킹 후 AI 요약 → 답장 후보 추천\"이며, 실기기(갤럭시 S24)에서 끝까지 동작하는 것을 목표로 하였다."));
add(table("MVP 처리 단계와 완료 기준",
  ["단계", "주요 기술", "완료 기준"],
  [
    ["① 알림 수신", "NotificationListenerService(Kotlin),\nRoom + SQLCipher", "연동 앱 알림이 중복 없이 암호화 DB에 저장되고 목록에 반영됨"],
    ["② 마스킹 후 AI 요약", "maskPii, NestJS 중계 API,\nOpenRouter ZDR 모델", "요약과 결정 필요 여부를 받아 원래 값으로 되돌려 저장"],
    ["③ 답장 후보 추천", "관계별 말투 규칙,\n서버 형식·말투 검사", "후보를 골라 고친 뒤 복사하거나 바로 보낼 수 있음"],
  ], [20, 36, 44]));

add(H2("1.3 유스케이스"));
add(image("2.2.1_유스케이스_다이어그램.png", "유스케이스 다이어그램"));
add(P("액터는 비회원, 청년 사용자, 외부 AI이며, 외부 AI 전송 동의는 회원가입 때 필수로 받는다. 녹색 영역이 MVP 핵심 흐름이다."));
add(B("'1:1 연락 상세 및 요약 조회'는 '알림 파싱 및 룰 필터링'을 포함한다."));
add(B("AI 요약은 항상 '기기 내 개인정보 마스킹'을 거치며, 같은 호출에서 답장 후보도 만든다."));

add(H2("1.4 중간보고서 대비 변경 사항"));
add(P("가장 큰 변화는 AI 처리 위치이다. 1B급 온디바이스 모델로는 한국어 말투·요약 품질을 확보하기 어렵고 기기 부담이 커서, **기기 마스킹 → 중계 서버 → ZDR 모델** 구조로 바꾸었다. 개인정보는 기기 마스킹, 서버의 누락 검사, ZDR 강제, 서버 무저장으로 보호한다."));
add(table("중간보고서 설계와 최종 구현 비교",
  ["항목", "중간보고서", "최종 구현", "바꾼 이유"],
  [
    ["AI 처리", "온디바이스 LLM\n(Kanana-2 1.3B)", "기기 마스킹 → 중계 서버 → OpenRouter ZDR 모델", "말투·요약 품질, 기기 부담"],
    ["답장 후보", "말투별 3개", "결정이 필요하면 입장 × 말투 9개, 아니면 말투 3개", "수락 여부부터 고르게 함"],
    ["분석 시점", "WorkManager 일괄 분석", "1시간 묶음 뒤 자동 요약 + 앱을 열 때 바로", "열기 전에 요약을 준비"],
    ["로컬 저장", "SQLCipher 12개 테이블", "알림 DB 1개 + Keystore 암호화 키-값 저장소", "구조 단순화"],
    ["서버 역할", "인증 + 모델 배포", "인증·약관 + AI 중계", "모델을 내려받지 않음"],
    ["연락 카드", "대화방 단위", "요약 묶음(세션) 단위", "여러 번 온 연락을 따로 처리"],
    ["긴 메시지", "붙여넣기 + 공유 인텐트", "잘림 감지 → 붙여넣기 요약", "실기기에서 잘림 기준 측정"],
    ["일정", "LLM 추출", "기기 안 규칙으로 찾기", "AI 응답 형식 단순화"],
  ], [13, 22, 40, 25]));
add(P("**구현하지 않은 항목:** 공유 인텐트, AI 재연결 첫마디(기본 문구로 대체), AI 메모리의 답장 반영, AI 일정 추출, 모델 원격 배포."));

// 2. 상세설계
add(H1("2. 상세설계"));
add(H2("2.1 시스템 아키텍처"));
add(image("2.2.5_시스템_아키텍처_블록.png", "시스템 아키텍처 (블록 다이어그램)", 520));
add(P("시스템은 Android 앱, AI 중계 서버, 외부 LLM으로 나뉜다. 앱은 알림을 수집·정리해 암호화 저장하고, AI가 필요한 대화만 개인정보를 [이름1]·[전화번호1] 같은 자리표시자로 바꿔 서버에 보낸다. 자리표시자와 원래 값의 대응표는 기기 메모리에만 둔다."));
add(image("별첨2_전체_시스템_구성도.png", "전체 시스템 구성도", 560));
add(P("서버는 Azure에 Docker Compose로 배포하고 Caddy로 HTTPS를 적용하였다. PostgreSQL에는 회원·약관 정보만 저장한다."));

add(H2("2.2 시퀀스 다이어그램"));
add(image("2.2.6_시퀀스_1_메시지수신_필터링.png", "시퀀스 ① 메시지 수신 및 필터링"));
add(P("알림을 받아 대화방·보낸 사람·내 메시지 여부를 정리하고 멘션·안내 문구를 표시한다."));
add(image("2.2.6_시퀀스_2_마스킹_서버AI_분석.png", "시퀀스 ② 마스킹 후 서버 AI 분석"));
add(P("1시간 묶음이 끝나거나 앱을 열면 보낼 대화를 골라 마스킹하고, 서버를 거쳐 받은 결과를 원래 값으로 되돌려 저장한다."));
add(image("2.2.6_시퀀스_3_UI조회_답장.png", "시퀀스 ③ 결과 조회 및 답장 선택"));
add(P("저장된 요약을 카드로 보여 주고, 사용자가 고른 답장을 복사하거나 바로 보낸다. 후보는 ②에서 한 번에 받아 두므로 입장·말투를 바꿔도 서버를 다시 부르지 않는다."));

add(H2("2.3 데이터 설계"));
add(image("3.3_MVP_데이터_모델.png", "MVP 핵심 데이터 모델"));
add(P("알림은 대화방으로 묶이고, 대화방마다 AI 결과가, 결과마다 답장 후보 3개 또는 9개가 쌓인다. 다음 요약에는 마지막으로 요약한 시각(lastMessageTime) 이후의 메시지만 보낸다."));
add(image("별첨3-1_기기_저장_구조.png", "기기 안 저장 구조"));
add(table("데이터별 저장 위치와 보관 기간",
  ["데이터", "저장 위치", "보관"],
  [
    ["메시지 원문", "알림 DB (Room + SQLCipher)", "가입일부터 30일마다 삭제"],
    ["AI 요약·답장 후보", "Keystore 암호화 키-값 저장소", "30일, 대화방당 5개·전체 100개"],
    ["친구·연락 상태·일정", "Keystore 암호화 키-값 저장소", "사용자가 지울 때까지"],
    ["마스킹 대응표", "기기 메모리", "요청이 끝나면 버림"],
    ["마스킹된 요청 본문", "서버 메모리를 지나감", "저장하지 않음 (ZDR)"],
    ["회원·약관 동의", "서버 PostgreSQL", "탈퇴 시 처리"],
  ], [28, 40, 32]));
add(image("별첨3-2_서버DB_ERD.png", "서버 DB ERD (PostgreSQL)"));
add(P("AI 요청을 저장하는 테이블은 없다. model_releases는 모델 배포용으로 만들었으나 구조 변경 후 쓰지 않는다."));

add(H2("2.4 전체 알고리즘 흐름"));
add(P("전체 흐름은 수신·전처리, 마스킹·서버 AI 분석, 답장·정리의 세 단계이다."));
add(image("3.4_플로우차트_1_수신_전처리.png", "알고리즘 흐름 ① 수신 및 전처리", 560));
add(image("3.4_플로우차트_2_마스킹_서버AI_분석.png", "알고리즘 흐름 ② 마스킹 및 서버 AI 분석", 540));
add(P("서버 검사나 AI 호출이 실패하면 AI 결과 없이 규칙 결과만으로 카드를 보여 준다."));
add(image("3.4_플로우차트_3_알림_답장_정리.png", "알고리즘 흐름 ③ 답장 및 정리", 560));

// 3. 구현 방법
add(H1("3. 구현 방법"));
add(H2("3.1 알림 수집 (Kotlin)"));
add(B("사용자가 고른 메신저(카카오톡, 인스타그램, 문자)의 알림만 NotificationListenerService로 받는다."));
add(B("(앱, message_id) 고유 인덱스로 같은 알림이 다시 와도 한 번만 저장한다."));
add(B("카카오톡 장문 잘림은 실기기에서 잰 기준(495자 이상, 1:1 채널은 약 200자)으로 판별해 붙여넣기 요약으로 안내한다."));
add(H2("3.2 기기 안 규칙 분석"));
add(B("질문·멘션·답장 필요 여부와 우선순위는 AI 없이 계산해 목록을 바로 보여 준다."));
add(B("기관 문자는 인증·결제·광고 낱말을 거르고, 개인 안내·마감 표현만 홈에 올린다."));
add(B("답장 말투(존댓말·반말)는 기관 여부 → 친구 관계 설정 → 내가 그 대화에서 쓴 말투 순으로 정한다."));
add(H2("3.3 개인정보 마스킹"));
add(B("오픈소스 maskingtape(Apache-2.0) 규칙을 TypeScript로 옮겨 기기에서 실행한다. 주민번호·전화번호·계좌 등 11종을 찾고, 체크섬과 문맥어로 오탐을 줄인다."));
add(B("이름은 추측하지 않고 앱이 아는 이름(사용자, 친구, 대화방·보낸 사람)으로 찾는다. 같은 값은 같은 자리표시자를 받는다."));
add(B("원본 구현과 테스트 2,230개, 벤치마크 문서 2,580개로 대조해 덜 가린 경우가 없음을 확인하였다."));
add(B("되돌릴 때는 조사를 받침에 맞게 고친다(예: [이름1]아 → 민수야)."));
add(H2("3.4 AI 중계 서버 (NestJS)"));
add(table("AI 답장 API 처리 단계 (POST /v1/ai/reply)",
  ["단계", "처리 내용"],
  [
    ["요청", "마스킹된 본문(최대 2,000자)·참고 메시지(최대 500자)·관계·대화 종류만 받음"],
    ["검사", "호출 한도(분당 10회·하루 300회), 마스킹 누락이 있으면 외부로 보내지 않고 400"],
    ["호출", "고정 프롬프트와 JSON 스키마로 OpenRouter 호출, ZDR 강제, 30초 제한"],
    ["응답 검사", "형식이 틀리면 502, 말투가 관계와 다르면 한 번 다시 요청"],
    ["저장", "본문·요약·답장을 DB·파일·로그에 남기지 않음"],
  ], [16, 84]));
add(H2("3.5 자동 요약과 세션"));
add(B("새 메시지가 오고 1시간 뒤 Headless JS로 화면 없이 요약하고, 앱을 열면 바로 요청한다. 한 번에 최대 8개 대화방까지만 보낸다."));
add(B("처음에는 최근 20개, 이후에는 지난 요약 뒤의 메시지만 보내고, 앞 메시지 3개를 참고로 붙인다."));
add(B("연락 상세는 요약 묶음(세션)마다 카드를 두어, 세션별로 답하거나 넘길 수 있다."));
add(H2("3.6 답장 보내기"));
add(B("복사 후 메신저 열기, 또는 알림의 답장 동작(RemoteInput)이 살아 있을 때 확인 팝업을 거쳐 바로 보낸다."));
add(B("보낸 뒤 '답장을 보내셨나요?'로 실제 전송 여부를 확인한다."));
add(H2("3.7 그 밖의 기능"));
add(B("**나중에 답하기:** AlarmManager로 다시 볼 알림을 예약한다. 잠금 화면에는 이름을 보이지 않는다."));
add(B("**일정:** 결혼식·부고·생일·마감 같은 표현을 찾아 '새 일정'으로 제안한다."));
add(B("**친구 관리:** 연락처와 대화 상대로 친구 목록을 만들고, 앱별 계정을 한 친구로 합친다."));
add(H2("3.8 개발·배포 환경"));
add(B("**앱:** React Native 0.88 + TypeScript, Kotlin 네이티브 모듈, Jest 테스트, 실기기(갤럭시 S24) 확인"));
add(B("**서버:** NestJS + TypeORM + PostgreSQL, Docker Compose로 Azure 배포, Caddy HTTPS, OpenRouter API(ZDR)"));

const doc = new Document({
  styles: {
    default: { document: { run: { font: FONT, size: 20 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 320, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 22, bold: true }, paragraph: { spacing: { before: 220, after: 100 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 20, bold: true }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "-", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 400, hanging: 240 } } } }] },
    { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1)", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 440, hanging: 340 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    children: C,
  }],
});
Packer.toBuffer(doc).then(b => { fs.writeFileSync(OUT, b); console.log("written", OUT, fig, "figures", tbl, "tables"); });
