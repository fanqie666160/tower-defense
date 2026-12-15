# -*- coding: utf-8 -*-
# blender_grip_bake.py <ak74_arms.glb> <out.js> [weapons]
# 在 Blender 里：① 清洗跨指权重（同 T44 规则，真改顶点组）② 逐武器逐手摆握姿（grips/GRIP_POSE 缠绕求解）
# ③ 用「保体积」蒙皮评估变形后的网格 ④ 烘焙成武器局部空间的握姿网格 → js/grip_baked.js
import bpy, sys, os, math, json, re
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, OUTJS = argv[0], argv[1]
ONLY = argv[2].split(',') if len(argv) > 2 and argv[2] else None

RIFLE_SCALE = 1.121
HOLD_SCALE = {'staff': .70, 'dagger': .78, 'chainsaw': .62, 'longsword': .62, 'shortbow': .68}
# yaw/radius/mode/wrap/thumb/fist 全部照抄 js/models.js 的 grips / GRIP_POSE
GRIPS = {
    'dagger':    {'R': dict(yaw=-1.6, radius=.019, mode=None,       wrap=[1, 1, 1, 1],     thumb=[74, .046], fist=0),
                  'L': dict(yaw=-1.3, radius=0,    mode='guard',    wrap=[1, 1, 1, 1],     thumb=[80, .040], fist=.022)},
    'longsword': {'R': dict(yaw=0.1,  radius=.022, mode=None,       wrap=[.9, 1, 1, 1],    thumb=[70, .050], fist=0),
                  'L': dict(yaw=-1.5, radius=.021, mode=None,       wrap=[1, 1, 1, 1],     thumb=[70, .048], fist=0)},
    'staff':     {'R': dict(yaw=0.4,  radius=.034, mode=None,       wrap=[.95, 1, 1, 1],   thumb=[66, .050], fist=0),
                  'L': dict(yaw=-1.3, radius=.027, mode=None,       wrap=[.9, .95, 1, 1],  thumb=[230, .050], fist=0)},
    'chainsaw':  {'R': dict(yaw=0,    radius=.024, mode='vertical', wrap=[1, 1, 1, 1],     thumb=[74, .046], fist=0),
                  'L': dict(yaw=-1.7, radius=.015, mode=None,       wrap=[1, 1, 1, 1],     thumb=[74, .046], fist=0)},
    'shortbow':  {'R': dict(yaw=.94,  radius=.008, mode='string',   wrap=[1, 1, 1, 1],     thumb=[74, .044], fist=0),
                  'L': dict(yaw=-0.9, radius=.033, mode='vertical', wrap=[.95, 1, 1, 1],  thumb=[66, .050], fist=0)},   # T51：yaw -1.69→-0.90
}
GRIP_PAD = 0.009
ALL_WEAPONS = ['staff', 'dagger', 'chainsaw', 'longsword', 'shortbow']

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC, guess_original_bind_pose=False)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
if arm.animation_data: arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis.identity()
bpy.context.view_layer.update()
Mw = arm.matrix_world.copy()
Mw3n = Mw.to_3x3().normalized(); Mw3n_inv = Mw3n.inverted()

arms = [o for o in bpy.data.objects if o.type == 'MESH' and any(sl.material and sl.material.name == 'arms' for sl in o.material_slots)][0]
me = arms.data
arms_mw = arms.matrix_world.copy()
for m in arms.modifiers:
    if m.type == 'ARMATURE': m.use_deform_preserve_volume = True

def clock(nm):
    for b in arm.data.bones:
        if b.name.startswith(nm): return b.name
    raise KeyError(nm)
def finger_name(side, n):
    key = 'Bone_%s.%03d_' % (side, n)
    for b in arm.data.bones:
        if b.name.startswith(key): return b.name
    raise KeyError(key)
def hand_name(side): return clock('Hand_%s_' % side)
def restW(name): return Mw @ arm.data.bones[name].head_local

# ---------- ① 跨指权重清洗（同 T44 规则，直接改顶点组）----------
vg = arms.vertex_groups
vg_names = [g.name for g in vg]
def own_of(nm):
    m = re.match(r'^Bone_([LR])\.?(\d{3})_', nm)
    if not m: return -1
    k = int(m.group(2))
    if k < 4: return -1
    if k <= 19: return (k - 4) // 4
    if k <= 22: return 4
    return -1

