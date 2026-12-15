# _eyeat_to_pose.py —— 把虚拟眼位 eye→at（模型局部空间）换算成 RIFLE_FIT：pos / rot(Euler XYZ) / scale
# 与 tools/fit_live.cjs 的换算完全一致（Mfit = M_out^-1 · A，decompose）。
# 用法: python tools/_eyeat_to_pose.py "ex,ey,ez,ax,ay,az" ...   → 打印 fit_pose_batch 可用的 "px,py,pz|rx,ry,rz|s"
import numpy as np, math, sys

def rx(a):
    c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def eul(r): return rx(r[0]) @ ry(r[1]) @ rz(r[2])

WM_POS = np.array([0.245, -0.232, -0.650]); WM_ROT = [0.05, 0.17, -0.18]; WM_S = 0.66

def m_out():
    M = np.eye(4); M[:3, :3] = eul(WM_ROT) * WM_S; M[:3, 3] = WM_POS; return M

def eyeat_to_Mfit(eye, at):
    eye = np.array(eye, float); at = np.array(at, float)
    f = at - eye; f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r)
    u = np.cross(r, f); u /= np.linalg.norm(u)
    A = np.eye(4); A[:3, :3] = np.vstack([r, u, -f]); A[:3, 3] = -A[:3, :3] @ eye   # 行 = r,u,-f（与 fit_live 的 Matrix4.set 行主序一致）
    return np.linalg.inv(m_out()) @ A

def decompose(M):
    s = np.linalg.norm(M[:3, 0])
    R = M[:3, :3] / s
    # Euler XYZ（three.js: R = Rx·Ry·Rz，取法与 three 的 setFromRotationMatrix 一致）
    sy = min(1.0, max(-1.0, R[0, 2])); cy = math.sqrt(max(0.0, 1 - sy * sy))
    if cy > 1e-6:
        x = math.atan2(-R[1, 2], R[2, 2]); y = math.asin(sy); z = math.atan2(-R[0, 1], R[0, 0])
    else:
        x = math.atan2(R[2, 1], R[1, 1]); y = math.asin(sy); z = 0.0
    return M[:3, 3].copy(), [x, y, z], s

if __name__ == '__main__':
    if len(sys.argv) > 1:
        for a in sys.argv[1:]:
            v = [float(t) for t in a.split(',')]
            p, e, s = decompose(eyeat_to_Mfit(v[:3], v[3:6]))
            print('%s' % a, '->', '%.3f,%.3f,%.3f|%.3f,%.3f,%.3f|%.3f' % (p[0], p[1], p[2], e[0], e[1], e[2], s))
    else:
        # 自检：V2_1 的 eye/at 应还原出 pos[0.83,-0.78,-0.068] rot[-2.906,-0.07,2.925] scale 1.515
        p, e, s = decompose(eyeat_to_Mfit((0.765, 1.029, -0.383), (0.415, 0.479, 1.417)))
        print('V2_1 check:', np.round(p, 3), np.round(e, 3), round(s, 3))