import math

def norm(v):
    l = math.sqrt(sum(x * x for x in v)); return [x / l for x in v]
def cross(a, b): return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def sub(a, b): return [x - y for x, y in zip(a, b)]
def add(a, b): return [x + y for x, y in zip(a, b)]
def mul(a, s): return [x * s for x in a]

eye0 = [0.40, 0.55, -0.60]; at0 = [0.05, 0, 1.2]
f = norm(sub(at0, eye0)); r = norm(cross(f, [0, 1, 0])); u = norm(cross(r, f))
M = [-0.063, 0.212, 1.978]; tan = 0.767; asp = 1.6

def ndc(eye, at, p):
    f = norm(sub(at, eye)); r = norm(cross(f, [0, 1, 0])); u = norm(cross(r, f))
    d = sub(p, eye); z = dot(d, f)
    return [dot(d, r) / (z * tan * asp), dot(d, u) / (z * tan)]

shifts = [(0.25, 0.45), (0.40, 0.50), (0.30, 0.60), (0.50, 0.60), (0.40, 0.35), (0.20, 0.35)]
out = []
for sx, sy in shifts:
    e = add(add(eye0, mul(r, -sx)), mul(u, sy)); a = add(add(at0, mul(r, -sx)), mul(u, sy))
    out.append("%.3f,%.3f,%.3f,%.3f,%.3f,%.3f" % (*e, *a))
    print(out[-1], '# muzz', [round(x, 3) for x in ndc(e, a, M)])
print(' '.join('"' + s + '"' for s in out))