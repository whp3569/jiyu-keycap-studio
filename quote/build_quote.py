#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""주식 매매 현황판 견적서 — A4 1쪽 PDF (PyMuPDF + Noto Sans CJK KR)."""
import pathlib

import pymupdf as fitz

OUT = pathlib.Path(__file__).resolve().parent
PDF = OUT / "견적서-주식매매현황판-20261130.pdf"
SRC_FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
FONT = "/tmp/sub-noto.otf"
if not pathlib.Path(FONT).exists():
    FONT = SRC_FONT
FONT_B = FONT
_MEAS = None

INK = (0.078, 0.094, 0.122)
DIM = (0.42, 0.46, 0.51)
LINE = (0.89, 0.91, 0.94)
ACC = (0.086, 0.373, 0.714)

W, H = 595, 842
M = 50

doc = fitz.open()
page = doc.new_page(width=W, height=H)
page.insert_font(fontname="KR", fontfile=FONT)
_MEAS = fitz.Font(fontfile=FONT)


def t(x, y, s, size=10, font="KR", color=INK):
    page.insert_text((x, y), s, fontname="KR", fontsize=size, color=color)


def rt(x, y, s, size=10, font="KR", color=INK):
    """오른쪽 정렬 (폭 계산)."""
    w = _MEAS.text_length(s, fontsize=size)
    page.insert_text((x - w, y), s, fontname="KR", fontsize=size, color=color)


def hr(y, x0=M, x1=W - M, color=LINE, width=0.8):
    page.draw_line((x0, y), (x1, y), color=color, width=width)


# ── 상단 브랜드
t(M, 74, "PARIS STUDIO", 15, "KRB", INK)
t(M, 92, "홈페이지·실시간 페이지 제작", 9, "KR", DIM)
rt(W - M, 62, "QUOTATION", 9, "KRB", DIM)
rt(W - M, 84, "견적번호 PS-2026-1130-01", 9, "KR", DIM)
rt(W - M, 100, "발행일 2026. 11. 30.", 9, "KR", DIM)
hr(116, width=1.4, color=INK)

# ── 수신 / 공급자
t(M, 144, "수신", 9, "KRB", DIM)
t(M + 46, 144, "손문희 이사", 11, "KRB", INK)

t(W / 2 + 24, 144, "공급자", 8.6, "KRB", DIM)
t(W / 2 + 100, 144, "파리(PARIS) / PARIS STUDIO", 9.5, "KR", INK)

rows = [
    ("대표", "박현욱 본부장"),
    ("사업자등록번호", "339-67-00629"),
    ("사업장 주소", "서울 양천구 목동중앙북로 33-20"),
    ("연락처", "010-8182-3375"),
]
y = 164
for k, v in rows:
    t(W / 2 + 30, y, k, 8.4, "KR", DIM)
    t(W / 2 + 118, y, v, 8.8, "KR", INK)
    y += 15
y = max(y, 214)
hr(y)
y += 26

# ── 제목
t(M, y, "주식 매매 현황판 제작 견적", 17, "KRB", INK)
y += 18
t(M, y, "휴대폰에서 바로 보는 실시간 시세·매매 신호 현황 페이지 (1식)", 9.5, "KR", DIM)
y += 24

# ── 품목 표
col = [M, M + 250, M + 330, W - M]  # 항목 / 수량 / 금액
th = y
page.draw_rect(fitz.Rect(M, th, W - M, th + 22), color=None, fill=(0.965, 0.972, 0.98))
t(col[0] + 8, th + 15, "품목", 9, "KRB", DIM)
t(col[1] + 8, th + 15, "수량", 9, "KRB", DIM)
rt(col[3] - 8, th + 15, "금액", 9, "KRB", DIM)
y = th + 22

items = [
    ("주식 매매 현황판 제작 (실시간 연동형)",
     "· 종목별 매수·매도호가와 현재가 실시간 표시\n"
     "· 뚫을 자리(저항)·지킬 자리(지지)·기준가 표시\n"
     "· 스프레드·변동성 기반 매수·매도 우위 확률(0~100)\n"
     "· 1분 단위 호가 기록 표, 다종목 탭, 영어 단어장 탭\n"
     "· 휴대폰 최적화(설치형 웹앱) · 잠금 키·비밀번호 접근",
     "1식", "990,000"),
]
for name, desc, qty, amt in items:
    t(col[0] + 8, y + 16, name, 10, "KRB", INK)
    yy = y + 32
    for ln in desc.split("\n"):
        t(col[0] + 8, yy, ln, 8.8, "KR", DIM)
        yy += 13.5
    t(col[1] + 8, y + 16, qty, 9.5, "KR", INK)
    rt(col[3] - 8, y + 16, amt, 10.5, "KRB", INK)
    y = yy + 6
    hr(y - 4)

hr(y)

# ── 합계
y += 22
t(col[1] + 8, y, "합계 (공급가액)", 9, "KRB", DIM)
rt(col[3] - 8, y, "990,000 원", 13, "KRB", ACC)
y += 16
t(col[1] + 8, y, "부가세·결제 조건", 8.5, "KR", DIM)
rt(col[3] - 8, y, "계약 시 협의", 8.5, "KR", DIM)

# ── 옵션
y += 30
t(M, y, "선택 사항", 10, "KRB", INK)
hr(y + 6)
y += 22
opts = [
    ("시세 연동 없는 화면 전용 간단 버전", "590,000 원"),
    ("유지·관리 (시세 점검, 문구·화면 수정 등)", "월 50,000 원"),
    ("브랜드 로고·색·문구 정리(브랜드 킷)", "별도 견적"),
]
for k, v in opts:
    t(M + 4, y, "· " + k, 9.3, "KR", INK)
    rt(W - M - 4, y, v, 9.3, "KR", INK)
    y += 16

# ── 조건
y += 16
t(M, y, "진행 조건", 10, "KRB", INK)
hr(y + 6)
y += 22
conds = [
    ("제작 기간", "착수 후 5영업일 (자료 전달 기준)"),
    ("수정", "완성 후 3회까지 포함"),
    ("하자 보수", "인도 후 30일"),
    ("결제", "계약금 50% / 완성 후 50%"),
    ("견적 유효", "발행일로부터 30일"),
]
for k, v in conds:
    t(M + 4, y, k, 9, "KR", DIM)
    t(M + 86, y, v, 9.3, "KR", INK)
    y += 15

# ── 비고
y += 14
page.draw_rect(fitz.Rect(M, y, W - M, y + 54), color=None, fill=(0.97, 0.977, 0.985))
t(M + 12, y + 18, "비고", 9, "KRB", DIM)
t(M + 48, y + 18, "첫 고객 기준가입니다. 정식가는 990,000원 → 1,490,000원 선이며,", 8.8, "KR", INK)
t(M + 48, y + 33, "범위·일정에 따라 조정됩니다. 최종 견적과 계약은 박현욱 본부장 확인 후 확정됩니다.", 8.8, "KR", INK)
t(M + 48, y + 48, "할인·추가 조건은 대표 확인이 필요합니다.", 8.8, "KR", DIM)

# ── 푸터
hr(H - 74)
t(M, H - 54, "PARIS STUDIO  ·  파리(PARIS)", 9, "KRB", INK)
t(M, H - 38, "박현욱 본부장  ·  010-8182-3375  ·  pariscafelive@gmail.com", 8.8, "KR", DIM)
rt(W - M, H - 54, "영업 문의  손문희 이사", 8.8, "KR", INK)
rt(W - M, H - 38, "010-5595-1463", 8.8, "KR", DIM)

doc.save(PDF, garbage=3, deflate=True)
print(PDF)