stats = {'mod': 0, 'rem': 0, 'mass': 0.0}
for v in me.vertices:
    ws = [(g.group, g.weight) for g in v.groups if g.weight > 0]
    if len(ws) < 2: continue
    dom = max(ws, key=lambda t: t[1])
    f = own_of(vg_names[dom[0]])
    if f < 0: continue
    keep = []; rem = []; tot = 0.0
    for gi, w in ws:
        nm = vg_names[gi]
        if own_of(nm) == f or nm.startswith('Hand_'): keep.append((gi, w)); tot += w
        else: rem.append((gi, w))
    if tot < 0.3 or not rem: continue
    for gi, w in rem: vg[gi].remove([v.index])
    for gi, w in keep: vg[gi].add([v.index], w / tot, 'REPLACE')
    stats['mod'] += 1; stats['rem'] += len(rem); stats['mass'] += 1 - tot
print('WEIGHT_CLEAN', stats)

# 清洗后的权重表
vw = []
for v in me.vertices:
    ws = [(vg_names[g.group], g.weight) for g in v.groups if g.weight > 1e-6]
    s = sum(w for _, w in ws) or 1.0
    vw.append([(nm, w / s) for nm, w in ws])
dom_name = [max(w, key=lambda t: t[1])[0] if w else '' for w in vw]
upper_of = [sum(w for nm, w in ws if nm.startswith('UpArm')) for ws in vw]

# uv（Blender v 轴与 glTF 相反，回写时 1−v）
uvl = me.uv_layers.active.data
uv_of = [None] * len(me.vertices)
for li, lp in enumerate(me.loops):
    vi = lp.vertex_index
    if uv_of[vi] is None: uv_of[vi] = (uvl[li].uv.x, 1.0 - uvl[li].uv.y)

# 三角面
tris = []
for p in me.polygons:
    vs = list(p.vertices)
    if len(vs) == 3: tris.append(tuple(vs))
    else:
        for k in range(1, len(vs) - 1): tris.append((vs[0], vs[k], vs[k + 1]))
print('TRIS', len(tris), 'VERTS', len(me.vertices))

# ---------- ② 数学工具 ----------
def clamp(v, a, b): return max(a, min(b, v))
def smoothstep(x, a, b):
    if x <= a: return 0.0
    if x >= b: return 1.0
    t = (x - a) / (b - a); return t * t * (3 - 2 * t)
def ang2(px, pz, qx, qz): return math.atan2(qx - px, -(qz - pz))

def wrap_angles(B, L, C, r, drift, wrap):
    rho = r + GRIP_PAD
    ds = 1 / math.sqrt(1 + drift * drift)
    l1, l2, l3 = L[0] * ds, L[1] * ds, L[2] * ds
    if l2 >= 2 * rho - 1e-4 or l3 >= 2 * rho - 1e-4: return None
    dx, dz = B[0] - C[0], B[1] - C[1]; d0 = math.hypot(dx, dz)
    if d0 < rho * 0.25: return None
    ca = (d0 * d0 + rho * rho - l1 * l1) / (2 * d0 * rho)
    if ca > 1: return None
    ca = max(ca, -1.0)
    base = math.atan2(dz, dx); al = math.acos(ca)
    p1 = base + al
    d2 = 2 * math.asin(l2 / (2 * rho)); d3 = 2 * math.asin(l3 / (2 * rho))
    P1 = (C[0] + rho * math.cos(p1), C[1] + rho * math.sin(p1))
    P2 = (C[0] + rho * math.cos(p1 + d2), C[1] + rho * math.sin(p1 + d2))
    P3 = (C[0] + rho * math.cos(p1 + d2 + d3), C[1] + rho * math.sin(p1 + d2 + d3))
    raw = [ang2(B[0], B[1], P1[0], P1[1]), ang2(P1[0], P1[1], P2[0], P2[1]), ang2(P2[0], P2[1], P3[0], P3[1])]
    # T46：atan2 跨 ±π 分支折返修正（同 JS gripWrapAngles）：逐节取离前一节最近的等价角
    for k in (1, 2):
        d = raw[k] - raw[k - 1]
        while d < -math.pi: d += 2 * math.pi
        while d > math.pi: d -= 2 * math.pi
        raw[k] = raw[k - 1] + d
    op = (1 - clamp(wrap, 0, 1)) * 0.30
    a = [v - op for v in raw]
    a[0] = max(a[0], -0.25)
    a[1] = max(a[1], a[0] + 0.02); a[2] = max(a[2], a[1] + 0.02)
    return a

