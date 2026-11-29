#!/usr/bin/env python3
"""파리 스튜디오 — 무료 진단 OG 카드(1200×630).

카카오톡 미리보기가 허옇게 뜨지 않도록 /diagnose/ 의 og:image 로 쓴다.
점수는 링크마다 달라지므로 그림에는 넣지 않고 '100점 만점'이라는 틀만 보여 준다.
실행: python3 tools/make_diagnose_og.py
"""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 1200, 630
SANS = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf'
SERIF = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.otf'


def mixer(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def bg():
    im = Image.new('RGB', (W, H), (250, 247, 243))
    d = ImageDraw.Draw(im)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=mixer((253, 250, 246), (244, 234, 226), y / H))
    im = im.convert('RGBA')
    g1 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(g1).ellipse([-320, H - 260, 560, H + 320], fill=(198, 96, 126, 110))
    im = Image.alpha_composite(im, g1.filter(ImageFilter.GaussianBlur(110)))
    g2 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(g2).ellipse([W - 520, -300, W + 220, 260], fill=(150, 194, 182, 60))
    im = Image.alpha_composite(im, g2.filter(ImageFilter.GaussianBlur(120)))
    return im.convert('RGB')


def mark(im):
    """오른쪽 위 파리 로고(다른 OG 카드와 같은 모양)."""
    d = ImageDraw.Draw(im)
    x0, y0, s = W - 158, 60, 92
    for i in range(10, 0, -1):
        d.rounded_rectangle([x0 - i, y0 - i + 8, x0 + s + i, y0 + s + i],
                            radius=26 + i, fill=mixer((250, 247, 243), (170, 80, 110), 0.07 * i))
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s], radius=26, fill=(143, 65, 98))
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s - 6], radius=26, fill=(180, 87, 122))
    f = ImageFont.truetype(SERIF, 58)
    tw = d.textlength('P', font=f)
    d.text((x0 + (s - tw) / 2, y0 + 12), 'P', font=f, fill=(251, 244, 234))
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


def score_badge(im):
    """오른쪽 — 100점 만점 게이지 카드. 링크마다 점수가 다르므로 숫자는 틀만 보여 준다."""
    d = ImageDraw.Draw(im)
    x, y, w, h = 716, 168, 404, 250
    for i in range(12, 0, -1):
        d.rounded_rectangle([x - i, y - i + 10, x + w + i, y + h + i], radius=30 + i,
                            fill=mixer((250, 247, 243), (150, 80, 108), 0.035 * i))
    d.rounded_rectangle([x, y, x + w, y + h], radius=30, fill=(255, 253, 248), outline=(240, 224, 214), width=2)

    fs = ImageFont.truetype(SANS, 22)
    fn = ImageFont.truetype(SANS, 66)
    fu = ImageFont.truetype(SANS, 22)
    fl = ImageFont.truetype(SANS, 17)
    pad = 34

    d.text((x + pad, y + 26), '무료 진단 점수', font=fs, fill=(140, 92, 106))
    d.text((x + pad - 2, y + 62), '100', font=fn, fill=(143, 65, 98))
    nu = d.textlength('100', font=fn)
    d.text((x + pad + nu + 6, y + 108), '/ 100점', font=fu, fill=(122, 100, 112))

    # 게이지 — 100점 만점 눈금. 실제 점수를 흉내내지 않도록 반쯤만 칠한다.
    gx0, gx1, gy = x + pad, x + w - pad, y + 168
    d.rounded_rectangle([gx0, gy, gx1, gy + 10], radius=5, fill=(242, 231, 223))
    d.rounded_rectangle([gx0, gy, gx0 + (gx1 - gx0) * 0.55, gy + 10], radius=5, fill=(198, 120, 148))
    for i, lab in enumerate(['0', '50', '100']):
        tw = d.textlength(lab, font=fl)
        px = gx0 + (gx1 - gx0) * (i / 2) - (tw / 2 if i == 1 else (tw if i == 2 else 0))
        d.text((px, gy + 18), lab, font=fl, fill=(163, 143, 152))
    return im


def main():
    im = bg()
    im = mark(im)
    im = score_badge(im)
    d = ImageDraw.Draw(im)
    fk = ImageFont.truetype(SANS, 24)
    ft = ImageFont.truetype(SANS, 74)
    fs = ImageFont.truetype(SANS, 28)
    fu = ImageFont.truetype(SERIF, 24)

    d.text((72, 92), 'H O M E P A G E   C H E C K  ·  무 료', font=fk, fill=(176, 84, 112))
    y = 142
    for ln in wrap(d, '홈페이지 무료 진단', ft, 600):
        d.text((72, y), ln, font=ft, fill=(44, 38, 48))
        y += 88
    y += 12
    for ln in wrap(d, '주소만 넣으면 100점 만점으로', fs, 600)[:2]:
        d.text((74, y), ln, font=fs, fill=(108, 98, 110))
        y += 40
    for ln in wrap(d, '네 가지를 봐 드려요.', fs, 600)[:2]:
        d.text((74, y), ln, font=fs, fill=(108, 98, 110))
        y += 40

    d.rounded_rectangle([74, H - 122, 268, H - 116], radius=3, fill=(190, 96, 126))
    d.text((74, H - 96), 'whp3569.github.io/jiyu-keycap-studio/diagnose/', font=fu, fill=(140, 92, 106))

    out_png = os.path.join(ROOT, 'assets', 'og', 'diagnose.png')
    out_jpg = os.path.join(ROOT, 'assets', 'og', 'diagnose.jpg')
    im.save(out_png, optimize=True)
    im.save(out_jpg, quality=88, optimize=True)
    print('wrote', out_png, out_jpg)


if __name__ == '__main__':
    main()
