from common import *


# ───────────────────────── 1. 유스케이스 ─────────────────────────
def actor(s, cx, top, label_lines, color=INK):
    s.circle(cx, top + 13, 12, "#fff", color, 1.6)
    s.line(cx, top + 25, cx, top + 62, color=color, sw=1.6, arrow=False)
    s.line(cx - 20, top + 38, cx + 20, top + 38, color=color, sw=1.6, arrow=False)
    s.line(cx, top + 62, cx - 16, top + 88, color=color, sw=1.6, arrow=False)
    s.line(cx, top + 62, cx + 16, top + 88, color=color, sw=1.6, arrow=False)
    s.lines(cx, top + 106, label_lines, size=13, weight="bold", lh=17, color=color)


def usecase():
    s = Svg(1120, 860)
    GREEN, GREEN_L = "#2E7D4F", "#E3F1E5"
    # system boundary
    s.rect(270, 20, 640, 720, fill="#fff", stroke=INK, sw=1.4, rx=2)
    s.text(288, 46, "System (말씨앗 · 은둔 청년 소통 지원 앱)", 15, "bold", anchor="start")
    # MVP region
    s.rect(292, 168, 600, 420, fill="#F7FBF7", stroke=GREEN, sw=1.4, rx=14, dash="7 5")
    s.rect(746, 156, 132, 24, fill=GREEN, stroke=GREEN, rx=12)
    s.text(812, 173, "MVP 핵심 흐름", 12.5, "bold", "#fff")

    uc = {}

    def U(key, cx, cy, label, mvp=False, rx=118, num=None, bold=False, fill=None, stroke=None):
        f = fill or (GREEN_L if mvp else "#fff")
        st = stroke or (GREEN if mvp else INK)
        s.ellipse(cx, cy, rx, 25, f, st, 1.5 if mvp else 1.2)
        s.text(cx, cy + 5, label, 14, "bold" if (mvp or bold) else "normal")
        if num:
            s.circle(cx - rx + 18, cy - 21, 11, GREEN)
            s.text(cx - rx + 18, cy - 16.5, num, 12, "bold", "#fff")
        uc[key] = (cx, cy, rx)

    U("login", 440, 82, "회원가입 및 로그인")
    U("home", 440, 136, "홈 화면 (우선순위 카드 조회)", rx=136)
    U("consent", 760, 96, "AI 전송 동의 (필수)", rx=104, bold=True)
    U("detail", 440, 320, "1:1 연락 상세 및 요약 조회", mvp=True, rx=132, num="2")
    U("ai", 745, 320, "서버 AI 요약 및 분석", mvp=True, rx=118, num="2")
    U("mask", 745, 220, "기기 내 개인정보 마스킹", mvp=True, rx=118, num="2",
      fill=AMBER_L, stroke=AMBER)
    U("parse", 440, 440, "알림 파싱 및 룰 필터링", mvp=True, rx=118, num="1")
    U("pick", 440, 548, "답장 후보 선택 및 전송", mvp=True, rx=118, num="3")
    U("gen", 745, 440, "답장 후보 자동 생성", mvp=True, rx=118, num="3")
    U("reconnect", 440, 628, "재연결 도우미 (첫마디 제안)", rx=132)
    U("dormant", 440, 690, "장기간 잠수 모드 관리", rx=118)

    def edge_pt(key, tx, ty):
        cx, cy, rx = uc[key]
        import math
        dx, dy = tx - cx, ty - cy
        t = 1 / math.sqrt((dx / rx) ** 2 + (dy / 25) ** 2)
        return cx + dx * t, cy + dy * t

    def include(a, b, lx, ly):
        bx, by, _ = uc[b]
        ax, ay, _ = uc[a]
        p1 = edge_pt(a, bx, by)
        p2 = edge_pt(b, ax, ay)
        s.path([p1, p2], color=GREEN, sw=1.3, dash="6 4", kind="open")
        s.text(lx, ly, "«include»", 11.5, color=GREEN, halo="#F7FBF7")

    include("login", "consent", 604, 78)
    include("detail", "ai", 592, 311)
    include("ai", "mask", 790, 274)
    include("detail", "parse", 482, 384)
    include("pick", "gen", 610, 508)
    include("ai", "gen", 790, 384)

    # actors
    actor(s, 120, 70, ["Guest", "(비회원)"])
    actor(s, 120, 380, ["User", "(청년 사용자)"])
    actor(s, 1030, 330, ["외부 AI", "(OpenRouter", "ZDR 모델)"], color=PURP)

    def assoc(ax, ay, key, color=INK, sw=1.1):
        cx, cy, _ = uc[key]
        p = edge_pt(key, ax, ay)
        s.line(ax, ay, p[0], p[1], color=color, sw=sw, arrow=False)

    assoc(140, 110, "login")
    for k in ["home", "reconnect", "dormant"]:
        assoc(142, 430, k)
    for k in ["detail", "pick"]:
        assoc(142, 430, k, color=GREEN, sw=1.6)
    for k in ["ai", "gen"]:
        assoc(1008, 380, k, color=PURP, sw=1.5)
    # generalization User -> Guest
    s.path([(98, 430), (70, 430), (70, 140), (104, 140)], color=INK, sw=1.2, kind="open")

    # legend
    s.rect(270, 760, 640, 80, fill="#FAFAFA", stroke="#D0D4DA", rx=8)
    s.text(288, 790, "범례", 13, "bold", anchor="start")
    s.ellipse(350, 785, 26, 11, GREEN_L, GREEN, 1.4)
    s.text(384, 790, "MVP 기능", 12.5, "bold", GREEN, anchor="start")
    s.ellipse(478, 785, 26, 11, "#fff", INK, 1.2)
    s.text(512, 790, "확장 기능", 12.5, anchor="start")
    s.ellipse(598, 785, 26, 11, AMBER_L, AMBER, 1.4)
    s.text(632, 790, "기기 안 개인정보 보호", 12.5, anchor="start")
    s.path([(768, 785), (808, 785)], color=GREEN, sw=1.3, dash="6 4", kind="open")
    s.text(814, 790, "«include»", 12, color=GREEN, anchor="start")
    s.text(288, 822, "MVP 흐름", 12.5, "bold", GREEN, anchor="start")
    x = 360
    for n, t in [("1", "연락 수신"), ("2", "마스킹 → 서버 AI 요약"), ("3", "답장 제안")]:
        s.circle(x, 818, 9, GREEN)
        s.text(x, 822, n, 11, "bold", "#fff")
        s.text(x + 14, 822, t, 12.5, "bold", anchor="start")
        x += 14 + len(t) * 12.5 + 40
    return s