def solve_finger(B, L, C, r, rho, phi_deg, drift, ds):
    """同 JS gripSolveFinger：固定 a1 扫，两节 IK 落到圆上一点，代价函数挑最优"""
    phi = phi_deg * math.pi / 180
    TX = C[0] + rho * math.cos(phi); TZ = C[1] + rho * math.sin(phi)
    l2 = L[1] * ds; l3 = L[2] * ds
    best = None
    a1 = -0.45
    while a1 <= 2.05:
        P1x = B[0] + L[0] * ds * math.sin(a1); P1z = B[1] - L[0] * ds * math.cos(a1)
        dx = TX - P1x; dz = TZ - P1z; d = math.hypot(dx, dz)
        if not (d > (l2 + l3) * 1.002 or d < abs(l2 - l3) * 0.998 or d < 1e-6):
            psi = math.atan2(dx, -dz)
            ca = (l2 * l2 + d * d - l3 * l3) / (2 * l2 * d)
            if -1 <= ca <= 1:
                al = math.acos(ca)
                for s_ in (1, -1):
                    a2 = psi + s_ * al
                    P2x = P1x + l2 * math.sin(a2); P2z = P1z - l2 * math.cos(a2)
                    a3 = math.atan2(TX - P2x, -(TZ - P2z))
                    if a2 < a1 - 0.10 or a3 < a2 - 0.10: continue
                    def pen(px, pz): return math.hypot(px - C[0], pz - C[1]) - r
                    penv = min(pen(P1x, P1z), pen(P2x, P2z), pen(TX, TZ))
                    for seg in ((B[0], B[1], P1x, P1z), (P1x, P1z, P2x, P2z), (P2x, P2z, TX, TZ)):
                        for t in (0.25, 0.5, 0.75):
                            penv = min(penv, pen(seg[0] + (seg[2] - seg[0]) * t, seg[1] + (seg[3] - seg[1]) * t))
                    if penv < -0.004: continue
                    cost = ((a2 - a1) - (a3 - a2)) ** 2 + 0.05 * (a1 - 0.55) ** 2 + 8 * max(0, penv) ** 2
                    if best is None or cost < best[0]: best = (cost, [a1, a2, a3])
        a1 += 0.025
    return best[1] if best else None

def finger_angles(B, L, C, r, drift, wrap):
    ds = 1 / math.sqrt(1 + drift * drift); rho = r + GRIP_PAD
    base = math.atan2(B[1] - C[1], B[0] - C[0]) * 180 / math.pi
    reach = base + 12
    phi = 420.0
    while phi >= base + 12:
        if solve_finger(B, L, C, r, rho, phi, drift, ds): reach = phi; break
        phi -= 2.5
    t0 = base + 14 + max(0, reach - base - 14) * clamp(wrap, 0, 1)
    phi = t0
    while phi >= base + 8:
        s_ = solve_finger(B, L, C, r, rho, phi, drift, ds)
        if s_: return s_
        phi -= 2.5
    return None

def thumb_dirs(p0, orig, L, target):
    D = [v.copy() for v in orig]
    for _ in range(24):
        for i in (2, 1, 0):
            jp = p0.copy()
            for k in range(i): jp = jp + D[k] * L[k]
            end = p0.copy()
            for k in range(3): end = end + D[k] * L[k]
            v1 = end - jp; v2 = target - jp
            if v1.length < 1e-5 or v2.length < 1e-5: continue
            q = v1.normalized().rotation_difference(v2.normalized())
            for k in range(i, 3): D[k] = q @ D[k]
    return D

def three_quat(x, y, z):
    c1, c2, c3 = math.cos(x / 2), math.cos(y / 2), math.cos(z / 2)
    s1, s2, s3 = math.sin(x / 2), math.sin(y / 2), math.sin(z / 2)
    return Quaternion((c1 * c2 * c3 - s1 * s2 * s3,
                       s1 * c2 * c3 + c1 * s2 * s3,
                       c1 * s2 * c3 - s1 * c2 * s3,
                       c1 * c2 * s3 + s1 * s2 * c3))

