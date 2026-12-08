from common import *

FL = "#4B5563"


def proc(s, cx, cy, num, title, sub, w=380, h=58, hl=None):
    x, y = cx - w / 2, cy - h / 2
    fill, st, tab = {"teal": (TEAL_L, TEAL, "#D3E8E3"), "amber": (AMBER_L, AMBER, "#FBE6BC"),
                     "purp": (PURP_L, PURP, "#E3DAF3")}.get(hl, (GREY_F, GREY_S, "#E9EBEF"))
    s.rect(x, y, w, h, fill=fill, stroke=st, sw=1.4 if hl else 1.1, rx=3)
    if num:
        s.add(f'<rect x="{x}" y="{y}" width="50" height="{h}" fill="{tab}" stroke="{st}" stroke-width="{1.4 if hl else 1.1}"/>')
        s.text(x + 25, cy + 5, num, 14, "bold", TEAL if hl in (None, "teal") else st)
        tx = x + 50 + (w - 50) / 2
    else:
        tx = cx
    s.text(tx, cy - 3 if sub else cy + 5, title, 15, "bold" if hl else "normal")
    if sub:
        s.text(tx, cy + 17, sub, 11.5, color=MUTED)


def side(s, cx, cy, title, sub=None, w=230, h=54, fill=GREY_F, stroke=GREY_S):
    s.rect(cx - w / 2, cy - h / 2, w, h, fill=fill, stroke=stroke, sw=1.1, rx=3)
    s.text(cx, cy - 3 if sub else cy + 5, title, 14)
    if sub:
        s.text(cx, cy + 16, sub, 11.5, color=MUTED)


def dec(s, cx, cy, lines, w=200, h=86, stroke=TEAL):
    s.diamond(cx, cy, w, h, "#fff", stroke)
    s.block(cx, cy, lines, size=13, weight="bold", lh=17)


def term(s, cx, cy, label="끝", w=80):
    s.rect(cx - w / 2, cy - 17, w, 34, fill="#fff", stroke=FL, sw=1.2, rx=17)
    s.text(cx, cy + 5, label, 14)


def conn(s, cx, cy, label, note=None):
    s.circle(cx, cy, 15, TEAL)
    s.text(cx, cy + 5, label, 14, "bold", "#fff")
    if note:
        s.text(cx + 26, cy + 5, note, 12, color=MUTED, anchor="start")


def yes(s, x, y, t="예", anchor="start"):
    s.text(x, y, t, 12.5, "bold", TEAL, anchor=anchor)


def A(s, pts, **kw):
    kw.setdefault("color", FL)
    kw.setdefault("sw", 1.4)
    s.path(pts, **kw)


# ───────────── 3.4 알고리즘 플로우차트 ─────────────
def flow1():
    s = Svg(960, 700)
    C, D, E = 420, 740, 895
    proc(s, C, 50, "01", "알림 수신", "NotificationListenerService", w=340)
    dec(s, D, 50, ["수집하기로 한", "앱인가?"], w=180, h=80)
    term(s, E, 50)
    A(s, [(590, 50), (650, 50)]); A(s, [(830, 50), (855, 50)]); yes(s, 834, 40, "아니요")
    A(s, [(D, 90), (D, 108), (C, 108), (C, 131)]); yes(s, D + 8, 104)
    proc(s, C, 160, "02", "메시지 추출 · 중복 확인", "MessagingStyle · 보낸 사람 · 내 메시지", w=340)
    dec(s, D, 160, ["이미 저장한", "메시지?"], w=180, h=74)
    term(s, E, 160)
    A(s, [(590, 160), (650, 160)]); A(s, [(830, 160), (855, 160)]); yes(s, 834, 150)
    A(s, [(D, 197), (D, 214), (C, 214), (C, 237)]); yes(s, D + 8, 210, "아니요")
    proc(s, C, 266, "03", "대화방 매칭", "1:1 / 단톡 구분 · 메신저 대화방별 묶기", w=340)
    A(s, [(C, 295), (C, 313)])
    dec(s, C, 356, ["일치하는", "대화방 있음?"], w=200, h=84)
    side(s, 140, 356, "새 대화 · 친구 NEW", "연락 목록에 추가")
    A(s, [(320, 356), (257, 356)]); yes(s, 290, 346, "아니요", "middle")
    A(s, [(140, 383), (140, 412), (C, 412)], arrow=False)
    A(s, [(C, 398), (C, 425)]); yes(s, C + 8, 414)
    dec(s, C, 466, ["04 메시지가", "잘렸나?"], w=200, h=82)
    side(s, 140, 466, "장문 표시", "붙여넣기 요약 안내 (D04)")
    A(s, [(320, 466), (257, 466)]); yes(s, 290, 456, "예", "middle")
    A(s, [(140, 493), (140, 522), (C, 522)], arrow=False)
    A(s, [(C, 507), (C, 547)]); yes(s, C + 8, 524, "아니요")
    proc(s, C, 576, "05", "보관 기간 확인", "원문은 30일까지만 보관", w=340)
    dec(s, D, 576, ["30일 지난", "알림?"], w=170, h=70)
    term(s, E, 576)
    A(s, [(590, 576), (655, 576)]); A(s, [(825, 576), (855, 576)]); yes(s, 830, 566)
    A(s, [(D, 611), (D, 626), (C, 626)], arrow=False); yes(s, D + 8, 624, "아니요")
    A(s, [(C, 605), (C, 638)])
    proc(s, C, 666, "06", "암호화 로컬 DB 저장", "멘션 · 안내 문구 · 내 메시지 표시 → 화면 갱신", w=340, hl="teal")
    conn(s, 640, 666, "A", "다음 그림에서 계속")
    A(s, [(590, 666), (623, 666)])
    return s


