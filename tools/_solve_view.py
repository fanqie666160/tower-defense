# _solve_view.py —— 主方案：以"虚拟眼位 eye→at"（模型局部空间）搜"拉远 + 侧看"的候选机位
# 输出：每个候选的 eye/at + 换算后的 RIFLE_FIT (pos, rot Euler XYZ, scale)，以及屏幕投影指标
import numpy as np, math, itertools, json

UP = np.array([0.0, 1.0, 0.0])

def norm(v):
    v = np.array(v, float); return v / np.linalg.norm(v)

def view_basis(eye, at):
    f = norm(at - eye)
    r = norm(np.cross(f, UP))
    u = norm(np.cross(r, f))
    return r, u, f

def proj_pts(eye, at, pts, fov=75.0, aspect=1.6):
    """返回 pts 的屏幕分数坐标 (fx, fy) ∈ [0..1]（fy 向下），以及相机深度 d"""
    r, u, f = view_basis(eye, at)
    t = math.tan(math.radians(fov / 2))
    out = []
    for p in np.atleast_2d(pts):
        q = np.array(p, float) - eye
        x, y, z = q @ r, q @ u, q @ f
        d = z
        if d <= 1e-4:
            out.append((9e9, 9e9, d)); continue
        nx = x / (d * t * aspect); ny = y / (d * t)
        out.append((nx * 0.5 + 0.5, 0.5 - ny * 0.5, d))
    return out

MZ = np.array([-0.063, 0.212, 1.978])          # 枪口（模型局部）
ELBOW = np.array([-0.18, 0.18, -0.43])         # 左肘开口（stitch 代码里的 TGT）
C0 = np.array([0.0, 0.08, 0.30])               # 枪身中心（瞄准基准）

def cam_from(theta, phi, d, beta, gamma, C=C0):
    """theta: 方位角(度)，从 +z 向 +x 量；phi: 仰角(度)；d: 距离；
    beta/gamma: 在'看向 C'的基础上把镜头朝向左右/上下偏转(度) → 枪在屏幕上反向移动"""
    th, ph = math.radians(theta), math.radians(phi)
    eye = C + d * np.array([math.cos(ph) * math.sin(th), math.sin(ph), math.cos(ph) * math.cos(th)])
    f0 = norm(C - eye)
    r0 = norm(np.cross(f0, UP)); u0 = norm(np.cross(r0, f0))
    # 把视线往右偏 beta → 物体往左移；往 beta=负数 → 物体右移
    f = norm(f0 + math.tan(math.radians(beta)) * r0 + math.tan(math.radians(gamma)) * u0)
    at = eye + f
    return eye, at

def metrics(eye, at):
    mz = proj_pts(eye, at, [MZ])[0]
    el = proj_pts(eye, at, [ELBOW])[0]
    # 沿轴线从枪口往后打点，找在屏内连续段的末端
    zs = np.arange(1.978, -0.83, -0.02)
    pts = np.array([[0.0, 0.08, z] for z in zs])
    pr = proj_pts(eye, at, pts)
    on = [(0 <= x <= 1 and 0 <= y <= 1 and d > 0.02) for (x, y, d) in pr]
    k = 0
    while k < len(on) and on[k]: k += 1
    zcut = float(zs[k - 1]) if k > 0 else 9.9
    frac = (1.978 - zcut) / (1.978 + 0.823) * 100  # 可见枪长占比
    # 屏内点 bbox
    inb = [(x, y) for (x, y, d), o in zip(pr, on) if o]
    if inb:
        xs = [p[0] for p in inb]; ys = [p[1] for p in inb]
        bb = (min(xs), max(xs), min(ys), max(ys))
    else:
        bb = (0, 0, 0, 0)
    return dict(mz=(mz[0], mz[1], mz[2]), el=el, frac=frac, bb=bb, zcut=zcut)

if __name__ == '__main__':
    # 参考点：V2_1 的 eye/at 以及第一版
    refs = {
        'V2_1': ((0.765, 1.029, -0.383), (0.415, 0.479, 1.417)),
        'D1':   ((0.20, 0.40, 0.05), (0.0, 0.0, 1.2)),
    }
    for k, (e, a) in refs.items():
        m = metrics(np.array(e), np.array(a))
        print(k, 'mz=%.3f,%.3f' % (m['mz'][0], m['mz'][1]), 'elb=(%.2f,%.2f)' % (m['el'][0], m['el'][1]),
              'frac=%.0f%%' % m['frac'], 'bb=', ['%.2f' % v for v in m['bb']])