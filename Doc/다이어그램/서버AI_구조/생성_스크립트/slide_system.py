"""최종 발표 슬라이드 9용 전체 시스템 구성도 (16:9 가로).

별첨2 전체 시스템 구성도를 발표용으로 줄인 버전입니다.
세로 3층(앱 · 서버 · 외부 AI)을 가로 3칸으로 눕히고, 슬라이드에서 읽히도록 글자를 키웠습니다.

실행: python3 slide_system.py
  → ../원본_svg/발표_시스템_구성도_16x9.svg
  → ../발표_시스템_구성도_16x9.png (rsvg-convert, 2배)
"""
import os
import subprocess

import common
from common import *

common.FONT = "'Pretendard','Pretendard GOV','Apple SD Gothic Neo','Malgun Gothic',sans-serif"

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "발표_시스템_구성도_16x9"

BOX = "#3B4E6B"
EXT = "#4B5563"

TITLE = 22
SUB = 16.5


def box(s, x, y, w, h, title, subs, fill="#fff", stroke=BOX, sw=1.6):
    s.rect(x, y, w, h, fill=fill, stroke=stroke, sw=sw, rx=8)
    lh = SUB * 1.45
    total = TITLE + 10 + len(subs) * lh
    top = y + (h - total) / 2 + TITLE * 0.85
    s.text(x + w / 2, top, title, TITLE, "bold")
    s.lines(x + w / 2, top + 10 + lh, subs, size=SUB, color=MUTED, lh=lh)


def cyl(s, x, y, w, h, title, subs, stroke=BOX):
    s.cylinder(x, y, w, h, fill="#fff", stroke=stroke, sw=1.6, ry=14)
    lh = SUB * 1.45
    cy = y + 14 + (h - 14) / 2
    total = TITLE + 10 + len(subs) * lh
    top = cy - total / 2 + TITLE * 0.85
    s.text(x + w / 2, top, title, TITLE, "bold")
    s.lines(x + w / 2, top + 10 + lh, subs, size=SUB, color=MUTED, lh=lh)


def label(s, x, y, t, color=MUTED, weight="normal", size=15, anchor="middle"):
    s.text(x, y, t, size, weight, color, anchor=anchor, halo="#fff")


def build():
    s = Svg(1600, 900)

    # ── 구역 ──
    s.rect(35, 40, 640, 720, fill=BLUE_L, stroke="#9DBBE0", sw=1.5, rx=14)
    s.text(65, 88, "Android 앱 · 기기 안", 25, "bold", BLUE, anchor="start")
    s.rect(785, 40, 420, 720, fill=PURP_L, stroke="#B7A6DD", sw=1.5, rx=14)
    s.text(815, 88, "서버 · Azure", 25, "bold", PURP, anchor="start")
    s.rect(1315, 40, 250, 720, fill="#F6F6F8", stroke="#C9CCD3", sw=1.5, rx=14, dash="7 5")
    s.text(1345, 88, "외부 AI", 25, "bold", EXT, anchor="start")

    # ── 앱 ──
    box(s, 70, 130, 250, 100, "알림 수집", ["카카오톡 · 인스타 · 문자"])
    box(s, 70, 280, 250, 90, "룰 필터", ["스팸 · 안내 문구 거르기"])
    cyl(s, 70, 440, 250, 170, "암호화 저장소", ["SQLCipher 로컬 DB"])
    box(s, 390, 130, 250, 100, "화면", ["요약 · 답장 후보 · 일정"])
    box(s, 390, 440, 250, 170, "개인정보 마스킹", ["이름 · 번호 → [이름1]", "원래 값 짝은 기기에만"],
        fill=AMBER_L, stroke=AMBER, sw=2)

    s.line(195, 230, 195, 278, color=BOX, sw=1.8)
    s.line(195, 370, 195, 438, color=BOX, sw=1.8)
    s.path([(450, 230), (450, 405), (255, 405), (255, 444)], color=BOX, sw=1.8)
    label(s, 462, 330, "조회 · 저장", anchor="start")
    s.line(322, 500, 388, 500, color=BOX, sw=1.8)
    s.line(388, 555, 322, 555, color=BOX, sw=1.8)
    label(s, 355, 487, "원문", size=14)
    label(s, 355, 580, "결과", size=14)

    # ── 서버 ──
    box(s, 815, 130, 360, 100, "회원 API", ["가입 · 로그인 · 약관"], stroke=PURP)
    cyl(s, 815, 268, 360, 112, "PostgreSQL", ["회원 · 약관만"], stroke=PURP)
    box(s, 815, 440, 360, 170, "AI 중계 API", ["마스킹 누락 검사", "형식 · 말투 검사"], stroke=PURP, sw=2)
    s.line(995, 230, 995, 266, color=PURP, sw=1.8)
    s.rect(815, 640, 360, 92, fill="#fff", stroke="#B7A6DD", sw=1.2, rx=8, dash="5 4")
    s.text(995, 676, "저장하지 않는 것", 17, "bold", PURP)
    s.text(995, 706, "메시지 본문 · 요약 · 답장", SUB, color=MUTED)

    # ── 외부 AI ──
    box(s, 1335, 440, 210, 170, "LLM", ["OpenRouter", "ZDR 모델만"], stroke=EXT, sw=1.8)

    # ── 구역 사이 화살표 ──
    s.path([(642, 180), (813, 180)], color=PURP, sw=1.8, dash="3 4")
    label(s, 727, 166, "로그인 · 약관", PURP)

    s.line(642, 500, 813, 500, color=AMBER, sw=3)
    label(s, 727, 484, "마스킹된 글만", AMBER, "bold", 17)
    s.line(813, 555, 642, 555, color=PURP, sw=2, dash="7 5")
    label(s, 727, 582, "응답", PURP)

    s.line(1177, 500, 1333, 500, color=EXT, sw=2)
    label(s, 1255, 484, "ZDR 강제 요청", EXT)
    s.line(1333, 555, 1177, 555, color=EXT, sw=2, dash="7 5")
    label(s, 1255, 582, "결과 (JSON)", EXT)

    # ── 기술 스택 ──
    s.text(355, 812, "React Native · TypeScript · Kotlin · SQLCipher", 18, "bold", "#4B5563")
    s.text(995, 812, "NestJS · PostgreSQL", 18, "bold", "#4B5563")
    s.text(1440, 812, "OpenRouter", 18, "bold", "#4B5563")
    return s


if __name__ == "__main__":
    svg_path = os.path.join(HERE, "..", "원본_svg", NAME + ".svg")
    png_path = os.path.join(HERE, "..", NAME + ".png")
    with open(svg_path, "w", encoding="utf-8") as f:
        f.write(build().svg())
    subprocess.run(["rsvg-convert", "-z", "2", "-o", png_path, svg_path], check=True)
    print(os.path.normpath(png_path))
