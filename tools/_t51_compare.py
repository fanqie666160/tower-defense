# -*- coding: utf-8 -*-
"""T51 短弓持弓左手腕姿态：改前(T50) / 改后(T51) 对比图（满拉 u=0.95）"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"E:\游戏开发区\02_塔防原型_浏览器版\验收输出"
T50 = os.path.join(ROOT, "T50_短弓持握重做")
T51 = os.path.join(ROOT, "T51_短弓左手腕姿态")

# (标签, 改前路径, 改后路径, 是否裁手部区域)
ROWS = [
    ("改前 · 满拉（T50）：手背朝镜头、手腕折成直角（腕弯 69.8°）",
     "改后 · 满拉（T51）：掌心朝右贴握把、手轴顺前臂朝前（腕弯 25.0°）",
     os.path.join(T50, "T50_http_u095_fp.png"), os.path.join(T51, "T51_http_u095_fp.png"), None),
    ("改前 · 左手特写（T50_u095_fpL）：手背/拳背对着射手，腕子像折了 90°",
     "改后 · 左手特写（T51_u095_fpL）：掌心贴握把左侧，四指绕到握把前方",
     os.path.join(T50, "T50_u095_fpL.jpg"), os.path.join(T51, "T51_u095_fpL.jpg"), None),
    ("改前 · 第一人称手部区域放大（同一裁切框）",
     "改后 · 第一人称手部区域放大（同一裁切框）",
     os.path.join(T50, "T50_http_u095_fp.png"), os.path.join(T51, "T51_http_u095_fp.png"), (430, 500, 1110, 925)),
]

W, H, BAR, GAP = 800, 500, 40, 12
font = None
for fp in [r"C:\Windows\Fonts\msyhbd.ttc", r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf"]:
    if os.path.exists(fp):
        font = ImageFont.truetype(fp, 20)
        break
if font is None:
    font = ImageFont.load_default()

canvas = Image.new("RGB", (W * 2 + GAP * 3, (H + BAR + GAP) * len(ROWS) + GAP), (18, 20, 26))
draw = ImageDraw.Draw(canvas)
for r, (lb, la, pa, pb, crop) in enumerate(ROWS):
    for c, (label, path) in enumerate([(lb, pa), (la, pb)]):
        x0 = GAP + c * (W + GAP)
        y0 = GAP + r * (H + BAR + GAP)
        draw.rectangle([x0, y0, x0 + W, y0 + BAR], fill=(32, 38, 52))
        draw.text((x0 + 12, y0 + 8), label, font=font, fill=(235, 240, 250))
        im = Image.open(path).convert("RGB")
        if crop:
            im = im.crop(crop)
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

dst = os.path.join(T51, "T51_对比_改前上_改后下.jpg")
canvas.save(dst, quality=92)
print("OK", dst, canvas.size)