# -*- coding: utf-8 -*-
# blender_grip_pose.py <glb> <outdir> <weapon> [sides]
# 在 Blender 里按 grips / GRIP_POSE 的缠绕求解摆手指骨骼（pose），并渲染前后对比（带握柄代理圆柱）。
# 导入必须 guess_original_bind_pose=False（rest=AK 持枪姿态；否则 bind 是塌陷的）。
import bpy, sys, os, math
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, RDIR, WEAPON = argv[0], argv[1], argv[2]
SIDES = argv[3] if len(argv) > 3 else 'LR'
os.makedirs(RDIR, exist_ok=True)

RIFLE_SCALE = 1.121
HOLD_SCALE = {'staff': 0.70, 'dagger': 0.78, 'chainsaw': 0.62, 'longsword': 0.62, 'shortbow': 0.68}
# side -> (radius, mode, wrap[4], thumb[phi, y], fist)
GRIPS = {
    'dagger':    {'R': dict(radius=.019, mode=None, wrap=[1, 1, 1, 1], thumb=[74, .046], fist=0),
                  'L': dict(radius=0, mode='guard', wrap=[1, 1, 1, 1], thumb=[80, .040], fist=.022)},
    'longsword': {'R': dict(radius=.022, mode=None, wrap=[.9, 1, 1, 1], thumb=[70, .050], fist=0),
                  'L': dict(radius=.021, mode=None, wrap=[1, 1, 1, 1], thumb=[70, .048], fist=0)},
    'staff':     {'R': dict(radius=.034, mode=None, wrap=[.95, 1, 1, 1], thumb=[66, .050], fist=0),
                  'L': dict(radius=.027, mode=None, wrap=[.9, .95, 1, 1], thumb=[230, .050], fist=0)},
    'chainsaw':  {'R': dict(radius=.024, mode='vertical', wrap=[1, 1, 1, 1], thumb=[74, .046], fist=0),
                  'L': dict(radius=.015, mode=None, wrap=[1, 1, 1, 1], thumb=[74, .046], fist=0)},
    'shortbow':  {'R': dict(radius=.008, mode='string', wrap=[1, 1, 1, 1], thumb=[74, .044], fist=0),
                  'L': dict(radius=.033, mode='vertical', wrap=[.95, 1, 1, 1], thumb=[66, .050], fist=0)},
}
GRIP_PAD = 0.009
CZ = -0.334

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC, guess_original_bind_pose=False)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()

Mw = arm.matrix_world.copy()
Mw3 = Mw.to_3x3()
Mw3n = Mw3.normalized()
Mw3n_inv = Mw3n.inverted()
S = RIFLE_SCALE


def bname(prefix_unique):
    for b in arm.data.bones:
        if prefix_unique in b.name: return b.name
    raise KeyError(prefix_unique)


def finger_names(side, n):
    # 形如 Bone_L.005_018 —— 用编号匹配
    key = 'Bone_%s.%03d_' % (side, n)
    for b in arm.data.bones:
        if b.name.startswith(key): return b.name
    raise KeyError(key)


def hand_name(side):
    for b in arm.data.bones:
        if b.name.startswith('Hand_%s_' % side): return b.name
    raise KeyError('Hand_' + side)


def jworld(name):
    pb = arm.pose.bones[name]
    return Mw @ pb.head


def rotate_pb_world(pb, R_w):
    """绕骨骼头做世界空间旋转 R_w (3x3)"""
    R_a = Mw3n_inv @ R_w @ Mw3n
    pbm = pb.matrix.copy()
    h = pbm.translation.copy()
    pb.matrix = Matrix.Translation(h) @ R_a.to_4x4() @ Matrix.Translation(-h) @ pbm
    bpy.context.view_layer.update()


def bone_dir_world(name):
    pb = arm.pose.bones[name]
    h = Mw @ pb.head; t = Mw @ pb.tail
    return (t - h)


def aim_bone(name, dir_w):
    pb = arm.pose.bones[name]
    d = bone_dir_world(name)
    if d.length < 1e-9: return
    q = d.normalized().rotation_difference(dir_w.normalized())
    rotate_pb_world(pb, q.to_matrix())
    if os.environ.get('GRIP_DBG'):
        d2 = bone_dir_world(name).normalized()
        print('   [dbg] %s -> %s (want %s) head=%s' % (name, tuple(round(c, 3) for c in d2), tuple(round(c, 3) for c in dir_w.normalized()), tuple(round(c, 3) for c in (Mw @ pb.head))))


def clamp(v, a, b): return max(a, min(b, v))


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
    # T46：atan2 跨 ±π 分支时弦方向角会翻负（如 3.5 → −2.78），原 max(a, 前+0.02) 把它压成伸直 → 指尖不绕柄。
    # 逐节取离前一节最近的等价角（|Δ|≤π）；更细的负超伸留给下面的 clamp。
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

