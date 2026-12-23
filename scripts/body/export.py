import bpy, sys, json, struct, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]; src, dst = a[0], a[1]
ob = bpy.data.objects['body']; rig = bpy.data.objects['rig']; me = ob.data; me.calc_loop_triangles()
to3 = lambda v: (v[0], v[2], -v[1])
bones = [b for b in rig.data.bones if b.name != 'Root']; bi = {b.name:i for i, b in enumerate(bones)}; gi = {g.index:g.name for g in ob.vertex_groups}
W = []
for v in me.vertices:
    w = sorted(((x.weight, bi[gi[x.group]]) for x in v.groups if gi[x.group] in bi and x.weight > 0), reverse=True)[:4] or [(1, bi['head'])]
    s = sum(x[0] for x in w); q = [round(x[0] / s * 255) for x in w]; q[0] += 255 - sum(q); W.append(([x[1] for x in w] + [0] * (4 - len(w)), q + [0] * (4 - len(q))))
uv = me.uv_layers[0].data; key = {}; order = []; index = []
for t in me.loop_triangles:
    for li, vi in zip(t.loops, t.vertices):
        u = uv[li].uv; k = (vi, round(u[0] * 65535), round(u[1] * 65535)); 
        if k not in key: key[k] = len(order); order.append(k)
        index.append(key[k])
P = np.array([to3(me.vertices[k[0]].co) for k in order]); lo, hi = P.min(0), P.max(0)
n = len(order); assert n < 65536
data = [np.round((P - lo) / (hi - lo) * 65535).astype('<u2'), np.round(np.array([to3(me.vertices[k[0]].normal) for k in order]) * 127).astype('i1'), np.array([k[1:] for k in order]).clip(0, 65535).astype('<u2'),
        np.array([W[k[0]][0] for k in order]).astype('u1'), np.array([W[k[0]][1] for k in order]).astype('u1'), np.array(index).astype('<u2')]
blob = b''; off = []
for d in data: blob += b'\0' * (-len(blob) % 4); off.append(len(blob)); blob += d.tobytes()
head = dict(vertices=n, indices=len(index), min=lo.tolist(), max=hi.tolist(), offsets=off, bones=[dict(name=b.name, parent=bi.get(b.parent.name, -1) if b.parent else -1, head=[round(x, 5) for x in to3(b.head_local)], tail=[round(x, 5) for x in to3(b.tail_local)]) for b in bones])
h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4)
open(dst + '/body.bin', 'wb').write(struct.pack('<I', len(h)) + h + blob); print('EXPORT', n, len(index) // 3, len(blob))
def conv(name, out, size, fmt, q):
    im = bpy.data.images.load(f'{src}/{name}.png'); im.colorspace_settings.name = 'Non-Color'
    if size != im.size[0]: im.scale(size, size)
    sc = bpy.context.scene; sc.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    im.filepath_raw = f'{dst}/{out}'; im.file_format = fmt; im.save(quality=q) if fmt != 'PNG' else im.save()
conv('normal', 'body-normal.webp', 2048, 'WEBP', 88); conv('shade', 'body-shade.webp', 1024, 'WEBP', 85); conv('mask', 'body-mask.png', 1024, 'PNG', 0)
