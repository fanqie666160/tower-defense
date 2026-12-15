# -*- coding: utf-8 -*-
"""_rig_probe4.py —— 用 IBM 校验绑定姿态：jointMatrix = W_joint * IBM，看默认节点姿态是不是绑定姿态"""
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
    return [struct.unpack_from('<' + fmt * n, buf, off + k * stride) for k in range(a['count'])]

nodes = gj['nodes']
def nm(i): return nodes[i].get('name', f'#{i}')
parent = {}
for i, nd in enumerate(nodes):
    for c in nd.get('children', []): parent[c] = i
def mmul(a, b):
    o = [0.0]*16
    for c in range(4):
        for r in range(4):
            o[c*4+r] = sum(a[k*4+r]*b[c*4+k] for k in range(4))
    return o
def trs(t, q, s):
    x, y, z, w = q
    xx, yy, zz = x*x, y*y, z*z
    xy, xz, yz = x*y, x*z, y*z
    wx, wy, wz = w*x, w*y, w*z
    return [(1-2*(yy+zz))*s[0], 2*(xy+wz)*s[0], 2*(xz-wy)*s[0], 0,
            2*(xy-wz)*s[1], (1-2*(xx+zz))*s[1], 2*(yz+wx)*s[1], 0,
            2*(xz+wy)*s[2], 2*(yz-wx)*s[2], (1-2*(xx+yy))*s[2], 0,
            t[0], t[1], t[2], 1]
def nodeM(i):
    nd = nodes[i]
    if 'matrix' in nd: return list(nd['matrix'])
    return trs(nd.get('translation', [0,0,0]), nd.get('rotation', [0,0,0,1]), nd.get('scale', [1,1,1]))
world = {}
def WM(i):
    if i in world: return world[i]
    M = nodeM(i)
    if i in parent: M = mmul(WM(parent[i]), M)
    world[i] = M; return M
skin = gj['skins'][0]; joints = skin['joints']
IBM = acc(skin['inverseBindMatrices'])
print('IBM count', len(IBM))
def matmul4(a, b):  # b as 4x4 rows given as tuple
    return a
# 关键检查：W_j * IBM_j 是否 = I
import itertools
def M4(t):  # tuple -> list
    return list(t)
for k in [0, 4, 15, 30, 31, 32]:
    j = joints[k]; W = WM(j); I = list(IBM[k])
    P = mmul(W, I)
    diag = [round(P[0],3), round(P[5],3), round(P[10],3)]
    tr = [round(P[12],3), round(P[13],3), round(P[14],3)]
    print('%-22s W.I diag=%s trans=%s' % (nm(j), diag, tr))
# IBM 位置 = 绑定姿态下关节在世界坐标的原点
print('\n=== 绑定姿态(bind)关节位置 = -(IBM^-1 的平移) 近似：用逆推 ===')
def inv_rigid(M):
    # 只处理刚体+尺度：R^T
    R = [[M[0],M[4],M[8]],[M[1],M[5],M[9]],[M[2],M[6],M[10]]]
    t = [M[12],M[13],M[14]]
    Rt = [[R[j][i] for j in range(3)] for i in range(3)]
    tt = [-sum(Rt[i][k]*t[k] for k in range(3)) for i in range(3)]
    return Rt, tt
for nmx in ['Hand_L_016','Bone_L.005_018','Bone_L.006_019','Bone_L.007_020','Bone_L.007_end_067','Bone_L.020_033','Bone_L.022_end_071','Hand_R_037']:
    k = [nm(j) for j in joints].index(nmx)
    Rt, tt = inv_rigid(list(IBM[k]))
    print('%-22s bindpos=(%+.4f,%+.4f,%+.4f)' % (nmx, *tt))