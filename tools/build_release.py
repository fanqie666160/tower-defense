# -*- coding: utf-8 -*-
"""T49: 重打「整合包」zip —— 把当前工程打成可直接双击 index.html 的整合包。
用法: python tools/build_release.py
输出: 提交包/双人肉鸽塔防_整合包.zip（旧 双人肉鸽塔防_源码包.zip 会被删除）
"""
import os, sys, zipfile, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT_DIR = os.path.join(ROOT, '提交包')
OUT = os.path.join(OUT_DIR, '双人肉鸽塔防_整合包.zip')
OLD = os.path.join(OUT_DIR, '双人肉鸽塔防_源码包.zip')

ROOT_FILES = ['index.html', 'style.css', '打开游戏.bat', '一键联机测试.bat', '一键跨电脑主机.bat',
              '工程说明.md', '更新日志.md', '军械库界面规格文档.md']
FROM_SUBMIT = ['运行说明.md', '作品说明.md']          # 提交包/xxx.md → zip 根
DIRS = ['css', 'js', 'lib', 'server', 'tools', 'assets']

# 不进包（开发源文件 / 旧备份 / 运行时用不到的大件）
EXCLUDE_REL = {
    'js/glbpack.bak.js',                 # 旧备份 14.7MB
    'lib/postfx_src',                    # 后处理构建源码（85 文件；构建产物 postfx.global.js 在包内）
    'assets/hand',                       # 5 × 17MB 手部源模型：运行时只作「步枪 GLB 失败」回退，且有程序化手兜底
    'assets/arms/ak74m/textures',        # ak74_arms.glb 已内嵌贴图，这 7 张是源贴图
    'assets/decor/brazier.glb',          # 代码未引用
    'assets/boss/boss_full.glb', 'assets/boss/boss_low.glb', 'assets/boss/boss_white.glb',   # 旧变体，js 未引用
}


def excluded(rel):
    for ex in EXCLUDE_REL:
        if rel == ex or rel.startswith(ex + '/'):
            return True
    return False


def main():
    items = []   # (abs_path, arcname)
    for f in ROOT_FILES:
        p = os.path.join(ROOT, f)
        if not os.path.exists(p):
            print('[warn] missing ' + f); continue
        items.append((p, f))
    for f in FROM_SUBMIT:
        p = os.path.join(OUT_DIR, f)
        if os.path.exists(p):
            items.append((p, f))
    for d in DIRS:
        base = os.path.join(ROOT, d)
        for r, ds, fs in os.walk(base):
            ds.sort(); fs.sort()
            for fn in fs:
                ap = os.path.join(r, fn)
                rel = os.path.relpath(ap, ROOT).replace('\\', '/')
                if excluded(rel):
                    continue
                items.append((ap, rel))

    total = sum(os.path.getsize(a) for a, _ in items)
    print('files=%d  uncompressed=%.1f MB' % (len(items), total / 1e6))
    tmp = OUT + '.tmp'
    t0 = time.time()
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for ap, arc in items:
            z.write(ap, arc)
    os.replace(tmp, OUT)
    print('zip=%.1f MB  (%.1fs)  ->  %s' % (os.path.getsize(OUT) / 1e6, time.time() - t0, OUT))
    if os.path.exists(OLD):
        os.remove(OLD)
        print('removed stale: ' + os.path.basename(OLD))


if __name__ == '__main__':
    main()