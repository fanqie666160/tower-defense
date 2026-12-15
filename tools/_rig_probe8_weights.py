# -*- coding: utf-8 -*-
"""_rig_probe8_weights.py —— 统计 T44「指区跨指权重清洗」改了多少顶点/多少权重质量"""
import json, os, struct, re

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
    norm = a.get('normalized', False)
    out = []
    for k in range(a['count']):
        vals = struct.unpack_from('<' + fmt * n, buf, off + k * stride)
        if norm and fmt in ('B', 'H'):
            mx = 255.0 if fmt == 'B' else 65535.0
            vals = tuple(v / mx for v in vals)
        out.append(vals)
    return out

nodes = gj['nodes']; skin = gj['skins'][0]
jn = [nodes[i].get('name', '') for i in skin['joints']]
def idx3(s):
    m = re.search(r'(\d{3})', s)
    return int(m.group(1)) if m else -1
num = [idx3(n) for n in jn]
own = [-1 if k < 4 else ((k - 4) >> 2 if k <= 19 else (4 if k <= 22 else -1)) for k in num]
print('joints', len(jn), 'sample', jn[:3], jn[5:8])

arms = None
for m in gj['meshes']:
    for p in m['primitives']:
        if 'JOINTS_0' in p['attributes'] and gj['materials'][p['material']]['name'] == 'arms':
            arms = p
J = acc(arms['attributes']['JOINTS_0']); W = acc(arms['attributes']['WEIGHTS_0'])
n = len(J)
mod = 0; rm_mass = 0.0; rm_ent = 0; mv_side = {'L': 0, 'R': 0}
heavy_before = 0; heavy_after = 0
for i in range(n):
    w = [(J[i][k], W[i][k]) for k in range(4) if W[i][k] > 0]
    if len(w) < 2: continue
    dom = max(w, key=lambda x: x[1])
    f = own[dom[0]]
    if f < 0: continue
    keep = [(b, x) for b, x in w if own[b] == f or jn[b].startswith('Hand_')]
    s = sum(x for _, x in keep)
    if s < 0.3 or len(keep) == len(w): continue
    cross = sum(x for b, x in w if own[b] != f and not jn[b].startswith('Hand_'))
    if cross > 0.25: heavy_before += 1
    mod += 1; rm_mass += cross; rm_ent += len(w) - len(keep)
    side = 'L' if 'L' in jn[dom[0]] else 'R'
    mv_side[side] += 1
print(f'arms verts={n}  modified={mod} (L {mv_side["L"]} / R {mv_side["R"]})  entries_removed={rm_ent}  mass_removed={rm_mass:.3f}  avg={rm_mass/max(1,mod):.3f}')
print(f'含跨指权重的指区顶点里，跨指质量>0.25 的：{heavy_before}（全部被清洗）')