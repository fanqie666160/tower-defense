# -*- coding: utf-8 -*-
"""blender_rig_clean.py —— Blender 绑骨层权重修正 + 导出新 GLB（不渲染）
用法: blender.exe -b -P blender_rig_clean.py -- <in.glb> <out.glb>
"""
import bpy, sys, re, os

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, DST = argv[0], argv[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
vgs = me.vertex_groups
vgn = [g.name for g in vgs]


def owner_of(name):
    m = re.search(r'Bone_([LR])\.?(\d{3})', name)
    if not m: return -1
    k = int(m.group(2))
    if k < 4: return -1
    if k <= 19: return (k - 4) >> 2
    if k <= 22: return 4
    return -1

own = [owner_of(n) for n in vgn]


def stats(tag):
    cross = heavy = 0; mass = 0.0
    for v in me.data.vertices:
        wf = [(own[g.group], g.weight) for g in v.groups if g.weight > 1e-6 and own[g.group] >= 0]
        if not wf: continue
        s = sum(w for _, w in wf)
        dom = max(wf, key=lambda t: t[1])
        others = [w for o, w in wf if o != dom[0]]
        if others:
            cross += 1; mass += sum(others)
            if dom[1] / s < 0.75: heavy += 1
    print(f'[stats:{tag}] multi-finger-owner verts={cross}  (dom share<0.75: {heavy})  cross-mass={mass:.2f}')
    return cross, heavy, mass

stats('before')

modified = 0; removed = 0; removed_mass = 0.0
for v in me.data.vertices:
    ws = [(g.group, g.weight) for g in v.groups if g.weight > 1e-6]
    if len(ws) < 2: continue
    wf = [(gi, w) for gi, w in ws if own[gi] >= 0]
    if not wf: continue
    dom_g, dom_w = max(wf, key=lambda t: t[1])
    f = own[dom_g]
    keep = []; drop = []
    for gi, w in ws:
        o = own[gi]
        if o < 0 or o == f: keep.append((gi, w))
        else: drop.append((gi, w))
    if not drop: continue
    s = sum(w for _, w in keep)
    if s < 0.3: continue
    for gi, w in drop:
        vgs[gi].remove([v.index]); removed += 1; removed_mass += w
    for gi, w in keep:
        vgs[gi].add([v.index], w / s, 'REPLACE')
    modified += 1

print(f'[clean] modified={modified}  removed_entries={removed}  removed_mass={removed_mass:.2f}')
stats('after')

bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', use_selection=False,
                          export_animations=True, export_skins=True, export_yup=True,
                          export_apply=False)
print('[export]', DST, os.path.getsize(DST))
print('RIG_CLEAN OK')