def rotate_pb_world(pb, R_w):
    R_a = Mw3n_inv @ R_w @ Mw3n
    pbm = pb.matrix.copy(); h = pbm.translation.copy()
    pb.matrix = Matrix.Translation(h) @ R_a.to_4x4() @ Matrix.Translation(-h) @ pbm
    bpy.context.view_layer.update()

def bone_dir_world(name):
    pb = arm.pose.bones[name]
    return (Mw @ pb.tail) - (Mw @ pb.head)

def aim_bone(name, dir_w):
    pb = arm.pose.bones[name]
    d = bone_dir_world(name)
    if d.length < 1e-9: return
    q = d.normalized().rotation_difference(dir_w.normalized())
    rotate_pb_world(pb, q.to_matrix())

# 每侧手局部系（rest）
FRAMES = {}
for side in ('L', 'R'):
    W = restW(hand_name(side)); f5 = restW(finger_name(side, 5)); f9 = restW(finger_name(side, 9)); f17 = restW(finger_name(side, 17))
    y = (f5 - f17).normalized(); x = y.cross(W - f9).normalized(); z = x.cross(y)
    FRAMES[side] = (W, x, y, z)
    print('FRAME', side, 'W', tuple(round(c, 3) for c in W))

# 每侧：所有顶点的 rest 手局部坐标（JS 单位）、前臂轴
REST_LOCAL = {}; FOREARM_AXIS = {}; ELBOW_LOCAL = {}
for side in ('L', 'R'):
    W, x, y, z = FRAMES[side]
    def _loc(p, W=W, x=x, y=y, z=z):
        d = p - W
        return Vector((d.dot(x), d.dot(y), d.dot(z))) * RIFLE_SCALE
    REST_LOCAL[side] = [_loc(arms_mw @ v.co) for v in me.vertices]
    el = _loc(restW(clock('Forearm_%s_' % side))); ELBOW_LOCAL[side] = el
    FOREARM_AXIS[side] = el.normalized()

def pose_side(weapon, side):
    cfg = GRIPS[weapon][side]; sign = -1 if side == 'L' else 1
    W, x, y, z = FRAMES[side]
    def local(p):
        d = p - W
        return Vector((d.dot(x), d.dot(y), d.dot(z))) * RIFLE_SCALE
    def wdir(v): return (x * v[0] + y * v[1] + z * v[2]).normalized()
    size = (0.25 if weapon == 'longsword' else 0.263) / HOLD_SCALE[weapon]
    fist = cfg['fist'] or 0
    r = fist if fist else cfg['radius'] / size
    cz = -0.300 if fist else -0.334
    C2 = (0.047 + r, cz)
    res = {'wrap': 0, 'ik': 0, 'fb': 0}
    for f in range(4):
        n0, n1, n2 = finger_name(side, 5 + 4 * f), finger_name(side, 5 + 4 * f + 1), finger_name(side, 5 + 4 * f + 2)
        n3 = None
        for b in arm.data.bones:
            if b.name.startswith('Bone_%s.%03d_end_' % (side, 7 + 4 * f)): n3 = b.name
        P = [local(restW(n0)), local(restW(n1)), local(restW(n2))]
        P.append(local(restW(n3)) if n3 else P[2] + (P[2] - P[1]))
        B2 = (-sign * P[0].x, P[0].z)
        Ls = [(P[i + 1] - P[i]).length for i in range(3)]
        drift = (0.12 - 0.07 * f) if cfg['mode'] == 'guard' else (0.02 * f - 0.042)
        a = wrap_angles(B2, Ls, C2, r, drift, cfg['wrap'][f])
        if a is not None: res['wrap'] += 1
        else:
            a = finger_angles(B2, Ls, C2, r, drift, cfg['wrap'][f])
            if a is not None: res['ik'] += 1
            else:
                tight = clamp((.085 - r) * 3, -.17, .19)
                a = [.55 + tight + .068 * f, 1.53 + tight + .073 * f, 2.57 + tight + .02 * f]; res['fb'] += 1
        for j in range(3):
            aim_bone([n0, n1, n2][j], wdir(Vector((-sign * math.sin(a[j]), drift, -math.cos(a[j])))))
    tn = [finger_name(side, 20), finger_name(side, 21), finger_name(side, 22)]
    tend = clock('Bone_%s.022_end_' % side)
    Tj = [local(restW(n)) for n in tn] + [local(restW(tend))]
    TL = [(Tj[i + 1] - Tj[i]).length for i in range(3)]
    orig_l = []
    for k in range(3):
        dw = (restW(tn[k + 1]) if k < 2 else restW(tend)) - restW(tn[k])
        dw = dw.normalized()
        orig_l.append(Vector((dw.dot(x), dw.dot(y), dw.dot(z))))
    rho = r + GRIP_PAD + .003; phi = math.radians(cfg['thumb'][0])
    target_l = Vector((-sign * (C2[0] + rho * math.cos(phi)), cfg['thumb'][1], cz + rho * math.sin(phi)))
    D = thumb_dirs(Vector((0, 0, 0)), [o.copy() for o in orig_l], TL, target_l - Tj[0])
    for k in range(3): aim_bone(tn[k], wdir(D[k]))
    return res