def flow2():
    s = Svg(980, 1150)
    C, R, L = 470, 815, 135
    conn(s, C, 32, "A")
    A(s, [(C, 47), (C, 77)])
    dec(s, C, 120, ["07 앱을", "열었나?"], w=190, h=84)
    side(s, L, 120, "바로 요약", "최근 연락부터 최대 8개")
    side(s, R, 120, "1시간 묶음 뒤 자동 요약", "백그라운드 (Headless JS)", w=250)
    A(s, [(375, 120), (252, 120)]); yes(s, 300, 110, "예", "middle")
    A(s, [(565, 120), (688, 120)]); yes(s, 640, 110, "아니요", "middle")
    A(s, [(L, 147), (L, 180), (R, 180), (R, 147)], arrow=False)
    A(s, [(C, 162), (C, 216)])
    dec(s, C, 258, ["AI로 보낼 대화", "& 온라인?"], w=200, h=84)
    side(s, R, 258, "보내지 않음", "기관·안내 문구·분석 끔·오프라인", w=250)
    A(s, [(570, 258), (688, 258)]); yes(s, 640, 248, "아니요", "middle")
    A(s, [(C, 300), (C, 330)]); yes(s, C + 8, 320)
    proc(s, C, 360, "08", "기기에서 개인정보 가리기", "이름 사전 + 정규식 → maskPii · mapping은 기기에만", w=420, hl="amber")
    A(s, [(C, 389), (C, 418)])
    proc(s, C, 447, None, "서버 AI 요청", "POST /v1/ai/reply · 마스킹된 text · context · relation", w=420)
    # server region
    s.rect(40, 492, 900, 400, fill="#FBF9FE", stroke=PURP, sw=1.2, rx=10, dash="6 4")
    s.text(58, 516, "AI 중계 서버 (NestJS) · 메모리에서만 처리, 저장 없음", 13, "bold", PURP, anchor="start")
    A(s, [(C, 476), (C, 526)])
    dec(s, C, 566, ["마스킹 누락?"], w=190, h=78, stroke=PURP)
    side(s, R, 566, "400 거부", "외부로 보내지 않음", w=250)
    A(s, [(565, 566), (688, 566)]); yes(s, 640, 556, "예", "middle")
    A(s, [(C, 605), (C, 636)]); yes(s, C + 8, 625, "아니요")
    proc(s, C, 665, None, "OpenRouter ZDR 모델 호출", "요약 · 결정 필요 여부 · 답장 후보 (JSON)", w=420, hl="purp")
    A(s, [(C, 694), (C, 720)])
    dec(s, C, 760, ["JSON 형식", "올바름?"], w=190, h=80, stroke=PURP)
    side(s, R, 760, "502 · 504 실패", "'다시 시도' 버튼", w=250)
    A(s, [(565, 760), (688, 760)]); yes(s, 640, 750, "아니요", "middle")
    A(s, [(C, 800), (C, 816)]); yes(s, C + 8, 812)
    dec(s, C, 850, ["말투가", "관계에 맞음?"], w=190, h=68, stroke=PURP)
    side(s, L, 850, "한 번만 다시 요청", "다시 받은 답을 씀", w=200)
    A(s, [(375, 850), (237, 850)]); yes(s, 300, 840, "아니요", "middle")
    A(s, [(L, 877), (L, 912), (C, 912)], arrow=False)
    A(s, [(C, 884), (C, 932)]); yes(s, C + 8, 902)
    proc(s, C, 961, None, "언마스킹 → 기기에 암호화 저장", "unmaskPii로 원래 값 복원 · Keystore 암호화 저장소", w=420, hl="amber")
    # fallback lane
    side(s, R, 961, "규칙 결과만으로 카드 표시", "AI 결과 없이 계속", w=250, fill="#fff", stroke=FL)
    lane = 958
    for y in (258, 566, 760):
        A(s, [(R + 125, y), (lane, y)], arrow=False)
    A(s, [(lane, 258), (lane, 961), (R + 127, 961)])
    A(s, [(C, 990), (C, 1052)])
    A(s, [(R, 988), (R, 1020), (C, 1020)], arrow=False)
    proc(s, C, 1082, "09", "우선순위 → 홈 카드 갱신", "분석 결과 + 친구 중요도", w=420, hl="teal")
    conn(s, 750, 1082, "B", "다음 그림에서 계속")
    A(s, [(680, 1082), (733, 1082)])
    return s


