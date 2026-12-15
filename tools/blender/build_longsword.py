# 晶核长剑 v1（概念图 03「高魔·晶核长剑」）—— Blender 硬表面脚本建模
# ---------------------------------------------------------------------------
# 坐标（Blender）：
#   +Z = 剑尖方向（glTF 导出 yup 后 three.js 里是 +Y；游戏里 rotation.x=-PI/2 → three -Z）
#    X = 刃厚 / 晶体厚度方向       Y = 刃宽方向（羽翼护手、晶核、配重晶簇都在 Y-Z 平面里）
#   three 局部坐标 = (Blender x, -Blender y, -Blender z)
#   原点约定（和程序化 buildLongsword 对齐）：
#     握柄  z -0.006 .. -0.252（右手握点 three z=.064 → Blender -.064；左手 .182 → -.182）
#     护手  晶核中心 z ≈ +0.056
#     剑刃  根部 z +0.096 → 剑尖 z +1.050（three -1.050；muzzle 仍 -1.06）
# 运行：
#   blender.exe -b -P tools\blender\build_longsword.py -- <glb路径> <输出目录>
#   输出：longsword_crystal.glb / longsword_crystal.blend / longsword_{full,guard,pommel,q34}.png
import bpy, math, os, sys, json, bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
GLB = argv[0] if len(argv) > 0 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'longsword_crystal.glb')
OUT = argv[1] if len(argv) > 1 else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
if os.path.dirname(GLB):
    os.makedirs(os.path.dirname(GLB), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.unit_settings.system = 'METRIC'


# ---------------- 材质（名字会被 three.js 侧 loadLongswordGLB 按名字分流调参） ----------------
def mat(name, col, rough=.5, metal=0, emis=None, es=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emis:
        b.inputs['Emission Color'].default_value = (*emis, 1)
        b.inputs['Emission Strength'].default_value = es
    return m


BLADE = mat('SW_Blade', (0.085, 0.105, 0.140), .30, .95)                 # 深银蓝钢
BLADE_E = mat('SW_BladeEdge', (0.480, 0.540, 0.610), .16, 1.0)           # 亮开刃斜面
SILVER = mat('SW_Silver', (0.560, 0.610, 0.680), .22, 1.0)               # 护手 / 羽翼 / 银箍
SILVER_D = mat('SW_SilverDark', (0.200, 0.230, 0.280), .34, .95)         # 暗银（刃根套箍）
LEATHER = mat('SW_Leather', (0.022, 0.042, 0.110), .78, 0)               # 深蓝皮革柄
LEATHER_W = mat('SW_LeatherWrap', (0.034, 0.062, 0.150), .70, 0)         # 缠带
CRYSTAL = mat('SW_Crystal', (0.030, 0.240, 0.450), .14, .05, emis=(0.03, 0.24, 0.50), es=0.32)
CRYSTAL_L = mat('SW_CrystalLight', (0.260, 0.700, 0.900), .10, .08, emis=(0.14, 0.62, 0.92), es=0.62)
GLOW = mat('SW_Glow', (0.500, 0.880, 1.000), .25, 0, emis=(0.28, 0.72, 1.00), es=3.4)

parts = []


def add_mesh(name, verts, faces, mats, fmat=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    for m in mats:
        me.materials.append(m)
    if fmat is not None:
        for p, mi in zip(me.polygons, fmat):
            p.material_index = mi
    for p in me.polygons:
        p.use_smooth = smooth
    parts.append(o)
    return o


def params_at(keys, z):
    if z <= keys[0][0]:
        return keys[0][1:]
    for i in range(len(keys) - 1):
        z0 = keys[i][0]
        z1 = keys[i + 1][0]
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            return tuple(keys[i][k] + (keys[i + 1][k] - keys[i][k]) * t for k in range(1, len(keys[i])))
    return keys[-1][1:]


def loft(name, rings, mats, seg_mats, cap_start=True, cap_end=True, cap_mat=0, smooth=False):
    n = len(rings[0])
    m = len(rings)
    verts = [p for r in rings for p in r]
    faces = []
    fmat = []
    for k in range(m - 1):
        b0 = k * n
        b1 = (k + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((b0 + i, b0 + j, b1 + j, b1 + i))
            fmat.append(seg_mats[i])
    if cap_start:
        faces.append(tuple(reversed(range(n))))
        fmat.append(cap_mat)
    if cap_end:
        faces.append(tuple((m - 1) * n + i for i in range(n)))
        fmat.append(cap_mat)
    return add_mesh(name, verts, faces, mats, fmat, smooth)


# ===========================================================================
# 1) 刃身：带血槽的 14 边形放样（根 → 0.945）+ 无槽 8 边形放样（0.945 → 剑尖）
# ===========================================================================
# (z, 半宽W, 半厚T, 刃口斜面宽bf, 血槽半宽yg, 槽深chd)
A_KEYS = [
    (0.082, 0.0375, 0.0118, 0.0115, 0.0054, 0.0035),
    (0.125, 0.0395, 0.0122, 0.0120, 0.0057, 0.0037),
    (0.300, 0.0368, 0.0112, 0.0118, 0.0050, 0.0034),
    (0.520, 0.0332, 0.0100, 0.0110, 0.0043, 0.0031),
    (0.720, 0.0292, 0.0088, 0.0100, 0.0036, 0.0027),
    (0.860, 0.0235, 0.0072, 0.0082, 0.0025, 0.0020),
    (0.930, 0.0172, 0.0058, 0.0064, 0.0016, 0.0013),
    (0.945, 0.0150, 0.0052, 0.0056, 0.0009, 0.0008),
]
B_KEYS = [
    (0.945, 0.0150, 0.0052, 0.0056),
    (0.990, 0.0092, 0.0041, 0.0038),
    (1.030, 0.0042, 0.0024, 0.0018),
    (1.0495, 0.0007, 0.0005, 0.0003),
]


def ring14(z, W, T, bf, yg, chd):
    pts = [
        (W, 0.0), (W - bf, T), (yg, T), (yg, T - chd), (-yg, T - chd), (-yg, T), (-(W - bf), T),
        (-W, 0.0), (-(W - bf), -T), (-yg, -T), (-yg, -(T - chd)), (yg, -(T - chd)), (yg, -T), (W - bf, -T),
    ]
    return [(x, y, z) for (y, x) in pts]


def ring8(z, W, T, bf):
    pts = [(W, 0.0), (W - bf, T), (0.0, T), (-(W - bf), T), (-W, 0.0), (-(W - bf), -T), (0.0, -T), (W - bf, -T)]
    return [(x, y, z) for (y, x) in pts]


SEG14 = [1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1]      # 1 = 刃口斜面(BLADE_E)，0 = 刀面(BLADE)
SEG8 = [1, 0, 0, 1, 1, 0, 0, 1]

ringsA = [ring14(z, *params_at(A_KEYS, z)) for (z, *_r) in A_KEYS]
loft('Blade_A', ringsA, [BLADE, BLADE_E], SEG14, True, True, 0, False)

ringsB = [ring8(z, W, T, bf) for (z, W, T, bf) in B_KEYS]
loft('Blade_B', ringsB, [BLADE, BLADE_E], SEG8, True, True, 0, False)

# ---- 光缝（血槽里的锯齿光带）----
def tri(z, period, phase=0.0):
    u = ((z / period) + phase) % 1.0
    return 4.0 * abs(u - 0.5) - 1.0          # -1 .. 1


g_rings = []
GZ0, GZ1, GN = 0.086, 0.941, 76
for k in range(GN + 1):
    z = GZ0 + (GZ1 - GZ0) * k / GN
    W, T, bf, yg, chd = params_at(A_KEYS, z)
    zig = tri(z, 0.050)
    zig2 = tri(z, 0.031, 0.37)
    fade = min(1.0, 0.35 + (z - GZ0) / 0.030, 0.28 + (GZ1 - z) / 0.035)
    y0 = zig * 0.40 * yg
    gw = yg * (0.40 + 0.24 * zig2) * fade
    xg = T - chd + 0.0015
    g_rings.append([(xg, y0 - gw, z), (xg, y0 + gw, z), (-xg, y0 + gw, z), (-xg, y0 - gw, z)])
loft('Blade_Glow', g_rings, [GLOW], [0, 0, 0, 0], True, True, 0, False)


# ---- 刃面裂纹支线（贴在刀面上的细长发光楔形）----
def crack_branch(name, side, z0, z1, ydir, y_out):
    # 折线裂纹：起点在槽沿，向外折两下，尖端落在刃面平区（薄棱柱贴在刀面上）
    prof = [(0.00, None), (0.32, 0.50), (0.58, 0.34), (1.00, 1.00)]   # (t, ×y_out)，起点固定在槽沿
    pts = []
    for k, (t, mul) in enumerate(prof):
        z = z0 + (z1 - z0) * t
        W, T, bf, yg, chd = params_at(A_KEYS, z)
        y = ydir * (yg + (-0.0008 if k == 0 else mul * y_out))
        pts.append((y, z, T))
    nP = len(pts)
    top = [(side * (t + 0.00045), y, z) for (y, z, t) in pts]
    bot = [(side * (t - 0.00095), y, z) for (y, z, t) in pts]
    verts = top + bot
    faces = [tuple(range(nP)), tuple(reversed(range(nP, 2 * nP)))]
    for i in range(nP - 1):
        faces.append((i, i + 1, nP + i + 1, nP + i))
    faces.append((0, nP, nP + 1, 1))
    faces.append((nP - 1, 2 * nP - 1, 2 * nP - 2, nP - 2))
    return add_mesh(name, verts, faces, [GLOW], None, False)


CRACKS = [
    (+1, 0.200, 0.278, +1, 0.0105), (+1, 0.445, 0.520, -1, 0.0100), (+1, 0.680, 0.745, +1, 0.0062),
    (-1, 0.290, 0.372, -1, 0.0098), (-1, 0.555, 0.628, +1, 0.0076), (-1, 0.775, 0.835, -1, 0.0048),
]
for i, (sd, z0, z1, yd, yo) in enumerate(CRACKS):
    crack_branch('Blade_Crack_%d' % i, sd, z0, z1, yd, yo)

# ===========================================================================
# 2) 护手：八角切面晶核 + 银包边 + 羽翼
# ===========================================================================
ZC = 0.056          # 晶核中心 z
GEM_A, GEM_B, GEM_CUT = 0.0275, 0.0305, 0.0115
GEM_XG, GEM_XM, GEM_XT = 0.0170, 0.0198, 0.0252
GEM_MID, GEM_TS = 0.88, 0.52


def oct_pts(a, b, cut, s=1.0):
    p = [(a, b - cut), (a - cut, b), (-a + cut, b), (-a, b - cut),
         (-a, -b + cut), (-a + cut, -b), (a - cut, -b), (a, -b + cut)]
    return [(y * s, ZC + zr * s) for (y, zr) in p]


def ring_x(pts2, x):
    return [(x, y, z) for (y, z) in pts2]


N = 8
O1 = oct_pts(GEM_A, GEM_B, GEM_CUT, 1.0)
OM = oct_pts(GEM_A, GEM_B, GEM_CUT, GEM_MID)
Os = oct_pts(GEM_A, GEM_B, GEM_CUT, GEM_TS)
# 六组环：+X 腰 / -X 腰 / +X 冠中 / -X 冠中 / +X 台面 / -X 台面
gv = (ring_x(O1, GEM_XG) + ring_x(O1, -GEM_XG) + ring_x(OM, GEM_XM) + ring_x(OM, -GEM_XM)
      + ring_x(Os, GEM_XT) + ring_x(Os, -GEM_XT))
gf = []
gm = []
for i in range(N):
    j = (i + 1) % N
    gf.append((i, j, N + j, N + i)); gm.append(0)                              # 腰部赤道带
    gf.append((i, 2 * N + i, 2 * N + j, j)); gm.append(1)                      # +X 冠下排
    gf.append((N + i, N + j, 3 * N + j, 3 * N + i)); gm.append(1)              # -X 冠下排
    gf.append((2 * N + i, 4 * N + i, 4 * N + j, 2 * N + j)); gm.append(1)      # +X 冠上排
    gf.append((3 * N + i, 3 * N + j, 5 * N + j, 5 * N + i)); gm.append(1)      # -X 冠上排
gf.append(tuple(4 * N + i for i in range(N))); gm.append(1)                    # +X 台面
gf.append(tuple(reversed([5 * N + i for i in range(N)]))); gm.append(1)        # -X 台面
add_mesh('Guard_Crystal', gv, gf, [CRYSTAL, CRYSTAL_L], gm, False)

# ---- 银包边（画框式环体：外斜面 + 前后环面 + 内壁）----
GROW = (0.0105, 0.0105, 0.0065)
XB = 0.0172
OB = oct_pts(GEM_A + GROW[0], GEM_B + GROW[1], GEM_CUT + GROW[2], 1.0)
OBS = oct_pts(GEM_A + GROW[0], GEM_B + GROW[1], GEM_CUT + GROW[2], 0.935)
OI = oct_pts(GEM_A, GEM_B, GEM_CUT, 0.985)
bv = ring_x(OB, 0.0) + ring_x(OBS, XB) + ring_x(OBS, -XB) + ring_x(OI, XB) + ring_x(OI, -XB)
bfs = []
bm = []
for i in range(N):
    j = (i + 1) % N
    bfs.append((i, j, N + j, N + i)); bm.append(0)                        # 外斜面 +X
    bfs.append((i, 2 * N + i, 2 * N + j, j)); bm.append(0)                # 外斜面 -X
    bfs.append((N + i, N + j, 3 * N + j, 3 * N + i)); bm.append(0)        # 前环面
    bfs.append((2 * N + i, 4 * N + i, 4 * N + j, 2 * N + j)); bm.append(0)  # 后环面
    bfs.append((3 * N + i, 4 * N + i, 4 * N + j, 3 * N + j)); bm.append(0)  # 内壁
add_mesh('Guard_Bezel', bv, bfs, [SILVER], bm, False)


# ---- 羽翼：菱形截面的羽片（中脊 + 两侧刃），沿二次贝塞尔中线放样 ----
def feather(name, s, base, ctrl, tip, w_max, th_base, mat_, n=14):
    pts = []
    for i in range(n + 1):
        t = i / n
        y = (1 - t) ** 2 * base[0] + 2 * (1 - t) * t * ctrl[0] + t * t * tip[0]
        z = (1 - t) ** 2 * base[1] + 2 * (1 - t) * t * ctrl[1] + t * t * tip[1]
        pts.append((y * s, z))
    rings = []
    for i, (y, z) in enumerate(pts):
        t = i / n
        if i == 0:
            dy, dz = pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]
        elif i == n:
            dy, dz = pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]
        else:
            dy, dz = pts[i + 1][0] - pts[i - 1][0], pts[i + 1][1] - pts[i - 1][1]
        L = math.hypot(dy, dz) or 1e-6
        ny, nz = -dz / L, dy / L
        if t < 0.28:
            w = w_max * (0.42 + 0.58 * (t / 0.28) ** 0.9)
        else:
            w = w_max * ((1 - t) / 0.72) ** 0.85
        th = th_base * (1 - 0.85 * t) + 0.0008
        ay, az = y + ny * w * 0.5, z + nz * w * 0.5
        by, bz = y - ny * w * 0.5, z - nz * w * 0.5
        rings.append([(0.0, ay, az), (th * 0.5, y, z), (0.0, by, bz), (-th * 0.5, y, z)])
    verts = [p for r in rings for p in r]
    faces = []
    for k in range(n):
        b0 = k * 4
        b1 = (k + 1) * 4
        for i in range(4):
            j = (i + 1) % 4
            faces.append((b0 + i, b0 + j, b1 + j, b1 + i))
    faces.append((3, 2, 1, 0))
    faces.append((n * 4 + 0, n * 4 + 1, n * 4 + 2, n * 4 + 3))
    return add_mesh(name, verts, faces, [mat_], None, False)


FEATHERS = [
    # name,   base,           ctrl,           tip,             w_max, th_base
    # 上翼（向上外掠，羽尖上扬）
    ('Up1', (0.022, 0.080), (0.030, 0.150), (0.020, 0.232), 0.036, 0.0110),
    ('Up2', (0.029, 0.080), (0.050, 0.146), (0.064, 0.214), 0.036, 0.0100),
    ('Up3', (0.034, 0.070), (0.074, 0.112), (0.104, 0.168), 0.036, 0.0100),
    ('Up4', (0.036, 0.060), (0.088, 0.080), (0.140, 0.118), 0.034, 0.0100),
    # 下翼（向外下掠，羽尖下垂）
    ('Lo1', (0.036, 0.046), (0.086, 0.042), (0.136, 0.014), 0.034, 0.0100),
    ('Lo2', (0.034, 0.036), (0.076, 0.016), (0.108, -0.026), 0.032, 0.0095),
    ('Lo3', (0.026, 0.028), (0.048, 0.000), (0.062, -0.040), 0.026, 0.0090),
    # 覆羽（压在羽根上，加一层厚度）
    ('Co1', (0.020, 0.086), (0.034, 0.118), (0.042, 0.146), 0.024, 0.0130),
    ('Co2', (0.028, 0.040), (0.050, 0.024), (0.068, 0.002), 0.022, 0.0125),
]
for s in (1, -1):
    for (nm, bs, ct, tp, wm, thb) in FEATHERS:
        feather('Guard_%s_%s' % (nm, 'R' if s > 0 else 'L'), s, bs, ct, tp, wm, thb, SILVER)

# ---- 刃根套箍（habaki，带唇边的领口）----
def habaki_ring(z, dW, dT):
    W, T, bf, yg, chd = params_at(A_KEYS, z)
    return ring8(z, W + dW, T + dT, bf * 0.90)


loft('Blade_Habaki', [habaki_ring(0.092, 0.0016, 0.0016), habaki_ring(0.095, 0.0026, 0.0024),
                      habaki_ring(0.108, 0.0024, 0.0022), habaki_ring(0.113, 0.0012, 0.0012)],
     [SILVER_D], [0] * 8, True, True, 0, False)

# ===========================================================================
# 3) 握柄：深蓝皮芯 + 交叉缠带 + 银箍
# ===========================================================================
def cyl_loft(name, rk, mat_, n=16, smooth=True):
    rl = [[(r * math.cos(2 * math.pi * i / n + math.pi / n), r * math.sin(2 * math.pi * i / n + math.pi / n), z)
           for i in range(n)] for (z, r) in rk]
    return loft(name, rl, [mat_], [0] * n, True, True, 0, smooth)


cyl_loft('Grip_Core', [(-0.006, 0.0176), (-0.060, 0.0172), (-0.130, 0.0168), (-0.200, 0.0164), (-0.252, 0.0160)], LEATHER, 16, True)


def helix(name, r, tube, z0, z1, turns, phase, mat_, n=112):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = tube
    cu.bevel_resolution = 1
    cu.resolution_u = 2
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(n)
    for i in range(n + 1):
        t = i / n
        a = phase + turns * 2 * math.pi * t
        sp.points[i].co = (r * math.cos(a), r * math.sin(a), z0 + (z1 - z0) * t, 1)
    o = bpy.data.objects.new(name, cu)
    sc.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object
    o.data.materials.append(mat_)
    for p in o.data.polygons:
        p.use_smooth = True
    parts.append(o)
    return o


helix('Grip_Wrap_A', 0.0178, 0.0023, -0.022, -0.236, 5.2, 0.0, LEATHER_W)
helix('Grip_Wrap_B', 0.0178, 0.0023, -0.022, -0.236, -5.2, 0.55, LEATHER_W)

cyl_loft('Grip_FerruleTop', [(-0.002, 0.0202), (-0.005, 0.0212), (-0.012, 0.0210), (-0.017, 0.0196), (-0.019, 0.0186)], SILVER, 14, True)
cyl_loft('Grip_FerruleBot', [(-0.236, 0.0186), (-0.240, 0.0198), (-0.246, 0.0214), (-0.252, 0.0220)], SILVER, 14, True)

# ===========================================================================
# 4) 配重：银箍 + 晶簇（中央 1 根 + 环向 5 根）
# ===========================================================================
cyl_loft('Pommel_Collar', [(-0.252, 0.0228), (-0.256, 0.0248), (-0.262, 0.0262), (-0.268, 0.0248), (-0.273, 0.0190)], SILVER, 14, True)


def crystal(name, r, body_len, tip_len, material, loc, rot=(0, 0, 0), facet=.94, Nn=6, neck=.52, lean=.07):
    M = Nn * 2
    rings = [(0.0, r * .80), (body_len * .16, r), (body_len * .62, r * .97), (body_len * .92, r * .93), (body_len, r * .88)]
    verts = []
    for z, rr in rings:
        for i in range(M):
            a = i / M * math.pi * 2
            rad = rr if i % 2 == 0 else rr * facet
            verts.append((math.cos(a) * rad, math.sin(a) * rad, z))
    nk = r * neck
    nk_ring = len(rings)
    for i in range(M):
        a = i / M * math.pi * 2
        rad = nk if i % 2 == 0 else nk * facet
        verts.append((math.cos(a) * rad, math.sin(a) * rad, body_len + tip_len * .62))
    tip = len(verts)
    verts.append((r * lean, r * lean * .6, body_len + tip_len))
    faces = [tuple(reversed(range(0, M)))]
    for k in range(len(rings) - 1):
        for i in range(M):
            j = (i + 1) % M
            faces.append((k * M + i, k * M + j, (k + 1) * M + j, (k + 1) * M + i))
    k = len(rings) - 1
    for i in range(M):
        j = (i + 1) % M
        faces.append((k * M + i, k * M + j, nk_ring * M + j, nk_ring * M + i))
    for i in range(M):
        j = (i + 1) % M
        faces.append((nk_ring * M + i, nk_ring * M + j, tip))
    o = add_mesh(name, verts, faces, [material], None, False)
    o.location = loc
    o.rotation_euler = rot
    return o


crystal('Pommel_Crystal_C', 0.0140, 0.040, 0.022, CRYSTAL_L, (0, 0, -0.266), (math.pi, 0, 0))
SAT = [
    (0.30, 0.0098, 0.030, 0.017, 0.60), (1.56, 0.0086, 0.025, 0.014, 0.72), (2.82, 0.0100, 0.032, 0.018, 0.55),
    (4.08, 0.0084, 0.024, 0.013, 0.76), (5.34, 0.0092, 0.028, 0.016, 0.64),
]
for i, (az, rr, bl, tl, tl_ang) in enumerate(SAT):
    crystal('Pommel_Crystal_S%d' % i, rr, bl, tl, CRYSTAL if i % 2 else CRYSTAL_L,
            (math.cos(az) * 0.0158, math.sin(az) * 0.0158, -0.268),
            (math.pi - tl_ang, 0, az + math.pi / 2))

# ===========================================================================
# 5) 合并 / 法线 / 导出
# ===========================================================================
bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
sw = bpy.context.object
sw.name = 'Longsword_Crystal'
bpy.context.scene.cursor.location = (0, 0, 0)
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')

me = sw.data
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me)
bm.free()
me.update()

me.calc_loop_triangles()
xs = [v.co.x for v in me.vertices]
ys = [v.co.y for v in me.vertices]
zs = [v.co.z for v in me.vertices]
report = {
    'tris': len(me.loop_triangles), 'verts': len(me.vertices),
    'bbox_x': [round(min(xs), 4), round(max(xs), 4)],
    'bbox_y': [round(min(ys), 4), round(max(ys), 4)],
    'bbox_z': [round(min(zs), 4), round(max(zs), 4)],
    'materials': [m.name for m in me.materials],
}
print('REPORT ' + json.dumps(report))

bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_apply=True, export_yup=True, export_normals=True)
print('[export]', GLB, os.path.getsize(GLB))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'longsword_crystal.blend'))

