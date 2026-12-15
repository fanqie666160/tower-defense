# -*- coding: utf-8 -*-
import json, os
P = r'E:\游戏开发区\02_塔防原型_浏览器版\art\arms\_download\ak74m\scene.gltf'
gj = json.load(open(P, encoding='utf-8'))
ns = gj['nodes']
for i, n in enumerate(ns):
    nm = n.get('name', '')
    if nm.startswith('Bone_L') or nm.startswith('Hand_L') or nm in ('IK_Hand_Cntrl_L_015', 'Forearm_L_04', 'UpArm_L_03', 'Arm_L_02'):
        t = n.get('translation', [0, 0, 0]); r = n.get('rotation', [0, 0, 0, 1])
        print('%-22s t=(%+.4f,%+.4f,%+.4f) r=(%+.3f,%+.3f,%+.3f,%+.3f) ch=%s' % (nm, t[0], t[1], t[2], r[0], r[1], r[2], r[3], n.get('children')))