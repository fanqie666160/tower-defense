# -*- coding: utf-8 -*-
# blender_grip_probe.py <glb> <outdir> —— 正确导入（guess_original_bind_pose=False）后，打印手部骨骼并渲染基准图
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, RDIR = argv[0], argv[1]
os.makedirs(RDIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC, guess_original_bind_pose=False)

print('ACTIONS:', [a.name for a in bpy.data.actions])
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
print('ARM', arm.name, 'mw scale', round(arm.matrix_world.to_scale().x, 4), 'bones', len(arm.data.bones))
print('ANIM_DATA:', None if not arm.animation_data else (arm.animation_data.action.name if arm.animation_data.action else 'no-action'))

mw = arm.matrix_world
rows = []
for b in arm.data.bones:
    m = b.name
    if ('Hand_' in m) or m.startswith('Bone_') or 'Forearm' in m or 'UpArm' in m:
        hw = mw @ b.head_local; tw = mw @ b.tail_local
        rows.append((m, round(hw.x, 3), round(hw.y, 3), round(hw.z, 3), 'len', round((tw - hw).length, 3)))
for r in sorted(rows): print('BONE', r)

me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
dg = bpy.context.evaluated_depsgraph_get(); ev = me.evaluated_get(dg); m2 = ev.to_mesh()
pw = [me.matrix_world @ v.co for v in m2.vertices]; ev.to_mesh_clear()
mn = Vector((min(p.x for p in pw), min(p.y for p in pw), min(p.z for p in pw)))
mx = Vector((max(p.x for p in pw), max(p.y for p in pw), max(p.z for p in pw)))
print('ARMS BBOX world', tuple(round(c, 3) for c in mn), tuple(round(c, 3) for c in mx))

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

def shot(look, radius, dirv, tag, resx=900, resy=700):
    scene.render.resolution_x = resx; scene.render.resolution_y = resy
    d = Vector(dirv).normalized()
    cam.location = Vector(look) + d * radius
    cam.rotation_euler = (Vector(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(RDIR, tag + '.png')
    bpy.ops.render.render(write_still=True)
    print('shot', tag)

for o in bpy.data.objects:
    if o.type == 'MESH' and o is not me: o.hide_render = True

def find_bone(prefix):
    for b in arm.data.bones:
        if b.name.startswith(prefix): return b
    return None
bL = find_bone('Bone_L.005_'); bR = find_bone('Bone_R.005_')
hl = mw @ bL.head_local; hr = mw @ bR.head_local
print('HAND L', tuple(round(c, 3) for c in hl), 'R', tuple(round(c, 3) for c in hr))
shot(hl, 1.6, (0.5, -1.0, 0.55), 'base_L_hand')
shot(hr, 1.6, (0.5, -1.0, 0.55), 'base_R_hand')
shot((mn + mx) / 2, (mx - mn).length * 1.35, (0.5, -1.0, 0.55), 'base_both')
shot((mn + mx) / 2, (mx - mn).length * 1.35, (-0.6, 1.0, 0.45), 'base_both_back')
print('PROBE_OK')