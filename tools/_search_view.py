# _search_view.py —— 向量化随机搜索"拉远+侧看"机位
# 约束：枪口落 (57~61%, 56~62%)；机匣中段 (0.66~0.95, 0.62~0.93)；机匣后段 (0.80~1.03, 0.78~1.02)；
#       左前臂代理采样点入画 <=2/6
import numpy as np, math, sys
sys.path.insert(0, r'E:\游戏开发区\02_塔防原型_浏览器版\tools')
import _solve_view as SV

UP = np.array([0.0, 1.0, 0.0])
MZ = np.array([-0.063, 0.212, 1.978])
ELBOW = np.array([-0.18, 0.18, -0.43])
HAND = np.array([-0.06, 0.00, 0.80])
FORE = np.array([ELBOW + t * (HAND - ELBOW) for t in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9)])
RECD_MID = np.array([0.0, 0.15, 0.15])
RECD_REAR = np.array([0.0, 0.15, -0.15])
C0 = np.array([0.0, 0.08, 0.30])
T = math.tan(math.radians(37.5))

def nrm(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)

def proj(eye, f, P):
    """eye,f: (N,3); P: (M,3) → (N,M) fx, fy, depth"""
    r = nrm(np.cross(f, UP)); u = nrm(np.cross(r, f))
    q = P[None, :, :] - eye[:, None, :]                 # (N,M,3)
    x = np.einsum('nmk,nk->nm', q, r)
    y = np.einsum('nmk,nk->nm', q, u)
    z = np.einsum('nmk,nk->nm', q, f)
    d = np.maximum(z, 1e-6)
    fx = (x / (d * T * 1.6)) * 0.5 + 0.5
    fy = 0.5 - (y / (d * T)) * 0.5
    return fx, fy, z

def main():
    rng = np.random.default_rng(20261219)
    N = 600000
    theta = np.radians(rng.uniform(85, 170, N))
    phi = np.radians(rng.uniform(12, 55, N))
    d = rng.uniform(0.9, 2.6, N)
    beta = np.radians(rng.uniform(-22, 22, N))
    gamma = np.radians(rng.uniform(-26, 26, N))
    dirv = np.stack([np.cos(phi) * np.sin(theta), np.sin(phi), np.cos(phi) * np.cos(theta)], axis=1)
    eye = C0 + d[:, None] * dirv
    f0 = -dirv
    r0 = nrm(np.cross(f0, UP)); u0 = nrm(np.cross(r0, f0))
    f = nrm(f0 + np.tan(beta)[:, None] * r0 + np.tan(gamma)[:, None] * u0)

    mz = proj(eye, f, MZ[None, :])
    fx, fy = mz[0][:, 0], mz[1][:, 0]
    sel = (fx >= 0.565) & (fx <= 0.615) & (fy >= 0.555) & (fy <= 0.625)
    print('after muzzle filter:', int(sel.sum()))
    idx = np.where(sel)[0]
    eye, f, fx, fy, d, theta, phi, beta, gamma = eye[idx], f[idx], fx[idx], fy[idx], d[idx], theta[idx], phi[idx], beta[idx], gamma[idx]

    rm = proj(eye, f, RECD_MID[None, :]); rr = proj(eye, f, RECD_REAR[None, :])
    fo = proj(eye, f, FORE)
    fin = ((fo[0] >= 0) & (fo[0] <= 1) & (fo[1] >= 0) & (fo[1] <= 1) & (fo[2] > 0.02)).sum(axis=1)

    ok = ((rm[0][:, 0] >= 0.66) & (rm[0][:, 0] <= 0.95) & (rm[1][:, 0] >= 0.62) & (rm[1][:, 0] <= 0.93) &
          (rr[0][:, 0] >= 0.80) & (rr[0][:, 0] <= 1.03) & (rr[1][:, 0] >= 0.78) & (rr[1][:, 0] <= 1.02) &
          (fin <= 2))
    print('after geometry filter:', int(ok.sum()))
    ix = np.where(ok)[0]
    rows = []
    for k in ix:
        rows.append((math.degrees(theta[k]), math.degrees(phi[k]), d[k], math.degrees(beta[k]), math.degrees(gamma[k]),
                     fx[k], fy[k], rm[0][k, 0], rm[1][k, 0], rr[0][k, 0], rr[1][k, 0], int(fin[k])))
    rows.sort(key=lambda r: (r[11], abs(r[5] - 0.59) + abs(r[6] - 0.585)))
    print('th    ph   d     beta   gamma | muzzle        recm          recr          fore')
    for r in rows[:40]:
        print('%4.0f  %3.0f  %.2f  %+5.1f  %+5.1f | (%.3f,%.3f)  (%.2f,%.2f)  (%.2f,%.2f)  %d'
              % (r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11]))
    np.save(r'E:\游戏开发区\02_塔防原型_浏览器版\tools\_view_cands.npy', np.array(rows))

if __name__ == '__main__':
    main()