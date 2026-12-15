# -*- coding: utf-8 -*-
"""_rig_probe3.py —— 算 rest 姿态下关节世界坐标、指骨长度、各骨顶点簇的粗细；看蒙皮权重是否平滑"""
import json, os, struct, math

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
    out = []
    for k in range(a['count']):
        vals = struct.unpack_from('<' + fmt * n, buf, off + k * stride)
        out.append(vals if n > 1 else vals[0])
    return out

nodes = gj['nodes']
def nm(i): return nodes[i].get('name', f'#{i}')
parent = {}
for i, nd in enumerate(nodes):
    for c in nd.get('children', []): parent[c] = i

# --- 矩阵工具（列主序 4x4）---
def ident(): return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]
def mmul(a, b):
    o = [0]*16
    for c in range(4):
        for r in range(4):
            o[c*4+r] = sum(a[k*4+r]*b[c*4+k] for k in range(4))
    return o
def trs(t, q, s):
    x, y, z, w = q
    xx, yy, zz = x*x, y*y, z*z
    xy, xz, yz = x*y, x*z, y*z
    wx, wy, wz = w*x, w*y, w*z
    R = [(1-2*(yy+zz))*s[0], 2*(xy+wz)*s[0], 2*(xz-wy)*s[0], 0,
         2*(xy-wz)*s[1], (1-2*(xx+zz))*s[1], 2*(yz+wx)*s[1], 0,
         2*(xz+wy)*s[2], 2*(yz-wx)*s[2], (1-2*(xx+yy))*s[2], 0,
         t[0], t[1], t[2], 1]
    return R
def nodeM(i):
    nd = nodes[i]
    if 'matrix' in nd: return nd['matrix']
    return trs(nd.get('translation', [0,0,0]), nd.get('rotation', [0,0,0,1]), nd.get('scale', [1,1,1]))
world = {}
def WM(i):
    if i in world: return world[i]
    M = nodeM(i)
    if i in parent: M = mmul(WM(parent[i]), M)
    world[i] = M
    return M
def pos(M): return (M[12], M[13], M[14])

skin = gj['skins'][0]; joints = skin['joints']
jn = {nm(j): j for j in joints}
print('=== rest 关节世界坐标（左手指链）===')
chain = ['Hand_L_016', 'Bone_L.004_017', 'Bone_L.005_018', 'Bone_L.006_019', 'Bone_L.007_020', 'Bone_L.007_end_067',
         'Bone_L.008_021', 'Bone_L.009_022', 'Bone_L.010_023', 'Bone_L.011_024', 'Bone_L.011_end_068',
         'Bone_L.012_025', 'Bone_L.013_026', 'Bone_L.014_027', 'Bone_L.015_028', 'Bone_L.015_end_069',
         'Bone_L.016_029', 'Bone_L.017_030', 'Bone_L.018_031', 'Bone_L.019_032', 'Bone_L.019_end_070',
         'Bone_L.020_033', 'Bone_L.021_034', 'Bone_L.022_035', 'Bone_L.022_end_071']
prev = None
for n in chain:
    p = pos(WM(jn[n]))
    d = '' if prev is None else ' len=%.4f' % math.dist(p, prev)
    print('%-22s (%+.4f,%+.4f,%+.4f)%s' % (n, p[0], p[1], p[2], d)); prev = p

# --- arms mesh 的 primitive ---
m = gj['meshes'][0]['primitives'][0]
P = acc(m['attributes']['POSITION']); W = acc(m['attributes']['WEIGHTS_0']); J = acc(m['attributes']['JOINTS_0'])
print('\nverts', len(P), 'sample', P[0], J[0], W[0])
# 顶点空间 → 世界：找 mesh 节点
meshnode = None
for i, nd in enumerate(nodes):
    if 'mesh' in nd and nd['mesh'] == 0: meshnode = i
print('mesh node', meshnode, nm(meshnode) if meshnode is not None else None, 'nodeM', [round(x,4) for x in nodeM(meshnode)] if meshnode is not None else '')
MW = WM(meshnode) if meshnode is not None else ident()

def wp(v):
    x, y, z = v
    return (MW[0]*x+MW[4]*y+MW[8]*z+MW[12], MW[1]*x+MW[5]*y+MW[9]*z+MW[13], MW[2]*x+MW[6]*y+MW[10]*z+MW[14])

# 权重统计
cnt1 = cnt2 = cnt3 = cnt4 = 0
for w in W:
    n = sum(1 for x in w if x > 0.001)
    if n == 1: cnt1 += 1
    elif n == 2: cnt2 += 1
    elif n == 3: cnt3 += 1
    else: cnt4 += 1
print('weights per-vertex count: 1=%d 2=%d 3=%d 4=%d' % (cnt1, cnt2, cnt3, cnt4))

# 每根骨：顶点簇的质心与 bbox（世界）
from collections import defaultdict
clus = defaultdict(list)
for i, w in enumerate(W):
    b = max(range(4), key=lambda k: w[k])
    clus[joints[J[i][b]]].append(i)
print('\n=== 左手指骨顶点簇（世界 rest）===')
for n in chain:
    j = jn[n]; idx = clus.get(j, [])
    if not idx: print('%-22s (no verts)' % n); continue
    pts = [wp(P[k]) for k in idx]
    cx = sum(p[0] for p in pts)/len(pts); cy = sum(p[1] for p in pts)/len(pts); cz = sum(p[2] for p in pts)/len(pts)
    print('%-22s n=%4d centroid=(%+.4f,%+.4f,%+.4f) joint=(%+.4f,%+.4f,%+.4f)' % (n, len(idx), cx, cy, cz, *pos(WM(j))))