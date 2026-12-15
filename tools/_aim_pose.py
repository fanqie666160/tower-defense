# _aim_pose.py —— 相机空间正解：让枪管轴线（模型 +Z）平行相机前向（消失点=屏幕准星中心，"三点一线"），
# 并把枪口摆到给定 NDC 落点 + 给定深度处；输出 RIFLE_FIT 的 "pos|rot|scale" 串。
# 用法: python tools/_aim_pose.py            → 自检：打印 D4 当前默认的枪管消失点 + 一组候选
import numpy as np, math, sys
sys.path.insert(0, r'tools')
from _eyeat_to_pose import rx, ry, rz, eul, decompose, WM_POS, WM_ROT, WM_S

TANV = math.tan(math.radians(75 / 2)); ASP = 1.6
MZ = np.array([-0.063, 0.212, 1.978])   # 枪口（模型局部）


def eul2(R):
    """3x3 → three.js Euler XYZ"""
    sy = min(1.0, max(-1.0, R[0, 2])); cy = math.sqrt(max(0.0, 1 - sy * sy))
    if cy > 1e-6:
        x = math.atan2(-R[1, 2], R[2, 2]); y = math.asin(sy); z = math.atan2(-R[0, 1], R[0, 0])
    else:
        x = math.atan2(R[2, 1], R[1, 1]); y = math.asin(sy); z = 0.0
    return [x, y, z]


def world_from_fit(pos, rot, scale):
    """RIFLE_FIT → 相机空间 4x4（相机在原点看向 -Z）"""
    Mi = np.eye(4); Mi[:3, :3] = eul(rot) * scale; Mi[:3, 3] = pos
    Mo = np.eye(4); Mo[:3, :3] = eul(WM_ROT) * WM_S; Mo[:3, 3] = WM_POS
    return Mo @ Mi


def vanish(M):
    """模型 +Z 方向的屏幕消失点（NDC）"""
    d = M[:3, :3] @ np.array([0, 0, 1.0]); d = d / np.linalg.norm(d)
    if d[2] >= -1e-6: return (float('nan'), float('nan'))
    return ((d[0] / (-d[2])) / (TANV * ASP), (d[1] / (-d[2])) / TANV)


def aim_pose(yaw=0.0, pitch=0.0, roll=0.0, s_w=0.70, nx=0.18, ny=-0.20, D=2.4):
    """yaw/pitch/roll(度，相机系) 微调；s_w=世界缩放；nx,ny=枪口 NDC；D=枪口深度"""
    Rd = rz(math.radians(roll)) @ rx(math.radians(pitch)) @ ry(math.radians(yaw)) @ ry(math.pi)
    target = np.array([nx * D * TANV * ASP, ny * D * TANV, -D])
    P = target - s_w * (Rd @ MZ)
    Rw = eul(WM_ROT)
    R_i = Rw.T @ Rd
    p_i = Rw.T @ (P - WM_POS) / WM_S
    s_i = s_w / WM_S
    return p_i, eul2(R_i), s_i


def fmt(p, r, s):
    return '%.3f,%.3f,%.3f|%.3f,%.3f,%.3f|%.3f' % (p[0], p[1], p[2], r[0], r[1], r[2], s)


if __name__ == '__main__':
    # 1) 现状体检：D4 默认与 V2_1 的枪管消失点
    for name, pos, rot, sc in [
        ('D4 当前默认', [0.363, -0.259, 0.426], [2.985, 0.303, 2.992], 1.515),
        ('V2_1', [0.83, -0.78, -0.068], [-2.906, -0.07, 2.925], 1.515),
        ('D1', [-0.161, -0.22, 0.797], [-2.867, -0.058, 2.921], 1.515),
    ]:
        M = world_from_fit(np.array(pos), rot, sc)
        vx, vy = vanish(M)
        print('%-10s 枪管消失点 NDC (%+.3f, %+.3f) → 屏幕 (%.1f%%W, %.1f%%H)' % (name, vx, vy, 50 + vx * 50, 50 - vy * 50))
    if len(sys.argv) > 1:
        # 透传：把 "yaw,pitch,roll,s_w,nx,ny,D" 转成 pose 串
        for a in sys.argv[1:]:
            v = [float(t) for t in a.split(',')]
            p, r, s = aim_pose(*v)
            print(a, '->', fmt(p, r, s))
        sys.exit(0)
    # 2) 自检：重新组装应回到平行（消失点≈0）
    p, r, s = aim_pose()
    M = world_from_fit(p, r, s)
    print('aim 自检 消失点:', np.round(vanish(M), 4), ' muzzle ndc:', end=' ')
    q = M[:3, :3] @ MZ + M[:3, 3]; print(np.round([q[0] / (-q[2]) / (TANV * ASP), q[1] / (-q[2]) / TANV], 3))
    print('pose:', fmt(p, r, s))
    # 3) 候选表
    cands = [
        ('A0', 0.70, 0.18, -0.20, 2.4, 0),
        ('A1', 0.62, 0.18, -0.20, 2.2, 0),
        ('A2', 0.78, 0.18, -0.20, 2.6, 0),
        ('A3', 0.70, 0.16, -0.22, 2.4, 0),
        ('A4', 0.70, 0.20, -0.18, 2.4, 0),
        ('A5', 0.70, 0.18, -0.20, 2.4, 8),
        ('A6', 0.70, 0.18, -0.20, 2.4, -8),
    ]
    for tag, sw, nx, ny, D, roll in cands:
        p, r, s = aim_pose(0, 0, roll, sw, nx, ny, D)
        print(tag, fmt(p, r, s))