import bpy, sys, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]; out = a[0]
f = np.load(out + '/field.npz'); N = int(f['N']); iy, ix = f['iy'], f['ix']; M = f['M']; t, s, sd1, sd2 = f['t'], f['s'], f['sd1'], f['sd2']; W = f['maxw'][M]; pos = f['pos'].astype(float); cov = f['cov']
sm = lambda x, a, b: (lambda u: u * u * (3 - 2 * u))(np.clip((x - a) / (b - a), 0, 1))
rng = np.random.default_rng(7); tab = rng.random((256, 256))
def noise(x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - xi, y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); g = lambda i, j: tab[(xi + i) & 255, (yi + j) & 255]
    return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v
# close seams that are only a few texels long come from overlapping patches: blur them away
b = np.maximum(sd2 - sd1, 0) / 2                       # distance to the seam with the next muscle
fade = 1 - sm(sd1, .002, .016)                         # dissolve into plain skin where no muscle is near
ends = sm(np.minimum(t, 1 - t) * f['wt'], -.004, .022)  # fibres run out into the tendon
sc = np.clip(s, 0, 1); belly = np.sqrt(np.clip(4 * sc * (1 - sc), 0, 1))
seam = 1 - np.exp(-b / .0034)
q = s * W / .0040 + M * 17.3; ph = noise(q * .35, t * 5 + M) * 2.2
fib = .62 * np.sin(2 * np.pi * (q + ph)) + .38 * np.sin(2 * np.pi * (q * 2.3 + ph * 1.7 + 1.1)); fib *= .45 + .9 * noise(q * .8 + 40, t * 7 + 9)
bundle = np.sin(2 * np.pi * (q / 4.2 + ph * .4))
h = fade * (.0026 * seam + .0016 * belly * ends + .00019 * fib * ends * seam + .00024 * bundle * ends * seam)
H = np.zeros((N, N)); H[iy, ix] = h; V = cov.copy()
def diff(A, ax):
    r = np.roll(A, -1, ax); l = np.roll(A, 1, ax); return r - l
Pu, Pv = diff(pos, 1), diff(pos, 0); lu, lv = np.linalg.norm(Pu, axis=2), np.linalg.norm(Pv, axis=2); hu, hv = diff(H, 1), diff(H, 0)
good = cov & np.roll(cov, 1, 0) & np.roll(cov, -1, 0) & np.roll(cov, 1, 1) & np.roll(cov, -1, 1) & (lu > 1e-7) & (lv > 1e-7) & (lu < .03) & (lv < .03)
gu = np.where(good, hu / np.maximum(lu, 1e-7), 0); gv = np.where(good, hv / np.maximum(lv, 1e-7), 0); gu, gv = np.clip(gu, -1.2, 1.2), np.clip(gv, -1.2, 1.2)
n = np.stack([-gu, -gv, np.ones_like(gu)], -1); n /= np.linalg.norm(n, axis=2, keepdims=True)
shade = np.full((N, N), .5); shade[iy, ix] = np.clip(.52 - fade * .24 * np.exp(-b / .0028) + fade * ends * (.045 * fib + .035 * bundle) * seam + fade * (1 - ends) * .10, 0, 1)
soft = np.zeros((N, N)); soft[iy, ix] = np.where(f['grp'] > 0, fade * sm(b, .0002, .0022) * (.35 + .65 * ends), 0); ids = np.zeros((N, N)); ids[iy, ix] = f['grp']
def dilate(A, c, k=6):
    A = A.copy(); c = c.copy()
    for _ in range(k):
        for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            r = np.roll(c, d, ax) & ~c; A[r] = np.roll(A, d, ax)[r]; c |= r
    return A
def save(name, rgb, fmt='PNG', q=90):
    im = bpy.data.images.new(name, rgb.shape[1], rgb.shape[0]); im.colorspace_settings.name = 'Non-Color'; px = np.ones((*rgb.shape[:2], 4)); px[..., :3] = rgb; im.pixels = px.ravel()
    sc = bpy.context.scene; sc.render.image_settings.file_format = fmt; im.filepath_raw = f'{out}/{name}.{fmt.lower()}'; im.file_format = fmt; im.save(quality=q) if fmt != 'PNG' else im.save()
save('normal', dilate(n, cov) * .5 + .5); save('shade', np.repeat(dilate(shade, cov)[..., None], 3, 2))
ds = N // 1024; save('mask', np.stack([ids, soft * 255, 0 * ids], -1)[::ds, ::ds] / 255)