# ───────────────────────── 2. 블록 다이어그램 (dark) ─────────────────────────
def block():
    BG, CON, BOX, BS, TX, SUB = "#0F1420", "#161D2B", "#1B2232", "#E6E8EC", "#FFFFFF", "#AEB6C4"
    s = Svg(900, 1010, bg=BG)

    def container(y, h, icon, title, sub, stroke="#2D3648"):
        s.rect(50, y, 800, h, fill=CON, stroke=stroke, sw=1.2, rx=12)
        s.rect(68, y + 20, 20, 20, fill="none", stroke=BS, sw=1.3, rx=4)
        s.text(78, y + 35, icon, 11, "bold", BS)
        s.text(100, y + 36, title, 19, "bold", TX, anchor="start")
        s.text(100, y + 58, sub, 13, color=SUB, anchor="start")

    def box(x, y, w, h, title, sub_lines, stroke=BS, tcolor=TX):
        s.rect(x, y, w, h, fill=BOX, stroke=stroke, sw=1.5, rx=8)
        s.text(x + w / 2, y + 32, title, 17, "bold", tcolor)
        s.lines(x + w / 2, y + 58, sub_lines, size=13, color=SUB, lh=19)

    container(30, 400, "▯", "Android 앱", "Client-side / 기기 안에서 수집 · 가리기 · 저장")
    box(80, 110, 300, 120, "입력 / 수집", ["NotificationListener", "공유 · 붙여넣기"])
    box(520, 110, 300, 120, "파서 & 룰 필터", ["노이즈 차단 · 표준화", "암호화 로컬 DB 저장 (SQLCipher)"])
    box(520, 280, 300, 125, "개인정보 마스킹", ["보낼 대화 고르기", "이름·전화번호 → [이름1]…", "mapping은 기기에만"], stroke="#F2B544", tcolor="#FFD27A")
    box(80, 280, 300, 125, "추천 답변 제공", ["unmaskPii로 원래 값 복원", "기기에 암호화 저장", "→ 화면에 요약 · 답장 후보"])
    s.path([(392, 170), (508, 170)], color=BS, sw=1.8)
    s.text(450, 196, "앱 내부 처리", 12, color=SUB)
    s.path([(670, 230), (670, 270)], color=BS, sw=1.8)
    s.text(682, 255, "원문", 12, color=SUB, anchor="start")

    container(500, 230, "⇄", "AI 중계 서버 (NestJS)", "메모리에서만 처리 · 본문을 DB · 파일 · 로그에 남기지 않음", stroke="#6B57A8")
    box(520, 580, 300, 125, "요청 검사", ["로그인 · 호출 한도 확인", "마스킹 누락 검사", "고정 프롬프트로 감싸기"], stroke="#B9A6EC")
    box(80, 580, 300, 125, "응답 검사", ["JSON 형식 확인", "관계별 말투 검사", "(틀리면 1회 다시 요청)"], stroke="#B9A6EC")

    container(790, 190, "AI", "외부 LLM (OpenRouter)", "데이터 미보관(ZDR) 엔드포인트만 사용", stroke="#6B57A8")
    box(300, 860, 300, 120, "LLM 요약 · 답장 생성", ["요약 1줄 · 결정 필요 여부", "입장 × 말투 답장 후보 (JSON)"], stroke="#B9A6EC")

    # flows
    s.path([(780, 405), (780, 568)], color="#F2B544", sw=2)
    s.text(768, 458, "마스킹된 글만", 12.5, "bold", "#FFD27A", anchor="end")
    s.text(768, 476, "HTTPS POST /v1/ai/reply", 12, color=SUB, anchor="end")
    s.path([(670, 705), (670, 760), (560, 760), (560, 848)], color=BS, sw=1.8)
    s.text(682, 750, "ZDR 강제 요청", 12, color=SUB, anchor="start")
    s.path([(340, 848), (340, 760), (230, 760), (230, 717)], color=BS, sw=1.8)
    s.text(218, 750, "JSON 결과", 12, color=SUB, anchor="end")
    s.path([(120, 568), (120, 417)], color=BS, sw=1.8)
    s.text(134, 466, "응답 (자리표시자 포함)", 12, color=SUB, anchor="start")
    return s


