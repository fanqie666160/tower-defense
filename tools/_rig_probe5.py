# -*- coding: utf-8 -*-
"""_rig_probe5.py —— 手指蒙皮权重体检：同指 3 骨之间的混合分布、跨指/跨手污染、掌指过渡"""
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
def nmj(k): return nodes[joints[k]].get('name', '')
names = [nmj(k) for k in range(len(joints))]
m = gj['meshes'][0]['primitives'][0]
P = acc(m['attributes']['POSITION']); W = acc(m['attributes']['WEIGHTS_0']); J = acc(m['attributes']['JOINTS_0'])

def fmt(n): return n.split('_')[0] + ('_' + n.split('_')[1] if n.startswith(('Bone_L', 'Bone_R', 'Hand')) else '')

# 每根手指的 3 骨名
chains = {}
for S in ('L', 'R'):
    chains[S] = {
        'index': [5, 6, 7], 'middle': [9, 10, 11], 'ring': [13, 14, 15], 'pinky': [17, 18, 19], 'thumb': [20, 21, 22],
    }
def bname(S, n): return 'Bone_' + S + '%03d' % n
# 名字实际是 Bone_L.005_018 形式（带点）
def find_bone(S, n):
    pre = 'Bone_%s.%03d' % (S, n)
    for k, nme in enumerate(names):
        if nme.startswith(pre): return k
    return -1

for S in ('L', 'R'):
    print('=' * 20, S)
    for fname, nums in chains[S].items():
        ks = [find_bone(S, n) for n in nums]
        if min(ks) < 0: print('missing', fname, ks); continue
        # 所有 主权重∈这三骨 的顶点
        vids = []
        for i, w in enumerate(W):
            b = max(range(4), key=lambda k: w[k])
            if J[i][b] in ks: vids.append(i)
        # 统计：单骨主导纯度；有多少顶点在这些骨上有权重；跨骨的混合强度
        pure = 0; mixed = 0; cross = 0
        wsum_self = 0.0; wsum_other = 0.0
        other_bones = defaultdict(float)
        for i in vids:
            sw = sum(w for j, w in zip(J[i], W[i]) if j in ks)
            if sw > 0.999: pure += 1
            else: mixed += 1
            for j, w in zip(J[i], W[i]):
                if w <= 0: continue
                if j in ks: wsum_self += w
                else:
                    other_bones[names[j].replace('.', '').split('_')[0] + '_' + str(names[j])[-3:]] += w
                    wsum_other += w
        top_other = sorted(other_bones.items(), key=lambda x: -x[1])[:4]
        print('%-7s verts=%4d pure=%.0f%% mixed=%.0f%%  w_self=%.1f w_other=%.1f  other_top=%s' % (
            fname, len(vids), 100 * pure / max(1, len(vids)), 100 * mixed / max(1, len(vids)), wsum_self, wsum_other,
            [(k, round(v, 1)) for k, v in top_other]))
        # 3 骨各自的平均权重和
        tot = [0.0, 0.0, 0.0]
        for i in vids:
            for j, w in zip(J[i], W[i]):
                if j in ks: tot[ks.index(j)] += w
        print('          bone weight sums:', [round(x, 1) for x in tot])