# ---------- 逐手计算 + 摆姿 ----------
def pose_side(weapon, side):
    cfg = GRIPS[weapon][side]
    sign = -1 if side == 'L' else 1
    W = jworld(hand_name(side))
    f5 = jworld(finger_names(side, 5)); f9 = jworld(finger_names(side, 9)); f17 = jworld(finger_names(side, 17))
    yv = (f5 - f17).normalized()
    xv = yv.cross((W - f9)).normalized()
    zv = xv.cross(yv)

    def local(p):
        # JS 手局部坐标 = Blender 世界坐标 × RIFLE_FIT.scale（已用 _grip_probe_js.cjs 对账：JS f17=(−.0075,−.1012,−.3314) ↔ Blender×1.121）
        d = p - W
        return Vector((d.dot(xv), d.dot(yv), d.dot(zv))) * S

    def world_dir_of_local(v):
        return (xv * v[0] + yv * v[1] + zv * v[2]).normalized()

    size = (0.25 if weapon == 'longsword' else 0.263) / HOLD_SCALE[weapon]
    fist = cfg.get('fist') or 0
    r = fist if fist else cfg['radius'] / size
    cz = CZ if not fist else -0.300
    C2 = (0.047 + r, cz)
    info = {'r': round(r, 4), 'size': round(size, 4), 'fingers': []}
    print('[grip] %s %s r=%.4f cz=%.3f' % (weapon, side, r, cz))

    # 四指
    for f in range(4):
        n0, n1, n2 = finger_names(side, 5 + 4 * f), finger_names(side, 5 + 4 * f + 1), finger_names(side, 5 + 4 * f + 2)
        n3 = None
        for b in arm.data.bones:
            if b.name.startswith('Bone_%s.%03d_end_' % (side, 7 + 4 * f)): n3 = b.name
        names3 = [n0, n1, n2]
        P = [local(jworld(n0)), local(jworld(n1)), local(jworld(n2))]
        P.append(local(Mw @ arm.data.bones[n3].head_local) if n3 else P[2] + (P[2] - P[1]))
        B2 = (-sign * P[0].x, P[0].z)
        Ls = [(P[i + 1] - P[i]).length for i in range(3)]
        drift = (0.12 - 0.07 * f) if cfg['mode'] == 'guard' else (0.02 * f - 0.042)
        wrap = cfg['wrap'][f]
        a = wrap_angles(B2, Ls, C2, r, drift, wrap)
        how = 'wrap'
        if a is None:
            _rho = r + GRIP_PAD; _ds = 1 / math.sqrt(1 + drift * drift)
            _d0 = math.hypot(B2[0] - C2[0], B2[1] - C2[1])
            _ca = (_d0 * _d0 + _rho * _rho - (Ls[0] * _ds) ** 2) / (2 * _d0 * _rho)
            print('  f%d wrap=None B2=%s d0=%.4f rho=%.4f l1=%.4f l2=%.4f l3=%.4f ca=%.4f' % (
                f, [round(v, 4) for v in B2], _d0, _rho, Ls[0] * _ds, Ls[1] * _ds, Ls[2] * _ds, _ca))
            tight = clamp((.085 - r) * 3, -.17, .19)
            a = [.55 + tight + .068 * f, 1.53 + tight + .073 * f, 2.57 + tight + .02 * f]
            how = 'fb'
        info['fingers'].append([round(v, 3) for v in a])
        for j in range(3):
            aim_l = Vector((-sign * math.sin(a[j]), drift, -math.cos(a[j])))
            aim_w = world_dir_of_local(aim_l)
            aim_bone(names3[j], aim_w)
        print('  f%d %s a=%s L=%s' % (f, how, [round(v, 3) for v in a], [round(v, 4) for v in Ls]))

    # 拇指
    if cfg.get('thumb'):
        tn = [finger_names(side, 20), finger_names(side, 21), finger_names(side, 22)]
        tend = None
        for b in arm.data.bones:
            if b.name.startswith('Bone_%s.022_end_' % side): tend = b.name
        Tj = [local(jworld(tn[0])), local(jworld(tn[1])), local(jworld(tn[2]))]
        Tj.append(local(Mw @ arm.data.bones[tend].head_local) if tend else Tj[2] + (Tj[2] - Tj[1]))
        TL = [(Tj[i + 1] - Tj[i]).length for i in range(3)]
        orig_w = [bone_dir_world(tn[k]).normalized() for k in range(3)]
        orig_l = [Vector((orig_w[k].dot(xv), orig_w[k].dot(yv), orig_w[k].dot(zv))) for k in range(3)]
        rho = r + GRIP_PAD + .003
        phi = math.radians(cfg['thumb'][0])
        target_l = Vector((-sign * (C2[0] + rho * math.cos(phi)), cfg['thumb'][1], cz + rho * math.sin(phi)))
        p0_w = jworld(tn[0])
        target_w = W + xv * target_l.x + yv * target_l.y + zv * target_l.z
        # CCD 在本地坐标（=世界方向等价，缩放统一）
        D = thumb_dirs(Vector((0, 0, 0)), [o.copy() for o in orig_l], TL, target_l - local(p0_w))
        for k in range(3):
            aim_bone(tn[k], world_dir_of_local(D[k]))
        info['thumb'] = [round(cfg['thumb'][0], 1)]
    return info, (W, xv, yv, zv, C2, r, cz)