def flow3():
    s = Svg(960, 640)
    C = 470
    conn(s, C, 32, "B")
    A(s, [(C, 47), (C, 78)])
    dec(s, C, 120, ["10 일정 말이", "있나?"], w=200, h=84)
    side(s, 790, 120, "'새 일정' 제안", "사용자가 앱 캘린더에 추가", w=270)
    A(s, [(570, 120), (653, 120)]); yes(s, 612, 110, "예", "middle")
    A(s, [(790, 147), (790, 180), (C, 180)], arrow=False)
    A(s, [(C, 162), (C, 200)]); yes(s, C + 8, 176, "아니요")
    proc(s, C, 229, "11", "카드 선택 → 답장 후보 보기", "받아 둔 입장 × 말투 후보 · 바꿔도 서버 다시 안 부름", w=440, hl="teal")
    A(s, [(C, 258), (C, 286)])
    proc(s, C, 315, "12", "동작 고르기", "후보를 고르고 고친 뒤 동작 선택", w=440)
    A(s, [(C, 344), (C, 362), (170, 362), (170, 382)])
    A(s, [(C, 362), (C, 382)])
    A(s, [(C, 362), (770, 362), (770, 382)])
    side(s, 170, 410, "복사 후 메신저 열기", "사용자가 직접 보냄", w=250)
    side(s, C, 410, "바로 보내기", "알림이 남아 있을 때 · 확인 팝업", w=250)
    side(s, 770, 410, "나중에 답하기 · 넘기기", "다시 볼 알림 예약", w=250)
    A(s, [(170, 437), (170, 458), (770, 458), (770, 437)], arrow=False)
    A(s, [(C, 437), (C, 486)])
    proc(s, C, 515, "13", "정리", "세션 끝 표시 · 원문은 30일마다 삭제 · mapping은 요청 뒤 버림", w=520)
    A(s, [(C, 544), (C, 580)])
    term(s, C, 597)
    return s


