"""최종 발표 슬라이드 9용 세션 처리 흐름 (16:9 가로).

새 연락이 들어와서 끝날 때까지의 흐름(#93 1시간 묶음 자동 요약, #143 세션 카드)을
위쪽 5단계와 아래쪽 마리 예시 타임라인으로 보여 줍니다.

실행: python3 slide_session.py
  → ../원본_svg/발표_세션_흐름_16x9.svg
  → ../발표_세션_흐름_16x9.png (rsvg-convert, 2배)
"""
import os
import subprocess

import common
from common import *

common.FONT = "'Pretendard','Pretendard GOV','Apple SD Gothic Neo','Malgun Gothic',sans-serif"

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "발표_세션_흐름_16x9"

BOX = "#3B4E6B"


def step(s, x, num, title, subs, fill="#fff", stroke=BOX, y=95, w=260, h=185):
    s.rect(x, y, w, h, fill=fill, stroke=stroke, sw=1.8, rx=10)
    cx = x + w / 2
    s.circle(cx, y, 24, stroke)
    s.text(cx, y + 8, str(num), 21, "bold", "#fff")
    s.text(cx, y + 66, title, 23, "bold")
    s.lines(cx, y + 108, subs, size=16.5, color=MUTED, lh=25)


def event(s, x, title, sub=None, color=INK, axis=625, dot=BOX):
    s.circle(x, axis, 8, dot, stroke="#fff", sw=2.5)
    if sub:
        s.text(x, axis - 52, title, 18, "bold", color)
        s.text(x, axis - 26, sub, 15.5, color=MUTED)
    else:
        s.text(x, axis - 26, title, 18, "bold", color)


def tick(s, x, t, axis=625):
    s.text(x, axis + 34, t, 15.5, color=MUTED)


def bracket(s, x1, x2, y, t, color=MUTED):
    s.path([(x1, y - 8), (x1, y), (x2, y), (x2, y - 8)], color=color, sw=1.4, arrow=False)
    s.text((x1 + x2) / 2, y + 24, t, 15.5, color=color)


def build():
    s = Svg(1600, 900)

    # ── 처리 흐름 5단계 ──
    xs = [50, 360, 670, 980, 1290]
    step(s, xs[0], 1, "알림 수신", ["메신저 · 대화방별 저장", "스팸 · 안내 문구 거름"])
    step(s, xs[1], 2, "1시간 묶음", ["새 메시지를 모아 두기", "앱을 열면 바로 요약"])
    step(s, xs[2], 3, "세션 요약", ["기기에서 마스킹 → AI", "요약 카드 1장 = 세션 1개"],
         fill=AMBER_L, stroke=AMBER)
    step(s, xs[3], 4, "사용자 선택", ["답장하기", "이번엔 답장 안 하기", "나중에 답하기 (다시 알림)"],
         fill=TEAL_L, stroke=TEAL)
    step(s, xs[4], 5, "세션 끝", ["요약 카드 정리", "내 답장은 기기에 기록"])

    for i in range(4):
        s.line(xs[i] + 262, 187, xs[i + 1] - 2, 187, color=BOX, sw=2)

    # 다음 메시지는 새 세션으로
    s.path([(1420, 282), (1420, 325), (490, 325), (490, 284)], color=TEAL, sw=2, dash="7 5")
    s.text(955, 317, "새 메시지가 오면 새 세션  ·  앞 대화와 내 답장은 AI에 참고로만", 17, "bold", TEAL, halo="#fff")

    # ── 예시 타임라인 ──
    s.rect(35, 385, 1530, 435, fill=GREY_F, stroke="#D5D8DE", sw=1.2, rx=14)
    s.text(65, 428, "예시 · 마리와 친구 A", 21, "bold", INK, anchor="start")

    AX = 625
    s.rect(110, 465, 640, 325, fill="#fff", stroke="#C9D8D4", sw=1.2, rx=10)
    s.text(130, 493, "세션 1", 17, "bold", TEAL, anchor="start")
    s.rect(900, 465, 560, 325, fill="#fff", stroke="#C9D8D4", sw=1.2, rx=10)
    s.text(920, 493, "세션 2", 17, "bold", TEAL, anchor="start")

    s.line(90, AX, 790, AX, color=GREY_S, sw=2, arrow=False)
    s.line(790, AX, 860, AX, color=GREY_S, sw=2, arrow=False, dash="2 7")
    s.line(860, AX, 1500, AX, color=GREY_S, sw=2)

    event(s, 170, "첫 메시지")
    s.circle(260, AX, 8, BOX, stroke="#fff", sw=2.5)
    s.circle(350, AX, 8, BOX, stroke="#fff", sw=2.5)
    s.text(305, AX - 26, "메시지 2 · 3", 18, "bold")
    event(s, 520, "요약 카드", "답장 후보 추천", AMBER, dot=AMBER)
    event(s, 660, "마리 답장", "세션 1 끝", TEAL, dot=TEAL)
    tick(s, 170, "14:10")
    tick(s, 260, "14:25")
    tick(s, 350, "14:40")
    tick(s, 520, "15:10")
    tick(s, 660, "15:30")
    bracket(s, 170, 520, 720, "1시간 모아서 한 번에 요약")

    event(s, 990, "친구 A 새 메시지")
    event(s, 1340, "새 요약 카드", "앞 대화는 참고로만", AMBER, dot=AMBER)
    tick(s, 990, "19:00")
    tick(s, 1340, "20:00")
    bracket(s, 990, 1340, 720, "새 1시간 묶음")
    return s


if __name__ == "__main__":
    svg_path = os.path.join(HERE, "..", "원본_svg", NAME + ".svg")
    png_path = os.path.join(HERE, "..", NAME + ".png")
    with open(svg_path, "w", encoding="utf-8") as f:
        f.write(build().svg())
    subprocess.run(["rsvg-convert", "-z", "2", "-o", png_path, svg_path], check=True)
    print(os.path.normpath(png_path))
