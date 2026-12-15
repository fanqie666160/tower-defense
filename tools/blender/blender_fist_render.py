# -*- coding: utf-8 -*-
"""blender_fist_render.py —— 导入一个 ak74 arms GLB，把左手四指掰成握拳姿态，四方位渲染
用法: blender.exe -b -P blender_fist_render.py -- <glb> <tag> <outdir> [curl_sign(1|-1)]
"""
import bpy, sys, re, os, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, TAG, RDIR = argv[0], argv[1], argv[2]
SIGN = float(argv[3]) if len(argv) > 3 else 1.0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]

# 只渲染手臂
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not me:
        o.hide_render = True


def find(side, k):
    for n in arm.pose.bones.keys():
        if re.match(rf'Bone_{side}\.0*{k:03d}_', n) or re.match(rf'Bone_{side}{k:03d}_', n):
            return n
    return None

# 左手：从食指到小指四根，每根 3 节 phalanx（005-007, 009-011, 013-015, 017-019）
names_all = {f: [find('L', 5 + 4 * f + j) for j in range(3)] for f in range(4)}
p0 = arm.matrix_world @ arm.pose.bones[names_all[0][0]].matrix.to_translation()
p1 = arm.matrix_world @ arm.pose.bones[names_all[0][1]].matrix.to_translation()
d = (p1 - p0).normalized()
pky = arm.matrix_world @ arm.pose.bones[names_all[3][0]].matrix.to_translation()
kline = (pky - p0).normalized()
axis = d.cross(kline).normalized() * SIGN   # 卷曲轴（armature/世界同向，arm.matrix_world 只含旋转+缩放）

angles = (0.75, 1.15, 0.75)   # rad = 43° / 66° / 43°
for f in range(4):
    for j, nm in enumerate(names_all[f]):
        pb = arm.pose.bones[nm]
        M = pb.matrix.copy()
        head = M.to_translation()
        R = Matrix.Rotation(angles[j], 4, axis)
        pb.matrix = Matrix.Translation(head) @ R @ Matrix.Translation(-head) @ M
        bpy.context.view_layer.update()

# 手部顶点包围盒（取权重在左手/左指骨上的顶点）
dg = bpy.context.evaluated_depsgraph_get()
ev = me.evaluated_get(dg); m2 = ev.to_mesh()
vg_names = [g.name for g in me.vertex_groups]
# 只用「手指骨」权重大于 0.5 的顶点定中心（不把袖筒算进去）
finger_groups = {i for i, n in enumerate(vg_names) if re.search(r'Bone_L\.0(0[4-9]|1[0-9]|2[0-2])_', n)}
mw = me.matrix_world
pts = []
for v in me.data.vertices:
    if any(g.group in finger_groups and g.weight > 0.5 for g in v.groups):
        pts.append(mw @ m2.vertices[v.index].co)
ev.to_mesh_clear()
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
center = (mn + mx) / 2
size = (mx - mn).length
print('hand bbox min', tuple(round(c, 2) for c in mn), 'max', tuple(round(c, 2) for c in mx))
print('hand bbox center', tuple(round(c, 2) for c in center), 'size', round(size, 3))

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.eevee.taa_render_samples = 24
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.render.image_settings.file_format = 'PNG'
world = scene.world or bpy.data.worlds.new('W'); scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
if bg:
    bg.inputs[0].default_value = (0.10, 0.11, 0.14, 1); bg.inputs[1].default_value = 1.0

sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 3.5
so = bpy.data.objects.new('Sun', sun); scene.collection.objects.link(so)
so.rotation_euler = (math.radians(50), math.radians(10), math.radians(30))
cam_d = bpy.data.cameras.new('C'); cam_d.lens = 40
cam = bpy.data.objects.new('C', cam_d); scene.collection.objects.link(cam)
scene.camera = cam
cam_d.clip_start = 0.001; cam_d.clip_end = 200

os.makedirs(RDIR, exist_ok=True)
for vi, ang in enumerate((0, 90, 180, 270)):
    a = math.radians(ang)
    dist = size * 2.6
    cam.location = center + Vector((math.cos(a) * dist, math.sin(a) * dist, dist * 0.30))
    cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(RDIR, f'{TAG}_v{vi}.png')
    bpy.ops.render.render(write_still=True)
print('FIST_RENDER OK', TAG)