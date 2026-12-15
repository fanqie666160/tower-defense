# -*- coding: utf-8 -*-
"""prep_pbr.py — 把 ambientCG 的 1K-JPG PBR 贴图整理成游戏用的 albedo/normal/rough 三张图。
用法: python tools/prep_pbr.py <解压后的素材临时目录>
输出: assets/tex/wall/*.jpg (Bricks066)、assets/tex/floor/*.jpg (PavingStones142)
"""
import os, sys, shutil
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get('TEMP', '.'), 'td_assets')
OUT = os.path.join(ROOT, 'assets', 'tex')

SETS = [
    ('wall', 'Bricks066'),
    ('floor', 'PavingStones142'),
]

def load_gray(p, size):
    im = Image.open(p).convert('RGB').resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255.0

def main():
    os.makedirs(OUT, exist_ok=True)
    for name, asset in SETS:
        sdir = os.path.join(SRC, asset + '_1K-JPG')
        if not os.path.isdir(sdir):
            sdir = os.path.join(SRC, asset)
        d = os.path.join(OUT, name)
        os.makedirs(d, exist_ok=True)
        color = np.asarray(Image.open(os.path.join(sdir, asset + '_1K-JPG_Color.jpg')).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255.0
        ao = load_gray(os.path.join(sdir, asset + '_1K-JPG_AmbientOcclusion.jpg'), 1024)
        rough = load_gray(os.path.join(sdir, asset + '_1K-JPG_Roughness.jpg'), 1024)[:, :, 0]
        nrm = np.asarray(Image.open(os.path.join(sdir, asset + '_1K-JPG_NormalGL.jpg')).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255.0

        # AO 乘进 albedo（AO 下限 0.45，避免砖缝死黑），并整体提亮 8% 抵消压暗
        ao3 = np.clip(ao[:, :, 0] * 0.80 + 0.20, 0.45, 1.0)[:, :, None]
        alb = np.clip(color * ao3 * 1.08, 0, 1)

        def lin(x):
            return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)

        lum = (0.2126 * lin(alb)[:, :, 0] + 0.7152 * lin(alb)[:, :, 1] + 0.0722 * lin(alb)[:, :, 2]).mean()
        print('%-6s albedo-sRGB mean=%s  linear-lum=%.3f  rough mean=%.2f' % (
            name, np.round(color.reshape(-1, 3).mean(0), 3).tolist(), lum, rough.mean()))

        Image.fromarray((alb * 255 + 0.5).astype(np.uint8)).save(os.path.join(d, 'albedo.jpg'), quality=90, subsampling=0)
        Image.fromarray((nrm * 255 + 0.5).astype(np.uint8)).save(os.path.join(d, 'normal.jpg'), quality=92, subsampling=0)
        r8 = (np.clip(rough, 0, 1) * 255 + 0.5).astype(np.uint8)
        Image.fromarray(np.dstack([r8, r8, r8])).save(os.path.join(d, 'rough.jpg'), quality=88)
        for f in ('albedo.jpg', 'normal.jpg', 'rough.jpg'):
            print('   %s/%s  %d B' % (name, f, os.path.getsize(os.path.join(d, f))))

    # 预览拼图（给验收报告看）: 上行 wall albedo / wall normal，下行 floor albedo / floor normal
    prev = Image.new('RGB', (1024, 1024), (20, 22, 26))
    for i, name in enumerate(['wall', 'floor']):
        a = Image.open(os.path.join(OUT, name, 'albedo.jpg')).resize((512, 512), Image.LANCZOS)
        n = Image.open(os.path.join(OUT, name, 'normal.jpg')).resize((512, 512), Image.LANCZOS)
        prev.paste(a, (0, i * 512)); prev.paste(n, (512, i * 512))
    pdir = os.path.join(ROOT, '验收输出', '场景美化')
    os.makedirs(pdir, exist_ok=True)
    prev.save(os.path.join(pdir, 'pbr_textures_preview.jpg'), quality=88)

if __name__ == '__main__':
    main()