import bpy, sys, os, math, time, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from muscles import MUSCLES, GROUPS
a = sys.argv[sys.argv.index('--') + 1:]; out = a[0]; N = int(a[1]); t0 = time.time()
ob = bpy.data.objects['body']; me = ob.data; rig = bpy.data.objects['rig']
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
no = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('normal', no); no = no.reshape(-1, 3)
me.calc_loop_triangles(); tri = np.array([t.vertices[:] for t in me.loop_triangles]); tl = np.array([t.loops[:] for t in me.loop_triangles])
uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
# limb-only surfaces so a ray from one limb never lands on another
gi = {g.index:g.name for g in ob.vertex_groups}
dom = []
for v in me.vertices:
    g = max(((x.weight, gi[x.group]) for x in v.groups if gi[x.group] in rig.data.bones), default=(0, 'pelvis'))[1]; dom.append(g)
kind = lambda n: 'U' if n.startswith('upperarm') else 'F' if n.startswith(('lowerarm', 'hand')) else 'H' if n.startswith('thigh') else 'S' if n.startswith(('calf', 'foot')) else 'T'
kd = np.array([kind(n) for n in dom]); left = co[:, 0] > -.004
near = {'T':'TUH', 'U':'UTF', 'F':'FU', 'H':'HTS', 'S':'SH', 'u':'UF', 'h':'HS', 't':'TH'}  # small letters: far from the trunk, limb only
bvh = {}
for f in near:
    keep = np.isin(kd, list(near[f])) & (left if f not in 'Tt' else True)
    sel = tri[keep[tri].all(1)]; bvh[f] = BVHTree.FromPolygons([Vector(c) for c in co], sel.tolist())
allb = BVHTree.FromPolygons([Vector(c) for c in co], tri[left[tri].all(1)].tolist())
B = rig.data.bones; J = lambda n, e='head': np.array(getattr(B[n], e + '_local'))
def frame(p, q, front, outw):
    ax = (q - p); ln = np.linalg.norm(ax); ax = ax / ln; f = np.array(front, float); f -= ax * f.dot(ax); f /= np.linalg.norm(f)
    o = np.cross(ax, f); o *= np.sign(o.dot(np.array(outw, float))) or 1; return p, ax * ln, f, o
FR = {'U':frame(J('upperarm_l'), J('lowerarm_l'), (0, -1, 0), (1, 0, 1)), 'F':frame(J('lowerarm_l'), J('hand_l'), (.3, -.2, 1), (1, .3, 0)),
      'H':frame(J('thigh_l'), J('calf_l'), (0, -1, 0), (1, 0, 0)), 'S':frame(J('calf_l'), J('foot_l'), (0, -1, 0), (1, 0, 0))}
def pt(p):
    f, t, an = p; r = math.radians(an)
    if f == 'T': o = np.array((0, -.02 if t < 1.45 else .0, t)); d = np.array((math.sin(r), -math.cos(r), 0))
    else: b, ax, fr, ow = FR[f]; o = b + ax * t; d = fr * math.cos(r) + ow * math.sin(r)
    if f == 'T' and t > 1.45: o[1] = -.02
    # last hit going outwards = the skin
    key = f.lower() if f in 'UH' and t > .24 or f == 'T' and t < 1.40 else f; reach = .5 if f == 'T' else .17 if key == f or f == 'H' else .11
    hit = None; org = Vector(o + d * reach)
    for _ in range(4):
        h = bvh[key].ray_cast(org, Vector(-d), reach)
        if h[0] is None: break
        hit = h[0]; break
    if hit is None: hit = bvh[key].find_nearest(Vector(o + d * .06))[0]
    return np.array(hit)
def curve(ps, n):
    P = np.array([pt(p) for p in ps]); 
    if len(P) == 2: k = np.linspace(0, 1, n)[:, None]; return P[0] * (1 - k) + P[1] * k
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); res = []
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; 
    for s in np.linspace(0, seg[-1], n):
        i = min(np.searchsorted(seg, s, 'right') - 1, len(P) - 2); u = (s - seg[i]) / (seg[i + 1] - seg[i]); p0, p1, p2, p3 = Q[i:i + 4]
        res.append(.5 * ((2 * p1) + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3))
    return np.array(res)
NT, NS = 44, 18; samp = []; tt = []; ts = []; mid = []
for mi, (name, group, e0, e1) in enumerate(MUSCLES):
    c0, c1 = curve(e0, NT), curve(e1, NT); k = np.linspace(0, 1, NS)[None, :, None]; G = c0[:, None] * (1 - k) + c1[:, None] * k
    lim = {p[0] for p in e0 + e1}; near_b = bvh['t'] if lim == {'T'} and max(p[1] for p in e0 + e1) < 1.40 else allb if 'T' in lim or len(lim) > 1 else bvh[{'U':'u', 'H':'h'}.get(next(iter(lim)), next(iter(lim)))] if min(p[1] for p in e0 + e1) > .1 else bvh[next(iter(lim))]
    for _ in range(1): G = np.array([[near_b.find_nearest(Vector(p))[0][:] for p in row] for row in G])
    dt = np.gradient(G, 1 / (NT - 1), axis=0); ds = np.gradient(G, 1 / (NS - 1), axis=1)
    samp.append(G.reshape(-1, 3)); tt.append(dt.reshape(-1, 3)); ts.append(ds.reshape(-1, 3)); mid.append(np.full(NT * NS, mi))
