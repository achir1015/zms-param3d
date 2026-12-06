"""產生程式圖示：web/assets/icon.png（1024）、icon-256／180／512、packaging/icon.ico。

資料助秘系列的圓角方塊（這套用青綠色），中間是等角立體方塊＋尺寸標註、齒輪、參數滑桿，
上方「參數化建模」標題列，左下角「資料助秘」標籤。字型 tools/fonts/NotoSansTC-VF.ttf（思源黑體，OFL）。
"""
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 1024


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def font(size, weight="Black"):
    for p in (os.path.join(HERE, "tools", "fonts", "NotoSansTC-VF.ttf"), r"C:\Windows\Fonts\msjhbd.ttc"):
        try:
            f = ImageFont.truetype(p, size)
            try:
                f.set_variation_by_name(weight)
            except Exception:
                pass
            return f
        except Exception:
            continue
    return ImageFont.load_default()


def shadow(img, draw_fn, blur=16, alpha=110, offset=(8, 14)):
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(sh), offset, (0, 20, 60, alpha))
    return Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(blur)))


def main():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        gd.line([(0, y), (S, y)], fill=lerp((45, 212, 191), (8, 70, 92), y / S) + (255,))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], radius=220, fill=255)
    img.paste(grad, (0, 0), mask)
    gloss = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(gloss).ellipse([-200, -520, S + 200, 420], fill=(255, 255, 255, 40))
    img = Image.alpha_composite(img, Image.composite(gloss, Image.new("RGBA", (S, S)), mask))
    import math

    # 立體方塊（等角視圖）：上、左、右三面
    cx, cy, a = 450, 560, 230
    c30, s30 = math.cos(math.pi / 6) * a, math.sin(math.pi / 6) * a
    top = [(cx, cy - a), (cx + c30, cy - a + s30), (cx, cy - a + 2 * s30), (cx - c30, cy - a + s30)]
    left = [(cx - c30, cy - a + s30), (cx, cy - a + 2 * s30), (cx, cy + 2 * s30), (cx - c30, cy + s30)]
    right = [(cx, cy - a + 2 * s30), (cx + c30, cy - a + s30), (cx + c30, cy + s30), (cx, cy + 2 * s30)]
    img = shadow(img, lambda dd, o, f: dd.polygon([(x + o[0] + 10, y + o[1] + 10) for x, y in top + right[2:] + left[2:]], fill=f), blur=24)
    d = ImageDraw.Draw(img)
    d.polygon(top, fill=(255, 214, 102, 255))
    d.polygon(left, fill=(255, 159, 67, 255))
    d.polygon(right, fill=(238, 108, 77, 255))
    for poly in (top, left, right):
        d.line(poly + [poly[0]], fill=(255, 255, 255, 255), width=7, joint="curve")
    # 方塊上的網格線（參數化的感覺）
    for t in (1 / 3, 2 / 3):
        p0 = (left[0][0] + (left[3][0] - left[0][0]) * t, left[0][1] + (left[3][1] - left[0][1]) * t)
        p1 = (left[1][0] + (left[2][0] - left[1][0]) * t, left[1][1] + (left[2][1] - left[1][1]) * t)
        d.line([p0, p1], fill=(255, 255, 255, 120), width=4)
        q0 = (right[0][0] + (right[3][0] - right[0][0]) * t, right[0][1] + (right[3][1] - right[0][1]) * t)
        q1 = (right[1][0] + (right[2][0] - right[1][0]) * t, right[1][1] + (right[2][1] - right[1][1]) * t)
        d.line([q0, q1], fill=(255, 255, 255, 120), width=4)
    # 尺寸標註（左下邊）：箭頭＋數字
    ox, oy = -46, 27
    A, B = (left[3][0] + ox, left[3][1] + oy), (left[2][0] + ox, left[2][1] + oy)
    d.line([A, B], fill=(255, 255, 255, 255), width=6)
    for P, Q in ((A, B), (B, A)):
        ang = math.atan2(Q[1] - P[1], Q[0] - P[0])
        d.polygon([P, (P[0] + 34 * math.cos(ang + 0.45), P[1] + 34 * math.sin(ang + 0.45)), (P[0] + 34 * math.cos(ang - 0.45), P[1] + 34 * math.sin(ang - 0.45))], fill=(255, 255, 255, 255))
    d.line([left[3], A], fill=(255, 255, 255, 200), width=4)
    d.line([left[2], B], fill=(255, 255, 255, 200), width=4)
    # 齒輪（右上）
    gx, gy, R, r = 760, 400, 120, 92
    pts = []
    n = 12
    for i in range(n * 4):
        ang = i * math.pi * 2 / (n * 4)
        rr = R if (i % 4) in (1, 2) else r
        pts.append((gx + rr * math.cos(ang), gy + rr * math.sin(ang)))
    img = shadow(img, lambda dd, o, f: dd.polygon([(x + o[0], y + o[1]) for x, y in pts], fill=f), blur=16)
    d = ImageDraw.Draw(img)
    d.polygon(pts, fill=(226, 232, 240, 255))
    d.ellipse([gx - 70, gy - 70, gx + 70, gy + 70], fill=(148, 163, 184, 255))
    d.ellipse([gx - 34, gy - 34, gx + 34, gy + 34], fill=(8, 70, 92, 255))
    # 參數滑桿（右下）
    for k, (val, col) in enumerate(((0.7, (45, 212, 191)), (0.4, (255, 214, 102)))):
        y0 = 650 + k * 92
        d.rounded_rectangle([700, y0 - 12, 900, y0 + 12], radius=12, fill=(255, 255, 255, 110))
        d.rounded_rectangle([700, y0 - 12, 700 + int(200 * val), y0 + 12], radius=12, fill=col + (255,))
        kx = 700 + int(200 * val)
        d.ellipse([kx - 30, y0 - 30, kx + 30, y0 + 30], fill=(255, 255, 255, 255), outline=col + (255,), width=8)

    # 標題列
    img = shadow(img, lambda dd, o, f: dd.rounded_rectangle([150 + o[0], 96 + o[1], 874 + o[0], 236 + o[1]], radius=50, fill=f), blur=14, alpha=90)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([150, 96, 874, 236], radius=50, fill=(6, 60, 78, 255), outline=(153, 246, 228, 255), width=6)
    d.text((512, 162), "參數化建模", font=font(96), fill=(255, 255, 255, 255), anchor="mm")
    # 左下「資料助秘」
    d.rounded_rectangle([96, 880, 470, 960], radius=34, fill=(255, 255, 255, 240))
    d.text((283, 919), "資料助秘", font=font(54), fill=(8, 90, 110, 255), anchor="mm")

    out = os.path.join(HERE, "web", "assets")
    os.makedirs(out, exist_ok=True)
    img.save(os.path.join(out, "icon.png"))
    for n in (512, 256, 192, 180, 57):
        img.resize((n, n), Image.LANCZOS).save(os.path.join(out, "icon-%d.png" % n))
    os.makedirs(os.path.join(HERE, "packaging"), exist_ok=True)
    img.save(os.path.join(HERE, "packaging", "icon.ico"), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    # 手機：Android 各解析度、iOS App 圖示（不能有透明 → 鋪滿底色）、iOS 線上安裝頁
    sq = Image.new("RGBA", img.size, img.getpixel((img.width // 2, 40)))
    sq.alpha_composite(img)
    sq = sq.convert("RGB")
    for dname, n in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        dd = os.path.join(HERE, "android", "res", "mipmap-" + dname)
        os.makedirs(dd, exist_ok=True)
        img.resize((n, n), Image.LANCZOS).save(os.path.join(dd, "ic_launcher.png"))
    ios = os.path.join(HERE, "ios", "ZMSParamModel", "Assets.xcassets", "AppIcon.appiconset", "icon-1024.png")
    if os.path.isdir(os.path.dirname(ios)):
        sq.resize((1024, 1024), Image.LANCZOS).save(ios)
    di = os.path.join(HERE, "docs", "ios")
    if os.path.isdir(di):
        for n in (512, 180, 57):
            sq.resize((n, n), Image.LANCZOS).save(os.path.join(di, "icon-%d.png" % n))
    print("ok")


if __name__ == "__main__":
    main()
