# -*- coding: utf-8 -*-
# blender_probe3.py —— 检查导入后 Blender 的 rest / pose 状态：骨骼 rest vs pose，网格是否被蒙皮变形
import bpy, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
glb = argv[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)

arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name == 'arms' for s in o.material_slots)][0]
print('pose_position =', arm.data.pose_position)
dg = bpy.context.evaluated_depsgraph_get()
ev = me.evaluated_get(dg)
m2 = ev.to_mesh()
xs = [v.co for v in m2.vertices]
mn = Vector((min(v.x for v in xs), min(v.y for v in xs), min(v.z for v in xs)))
mx = Vector((max(v.x for v in xs), max(v.y for v in xs), max(v.z for v in xs)))
xs0 = [v.co for v in me.data.vertices]
mn0 = Vector((min(v.x for v in xs0), min(v.y for v in xs0), min(v.z for v in xs0)))
mx0 = Vector((max(v.x for v in xs0), max(v.y for v in xs0), max(v.z for v in xs0)))
print('raw  mesh bbox (local):', tuple(round(c,2) for c in mn0), tuple(round(c,2) for c in mx0))
print('eval mesh bbox (local):', tuple(round(c,2) for c in mn), tuple(round(c,2) for c in mx))
ev.to_mesh_clear()
pb = arm.pose.bones['Hand_L_016']
print('Hand_L rest matrix_local T:', tuple(round(c,3) for c in arm.data.bones['Hand_L_016'].head_local))
print('Hand_L pose matrix      T:', tuple(round(c,3) for c in pb.matrix.to_translation()))
diff = sum(abs(pb.matrix[i][j] - pb.bone.matrix_local[i][j]) for i in range(4) for j in range4) if False else None
d = max(abs(pb.matrix[i][j] - pb.bone.matrix_local[i][j]) for i in range(4) for j in range(4))
print('Hand_L pose-vs-rest max|d| =', round(d, 4))
# 有多少 pose bone 的 matrix_basis 不是单位阵
nn = [b.name for b in arm.pose.bones if any(abs(b.matrix_basis[i][j] - (1.0 if i == j else 0.0)) > 1e-4 for i in range(4) for j in range(4))]
print('pose bones with non-identity matrix_basis:', len(nn), nn[:10])
print('PROBE3 OK')