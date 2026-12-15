# -*- coding: utf-8 -*-
"""_rig_probe6.py —— 检查指骨 pivot 是否在指节几何中心：bind 姿态下 关节位置 vs 所属顶点簇质心/半径"""
import json, os, struct, math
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
IBM = acc(skin['inverseBindMatrices'])

def inv_rigid(M):
    R = [[M[0], M[4], M[8]], [M[1], M[5], M[9]], [M[2], M[6], M[10]]]
    t = [M[12], M[13], M[14]]
    Rt = [[R[j][i] for j in range(3)] for i in range(3)]
    tt = [-sum(Rt[i][k] * t[k] for k in range(3)) for i in range(3)]
    # 正交性检查
    err = max(abs(sum(Rt[i][k]*R[i2][k] for k in range(3)) - (1 if i == i2 else 0)) for i in range(3) for i2 in range(3))
    return Rt, tt, err

m = gj['meshes'][0]['primitives'][0]
P = acc(m['attributes']['POSITION']); W = acc(m['attributes']['WEIGHTS_0']); J = acc(m['attributes']['JOINTS_0'])

bind = {}
maxerr = 0
for k in range(len(joints)):
    Rt, tt, err = inv_rigid(list(IBM[k]))
    bind[k] = tt; maxerr = max(maxerr, err)
print('IBM 正交性最大误差', round(maxerr, 5))

clus = defaultdict(list)
for i, w in enumerate(W):
    b = max(range(4), key=lambda k: w[k])
    clus[J[i][b]].append(i)

for S in ('L',):
    print('\n======== 左手各关节 vs 顶点簇')
    for k, nme in enumerate(names):
        if not (nme.startswith('Bone_' + S) or nme.startswith('Hand_' + S)): continue
        idx = clus.get(k, [])
        if not idx: continue
        pts = [P[i] for i in idx]
        c = [sum(p[a] for p in pts) / len(pts) for a in range(3)]
        j = bind[k]
        d = math.dist(c, j)
        rad = max(math.dist(p, j) for p in pts)
        print('%-22s n=%4d  joint=(%+.4f,%+.4f,%+.4f) centroid=(%+.4f,%+.4f,%+.4f) dist=%.4f rad=%.4f' % (
            nme, len(idx), j[0], j[1], j[2], c[0], c[1], c[2], d, rad))