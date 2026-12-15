# _t52_sheet.py —— 通用拼图：python tools\_t52_sheet.py out.jpg COLS CELLW img1 img2 ...
import sys
from PIL import Image, ImageDraw
out, cols, cellw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = sys.argv[4:]
ih = int(cellw * 1000 / 1600)
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * cellw, rows * ih), (18, 18, 18))
d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    try:
        im = Image.open(f).convert('RGB').resize((cellw, ih), Image.LANCZOS)
    except Exception as e:
        print('skip', f, e); continue
    x, y = (i % cols) * cellw, (i // cols) * ih
    sheet.paste(im, (x, y))
    lab = f.replace('\\', '/').split('/')[-1].rsplit('.', 1)[0]
    d.rectangle([x, y, x + 9 * len(lab) + 8, y + 16], fill=(0, 0, 0))
    d.text((x + 4, y + 2), lab, fill=(255, 230, 120))
sheet.save(out, quality=88)
print('SHEET', out, sheet.size)