# ===========================================================================
# 6) 预览渲染（Cycles；与法杖预览同套路）
# ===========================================================================
sc.render.engine = 'CYCLES'
sc.cycles.samples = 48
sc.cycles.use_denoising = False
sc.world = bpy.data.worlds.new('Studio')
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (.16, .185, .23, 1)
bg.inputs['Strength'].default_value = .55
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.0


def area(name, loc, power, size, color, target=(0, 0, 0.55)):
    d = bpy.data.lights.new(name, 'AREA')
    d.energy = power
    d.shape = 'DISK'
    d.size = size
    d.color = color
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - o.location).to_track_quat('-Z', 'Y').to_euler()


# 相机在 -X 侧看 +X —— 正是游戏里玩家看到的那一面
area('Key', (-2.6, 2.0, 1.6), 240, 2.6, (1.00, .94, .86), (0, 0, 0.50))
area('Fill', (-1.8, -2.6, 0.4), 85, 2.8, (.62, .74, 1.0), (0, 0, 0.45))
area('Rim', (1.6, -1.2, 2.2), 220, 2.4, (.70, .82, 1.0), (0, 0, 0.60))
d = bpy.data.lights.new('CrystalLight', 'POINT')
d.energy = 0.35
d.color = (.30, .72, 1.0)
d.shadow_soft_size = .05
o = bpy.data.objects.new('CrystalLight', d)
sc.collection.objects.link(o)
o.location = (-0.06, 0, ZC)

camd = bpy.data.cameras.new('Camera')
cam = bpy.data.objects.new('Camera', camd)
sc.collection.objects.link(cam)
camd.type = 'ORTHO'


def shot(path, loc, target, scale, rx, ry):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    camd.ortho_scale = scale
    sc.camera = cam
    sc.render.resolution_x = rx
    sc.render.resolution_y = ry
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


shot(os.path.join(OUT, 'longsword_full.png'), (-3.2, 0, 0.36), (0, 0, 0.36), 1.50, 900, 1500)
shot(os.path.join(OUT, 'longsword_guard.png'), (-2.0, 0, 0.050), (0, 0, 0.050), 0.42, 1300, 950)
shot(os.path.join(OUT, 'longsword_pommel.png'), (-2.0, 0, -0.275), (0, 0, -0.275), 0.24, 1000, 1000)
shot(os.path.join(OUT, 'longsword_q34.png'), (-2.3, -1.7, 1.05), (0, 0, 0.42), 1.58, 1000, 1500)
print('[done]')