# ───────────────────────── 3. 시퀀스 다이어그램 ─────────────────────────
LIFELINES = [
    ("외부 메신저", "External Messenger"),
    ("안드로이드 네이티브", "NotificationListener"),
    ("룰 필터 & 파서", "Rule Filter & Parser"),
    ("기기 저장소", "SQLCipher · Keystore"),
    ("마스킹 모듈", "기기 · maskPii"),
    ("AI 중계 서버", "NestJS · 저장 없음"),
    ("외부 LLM", "OpenRouter · ZDR"),
    ("앱 화면", "Client UI"),
]
SEQ_COLOR = {4: (AMBER_L, AMBER), 5: (PURP_L, PURP), 6: (PURP_L, PURP)}


def seq(active, msgs, bars, height, notes=()):
    W = 1210
    s = Svg(W, height)
    xs = [80 + i * 150 for i in range(8)]
    for i, (t, sub) in enumerate(LIFELINES):
        on = i in active
        x = xs[i]
        fill, st = SEQ_COLOR.get(i, ("#F4F5F7", "#4B5563"))
        if not on:
            fill, st = "#FAFAFB", "#D9DCE1"
        s.rect(x - 64, 16, 128, 62, fill=fill, stroke=st, sw=1.5 if on else 1.1, rx=5)
        s.text(x, 42, t, 13.5, "bold", INK if on else "#B5BAC2")
        s.text(x, 62, sub, 10.5, color=MUTED if on else "#C9CDD3")
        s.line(x, 78, x, height - 12, color="#8A8F98" if on else "#D5D8DD", sw=1.3, dash="6 5", arrow=False)
    for c, y1, y2 in bars:
        s.rect(xs[c] - 6, y1, 12, y2 - y1, fill="#E5E7EB", stroke="#4B5563", sw=1.1, rx=1)
    for m in msgs:
        kind, a, b, y, label = m[:5]
        if kind == "self":
            x = xs[a] + 6
            s.path([(x, y), (x + 34, y), (x + 34, y + 26), (x + 12, y + 26)], color=INK, sw=1.5)
            lab = label if isinstance(label, list) else [label]
            if a == 7:
                s.lines(xs[a] - 14, y - 2, lab, size=12.5, anchor="end", lh=17, halo="#fff")
            else:
                s.lines(x + 44, y - 2, lab, size=12.5, anchor="start", lh=17, halo="#fff")
        else:
            x1 = xs[a] + (6 if b > a else -6)
            x2 = xs[b] + (-6 if b > a else 6)
            dash = "6 4" if kind == "ret" else None
            s.path([(x1, y), (x2, y)], color=INK, sw=1.5, dash=dash, kind="open" if kind == "ret" else "solid")
            lab = label if isinstance(label, list) else [label]
            mx = (x1 + x2) / 2
            s.lines(mx, y - 8 - (len(lab) - 1) * 16, lab, size=12.5, lh=16, halo="#fff")
    for x, y, lines_, color in notes:
        s.lines(x, y, lines_, size=11.5, color=color, anchor="start", lh=15)
    return s