# ───────────── 별첨 2 전체 시스템 구성도 ─────────────
def system():
    s = Svg(920, 1030)
    # regions
    s.rect(30, 20, 860, 450, fill=BLUE_L, stroke="#9DBBE0", sw=1.3, rx=10)
    s.text(52, 52, "Client-side (Android 앱 · 기기 안)", 18, "bold", BLUE, anchor="start")
    s.rect(30, 520, 860, 320, fill=PURP_L, stroke="#B7A6DD", sw=1.3, rx=10)
    s.text(868, 552, "Server-side (Cloud · Azure)", 18, "bold", PURP, anchor="end")
    s.rect(30, 890, 860, 120, fill="#F6F6F8", stroke="#C9CCD3", sw=1.3, rx=10, dash="6 4")
    s.text(868, 922, "외부 AI (OpenRouter)", 18, "bold", "#4B5563", anchor="end")

    def box(x, y, w, h, title, subs, fill="#fff", stroke="#3B4E6B", tcolor=INK):
        s.rect(x, y, w, h, fill=fill, stroke=stroke, sw=1.4, rx=4)
        n = len(subs)
        s.text(x + w / 2, y + h / 2 - n * 9 + 2, title, 15, "bold", tcolor)
        s.lines(x + w / 2, y + h / 2 - n * 9 + 24, subs, size=12, color=MUTED, lh=17)

    box(70, 80, 240, 70, "입력/수집 레이어", ["NotificationListener / 공유"])
    box(70, 200, 240, 70, "파서 & 룰 필터", ["노이즈 차단 · 표준화"])
    box(610, 80, 240, 86, "UI 레이어", ["홈 · 연락 상세 · 설정", "답장 후보 선택"])
    s.cylinder(70, 318, 240, 112, fill="#fff", stroke="#3B4E6B", sw=1.4)
    s.text(190, 368, "기기 암호화 저장소", 15, "bold")
    s.lines(190, 390, ["알림 DB (SQLCipher)", "+ Keystore 키-값 저장소"], size=12, color=MUTED, lh=17)
    box(370, 320, 260, 110, "마스킹 모듈", ["maskPii: 이름·번호 → [이름1]…", "unmaskPii: 원래 값 복원", "mapping은 기기에만"],
        fill=AMBER_L, stroke=AMBER)

    A(s, [(190, 150), (190, 198)])
    A(s, [(190, 270), (190, 316)])
    A(s, [(730, 166), (730, 292), (260, 292), (260, 322)], color="#3B4E6B")
    s.text(500, 284, "조회 · 저장", 12, color=MUTED)
    A(s, [(312, 362), (368, 362)])
    A(s, [(368, 398), (312, 398)])
    s.text(340, 354, "원문", 11, color=MUTED)
    s.text(340, 416, "결과", 11, color=MUTED)

    # server boxes
    box(330, 600, 300, 120, "AI 중계 API", ["POST /v1/ai/reply", "인증 · 한도 · 마스킹 누락 검사", "형식 · 말투 검사"], stroke=PURP)
    box(660, 600, 200, 100, "NestJS REST API", ["회원 · 인증 · 약관", "앱 버전"], stroke=PURP)
    s.cylinder(660, 730, 200, 92, fill="#fff", stroke=PURP, sw=1.4)
    s.text(760, 778, "PostgreSQL", 15, "bold")
    s.text(760, 798, "회원 · 약관만", 12, color=MUTED)
    A(s, [(760, 700), (760, 728)], color=PURP)
    s.rect(60, 600, 240, 120, fill="#fff", stroke="#B7A6DD", sw=1, rx=6, dash="4 3")
    s.lines(76, 626, [("저장하지 않는 것", {"weight": "bold", "color": PURP}),
                      "· 메시지 본문 · 요약 · 답장",
                      "· AI 요청 기록 (DB · 파일 · 로그)",
                      "· 호출 횟수는 메모리에서만"], size=12.5, anchor="start", lh=21)

    # external
    box(330, 930, 300, 64, "LLM (ZDR 엔드포인트)", ["데이터 미보관 모델만 사용"], stroke="#4B5563")

    # cross-region arrows
    A(s, [(470, 432), (470, 598)], color=AMBER, sw=2)
    A(s, [(530, 598), (530, 432)], color=PURP, sw=1.6, dash="6 4")
    s.text(462, 478, "HTTPS · 마스킹된 글만", 12.5, "bold", AMBER, anchor="end", halo="#fff")
    s.text(538, 478, "응답 (자리표시자 포함)", 12.5, color=PURP, anchor="start", halo="#fff")
    A(s, [(450, 722), (450, 928)], color="#4B5563", sw=1.6)
    A(s, [(510, 928), (510, 722)], color="#4B5563", sw=1.6, dash="6 4")
    s.text(442, 868, "ZDR 강제 요청", 12.5, color="#4B5563", anchor="end", halo="#fff")
    s.text(518, 868, "JSON 결과", 12.5, color="#4B5563", anchor="start", halo="#fff")
    A(s, [(852, 123), (872, 123), (872, 500), (760, 500), (760, 598)], color=PURP, sw=1.3, dash="2 3")
    s.text(864, 474, "HTTPS / JSON", 12, color=PURP, anchor="end", halo="#fff")
    s.text(864, 491, "회원가입 · 로그인 · 약관", 12, color=PURP, anchor="end", halo="#fff")
    return s
