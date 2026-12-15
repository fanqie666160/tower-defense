# -*- coding: utf-8 -*-
# blender_diag2.py <glb> <outdir> —— 对比 REST 显示 vs POSE 显示，找变形异常顶点
import bpy, sys, re, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, RDIR = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not me: o.hide_render = True
vgn = [g.name for g in me.vertex_groups]

def eval_pos():
    dg = bpy.context.evaluated_depsgraph_get(); ev = me.evaluated_get(dg); m2 = ev.to_mesh()
    out = [Vector(v.co) for v in m2.vertices]; ev.to_mesh_clear(); return out

arm.data.pose_position = 'POSE'; bpy.context.view_layer.update()
pp = eval_pos()
arm.data.pose_position = 'REST'; bpy.context.view_layer.update()
pr = eval_pos()
ds = sorted(((pp[i] - pr[i]).length, i) for i in range(len(pp)))
print('pose-vs-rest displacement: median', round(ds[len(ds)//2][0], 2), 'p95', round(ds[int(len(ds)*0.95)][0], 2), 'max', round(ds[-1][0], 2))
for d, i in ds[-6:]:
    gs = sorted(((g.weight, vgn[g.group]) for g in me.data.vertices[i].groups if g.weight > 1e-4), reverse=True)[:4]
    print('  big-disp', round(d, 2), 'v', i, gs)
# 权重和
bad = sum(1 for v in me.data.vertices if abs(sum(g.weight for g in v.groups) - 1.0) > 0.01)
print('verts with weight-sum != 1:', bad, '/', len(me.data.vertices))
# rest 渲染（此时 modifier 不生效）
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'; scene.eevee.taa_render_samples = 16
scene.render.resolution_x = 800; scene.render.resolution_y = 640
world = scene.world or bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.10, 0.11, 0.14, 1); bg.inputs[1].default_value = 1.0
sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 3.5
so = bpy.data.objects.new('Sun', sun); scene.collection.objects.link(so); so.rotation_euler = (math.radians(50), 0.17, 0.5)
cam_d = bpy.data.cameras.new('C'); cam_d.lens = 40
cam = bpy.data.objects.new('C', cam_d); scene.collection.objects.link(cam); scene.camera = cam
cam_d.clip_start = 0.001; cam_d.clip_end = 500
mw = me.matrix_world
pw = [mw @ p for p in pr]
mn = Vector((min(p.x for p in pw), min(p.y for p in pw), min(p.z for p in pw)))
mx = Vector((max(p.x for p in pw), max(p.y for p in pw), max(p.z for p in pw)))
c = (mn + mx) / 2; s = (mx - mn).length
cam.location = c + Vector((s * 0.8, -s * 0.9, s * 0.5))
cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
os.makedirs(RDIR, exist_ok=True)
scene.render.filepath = os.path.join(RDIR, 'diag_rest.png')
bpy.ops.render.render(write_still=True)
print('DIAG2 OK')