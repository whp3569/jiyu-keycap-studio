#!/usr/bin/env python3
# 파리 스튜디오 — 게임별 OG 카드 (1200x630) 생성: 로즈 그라데이션 + 게임 이름 크게
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1200, 630
SANS = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf'
SERIF = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.otf'

GAMES = [
    ('omok',    '오목',        '한 기기에서 둘이 번갈아 두는 15×15 오목',   'BOARD'),
    ('yut',     '윷놀이',      '한 기기에서 2~4명, 윷을 던져 먼저 들어오기', 'BOARD'),
    ('ladder',  '사다리게임',  '이름만 넣으면 밥 사기가 정해지는 사다리',   'BOARD'),
    ('karaoke', '파리 노래방', '유튜브 반주로 한 곡, 설치 없이',            'MUSIC'),
    ('clover',  '파리 클로버', '키우는 클로버 다마고치',                    'PLAY'),
    ('keycap',  '말랑 키캡',   '누르면 말랑한 키캡 놀이',                   'PLAY'),
    ('piano',   '파리 피아노', '떨어지는 건반에 맞춰 두드리는 리듬 게임',   'MUSIC'),
    ('candy',   '마법 과자성', '아이랑 같이 푸는 방탈출',                   'PLAY'),
]

def mixer(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def bg():
    im = Image.new('RGB', (W, H), (250, 247, 243))
    d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=mixer((253, 250, 246), (244, 234, 226), t))
    im = im.convert('RGBA')
    # 아래 왼쪽 로즈 글로우
    g1 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(g1).ellipse([-300, H - 240, 520, H + 300], fill=(198, 96, 126, 120))
    g1 = g1.filter(ImageFilter.GaussianBlur(110))
    im = Image.alpha_composite(im, g1)
    # 위 오른쪽 연한 민트
    g2 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(g2).ellipse([W - 400, -280, W + 220, 220], fill=(150, 194, 182, 70))
    g2 = g2.filter(ImageFilter.GaussianBlur(120))
    im = Image.alpha_composite(im, g2)
    return im.convert('RGB')

def icon(im, ch='P'):
    d = ImageDraw.Draw(im)
    x0, y0, s = W - 150, 62, 92
    for i in range(10, 0, -1):
        d.rounded_rectangle([x0 - i, y0 - i + 8, x0 + s + i, y0 + s + i],
                            radius=26 + i, fill=mixer((250, 247, 243), (170, 80, 110), 0.07 * i))
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s], radius=26, fill=(184, 84, 115))
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s - 6], radius=26, fill=(196, 98, 128))
    f = ImageFont.truetype(SERIF, 58)
    tw = d.textlength(ch, font=f)
    d.text((x0 + (s - tw) / 2, y0 + 12), ch, font=f, fill=(255, 255, 255))
    return im

def wrap(d, text, font, maxw):
    lines, cur = [], ''
    for word in text.split(' '):
        t = (cur + ' ' + word).strip()
        if d.textlength(t, font=font) <= maxw:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines

def card(game, name, desc, kicker):
    im = bg()
    im = icon(im)
    d = ImageDraw.Draw(im)
    fk = ImageFont.truetype(SERIF, 26)
    ft = ImageFont.truetype(SANS, 78)
    fs = ImageFont.truetype(SANS, 30)
    fu = ImageFont.truetype(SERIF, 26)
    # kicker
    d.text((72, 96), ' '.join(kicker), font=fk, fill=(176, 84, 112))
    # 제목 (두 줄까지)
    lines = wrap(d, name, ft, W - 280)
    y = 168
    for ln in lines:
        d.text((72, y), ln, font=ft, fill=(44, 38, 48))
        y += 96
    # 밑줄 설명
    y += 8
    for ln in wrap(d, desc, fs, W - 320)[:2]:
        d.text((74, y), ln, font=fs, fill=(108, 98, 110))
        y += 44
    # 로즈 규칙 + 주소
    d.rounded_rectangle([74, H - 122, 268, H - 116], radius=3, fill=(190, 96, 126))
    d.text((74, H - 96), 'whp3569.github.io/jiyu-keycap-studio', font=fu, fill=(140, 92, 106))
    im.save('assets/og/%s.png' % game, optimize=True)
    im.save('assets/og/%s.jpg' % game, quality=88, optimize=True)
    return im

for g in GAMES:
    im = card(*g)
print('done', len(GAMES))
