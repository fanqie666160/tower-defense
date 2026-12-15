# -*- coding: utf-8 -*-
# blender_probe2.py —— 权重串扰统计（修好正则）+ 坐标系/世界矩阵 + 手部骨世界坐标
import bpy, sys, re
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
glb = argv[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)

arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
print('ARM', arm.name, 'matrix_world', [round(v, 3) for row in arm.matrix_world for v in row])
print('MESH', me.name, 'matrix_world', [round(v, 3) for row in me.matrix_world for v in row])
mw = arm.matrix_world
for bn in ['Hand_L_016', 'Bone_L.004_017', 'Bone_L.005_018', 'Bone_L.006_019', 'Bone_L.007_020', 'Bone_L.007_end_067', 'Bone_L.020_033']:
    b = arm.data.bones.get(bn)
    if b:
        w = mw @ b.head_local
        print(f'  {bn:22s} rest_head_world=({w.x:+.4f},{w.y:+.4f},{w.z:+.4f})')

vgn = [g.name for g in me.vertex_groups]
def owner(g):
    m = re.search(r'Bone_([LR])\.?(\d{3})', g)
    if not m: return -1
    k = int(m.group(2))
    if k < 4: return -1
    if k <= 19: return (k - 4) >> 2
    if k <= 22: return 4
    return -1
own = [owner(g) for g in vgn]
print('arm-related groups sample:', [g for g in vgn if 'Bone_L' in g][:12])
tot_finger = 0; cross = 0; heavy = 0; crossmass = 0.0; mod = 0
for v in me.data.vertices:
    ws = [(own[g.group], g.weight) for g in v.groups if g.weight > 1e-6]
    wf = [(o, w) for o, w in ws if o >= 0]
    if not wf: continue
    tot_finger += 1
    s = sum(w for _, w in wf)
    dom = max(wf, key=lambda t: t[1])
    if len(set(o for o, _ in wf)) >= 2:
        cross += 1
        if dom[1] / s < 0.75: heavy += 1
        cm = sum(w for o, w in wf if o != dom[0])
        crossmass += cm; mod += 1
print(f'finger-dominant verts={tot_finger}  multi-finger={cross}  dom<0.75={heavy}  crossmass={crossmass:.2f}  modified={mod}')
print('PROBE2 OK')