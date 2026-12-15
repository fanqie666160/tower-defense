# _solve_shift.py —— 给定虚拟眼位(of) eye→at 与目标枪口 NDC，数值求解屏移量 (sx,sy)，输出 fit_live 可用的 eye/at 串
import math, sys

def norm(v):
    l = math.sqrt(sum(x * x for x in v)); return [x / l for x in v]
def cross(a, b): return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def sub(a, b): return [x - y for x, y in zip(a, b)]
def add(a, b): return [x + y for x, y in zip(a, b)]
def mul(a, s): return [x * s for x in a]

M = [-0.063, 0.212, 1.978]
TAN = math.tan(math.radians(75 / 2)); ASP = 1.6

def ndc(eye, at, p):
    f = norm(sub(at, eye)); r = norm(cross(f, [0, 1, 0])); u = norm(cross(r, f))
    d = sub(p, eye); z = dot(d, f)
    return [dot(d, r) / (z * TAN * ASP), dot(d, u) / (z * TAN)]

def solve(eye0, at0, target, iters=30):
    f = norm(sub(at0, eye0)); r = norm(cross(f, [0, 1, 0])); u = norm(cross(r, f))
    sx = sy = 0.0
    for _ in range(iters):
        e = add(add(eye0, mul(r, -sx)), mul(u, sy)); a = add(add(at0, mul(r, -sx)), mul(u, sy))
        n = ndc(e, a, M)
        ex, ey = target[0] - n[0], target[1] - n[1]
        if abs(ex) < 1e-4 and abs(ey) < 1e-4: break
        h = 0.01
        e1 = add(add(eye0, mul(r, -(sx + h))), mul(u, sy)); a1 = add(add(at0, mul(r, -(sx + h))), mul(u, sy))
        e2 = add(add(eye0, mul(r, -sx)), mul(u, (sy + h))); a2 = add(add(at0, mul(r, -sx)), mul(u, (sy + h)))
        n1 = ndc(e1, a1, M); n2 = ndc(e2, a2, M)
        j11 = (n1[0]-n[0])/h; j12 = (n2[0]-n[0])/h; j21 = (n1[1]-n[1])/h; j22 = (n2[1]-n[1])/h
        det = j11*j22 - j12*j21
        if abs(det) < 1e-9: break
        dsx = (ex*j22 - ey*j12)/det; dsy = (j11*ey - j21*ex)/det
        sx += dsx; sy += dsy
    e = add(add(eye0, mul(r, -sx)), mul(u, sy)); a = add(add(at0, mul(r, -sx)), mul(u, sy))
    return sx, sy, e, a, ndc(e, a, M)

if __name__ == '__main__':
    # 用法: python _solve_shift.py "ex,ey,ez,ax,ay,az;tx,ty" ...
    for arg in sys.argv[1:]:
        base, tgt = arg.split(';')
        b = [float(x) for x in base.split(',')]
        t = [float(x) for x in tgt.split(',')]
        sx, sy, e, a, n = solve(b[:3], b[3:6], t)
        print('BASE', base, 'TGT', t, 'sx=%.3f sy=%.3f' % (sx, sy))
        print('  "%.3f,%.3f,%.3f,%.3f,%.3f,%.3f"' % (*e, *a), 'ndc', [round(x, 3) for x in n])