samp = np.vstack(samp); tt = np.vstack(tt); ts = np.vstack(ts); mid = np.concatenate(mid)
st = np.tile(np.stack(np.meshgrid(np.linspace(0, 1, NT), np.linspace(0, 1, NS), indexing='ij'), -1).reshape(-1, 2), (len(MUSCLES), 1))
# rasterise the UV layout: position and normal for every texel
pos = np.zeros((N, N, 3)); nor = np.zeros((N, N, 3)); cov = np.zeros((N, N), bool)
for T3, L3 in zip(tri, tl):
    q = uv[L3] * N - .5; lo = np.maximum(np.floor(q.min(0)).astype(int), 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 1, N)
    if (hi <= lo).any(): continue
    X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
    if abs(d) < 1e-12: continue
    w0 = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / d; w1 = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / d; w2 = 1 - w0 - w1
    m = (w0 >= -.02) & (w1 >= -.02) & (w2 >= -.02)
    if not m.any(): continue
    w = np.stack([w0[m], w1[m], w2[m]], -1); y, x = Y[m], X[m]; pos[y, x] = w @ co[T3]; nor[y, x] = w @ no[T3]; cov[y, x] = True
print('raster', round(time.time() - t0, 1), cov.mean())
iy, ix = np.nonzero(cov); P = pos[iy, ix].copy(); mir = P[:, 0] < 0; P[mir, 0] *= -1
kdt = KDTree(len(samp))
for i, p in enumerate(samp): kdt.insert(p, i)
kdt.balance()
K = 26; idx = np.empty((len(P), K), np.int32)
half = ~mir
for j, p in enumerate(P): idx[j] = [q[1] for q in kdt.find_n(p, K)]
print('kd', round(time.time() - t0, 1))
def signed(n):
    """signed distance to the patch near sample n: negative inside, measured from its nearest edge"""
    D = P - samp[n]; Tt, Ts = tt[n], ts[n]; aa = (Tt * Tt).sum(1); bb = (Ts * Ts).sum(1); ab = (Tt * Ts).sum(1); dA = (D * Tt).sum(1); dB = (D * Ts).sum(1); det = np.maximum(aa * bb - ab * ab, 1e-10)
    tq = st[n, 0] + (dA * bb - dB * ab) / det; sq = st[n, 1] + (dB * aa - dA * ab) / det; wt, ws = np.sqrt(aa), np.sqrt(bb)
    ot = np.maximum(np.maximum(-tq, tq - 1), 0) * wt; os_ = np.maximum(np.maximum(-sq, sq - 1), 0) * ws; it = np.minimum(tq, 1 - tq) * wt; is_ = np.minimum(sq, 1 - sq) * ws
    out = np.hypot(ot, os_); r = .009; ins = np.minimum(it, is_) - np.maximum(r - np.maximum(it, is_), 0) * .4
    nrm = np.abs((D * Nn).sum(1)); return np.where(out > 0, out, -ins) + np.maximum(nrm - .01, 0), tq, sq, ws, wt
Nn = nor[iy, ix].copy(); Nn[mir, 0] *= -1
# best sample of each distinct muscle among the neighbours (up to 4)
cm = mid[idx]; cand = [idx[:, 0]]; seen = [cm[:, 0]]
for _ in range(3):
    ok = np.ones_like(cm, bool)
    for q in seen: ok &= cm != q[:, None]
    f = ok.argmax(1); has = ok.any(1); n = np.where(has, idx[np.arange(len(P)), f], -1); cand.append(n); seen.append(np.where(has, cm[np.arange(len(P)), f], seen[0]))
res = [signed(np.maximum(n, 0)) for n in cand]; sd = np.stack([np.where(n < 0, .05, r[0]) for n, r in zip(cand, res)])
o = np.argsort(sd, 0); g = np.arange(len(P)); b1, b2 = o[0], o[1]; pick = lambda k, b: np.stack([r[k] for r in res])[b, g]
sd1, sd2 = sd[b1, g], sd[b2, g]; M = np.stack(seen)[b1, g]; tq, sq, ws, wt = (pick(k, b1) for k in (1, 2, 3, 4))
np.savez(out + '/field.npz', N=N, iy=iy, ix=ix, P=pos[iy, ix], Nn=nor[iy, ix], M=M, t=tq, s=sq, ws=ws, wt=wt, sd1=sd1, sd2=sd2, grp=np.array([GROUPS.index(m[1]) for m in MUSCLES])[M], pos=pos.astype(np.float32), cov=cov, maxw=np.array([np.sqrt((ts[mid == m] ** 2).sum(1)).max() for m in range(len(MUSCLES))]))
print('done', round(time.time() - t0, 1))