# ---------- ③ 烘焙 ----------
baked = {}
summary = {}
for weapon in (ONLY or ALL_WEAPONS):
    for side in ('L', 'R'):
        cfg = GRIPS[weapon][side]; sign = -1 if side == 'L' else 1
        for pb in arm.pose.bones: pb.matrix_basis.identity()
        bpy.context.view_layer.update()
        rs = pose_side(weapon, side)
        bpy.context.view_layer.update()

        dg = bpy.context.evaluated_depsgraph_get()
        ev = arms.evaluated_get(dg)
        me2 = ev.to_mesh()
        posed = [arms_mw @ v.co for v in me2.vertices]
        ev.to_mesh_clear()

        W, x, y, z = FRAMES[side]
        def local(p):
            d = p - W
            return Vector((d.dot(x), d.dot(y), d.dot(z))) * RIFLE_SCALE
        size = (0.25 if weapon == 'longsword' else 0.263) / HOLD_SCALE[weapon]
        fist = cfg['fist'] or 0
        r = fist if fist else cfg['radius'] / size
        cz = -0.300 if fist else -0.334
        center = Vector((-sign * (0.047 + r), 0, cz))
        tilt = -0.44 if cfg['mode'] == 'guard' else (0.0 if cfg['mode'] else -math.pi / 2)
        rz = .32 if cfg['mode'] == 'guard' else 0.0
        q = three_quat(tilt, cfg['yaw'], rz)
        def orient(p): return (q @ (p - center)) * size

        ploc = REST_LOCAL[side]; axis = FOREARM_AXIS[side]
        pos = []; uv = []; wts = []; idx = []; mp = {}
        for tri in tris:
            dn = dom_name[tri[0]]
            if ('R' in dn) == (side == 'L'): continue
            for vi in tri:
                if vi not in mp:
                    mp[vi] = len(pos) // 3
                    res = local(posed[vi]); p0 = ploc[vi]
                    if not fist and p0.z < -0.16:
                        dx = res.x - center.x; dz = res.z - center.z
                        dist = math.hypot(dx, dz)
                        if dist < r and dist > 1e-5:
                            k2 = (r - dist) / dist
                            res.x += dx * k2; res.z += dz * k2
                    o = orient(res)
                    pos.extend([round(o.x, 4), round(o.y, 4), round(o.z, 4)])
                    u = uv_of[vi] or (0.0, 0.0)
                    uv.extend([round(u[0], 4), round(u[1], 4)])
                    up = upper_of[vi]
                    lo = smoothstep(p0.dot(axis), -0.065, 0.165) * (1 - up)
                    wts.extend([round(1 - up - lo, 4), round(lo, 4), round(up, 4)])
                idx.append(mp[vi])
        key = weapon + side
        baked[key] = {'p': pos, 'uv': uv, 'w': wts, 'idx': idx}
        summary[key] = {'verts': len(pos) // 3, 'tris': len(idx) // 3, 'wrap': rs['wrap'], 'ik': rs['ik'], 'fb': rs['fb']}
        print('[bake] %s verts=%d tris=%d wrap=%d ik=%d fb=%d' % (key, len(pos) // 3, len(idx) // 3, rs['wrap'], rs['ik'], rs['fb']))

with open(OUTJS, 'w', encoding='utf-8') as fh:
    fh.write('// 自动生成：tools/blender/blender_grip_bake.py —— Blender 烘焙握姿（勿手改）\n')
    fh.write('window.GRIP_BAKED=' + json.dumps(baked, separators=(',', ':')) + ';\n')
print('BAKE_OK', OUTJS, os.path.getsize(OUTJS), 'bytes', json.dumps(summary))