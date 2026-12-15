# -*- coding: utf-8 -*-
"""_rig_probe.py —— 解析 ak74m/scene.gltf 的骨架与蒙皮：关节层级、rest 姿态、指骨长度、权重分布"""
import json, os, struct, math, sys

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

# 找 skin 与 arms 网格
skin = gj['skins'][0]
joints = skin['joints']
print('skins', len(gj['skins']), 'joints', len(joints), 'root', nm(skin.get('skeleton', -1)))
ibm = acc(skin['inverseBindMatrices'])

# 节点父子
parent = {}
for i, nd in enumerate(nodes):
    for c in nd.get('children', []): parent[c] = i

# 每个 mesh 的 primitive 概览
for mi, m in enumerate(gj['meshes']):
    for pi, p in enumerate(m['primitives']):
        at = p['attributes']
        print('mesh', mi, nm(mi and 0 or 0) if False else m.get('name'), 'prim', pi, 'attrs', list(at.keys()), 'verts', gj['accessors'][at['POSITION']]['count'], 'mat', p.get('material'))

# 骨名索引
name2idx = {nm(j): j for j in joints}
# 找 arms 网格所在 mesh 的 primitive
arm_prim = None
for m in gj['meshes']:
    for p in m['primitives']:
        if 'JOINTS_0' in p['attributes']:
            arm_prim = p
            arm_mat = gj['materials'][p['material']]['name'] if 'material' in p else '?'
            print('skinned prim material:', arm_mat, 'verts', gj['accessors'][p['attributes']['POSITION']]['count'], 'indices', gj['accessors'][p['indices']]['count'] if 'indices' in p else None)

# 关节 rest 世界位置（node 层级 TRS 累乘很简单：这里直接用 glTF 的 node translation 等）
def to_mat(t, r, s):
    x, y, z, w = r
    xx, yy, zz = x*x, y*y, z*z
    xy, xz, yz = x*y, x*z, y*z
    wx, wy, wz = w*x, w*y, w*z
    R = [1-2*(yy+zz), 2*(xy+wz), 2*(xz-wy), 0,
         2*(xy-wz), 1-2*(xx+zz), 2*(yz+wx), 0,
         2*(xz+wy), 2*(yz-wx), 1-2*(xx+yy), 0,
         0, 0, 0, 1]
    for c in range(3):
        for rr in range(3):
            R[c*4+rr] *= s[c]
    R[12], R[13], R[14] = t
    return R

def mmul(a, b):  # column-major 4x4
    o = [0]*16
    for c in range(4):
        for r in range(4):
            o[c*4+r] = sum(a[k*4+r]*b[c*4+k] for k in range(4))
    return o

world = {}
def wm(i):
    if i in world: return world[i]
    nd = nodes[i]
    t = nd.get('translation', [0, 0, 0]); r = nd.get('rotation', [0, 0, 0, 1]); s = nd.get('scale', [1, 1, 1])
    M = to_mat(t, r, s)
    if i in parent: M = mmul(wm(parent[i]), M)
    world[i] = M
    return M

print('\n== joint world rest (translation of world matrix) ==')
for j in joints:
    M = wm(j)
    p = parent.get(j, -1)
    print(f'{nm(j):24s} parent={nm(p) if p>=0 else "-":22s} pos=({M[12]:+.4f},{M[13]:+.4f},{M[14]:+.4f})')