# 材质/灯光/相机
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'; scene.eevee.taa_render_samples = 16
w = bpy.data.worlds.new('W'); scene.world = w; w.use_nodes = True
bg = w.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.12, 0.13, 0.16, 1); bg.inputs[1].default_value = 1.0
s = bpy.data.lights.new('KeySun', 'SUN'); s.energy = 3.5
so = bpy.data.objects.new('KeySun', s); scene.collection.objects.link(so); so.rotation_euler = (0.9, 0.1, 0.5)
s2 = bpy.data.lights.new('FillSun', 'SUN'); s2.energy = 1.5
so2 = bpy.data.objects.new('FillSun', s2); scene.collection.objects.link(so2); so2.rotation_euler = (0.6, 0.3, 2.6)
cd = bpy.data.cameras.new('ProbeCam'); cam = bpy.data.objects.new('ProbeCam', cd); scene.collection.objects.link(cam); scene.camera = cam
cd.lens = 45; cd.clip_start = 0.001; cd.clip_end = 100

arms_me = [o for o in bpy.data.objects if o.type == 'MESH' and any(sl.material and sl.material.name == 'arms' for sl in o.material_slots)][0]
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not arms_me: o.hide_render = True

cyl_mat = bpy.data.materials.new('HandleMat'); cyl_mat.use_nodes = True
bsdf = cyl_mat.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = (0.28, 0.12, 0.05, 1); bsdf.inputs['Roughness'].default_value = 0.55


def make_handle(center_w, axis_w, half_len, r_w):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r_w, depth=half_len * 2, location=center_w)
    ob = bpy.context.object; ob.name = 'HandleProxy'
    q = Vector((0, 0, 1)).rotation_difference(axis_w.normalized())
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = q
    ob.data.materials.append(cyl_mat)
    return ob


def shot(look, radius, dirv, tag, resx=900, resy=700):
    scene.render.resolution_x = resx; scene.render.resolution_y = resy
    cam.location = Vector(look) + Vector(dirv).normalized() * radius
    cam.rotation_euler = (Vector(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(RDIR, tag + '.png')
    bpy.ops.render.render(write_still=True)
    print('shot', tag)


for side in SIDES:
    # before 渲染：原始（rest=AK hold）
    cfg = GRIPS[WEAPON][side]
    f5 = jworld(finger_names(side, 5))
    shot(f5, 1.5, (0.55, -1.0, 0.5), 'grip_%s_%s_before' % (WEAPON, side))
    info, (W, xv, yv, zv, C2, r, cz) = pose_side(WEAPON, side)
    # 代理圆柱（世界）
    sgn = -1 if side == 'L' else 1
    # local_js = (world)·axes × S  →  world = local_js / S（S=1.121 是 RIFLE_FIT.scale）
    center_w = W + (xv * (-sgn * C2[0]) + zv * C2[1]) / S
    r_w = r / S
    ob = make_handle(center_w, yv, 0.45, r_w)
    print('HANDLE center', tuple(round(c, 3) for c in center_w), 'r_w', round(r_w, 4), 'axis', tuple(round(c, 3) for c in yv))
    look = (f5 + yv * 0.12)
    # 校验：摆姿后各指骨关节到代理圆柱轴线的垂距（应与 r_w + pad 同量级）
    for f in range(4):
        ds = []
        for j in range(3):
            pw = jworld(finger_names(side, 5 + 4 * f + j))
            rel = pw - center_w; rel = rel - yv * rel.dot(yv)
            ds.append(round(rel.length, 3))
        print('  WRAPCHK %s f%d joint->axis=%s r_w=%.3f' % (side, f, ds, r_w))
    ob.hide_render = True
    shot(look, 1.5, (0.55, -1.0, 0.5), 'grip_%s_%s_after' % (WEAPON, side))
    shot(look, 1.5, (-0.5, -1.0, 0.65), 'grip_%s_%s_after2' % (WEAPON, side))
    ob.hide_render = False
    shot(look, 2.4, tuple(yv), 'grip_%s_%s_endon' % (WEAPON, side))
    shot(look, 2.4, tuple(-yv), 'grip_%s_%s_endon2' % (WEAPON, side))
    bpy.data.objects.remove(ob, do_unlink=True)

print('GRIP_POSE_OK')