# -*- coding: utf-8 -*-
# blender_diag.py <glb> <outdir> —— 定位：不摆姿势直接渲染 vs 摆姿势后再渲染；检查骨骼矩阵缩放
import bpy, sys, re, os, math
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, RDIR = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not me: o.hide_render = True

vgn = [g.name for g in me.vertex_groups]
def is_finger(n): return re.search(r'Bone_L\.0(0[4-9]|1[0-9]|2[0-2])_', n) is not None
fg = {i for i, n in enumerate(vgn) if is_finger(n)}

def dom_bbox():
    dg = bpy.context.evaluated_depsgraph_get(); ev = me.evaluated_get(dg); m2 = ev.to_mesh()
    mw = me.matrix_world
    pts = []
    for v in me.data.vertices:
        gs = [(g.group, g.weight) for g in v.groups if g.weight > 1e-6]
        if not gs: continue
        d = max(gs, key=lambda t: t[1])[0]
        if d in fg: pts.append(mw @ m2.vertices[v.index].co)
    ev.to_mesh_clear()
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx, len(pts)

mn, mx, n = dom_bbox()
print('finger-dominant verts', n, 'bbox', tuple(round(c,2) for c in mn), tuple(round(c,2) for c in mx))

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'; scene.eevee.taa_render_samples = 16
scene.render.resolution_x = 800; scene.render.resolution_y = 640
world = scene.world or bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.10, 0.11, 0.14, 1); bg.inputs[1].default_value = 1.0
sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 3.5
so = bpy.data.objects.new('Sun', sun); scene.collection.objects.link(so); so.rotation_euler = (math.radians(50), 10 * math.pi / 180, 30 * math.pi / 180)
cam_d = bpy.data.cameras.new('C'); cam_d.lens = 40
cam = bpy.data.objects.new('C', cam_d); scene.collection.objects.link(cam); scene.camera = cam
cam_d.clip_start = 0.001; cam_d.clip_end = 200
center = (mn + mx) / 2; size = (mx - mn).length

def shot(name, ang):
    a = math.radians(ang); dist = size * 2.2
    cam.location = center + Vector((math.cos(a) * dist, math.sin(a) * dist, dist * 0.3))
    cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(RDIR, name); bpy.ops.render.render(write_still=True)

os.makedirs(RDIR, exist_ok=True)
shot('diag_nopose.png', 0)

# 打印一个指骨矩阵的缩放
pb = arm.pose.bones[[n for n in arm.pose.bones.keys() if 'Bone_L.005' in n][0]]
print('before pose: det(3x3)=', round(pb.matrix.to_3x3().determinant(), 5))
M = pb.matrix.copy(); head = M.to_translation()
R = Matrix.Rotation(math.radians(50), 4, Vector((1, 0, 0)))
pb.matrix = Matrix.Translation(head) @ R @ Matrix.Translation(-head) @ M
bpy.context.view_layer.update()
print('after 1 rot: det(3x3)=', round(pb.matrix.to_3x3().determinant(), 5))
print('DIAG OK')