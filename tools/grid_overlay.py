# grid_overlay.py —— 给截图叠加 5%/10% 网格（带百分比标注），用于人工读取武器包围盒
# 用法: python tools/grid_overlay.py <in.png> <out.png> [step_pct]
import sys
from PIL import Image, ImageDraw, ImageFont

inp, outp = sys.argv[1], sys.argv[2]
step = float(sys.argv[3]) if len(sys.argv) > 3 else 5.0
im = Image.open(inp).convert('RGB')
W, H = im.size
d = ImageDraw.Draw(im, 'RGBA')
try:
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', max(12, W // 100))
except Exception:
    font = ImageFont.load_default()
fs = max(12, W // 100)

def line(x0, y0, x1, y1, col, w=1):
    d.line([(x0, y0), (x1, y1)], fill=col, width=w)

# vertical lines (x %)
p = 0.0
while p <= 100.001:
    x = int(round(p / 100 * W))
    major = abs(p / 10 - round(p / 10)) < 1e-6
    col = (255, 255, 0, 170) if major else (255, 255, 0, 70)
    line(x, 0, x, H, col, 2 if major else 1)
    if major:
        d.rectangle([x + 2, 2, x + 2 + fs * 3, 2 + fs + 4], fill=(0, 0, 0, 180))
        d.text((x + 4, 2), '%d%%' % round(p), fill=(255, 255, 0), font=font)
        d.rectangle([x + 2, H - fs - 6, x + 2 + fs * 3, H - 2], fill=(0, 0, 0, 180))
        d.text((x + 4, H - fs - 4), '%d%%' % round(p), fill=(255, 255, 0), font=font)
    p += step
# horizontal lines (y %)
p = 0.0
while p <= 100.001:
    y = int(round(p / 100 * H))
    major = abs(p / 10 - round(p / 10)) < 1e-6
    col = (0, 255, 255, 170) if major else (0, 255, 255, 70)
    line(0, y, W, y, col, 2 if major else 1)
    if major:
        d.rectangle([2, y + 2, 2 + fs * 3, y + 2 + fs + 4], fill=(0, 0, 0, 180))
        d.text((4, y + 2), '%d%%' % round(p), fill=(0, 255, 255), font=font)
        d.rectangle([W - fs * 3 - 6, y + 2, W - 2, y + 2 + fs + 4], fill=(0, 0, 0, 180))
        d.text((W - fs * 3 - 4, y + 2), '%d%%' % round(p), fill=(0, 255, 255), font=font)
    p += step
im.save(outp)
print('saved', outp, im.size)