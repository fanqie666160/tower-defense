# -*- coding: utf-8 -*-
# blender_probe.py —— 用 Blender 4.5 导入 ak74_arms.glb，摸清骨架 / 蒙皮 / 姿态
# 用法: blender.exe -b -P blender_probe.py -- <glb路径>
import bpy, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
glb = argv[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)

print('== OBJECTS ==')
for o in bpy.data.objects:
    if o.type == 'MESH':
        print(f'  MESH {o.name} verts={len(o.data.vertices)} polys={len(o.data.polygons)} vgroups={len(o.vertex_groups)} mods={[m.type for m in o.modifiers]} mats={[s.material.name if s.material else None for s in o.material_slots]}')
    elif o.type == 'ARMATURE':
        print(f'  ARMATURE {o.name} bones={len(o.data.bones)}')
    else:
        print(f'  {o.type} {o.name}')

arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
print('== BONES (first 30) ==')
for b in list(arm.data.bones)[:30]:
    h = b.head_local; t = b.tail_local
    print(f'  {b.name:26s} parent={(b.parent.name if b.parent else "-"):22s} head=({h.x:+.3f},{h.y:+.3f},{h.z:+.3f}) len={b.length:.4f}')

# 找手部关键骨
names = [b.name for b in arm.data.bones]
hand_l = [n for n in names if n.startswith('Hand_L')]
print('Hand_L candidates:', hand_l)
for n in names:
    if n.startswith(('Bone_L0', 'Bone_L1', 'Bone_L2', 'Hand_L', 'Forearm_L', 'UpArm_L')):
        b = arm.data.bones[n]
        h = b.head_local
        print(f'  L {n:24s} head=({h.x:+.4f},{h.y:+.4f},{h.z:+.4f}) len={b.length:.4f}')

# 蒙皮权重统计：手臂网格上，同一顶点跨指（不同手指骨）的混合情况
me = None
for o in bpy.data.objects:
    if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots):
        me = o
if me:
    vgn = [g.name for g in me.vertex_groups]
    print('arms mesh:', me.name, 'vgroups', len(vgn), vgn[:8], '...')
    import re
    def owner(g):
        m = re.search(r'Bone_L(\d{3})', g)
        if not m: return -1
        k = int(m.group(1))
        if k < 4: return -1
        if k <= 19: return (k - 4) >> 2
        if k <= 22: return 4
        return -1
    own = [owner(g) for g in vgn]
    cross = 0; heavy = 0
    for v in me.data.vertices:
        ws = [(own[g.group], g.weight) for g in v.groups if g.weight > 0]
        ws2 = [(o2, w) for o2, w in ws if o2 >= 0]
        if len(ws2) >= 2:
            tot = sum(w for _, w in ws2)
            mx = max(w for _, w in ws2)
            if mx / tot < 0.75: heavy += 1
            cross += 1
    print(f'  vertices with >=2 finger-owners: {cross}  (max-owner share < 0.75: {heavy})')
    print('  sample vertex groups:', [vgn[g.group] for g in me.data.vertices[0].groups])
print('PROBE OK')