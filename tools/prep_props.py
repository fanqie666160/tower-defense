# -*- coding: utf-8 -*-
"""prep_props.py — 第二轮：把 F 盘素材库的 ambientCG 1K PBR 贴图压成 512 的 albedo/normal/rough
用法: python tools/prep_props.py [素材库根目录]
  默认素材库 = F:/DEEPSEEK/07-素材库/贴图（盘符变了就传参）
输出: assets/tex/props/{metalDark,metalBright,wood,leather,fabric}/{albedo,normal,rough}.jpg
      + 验收输出/场景美化/round2/props_textures_preview.jpg（预览拼图）
源素材（ambientCG, CC0 1.0）:
  Metal046B -> metalDark（黑旧金属：护甲/枪钢/铁箍/火盆）
  Metal049A -> metalBright（亮银金属：刀刃/黄铜件）
  Planks037A -> wood（木板：木箱/木桶/木料）
  Leather037 -> leather（皮革：手套/皮革件）
  Fabric083 -> fabric（灰色织物：作战服袖/布面）
"""
import os, sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else r'F:/DEEPSEEK/07-素材库/贴图'
OUT = os.path.join(ROOT, 'assets', 'tex', 'props')

SETS = [
    ('metalDark', 'Metal046B'),
    ('metalBright', 'Metal049A'),
    ('wood', 'Planks037A'),
    ('leather', 'Leather037'),
    ('fabric', 'Fabric083'),
]
SIZE = 512

def main():
    os.makedirs(OUT, exist_ok=True)
    for name, asset in SETS:
        sdir = os.path.join(SRC, asset)
        if not os.path.isdir(sdir):
            raise SystemExit('缺少素材目录: ' + sdir)
        d = os.path.join(OUT, name)
        os.makedirs(d, exist_ok=True)
        col = Image.open(os.path.join(sdir, asset + '_1K-JPG_Color.jpg')).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)
        col.save(os.path.join(d, 'albedo.jpg'), quality=88, subsampling=0)
        nrm = Image.open(os.path.join(sdir, asset + '_1K-JPG_NormalGL.jpg')).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)
        nrm.save(os.path.join(d, 'normal.jpg'), quality=90, subsampling=0)
        rough = Image.open(os.path.join(sdir, asset + '_1K-JPG_Roughness.jpg')).convert('L').resize((SIZE, SIZE), Image.LANCZOS)
        rough.save(os.path.join(d, 'rough.jpg'), quality=86)
        alb = np.asarray(col).astype(np.float32) / 255.0
        lin = np.where(alb <= 0.04045, alb / 12.92, ((alb + 0.055) / 1.055) ** 2.4)
        lum = (0.2126 * lin[:, :, 0] + 0.7152 * lin[:, :, 1] + 0.0722 * lin[:, :, 2]).mean()
        print('%-11s <- %-10s albedo-sRGB=%s linear-lum=%.3f rough=%.2f' % (
            name, asset, np.round(alb.reshape(-1, 3).mean(0), 3).tolist(), lum,
            np.asarray(rough).astype(np.float32).mean() / 255.0))

    # 预览拼图：每套 albedo + normal 并排
    prev = Image.new('RGB', (SIZE * 2, SIZE * len(SETS)), (18, 20, 24))
    for i, (name, _) in enumerate(SETS):
        prev.paste(Image.open(os.path.join(OUT, name, 'albedo.jpg')), (0, i * SIZE))
        prev.paste(Image.open(os.path.join(OUT, name, 'normal.jpg')), (SIZE, i * SIZE))
    pdir = os.path.join(ROOT, '验收输出', '场景美化', 'round2')
    os.makedirs(pdir, exist_ok=True)
    prev.save(os.path.join(pdir, 'props_textures_preview.jpg'), quality=86)
    print('preview ->', os.path.join(pdir, 'props_textures_preview.jpg'))

if __name__ == '__main__':
    main()