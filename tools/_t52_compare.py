# _t52_compare.py <outDir> <beforeDir> <afterDir>
# 生成 4 把武器改前/改后对比图：
#   T52_对比_<wid>_改前上_改后下.jpg   —— fp 第一人称全景（上=改前，下=改后）
#   T52_特写对比_<wid>.jpg             —— 左上/右上 = 改前 fpL/fpR，左下/右下 = 改后 fpL/fpR
import sys, os
from PIL import Image, ImageDraw, ImageFont

out, bd, ad = sys.argv[1:4]
W = ['dagger', 'longsword', 'staff', 'chainsaw']
CN = {'dagger': '匕首', 'longsword': '长剑', 'staff': '法杖', 'chainsaw': '链锯'}
try:
    F1 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 30)
    F2 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 22)
except Exception:
    F1 = F2 = ImageFont.load_default()

def tag(im, text, xy=(12, 10)):
    d = ImageDraw.Draw(im)
    w = int(d.textlength(text, font=F1)) + 24
    d.rectangle([xy[0], xy[1], xy[0] + w, xy[1] + 46], fill=(0, 0, 0))
    d.text((xy[0] + 12, xy[1] + 6), text, fill=(255, 220, 90), font=F1)
    return im

for wid in W:
    # 1) fp 全景 上/下
    b = Image.open(os.path.join(bd, wid + '_cur_fp.png')).convert('RGB')
    a = Image.open(os.path.join(ad, 'T52_http_' + wid + '_fp.png')).convert('RGB')
    CW = 1200; CH = int(CW * 1000 / 1600)
    im = Image.new('RGB', (CW, CH * 2), (0, 0, 0))
    bb = b.resize((CW, CH), Image.LANCZOS); aa = a.resize((CW, CH), Image.LANCZOS)
    tag(bb, '改前 · %s 握姿' % CN[wid]); tag(aa, '改后 · %s 握姿' % CN[wid])
    im.paste(bb, (0, 0)); im.paste(aa, (0, CH))
    im.save(os.path.join(out, 'T52_对比_%s_改前上_改后下.jpg' % wid), quality=90)
    # 2) 特写 2x2
    CW2 = 800; CH2 = int(CW2 * 1000 / 1600)
    im2 = Image.new('RGB', (CW2 * 2, CH2 * 2), (0, 0, 0))
    cells = [
        (os.path.join(bd, wid + '_cur_fpL.jpg'), '改前 · 左手特写'),
        (os.path.join(bd, wid + '_cur_fpR.jpg'), '改前 · 右手特写'),
        (os.path.join(ad, 'T52_http_' + wid + '_fpL.jpg'), '改后 · 左手特写'),
        (os.path.join(ad, 'T52_http_' + wid + '_fpR.jpg'), '改后 · 右手特写'),
    ]
    for i, (p, t) in enumerate(cells):
        c = Image.open(p).convert('RGB').resize((CW2, CH2), Image.LANCZOS)
        tag(c, t, (10, 8))
        im2.paste(c, ((i % 2) * CW2, (i // 2) * CH2))
    im2.save(os.path.join(out, 'T52_特写对比_%s.jpg' % wid), quality=90)
    print('OK', wid)