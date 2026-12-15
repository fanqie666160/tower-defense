# -*- coding: utf-8 -*-
"""T50 短弓持握重做：改前 / 改后 对比图（待机 + 满拉）"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = r"E:\游戏开发区\02_塔防原型_浏览器版\验收输出\T50_短弓持握重做"
TMP = os.path.join(os.environ["TEMP"], "bow_views")
USER_SHOT = r"C:\Users\3510805147\AppData\Local\Doubao\User Data\ClipboardTemp\f32e602f-d2b8-4a34-bc16-a089a3939a50.png"

CELLS = [
    ("改前 · 待机（用户截图：弦预拉开、双手挤在弓把）", USER_SHOT),
    ("改后 · 待机（弦是一条直线、左手单手持弓）", os.path.join(OUT, "T50_u000_fp.png")),
    ("改前 · 满拉（弦在弓的远侧、右手也贴在弓把上）", os.path.join(TMP, "bow0_u095_fp.png")),
    ("改后 · 满拉（左手伸直持弓、右手把弦拉到右下近脸）", os.path.join(OUT, "T50_u095_fp.png")),
]

W, H, BAR = 800, 500, 40
font = None
for fp in [r"C:\Windows\Fonts\msyhbd.ttc", r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf"]:
    if os.path.exists(fp):
        font = ImageFont.truetype(fp, 22)
        break
if font is None:
    font = ImageFont.load_default()

canvas = Image.new("RGB", (W * 2 + 12, (H + BAR) * 2 + 12), (18, 20, 26))
draw = ImageDraw.Draw(canvas)
for i, (label, path) in enumerate(CELLS):
    col, row = i % 2, i // 2
    x0 = col * (W + 12)
    y0 = row * (H + BAR + 12)
    draw.rectangle([x0, y0, x0 + W, y0 + BAR], fill=(32, 38, 52))
    draw.text((x0 + 12, y0 + 7), label, font=font, fill=(235, 240, 250))
    im = Image.open(path).convert("RGB")
    # 统一裁成 16:10 再缩放，保证两张图视角一致
    tw, th = im.size
    target = W / H
    if tw / th > target:
        nw = int(th * target)
        im = im.crop(((tw - nw) // 2, 0, (tw - nw) // 2 + nw, th))
    else:
        nh = int(tw / target)
        im = im.crop((0, (th - nh) // 2, tw, (th - nh) // 2 + nh))
    im = im.resize((W, H), Image.LANCZOS)
    canvas.paste(im, (x0, y0 + BAR))

dst = os.path.join(OUT, "T50_对比_改前左_改后右.jpg")
canvas.save(dst, quality=92)
print("OK", dst, canvas.size)
