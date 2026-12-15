# -*- coding: utf-8 -*-
"""_rig_probe7.py —— 跨指权重串扰定量：混合了不同手指骨且双方权重都 >0.15 的顶点数；以及同一顶点权重最多的两骨组合"""
import json, os, struct
from collections import defaultdict

PROJ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(PROJ, 'art', 'arms', '_download', 'ak74m')
gj = json.load(open(os.path.join(SRC, 'scene.gltf'), encoding='utf-8'))
buf = open(os.path.join(SRC, 'scene.bin'), 'rb').read()
CT = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def acc(i):
    a = gj['accessors'][i]; bv = gj['bufferViews'][a['bufferView']]
    fmt, sz = CT[a['componentType']]; n = NC[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', sz * n)
    return [struct.unpack_from('<' + fmt * n, buf, off + k * stride) for k in range(a['count'])]

skin = gj['skins'][0]; joints = skin['joints']; nodes = gj['nodes']
names = [nodes[j].get('name', '') for j in joints]
m = gj['meshes'][0]['primitives'][0]
W = acc(m['attributes']['WEIGHTS_0']); J = acc(m['attributes']['JOINTS_0'])

def owner(k):
    """把 joint 映射到 手指/手掌 归属"""
    n = names[k]
    if n.startswith('Hand_L'): return 'handL'
    if n.startswith('Hand_R'): return 'handR'
    import re
    mm = re.match(r'Bone_([LR])\.(\d{3})_', n)
    if not mm: return 'other:' + n
    S, num = mm.group(1), int(mm.group(2))
    if num == 4: return 'palm' + S
    if num in (5, 6, 7): return 'index' + S
    if num in (9, 10, 11): return 'middle' + S
    if num in (13, 14, 15): return 'ring' + S
    if num in (17, 18, 19): return 'pinky' + S
    if num in (20, 21, 22): return 'thumb' + S
    return 'other:' + n

cross = 0; cross_mid = 0; tot_finger = 0
pairs = defaultdict(int)
for i in range(len(W)):
    ow = [(owner(J[i][b]), W[i][b]) for b in range(4) if W[i][b] > 1e-4]
    if not ow: continue
    dom = max(ow, key=lambda x: x[1])[0]
    if dom in ('handL', 'handR', 'palmL', 'palmR') or dom.startswith('other'): continue
    tot_finger += 1
    others = [(o, w) for o, w in ow if o != dom and w > 0.0]
    # 跨指：与主导骨不同指（且不是 palm/hand）
    cw = sum(w for o, w in others if o != dom and (o.startswith(('index', 'middle', 'ring', 'pinky', 'thumb'))) and o[:-1] != dom[:-1])
    if cw > 0: cross += 1
    if cw > 0.25: cross_mid += 1
    for o, w in others:
        if o[:-1] != dom[:-1] and o not in ('handL', 'handR', 'palmL', 'palmR'):
            pairs[(dom, o)] += 1
print('finger-dominant verts', tot_finger, 'with any cross-finger weight', cross, 'with cross-finger > 0.25', cross_mid)
for k, v in sorted(pairs.items(), key=lambda x: -x[1])[:12]:
    print('   %-10s <-> %-10s  %d verts' % (k[0], k[1], v))