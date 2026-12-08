from common import *
from datetime import date

HEAD = "#0E5A56"
PKF, PKS = "#FFF2C2", "#C9A227"
FKF = "#E2F2F1"
RH = 24
TW = 220


class Tbl:
    def __init__(self, name, cols, x, y, note=None, w=TW, muted=False):
        cols = [(c,) if isinstance(c, str) else c for c in cols]
        self.name, self.cols, self.x, self.y, self.note, self.w, self.muted = name, cols, x, y, note, w, muted
        self.h = 32 + RH * len(cols)

    def row_y(self, field):
        for i, c in enumerate(self.cols):
            if c[0] == field:
                return self.y + 32 + RH * i + RH / 2
        raise KeyError(field)


def draw_tbl(s, t):
    head = "#9AA3AD" if t.muted else HEAD
    s.add(f'<rect x="{t.x + 2}" y="{t.y + 3}" width="{t.w}" height="{t.h}" rx="6" fill="#00000010"/>')
    s.rect(t.x, t.y, t.w, t.h, fill="#fff", stroke="#C7CED6", sw=1, rx=6)
    s.add(f'<path d="M{t.x},{t.y + 32} L{t.x},{t.y + 6} Q{t.x},{t.y} {t.x + 6},{t.y} L{t.x + t.w - 6},{t.y} Q{t.x + t.w},{t.y} {t.x + t.w},{t.y + 6} L{t.x + t.w},{t.y + 32} Z" fill="{head}"/>')
    s.text(t.x + 12, t.y + 21, t.name, 14, "bold", "#fff", anchor="start")
    if t.note:
        s.text(t.x + t.w - 10, t.y + 21, t.note, 10.5, color="#D7ECE9" if not t.muted else "#F1F3F5", anchor="end")
    for i, c in enumerate(t.cols):
        f, kind = c[0], c[1] if len(c) > 1 else ""
        hint = c[2] if len(c) > 2 else ""
        y = t.y + 32 + RH * i
        fill = PKF if kind == "PK" else FKF if kind == "FK" else ("#fff" if i % 2 else "#FAFBFC")
        if kind == "NEW":
            fill = "#FFF7E6"
        s.add(f'<rect x="{t.x + 0.5}" y="{y}" width="{t.w - 1}" height="{RH}" fill="{fill}"/>')
        s.add(f'<line x1="{t.x}" y1="{y}" x2="{t.x + t.w}" y2="{y}" stroke="#E5E8EC" stroke-width="1"/>')
        color = "#9AA3AD" if t.muted else INK
        s.text(t.x + 12, y + 16.5, f, 12.5, "bold" if kind in ("PK", "FK", "NEW") else "normal", color, anchor="start")
        if hint:
            s.text(t.x + t.w - (46 if kind in ("PK", "FK", "NEW") else 10), y + 16.5, hint, 10, color=MUTED, anchor="end")
        if kind in ("PK", "FK", "NEW"):
            bc = {"PK": (PKF, PKS, "#8A6D00"), "FK": ("#CDEBE8", "#4E9C94", "#1E5B52"), "NEW": ("#FFE8BF", AMBER, AMBER)}[kind]
            s.rect(t.x + t.w - 40, y + 5, 32, 14, fill=bc[0], stroke=bc[1], sw=0.8, rx=3)
            s.text(t.x + t.w - 24, y + 15.5, "신규" if kind == "NEW" else kind, 9.5, "bold", bc[2])