def seq1():
    return seq(
        {0, 1, 2},
        [
            ("sync", 0, 1, 130, ["(1-1) 알림 발생"]),
            ("sync", 1, 2, 190, ["(1-2) 원문 전달"]),
            ("self", 2, 2, 232, ["(1-3) 노이즈 제거 · 정형화", "경조사 · 언급 · 날짜 · 질문 태그"]),
        ],
        [(0, 112, 146), (1, 122, 206), (2, 182, 290)],
        310,
    )


def seq2():
    return seq(
        {2, 3, 4, 5, 6},
        [
            ("sync", 2, 3, 120, "(2-1) 메시지 저장"),
            ("sync", 3, 4, 178, ["(2-2) 분석 시작", "(1시간 묶음 / 상세 열기)"]),
            ("self", 4, 4, 204, ["(2-3) 보낼 대화 고르기 →", "개인정보 마스킹 ([이름1]…)"]),
            ("sync", 4, 5, 290, ["(2-4) POST /v1/ai/reply", "마스킹된 text · relation"]),
            ("self", 5, 5, 312, ["(2-5) 인증 · 한도 확인", "마스킹 누락 검사 · 프롬프트"]),
            ("sync", 5, 6, 392, ["(2-6) ZDR 강제 요청"]),
            ("self", 6, 6, 420, ["(2-7) 요약 · 결정 필요 여부", "답장 후보 생성"]),
            ("ret", 6, 5, 490, "(2-8) JSON 결과"),
            ("self", 5, 5, 512, ["(2-9) 형식 · 말투 검사", "(틀리면 1회 다시 요청)"]),
            ("ret", 5, 4, 590, ["(2-10) 응답", "서버는 저장 안 함"]),
            ("self", 4, 4, 612, ["(2-11) unmaskPii로", "원래 값 복원"]),
            ("sync", 4, 3, 686, ["(2-12) 결과 저장", "(요약 · 답장 후보)"]),
        ],
        [(2, 104, 136), (3, 112, 700), (4, 170, 700), (5, 282, 598), (6, 384, 498)],
        730,
    )


def seq3():
    return seq(
        {0, 1, 3, 7},
        [
            ("sync", 7, 3, 130, "(3-1) 우선순위 · 요약 조회"),
            ("ret", 3, 7, 180, "(3-2) 정리된 카드 반환"),
            ("self", 7, 7, 222, ["(3-3) 입장 · 말투 고르기", "선택 · 수정"]),
            ("sync", 7, 1, 290, "(3-4) 선택한 답장 전달"),
            ("sync", 1, 0, 352, ["(3-5) 복사 후 메신저 열기", "/ 확인 후 바로 보내기"]),
        ],
        [(7, 112, 306), (3, 122, 190), (1, 282, 366), (0, 344, 378)],
        420,
        notes=[(530, 395, ["답장 후보는 (2-8)에서 이미 받아 둔 것이라, 입장·말투를 바꿔도 서버를 다시 부르지 않음"], MUTED)],
    )
