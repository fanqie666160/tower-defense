# -*- coding: utf-8 -*-
# blender_import_test.py <glb> <outdir> —— 试不同导入选项，找能正确显示 AK 持枪姿态的路径
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, RDIR = argv[0], argv[1]
os.makedirs(RDIR, exist_ok=True)

props = [p.identifier for p in bpy.ops.import_scene.gltf.get_rna_type().properties]
print('IMPORT PROPS:', [p for p in props if 'anim' in p or 'bone' in p or 'bind' in p or 'skin' in p])

def shot(tag):
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
    dg = bpy.context.evaluated_depsgraph_get(); ev = me.evaluated_get(dg); m2 = ev.to_mesh()
    mw = me.matrix_world
    pw = [mw @ v.co for v in m2.vertices]
    ev.to_mesh_clear()
    mn = Vector((min(p.x for p in pw), min(p.y for p in pw), min(p.z for p in pw)))
    mx = Vector((max(p.x for p in pw), max(p.y for p in pw), max(p.z for p in pw)))
    print(tag, 'arms world bbox', tuple(round(c, 2) for c in mn), tuple(round(c, 2) for c in mx))
    for o in bpy.data.objects:
        if o.type == 'MESH' and o is not me: o.hide_render = True
    c = (mn + mx) / 2; s = (mx - mn).length
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'; scene.eevee.taa_render_samples = 12
    scene.render.resolution_x = 800; scene.render.resolution_y = 600
    world = scene.world or bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
    bg = world.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.1, 0.11, 0.14, 1); bg.inputs[1].default_value = 1.0
    sun = bpy.data.lights.new('S', 'SUN'); sun.energy = 3.5
    so = bpy.data.objects.new('S', sun); scene.collection.objects.link(so); so.rotation_euler = (0.9, 0.1, 0.5)
    cam_d = bpy.data.cameras.new('C'); cam_d.lens = 40
    cam = bpy.data.objects.new('C', cam_d); scene.collection.objects.link(cam); scene.camera = cam
    cam_d.clip_start = 0.001; cam_d.clip_end = 400
    cam.location = c + Vector((s * 0.55, -s * 0.75, s * 0.45))
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(RDIR, tag + '.png')
    bpy.ops.render.render(write_still=True)
    print('shot', tag)

# 变体 B: guess_original_bind_pose=False
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC, guess_original_bind_pose=False)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
if arm.animation_data: arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
shot('variantB_guessFalse')

# 变体 C: 默认导入 + 清掉动画 + pose 归零
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
if arm.animation_data: arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
shot('variantC_default_noanim')
print('IMPORT_TEST OK')