def route(s, tables, edges, col_of, lane_top, lane_bot, row_of, color="#6E8A87"):
    """edges: (src, field, dst). Orthogonal routing via column gaps and top/bottom lanes."""
    used = {}

    def off(key):
        used[key] = used.get(key, 0) + 1
        k = used[key] - 1
        return (k // 2 + 1) * 7 * (1 if k % 2 == 0 else -1) if k else 0

    for src, field, dst in edges:
        a, b = tables[src], tables[dst]
        ys = a.row_y(field)
        yt = b.y + 32 + RH / 2
        ca, cb = col_of[src], col_of[dst]
        if abs(cb - ca) <= 1:
            if cb > ca:
                x0 = a.x + a.w
                gx = (a.x + a.w + b.x) / 2 + off(("g", ca, "r"))
                pts = [(x0, ys), (gx, ys), (gx, yt), (b.x - 1, yt)]
            elif cb < ca:
                x0 = a.x
                gx = (b.x + b.w + a.x) / 2 + off(("g", cb, "r"))
                pts = [(x0, ys), (gx, ys), (gx, yt), (b.x + b.w + 1, yt)]
            else:
                x0 = a.x
                gx = a.x - 16 + off(("s", ca))
                pts = [(x0, ys), (gx, ys), (gx, yt), (b.x - 1, yt)]
        else:
            right = cb > ca
            x0 = a.x + a.w if right else a.x
            gx = x0 + (16 if right else -16) + off(("l", ca, right))
            top = row_of[dst] == 0
            ly = (lane_top if top else lane_bot) + off(("lane", top)) * 0.8
            tx = b.x + b.w / 2 + off(("enter", dst)) * 2
            ty = b.y if top else b.y + b.h
            pts = [(x0, ys), (gx, ys), (gx, ly), (tx, ly), (tx, ty - (1 if top else -1))]
        s.path(pts, color=color, sw=1.3)
        s.circle(pts[0][0], pts[0][1], 2.6, color)


def legend(s, x, y):
    items = [(PKF, PKS, "PK", "기본키"), ("#CDEBE8", "#4E9C94", "FK", "외래키"), ("#FFE8BF", AMBER, "신규", "서버 AI 구조로 추가")]
    for f, st, tag, lab in items:
        s.rect(x, y - 11, 32, 14, fill=f, stroke=st, sw=0.8, rx=3)
        s.text(x + 16, y - 0.5, tag, 9.5, "bold", st if tag != "PK" else "#8A6D00")
        s.text(x + 40, y, lab, 12, color=MUTED, anchor="start")
        x += 40 + len(lab) * 12 + 26


# ───────────── 3.3 MVP Core Flow ERD ─────────────
def erd_mvp():
    s = Svg(1060, 500, bg="#F6F8FA")
    s.text(40, 40, "MALSSIAT (말씨앗) / DATA ARCHITECTURE", 11.5, "bold", MUTED, anchor="start")
    s.text(1020, 40, "MVP / CORE FLOW", 11.5, color=MUTED, anchor="end")
    s.text(40, 84, "MVP Core Flow ERD", 30, "bold", "#111827", anchor="start")
    s.text(40, 110, "알림 수집 → 룰 필터 → 기기 마스킹 → 서버 AI(ZDR) 요약 → 언마스킹 후 저장 → 답장 추천", 13, color=MUTED, anchor="start")
    stages = ["알림 수집", "룰 필터", "서버 AI 요약 (마스킹 → ZDR)", "답장 추천"]
    xs = [40, 300, 560, 820]
    T = [
        Tbl("chat_room", [("id", "PK"), ("type", "", "DIRECT / GROUP")], xs[0], 175, w=200),
        Tbl("message", [("id", "PK"), ("room_id", "FK"), ("body"), ("category_hint"), ("analyzed_at")], xs[1], 175, w=200),
        Tbl("summary", [("id", "PK"), ("room_id", "FK"), ("from_message_id", "FK"), ("to_message_id", "FK"),
                        ("headline"), ("body"), ("needs_reply"), ("needs_decision", "NEW"), ("model_version", "", "AI 모델명")], xs[2], 175, w=200),
        Tbl("reply_candidate", [("id", "PK"), ("summary_id", "FK"), ("stance", "NEW"), ("tone", "", "SHORT·WARM·POLITE"),
                                ("body"), ("used")], xs[3], 175, w=200),
    ]
    for i, (x, st) in enumerate(zip(xs, stages)):
        s.line(x, 140, x + 26, 140, color="#111827", sw=1.5, arrow=False)
        s.text(x, 160, st, 12.5, "bold", anchor="start")
    for i in range(3):
        x1 = xs[i] + 210
        s.path([(x1, 207), (xs[i + 1] - 10, 207)], color="#111827", sw=1.8)
        s.text((x1 + xs[i + 1]) / 2, 196, "1 : N", 11.5, "bold")
    for t in T:
        draw_tbl(s, t)
    s.text(870, 400, "stance: ACCEPT · HOLD · DECLINE", 10.5, color=MUTED, anchor="start")
    s.text(870, 415, "(결정이 필요할 때만, 입장 × 말투 9개)", 10.5, color=MUTED, anchor="start")
    s.rect(40, 432, 980, 30, fill=AMBER_L, stroke="#E9C98A", sw=1, rx=5)
    s.text(56, 452, "서버는 위 4개 테이블 어느 것도 갖지 않음 · 기기에서 [이름1] 등을 원래 값으로 되돌린 뒤 암호화 로컬 DB에만 저장 · mapping(가린 값 표)은 저장하지 않음", 12, color="#6B4A10", anchor="start")
    s.line(40, 476, 1020, 476, color="#D5DAE0", sw=1, arrow=False)
    s.path([(40, 490), (70, 490)], color="#111827", sw=1.6)
    s.text(78, 494, "1 : N 처리 흐름", 11.5, color=MUTED, anchor="start")
    legend(s, 200, 494)
    s.text(1020, 494, "4 entities", 11.5, color=MUTED, anchor="end")
    return s


# ───────────── 별첨 3-1 로컬 DB ERD ─────────────
def erd_local():
    s = Svg(1360, 1000, bg="#F6F8FA")
    s.text(40, 40, "MALSSIAT (말씨앗) / DATA ARCHITECTURE", 11.5, "bold", MUTED, anchor="start")
    s.text(1320, 40, "기기 · LOCAL DB", 11.5, color=MUTED, anchor="end")
    s.text(40, 80, "[Local DB] 기기 안 암호화 저장소 (SQLite + SQLCipher) · 11개 테이블", 24, "bold", "#111827", anchor="start")
    s.text(40, 104, "원문과 AI 결과는 기기에만 · 서버 AI에는 마스킹한 글만 보내고 받은 결과를 언마스킹해 저장 · 온디바이스 모델용 local_model 테이블 삭제", 12.5, color=MUTED, anchor="start")
    X = [50, 320, 590, 860, 1130]
    top = 190
    T = {}
    T["person"] = Tbl("person", [("id", "PK"), ("display_name"), ("category"), ("importance"), ("birthday")], X[0], top, "사람")
    T["chat_room"] = Tbl("chat_room", [("id", "PK"), ("app"), ("room_key"), ("type", "", "DIRECT/GROUP"), ("title"), ("person_id", "FK"),
                                       ("category"), ("excluded"), ("last_message_at")], X[1], top, "대화방")
    T["message"] = Tbl("message", [("id", "PK"), ("room_id", "FK"), ("account_id", "FK"), ("body", "", "원문"), ("received_at"),
                                   ("notification_key"), ("is_truncated"), ("mentions_me"), ("is_question"), ("category_hint"), ("analyzed_at")], X[2], top, "메시지")
    T["summary"] = Tbl("summary", [("id", "PK"), ("room_id", "FK"), ("from_message_id", "FK"), ("to_message_id", "FK"), ("headline"),
                                   ("body"), ("needs_reply"), ("needs_decision", "NEW"), ("model_version", "", "서버 AI 모델명")], X[3], top, "AI 요약")
    T["reply_candidate"] = Tbl("reply_candidate", [("id", "PK"), ("summary_id", "FK"), ("person_id", "FK"), ("purpose"), ("stance", "NEW"),
                                                   ("tone"), ("body"), ("used"), ("model_version")], X[4], top, "답장 후보")
    b = 560
    T["account"] = Tbl("account", [("id", "PK"), ("person_id", "FK"), ("app"), ("app_user_key"), ("display_name")], X[0], b, "앱별 계정")
    T["analysis_job"] = Tbl("analysis_job", [("id", "PK"), ("room_id", "FK"), ("trigger", "", "1시간 묶음·열기"), ("priority"), ("status"),
                                             ("attempts"), ("enqueued_at"), ("started_at"), ("finished_at")], X[1], b, "AI 요청 대기열")
    T["event"] = Tbl("event", [("id", "PK"), ("room_id", "FK"), ("message_id", "FK"), ("person_id", "FK"), ("kind"), ("subtype"), ("who"),
                               ("starts_at"), ("due_at"), ("place"), ("items"), ("calendar_event_id")], X[2], b + 30, "경조사·일정")
    T["reminder"] = Tbl("reminder", [("id", "PK"), ("type"), ("room_id", "FK"), ("event_id", "FK"), ("fire_at"), ("fired_at"), ("dismissed_at")], X[3], b + 30, "나중에 답하기")
    T["ai_memory"] = Tbl("ai_memory", [("id", "PK"), ("content", "", "보낼 때도 마스킹")], X[4], b + 30, "AI 메모리")
    T["setting"] = Tbl("setting", [("key", "PK"), ("value", "", "AI 전송 동의 등")], X[4], b + 160, "설정")
    col = {"person": 0, "account": 0, "chat_room": 1, "analysis_job": 1, "message": 2, "event": 2, "summary": 3, "reminder": 3,
           "reply_candidate": 4, "ai_memory": 4, "setting": 4}
    row = {k: (0 if T[k].y == top else 1) for k in T}
    edges = [
        ("chat_room", "person_id", "person"),
        ("account", "person_id", "person"),
        ("message", "room_id", "chat_room"),
        ("message", "account_id", "account"),
        ("summary", "room_id", "chat_room"),
        ("summary", "from_message_id", "message"),
        ("summary", "to_message_id", "message"),
        ("reply_candidate", "summary_id", "summary"),
        ("reply_candidate", "person_id", "person"),
        ("analysis_job", "room_id", "chat_room"),
        ("event", "room_id", "chat_room"),
        ("event", "message_id", "message"),
        ("event", "person_id", "person"),
        ("reminder", "room_id", "chat_room"),
        ("reminder", "event_id", "event"),
    ]
    route(s, T, edges, col, 150, 952, row)
    for t in T.values():
        draw_tbl(s, t)
    # removed table
    s.rect(1130, 820, 220, 92, fill="#fff", stroke="#D45B5B", sw=1.2, rx=6, dash="5 4")
    s.text(1145, 845, "삭제: local_model", 13, "bold", "#B23B3B", anchor="start")
    s.lines(1145, 866, ["기기에 AI 모델을 받지 않으므로", "모델 파일·다운로드 상태 저장 안 함"], size=11.5, color=MUTED, anchor="start", lh=17)
    s.text(1145, 902, "가린 값 표(mapping)도 저장 안 함", 11.5, "bold", AMBER, anchor="start")
    legend(s, 40, 985)
    s.text(1320, 985, "11 entities · 15 FK links", 11.5, color=MUTED, anchor="end")
    return s


# ───────────── 별첨 3-2 서버 DB ERD ─────────────
def erd_server():
    s = Svg(1180, 760, bg="#F6F8FA")
    s.text(40, 40, "MALSSIAT (말씨앗) / DATA ARCHITECTURE", 11.5, "bold", MUTED, anchor="start")
    s.text(1140, 40, "SERVER DB", 11.5, color=MUTED, anchor="end")
    s.text(40, 80, "[Server DB] 회원 · 인증 · 약관 (PostgreSQL)", 24, "bold", "#111827", anchor="start")
    s.text(40, 104, "AI 요청은 서버를 지나가기만 하고 테이블에 남지 않음 · 대화 본문 · 요약 · 답장을 저장하는 테이블 없음", 12.5, color=MUTED, anchor="start")
    X = [50, 330, 610, 890]
    top = 180
    T = {}
    T["users"] = Tbl("users", [("id", "PK", "UUID"), ("username"), ("email"), ("password_hash"), ("name"), ("birthdate"), ("gender"),
                               ("failed_login_count"), ("locked_until"), ("created_at"), ("updated_at")], X[0], top, "회원")
    T["auth_providers"] = Tbl("auth_providers", [("id", "PK"), ("user_id", "FK"), ("provider"), ("provider_user_id"), ("created_at")], X[1], top, "인증 제공자")
    T["terms_agreements"] = Tbl("terms_agreements", [("id", "PK"), ("user_id", "FK"), ("terms_id", "FK"), ("agreed"), ("agreed_at")], X[2], top, "약관 동의")
    T["terms"] = Tbl("terms", [("id", "PK"), ("type", "", "AI_TRANSFER 등"), ("version"), ("required"), ("title"), ("url"), ("effective_at")], X[3], top, "약관")
    T["refresh_tokens"] = Tbl("refresh_tokens", [("id", "PK"), ("session_id"), ("user_id", "FK"), ("token_hash"), ("device_id"), ("issued_at"),
                                                 ("expires_at"), ("revoked_at"), ("replaced_by", "", "→ refresh_tokens")], X[1], 400, "로그인 세션")
    T["password_resets"] = Tbl("password_resets", [("id", "PK"), ("user_id", "FK"), ("code_hash"), ("expires_at"), ("attempts"), ("created_at")], X[2], 400, "비밀번호 재설정")
    T["mail_sends"] = Tbl("mail_sends", [("id", "PK"), ("key", "", "주소 해시"), ("kind"), ("created_at")], X[3], 400, "메일 발송 제한")
    T["app_versions"] = Tbl("app_versions", [("id", "PK"), ("platform"), ("latest_version"), ("min_supported_version"), ("store_url"), ("updated_at")], X[3], 560, "앱 버전")
    col = {"users": 0, "auth_providers": 1, "refresh_tokens": 1, "terms_agreements": 2, "password_resets": 2, "terms": 3}
    row = {"users": 0, "auth_providers": 0, "terms_agreements": 0, "terms": 0, "refresh_tokens": 1, "password_resets": 1}
    edges = [("auth_providers", "user_id", "users"), ("refresh_tokens", "user_id", "users"),
             ("terms_agreements", "user_id", "users"), ("terms_agreements", "terms_id", "terms"),
             ("password_resets", "user_id", "users")]
    route(s, T, edges, col, 150, 700, row)
    for t in T.values():
        draw_tbl(s, t)
    s.rect(50, 500, 220, 196, fill="#fff", stroke="#B7A6DD", sw=1.2, rx=6, dash="5 4")
    s.lines(64, 526, [("AI 중계 API (/v1/ai/reply)", {"weight": "bold", "color": PURP}),
                      "· 테이블 · 파일 · 캐시 없음",
                      "· 본문을 로그에 남기지 않음",
                      "· 사용자별 호출 횟수만",
                      "   서버 메모리에서 셈",
                      ("model_releases 미사용", {"weight": "bold", "color": "#B23B3B"}),
                      "   온디바이스 모델 배포를",
                      "   쓰지 않아 비워 둠"], size=12, anchor="start", lh=20)
    legend(s, 40, 740)
    s.text(1140, 740, "8 entities in use", 11.5, color=MUTED, anchor="end")
    return s


# ───────────── 별첨 4 세부 추진일정 (간트) ─────────────
OWNER = {"전원": "#CFC59C", "어수빈": "#B9DDEA", "권민재": "#F8D2AE", "김연비": "#D6E6C1", "홍선빈": "#D3C7E6"}
ROWS = [
    ("1", "프로젝트 구상 및 착수"),
    ("1.1", "서비스, MVP 범위 확정", "전원", "10-05", "10-11", 6),
    ("1.1.1", "사용자 흐름, 와이어프레임 설계", "어수빈", "10-05", "10-18", 13),
    ("1.2", "시스템, 기능 상세설계", "권민재", "10-12", "10-25", 13),
    ("1.3", "디자인", "어수빈", "10-18", "11-06", 18),
    ("1.4", "중간 발표, 피드백 반영 및 개발 범위 확정", "전원", "10-26", "11-01", 5),
    ("2", "핵심 개발"),
    ("2.1", "프론트엔드 기본 개발 구조 구축", "김연비", "11-02", "11-04", 2),
    ("2.2", "백엔드 인프라 및 DB 구축", "권민재", "11-02", "11-08", 7),
    ("2.3", "알림 수집·대화 구분·누락 처리", "김연비", "11-05", "11-19", 9),
    ("2.4.1", "회원 및 인증 파트 구현", "권민재", "11-09", "11-15", 7),
    ("2.4.2", "AI 답장 중계 서버(OpenRouter ZDR) 구현", "권민재", "11-16", "11-22", 7, "변경"),
    ("2.4.3", "기기 개인정보 마스킹 모듈", "김연비", "11-16", "11-22", 7, "신규"),
    ("2.5", "공통 컴포넌트 · 기본 UI", "홍선빈", "11-05", "11-11", 6),
    ("2.5", "홈·연락 화면 및 주요 기능 UI", "홍선빈", "11-10", "11-21", 11),
    ("2.6", "요약·답장 선택 및 복사 UI", "김연비", "11-19", "11-27", 8),
    ("2.7", "친구·관계관리·재연결 UI", "홍선빈", "11-17", "11-26", 9),
    ("2.7.1", "온보딩·권한·설정·개인정보 관리", "홍선빈", "11-20", "11-28", 8),
    ("2.8", "기능 통합, 오류 수정", "전원", "11-24", "11-30", 6),
    ("2.8.1", "앱 내부 캘린더·경조사 관리", "김연비", "11-20", "11-27", 7),
    ("3", "검증 및 개선"),
    ("3.1", "내부 기능·AI 품질 테스트", "전원", "11-30", "12-02", 2),
    ("3.1.1", "사용자 테스트 (SUS)", "전원", "12-02", "12-06", 4),
    ("3.1.2", "버그 수정 · 최종 개선", "전원", "12-03", "12-07", 4),
    ("3.1.3", "마스킹·외부 전송·데이터 삭제 검증", "전원", "12-03", "12-07", 4, "변경"),
    ("4", "마무리"),
    ("4.1", "최종 배포", "권민재", "12-07", "12-13", 6),
    ("4.2", "발표자료 · 보고서 작성", "어수빈", "12-09", "12-16", 7),
]


def gantt():
    d0 = date(2026, 10, 5)
    weeks = 11
    DW = 9.5
    cols = [("WBS", 60), ("작업 제목", 300), ("담당", 66), ("시작일", 74), ("마감일", 74), ("기간", 44)]
    tx = 20
    tl = tx + sum(w for _, w in cols) + 10
    W = int(tl + weeks * 7 * DW + 20)
    RH2 = 26
    H = 90 + RH2 * len(ROWS) + 50
    s = Svg(W, H)
    # header
    x = tx
    for name, w in cols:
        s.rect(x, 20, w, 52, fill="#EEF0F3", stroke="#D5D9DF", sw=1, rx=0)
        s.text(x + w / 2, 51, name, 12.5, "bold")
        x += w
    phase_c = ["#3F8FB0", "#2F6F7A", "#A8541E", "#A57E12"]
    for wk in range(weeks):
        wx = tl + wk * 7 * DW
        ds = date.fromordinal(d0.toordinal() + wk * 7)
        s.rect(wx, 20, 7 * DW, 26, fill="#2E6F86", stroke="#fff", sw=1, rx=0)
        s.text(wx + 7 * DW / 2, 38, f"{wk + 1}주", 12, "bold", "#fff")
        s.rect(wx, 46, 7 * DW, 26, fill="#EEF0F3", stroke="#fff", sw=1, rx=0)
        s.text(wx + 7 * DW / 2, 63, f"{ds.month}/{ds.day}", 11, color=MUTED)
    y = 72
    for r in ROWS:
        if len(r) == 2:
            s.rect(tx, y, W - tx - 20, RH2, fill="#D9DCE1", stroke="none", rx=0)
            s.text(tx + 10, y + 18, r[0], 13.5, "bold", anchor="start")
            s.text(tx + 70, y + 18, r[1], 13.5, "bold", anchor="start")
            y += RH2
            continue
        wbs, name, own, st, en, dur = r[:6]
        tag = r[6] if len(r) > 6 else None
        bg = "#FFF8EA" if tag else ("#fff" if (y // RH2) % 2 else "#FAFBFC")
        s.rect(tx, y, W - tx - 20, RH2, fill=bg, stroke="none", rx=0)
        s.add(f'<line x1="{tx}" y1="{y + RH2}" x2="{W - 20}" y2="{y + RH2}" stroke="#E6E9ED"/>')
        s.text(tx + 8, y + 17.5, wbs, 12, color=MUTED, anchor="start")
        s.text(tx + 66, y + 17.5, name, 12.5, "bold" if tag else "normal", anchor="start")
        if tag:
            tw = 34
            nx = tx + 60 + 300 - tw - 6
            s.rect(nx, y + 6, tw, 15, fill="#FFE8BF" if tag == "신규" else "#E8E2F6", stroke=AMBER if tag == "신규" else PURP, sw=0.8, rx=3)
            s.text(nx + tw / 2, y + 17, tag, 10, "bold", AMBER if tag == "신규" else PURP)
        ox = tx + 60 + 300
        s.rect(ox + 2, y + 3, 62, RH2 - 6, fill=OWNER[own], stroke="none", rx=3)
        s.text(ox + 33, y + 17.5, own, 12)
        m1, d1 = map(int, st.split("-"))
        m2, d2 = map(int, en.split("-"))
        s.text(ox + 66 + 37, y + 17.5, f"{m1}/{d1}", 12)
        s.text(ox + 66 + 74 + 37, y + 17.5, f"{m2}/{d2}", 12)
        s.text(ox + 66 + 148 + 22, y + 17.5, str(dur), 12)
        a = (date(2026, m1, d1) - d0).days
        b = (date(2026, m2, d2) - d0).days + 1
        s.rect(tl + a * DW, y + 5, (b - a) * DW, RH2 - 10, fill=OWNER[own], stroke="#00000022" if not tag else (AMBER if tag == "신규" else PURP), sw=1 if tag else 0.6, rx=3)
        y += RH2
    for wk in range(weeks + 1):
        wx = tl + wk * 7 * DW
        s.add(f'<line x1="{wx}" y1="72" x2="{wx}" y2="{y}" stroke="#E1E4E8" stroke-width="1"/>')
    # legend
    lx = tx
    y += 28
    for k, v in OWNER.items():
        s.rect(lx, y - 12, 26, 15, fill=v, stroke="none", rx=3)
        s.text(lx + 32, y, k, 12, anchor="start")
        lx += 32 + len(k) * 12 + 22
    s.rect(lx + 10, y - 12, 30, 15, fill="#FFE8BF", stroke=AMBER, sw=0.8, rx=3)
    s.text(lx + 25, y - 1, "신규", 10, "bold", AMBER)
    s.rect(lx + 46, y - 12, 30, 15, fill="#E8E2F6", stroke=PURP, sw=0.8, rx=3)
    s.text(lx + 61, y - 1, "변경", 10, "bold", PURP)
    s.text(lx + 84, y, "중간보고서 대비 온디바이스 AI → 서버 AI(마스킹 + ZDR) 구조로 바뀐 작업", 12, color=MUTED, anchor="start")
    return s


# ───────────── (최종) 3.3 핵심 데이터 흐름 — 실제 저장 위치 기준 ─────────────
def erd_mvp():
    s = Svg(1100, 520, bg="#F6F8FA")
    s.text(40, 40, "MALSSIAT (말씨앗) / DATA ARCHITECTURE", 11.5, "bold", MUTED, anchor="start")
    s.text(1060, 40, "MVP / CORE FLOW", 11.5, color=MUTED, anchor="end")
    s.text(40, 84, "MVP Core Flow 데이터 모델", 30, "bold", "#111827", anchor="start")
    s.text(40, 110, "알림 수집 → 대화방 묶기 → 기기 마스킹 → 서버 AI(ZDR) 요약 → 언마스킹 후 기기에 저장 → 답장 추천", 13, color=MUTED, anchor="start")
    stages = ["알림 수집 (알림 DB)", "대화방 묶기 (논리)", "AI 결과 (aiReplies 칸)", "답장 후보 (replies 배열)"]
    xs = [40, 310, 580, 850]
    T = [
        Tbl("notification_messages", [("id", "PK"), ("conversation_id"), ("sender_id"), ("text", "", "원문"), ("message_time"),
                                      ("is_group"), ("from_me"), ("is_placeholder")], xs[0], 175, w=210),
        Tbl("conversation", [("conversation_id", "PK", "앱:대화방"), ("title"), ("is_group", "", "1:1 / 단톡"), ("person_id", "", "친구 연결"),
                             ("relation", "", "말투 기준")], xs[1], 175, w=210),
        Tbl("SavedAiReply", [("id", "PK"), ("conversationId", "FK"), ("lastMessageTime", "", "요약 기준"), ("relation"),
                             ("needsDecision", "NEW"), ("summary")], xs[2], 175, w=210),
        Tbl("replies[]", [("stance", "NEW", "수락·보류·거절"), ("tone", "", "짧게·다정·공손"), ("text")], xs[3], 175, w=210),
    ]
    for x, st in zip(xs, stages):
        s.line(x, 140, x + 26, 140, color="#111827", sw=1.5, arrow=False)
        s.text(x, 160, st, 12.5, "bold", anchor="start")
    for i, lab in enumerate(["N : 1", "1 : N", "1 : 3·9"]):
        x1 = xs[i] + 216
        s.path([(x1, 207), (xs[i + 1] - 8, 207)], color="#111827", sw=1.8)
        s.text((x1 + xs[i + 1]) / 2, 196, lab, 11.5, "bold")
    for t in T:
        draw_tbl(s, t)
    s.lines(850, 290, ["결정이 필요한 메시지: 입장 3 × 말투 3 = 9개", "그 외: 말투 3개 (stance 없음)"], size=11, color=MUTED, anchor="start", lh=16)
    s.rect(40, 440, 1020, 30, fill=AMBER_L, stroke="#E9C98A", sw=1, rx=5)
    s.text(56, 460, "모두 기기 안에만 저장 (알림 DB: SQLCipher, AI 결과: Keystore 암호화 저장소) · 서버는 어느 것도 저장하지 않음 · mapping(가린 값 표)은 저장하지 않음", 12, color="#6B4A10", anchor="start")
    s.line(40, 488, 1060, 488, color="#D5DAE0", sw=1, arrow=False)
    s.path([(40, 504), (70, 504)], color="#111827", sw=1.6)
    s.text(78, 508, "처리 흐름", 11.5, color=MUTED, anchor="start")
    legend(s, 170, 508)
    return s


# ───────────── (최종) 별첨 3-1 기기 저장 구조 ─────────────
def erd_local():
    s = Svg(1360, 860, bg="#F6F8FA")
    s.text(40, 40, "MALSSIAT (말씨앗) / DATA ARCHITECTURE", 11.5, "bold", MUTED, anchor="start")
    s.text(1320, 40, "기기 · LOCAL STORAGE", 11.5, color=MUTED, anchor="end")
    s.text(40, 80, "[Local] 기기 안 저장 구조", 24, "bold", "#111827", anchor="start")
    s.text(40, 104, "원문과 AI 결과는 기기에만 · 민감한 내용은 모두 Android Keystore 키로 암호화 · 서버 AI에는 마스킹한 글만 보내고 받은 결과를 언마스킹해 저장", 12.5, color=MUTED, anchor="start")

    def group(x, y, w, h, title, sub, color):
        s.rect(x, y, w, h, fill="#FFFFFF80", stroke=color, sw=1.2, rx=10, dash="6 4")
        s.text(x + 16, y + 26, title, 14, "bold", color, anchor="start")
        s.text(x + 16, y + 45, sub, 11.5, color=MUTED, anchor="start")

    group(30, 130, 300, 560, "① 알림 DB", "Room + SQLCipher · 30일마다 전체 삭제", TEAL)
    group(350, 130, 980, 430, "② 암호화 키-값 저장소", "react-native-keychain (Android Keystore) · 사용자별로 나눔", BLUE)
    group(350, 580, 480, 250, "③ 일반 설정 (민감 정보 없음)", "SharedPreferences", "#6B7280")
    group(850, 580, 480, 250, "④ 메모리에만 (저장 안 함)", "앱을 끄면 사라짐", AMBER)

    N = Tbl("notification_messages", [("id", "PK"), ("package_name", "", "메신저 앱"), ("conversation_id", "", "대화방"),
                                      ("conversation_title"), ("sender"), ("sender_id"), ("text", "", "원문"), ("is_group"),
                                      ("message_time"), ("is_mention"), ("content_type", "", "글·사진 등"), ("is_placeholder"),
                                      ("from_me", "", "내 메시지"), ("message_id", "", "중복 확인"), ("notification_key"), ("saved_at")],
            50, 190, w=260)
    K = [
        Tbl("malssiat.friends", [("persons[]", "", "이름·관계·별/하트"), ("  생일·전화번호·메모"), ("  analysis", "", "분석 켜기/끄기"),
                                 ("accounts[]", "", "앱:보낸 사람 id"), ("  personId", "FK"), ("mergedInto", "", "합친 친구")], 370, 200, "친구", w=300),
        Tbl("malssiat.aiReplies", [("conversationId", "FK"), ("lastMessageTime", "", "요약 기준"), ("relation"), ("needsDecision", "NEW"),
                                   ("summary"), ("replies[]", "NEW", "입장·말투·문장"), ("보관", "", "30일·대화방당 5개")], 690, 200, "AI 결과", w=300),
        Tbl("malssiat.deviceConversationState", [("답장함 · 확인함"), ("미룸 (세션별)"), ("endedSessions", "", "끝낸 세션"),
                                                 ("sentReplies", "", "보낸 답장 10개"), ("pastedSummaries", "", "장문 요약"), ("relation", "", "대화방 관계")],
            1010, 200, "연락 상태", w=300),
        Tbl("calendar", [("events[]", "", "제목·종류·일시·장소·인원"), ("dismissed", "", "넘긴 일정 제안")], 370, 430, "일정", w=300),
        Tbl("onboarding.{userId}", [("연동 앱 · 받을 알림"), ("AI 메모리", "", "작성·수정")], 690, 430, "온보딩", w=300),
        Tbl("notifications.read", [("읽은 알림 id"), ("homeHelp", "", "홈 도움말")], 1010, 430, "알림 센터", w=300),
        Tbl("MonitoredAppsStore", [("packages", "", "수집할 메신저 앱")], 370, 650, "수집 앱", w=210),
        Tbl("ReminderStore", [("conversationKey"), ("fireAt", "", "이름 저장 안 함")], 600, 650, "다시 볼 알림", w=210),
        Tbl("ReplyActions", [("대화방 → 알림 답장 동작", "", "바로 보내기")], 870, 650, "바로 보내기", w=210),
        Tbl("mapping", [("[이름1] → 원래 값", "", "요청 동안만")], 1100, 650, "마스킹 표", w=210),
    ]
    for t in [N] + K:
        draw_tbl(s, t)
    # links
    yc, ys_ = N.row_y("conversation_id"), N.row_y("sender_id")
    ya = K[0].row_y("accounts[]")
    s.path([(310, yc), (338, yc), (338, 188), (840, 188), (840, 198)], color="#6E8A87", sw=1.3)
    s.circle(310, yc, 2.6, "#6E8A87")
    s.text(850, 193, "conversation_id로 연결", 11, color=MUTED, anchor="start")
    s.path([(310, ys_), (344, ys_), (344, ya), (368, ya)], color="#6E8A87", sw=1.3)
    s.circle(310, ys_, 2.6, "#6E8A87")
    s.rect(30, 710, 300, 120, fill="#fff", stroke="#D45B5B", sw=1.2, rx=6, dash="5 4")
    s.text(46, 736, "중간보고서 설계에서 바뀐 점", 13, "bold", "#B23B3B", anchor="start")
    s.lines(46, 758, ["· local_model 없음 (기기 AI 모델 안 씀)", "· 12개 테이블 → 알림 DB 1개 + 암호화 칸", "· 분석 대기열 → 1시간 묶음 예약", "· 마스킹 표는 저장하지 않음"],
            size=11.5, color=INK, anchor="start", lh=18)
    legend(s, 40, 850)
    return s
