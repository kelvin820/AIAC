import * as T from './vendor/three.module.js';
import {createBody, loadBody} from './strength-body.js';
import {getClip, progressAt, skeleton} from './strength-motion.js';

const Y = new T.Vector3(0, 1, 0), v3 = a => new T.Vector3(...a);
const SEAT_TOP = .42;

/* ---------- Studio ---------- */
// Soft boxes for reflections and fill, built once per renderer instead of shipping an HDR image.
function studio(renderer) {
  const scene = new T.Scene(); scene.background = new T.Color(.62, .64, .65);
  const panel = (x, y, z, w, h, power) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({color:new T.Color(power, power, power * 1.01), side:T.DoubleSide}));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  panel(-4, 3, 3, 3, 4, 5.5); panel(4.5, 1.5, 1, 1.6, 4, 2.6); panel(0, 5, 0, 5, 5, 3.4); panel(1, 2, -5, 5, 2.5, 3.2);
  const floor = new T.Mesh(new T.PlaneGeometry(12, 12), new T.MeshBasicMaterial({color:0x7d807f, side:T.DoubleSide})); floor.rotation.x = Math.PI / 2; floor.position.y = -2; scene.add(floor);
  const maker = new T.PMREMGenerator(renderer), target = maker.fromScene(scene, .035); maker.dispose();
  scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return target;
}

/* ---------- Equipment ---------- */
function toolkit(scene) {
  const resources = new Set(), keep = item => { resources.add(item); return item; };
  const mat = options => keep(new T.MeshStandardMaterial(options));
  const mats = {steel:mat({color:0xc9ced0, metalness:.95, roughness:.24}), frame:mat({color:0x59645f, metalness:.55, roughness:.42}), rubber:mat({color:0x39413f, roughness:.62}), pad:mat({color:0x36403d, roughness:.55}), band:mat({color:0xf08a24, roughness:.5}), iron:mat({color:0x24282a, metalness:.35, roughness:.5}), wood:mat({color:0xb58d62, roughness:.6})};
  const mesh = (shape, name, parent = scene) => { const m = new T.Mesh(shape, mats[name]); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const cylinder = keep(new T.CylinderGeometry(1, 1, 1, 28));
  const rod = name => mesh(cylinder, name);
  const place = (m, a, b, r) => { const from = Array.isArray(a) ? v3(a) : a, to = Array.isArray(b) ? v3(b) : b, line = to.clone().sub(from), length = line.length() || 1e-4; m.position.copy(from).lerp(to, .5); m.quaternion.setFromUnitVectors(Y, line.normalize()); m.scale.set(r, length, r); };
  // A box with rounded edges, w along x, h along y, d along z.
  const slab = (name, w, h, d, r = Math.min(w, h, d) * .32) => {
    const shape = new T.Shape(), x = w / 2 - r, y = h / 2 - r;
    shape.moveTo(-x, -y - r); shape.lineTo(x, -y - r); shape.absarc(x, -y, r, -Math.PI / 2, 0); shape.lineTo(x + r, y); shape.absarc(x, y, r, 0, Math.PI / 2); shape.lineTo(-x, y + r); shape.absarc(-x, y, r, Math.PI / 2, Math.PI); shape.lineTo(-x - r, -y); shape.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    const bevel = Math.min(r, d * .3), g = keep(new T.ExtrudeGeometry(shape, {depth:d - bevel * 2, bevelEnabled:true, bevelSize:bevel * .6, bevelThickness:bevel, bevelSegments:4, curveSegments:8})); g.translate(0, 0, -d / 2 + bevel);
    return mesh(g, name);
  };
  return {mats, mesh, keep, rod, place, slab, dispose:() => resources.forEach(r => r.dispose())};
}

function makeProps(names, kit, scene) {
  const {mesh, keep, rod, place, slab} = kit, updates = [];
  const put = (m, x, y, z, rx = 0) => { m.position.set(x, y, z); m.rotation.x = rx; return m; };
  const each = build => [0, 1].map(build);
  const turn = (object, axis) => object.quaternion.setFromUnitVectors(Y, axis);
  // Hex dumbbell along its own y axis; the origin is the middle of the handle.
  const dumbbell = (reach = .072, head = .062, size = .056) => {
    const g = new T.Group(); scene.add(g);
    const handle = mesh(keep(new T.CylinderGeometry(.0155, .0155, reach * 2 + .02, 20)), 'steel', g), shape = keep(new T.LatheGeometry([[0, -head / 2], [size * .82, -head / 2], [size, -head / 2 + .008], [size, head / 2 - .008], [size * .82, head / 2], [0, head / 2]].map(p => new T.Vector2(...p)), 6));
    for (const s of [-1, 1]) mesh(shape, 'rubber', g).position.y = s * (reach + head / 2);
    handle.position.y = 0; shape.computeVertexNormals(); return g;
  };
  const kettlebell = () => {
    const g = new T.Group(); scene.add(g);
    const profile = [[0, -.196], [.045, -.196], [.062, -.188], [.084, -.160], [.092, -.125], [.086, -.092], [.066, -.064], [.040, -.050], [0, -.046]].map(p => new T.Vector2(...p));
    mesh(keep(new T.LatheGeometry(new T.SplineCurve(profile).getPoints(40), 40)), 'iron', g);
    const path = new T.CatmullRomCurve3([[-.040, -.070, 0], [-.064, -.030, 0], [-.052, -.002, 0], [0, .004, 0], [.052, -.002, 0], [.064, -.030, 0], [.040, -.070, 0]].map(v3));
    mesh(keep(new T.TubeGeometry(path, 48, .0145, 14)), 'iron', g); return g;
  };
  const bench = (z, length, width = .27, top = SEAT_TOP) => {
    put(slab('pad', width, .07, length, .03), 0, top - .035, z);
    for (const s of [-1, 1]) { place(rod('frame'), [0, top - .07, z + s * length * .34], [0, .03, z + s * length * .34], .025); place(rod('frame'), [-.21, .025, z + s * length * .34], [.21, .025, z + s * length * .34], .024); }
    place(rod('frame'), [0, .10, z - length * .34], [0, .10, z + length * .34], .02);
  };
  const back = (z, bottom, height, lean = -.05) => { const pad = put(slab('pad', .27, height, .07, .03), 0, bottom + height / 2, z, lean); place(rod('frame'), [0, .10, z - .03], [0, bottom + height * .6, z - .07], .022); return pad; };
  const strap = (m, a, b) => place(m, a, b, .0065);
  const makers = {
    chair() { put(slab('wood', .42, .035, .40, .012), 0, .425, -.33); put(slab('wood', .42, .26, .028, .012), 0, .74, -.545, -.10); for (const x of [-.18, .18]) { place(rod('frame'), [x, 0, -.16], [x, .41, -.17], .014); place(rod('frame'), [x, 0, -.54], [x, .84, -.56], .014); } },
    seat() { bench(-.02, .42); back(-.185, SEAT_TOP + .04, .62); },
    'seat-flat'() { bench(-.04, .42); const pad = put(slab('pad', .46, .10, .10, .045), 0, .665, .21); pad.updateMatrix(); for (const x of [-.25, .25]) place(rod('frame'), [x, .02, .24], [x, .67, .21], .018); },
    'flat-bench'() { bench(-.40, 1.20); },
    'push-bench'() { put(slab('pad', .72, .10, .32, .035), 0, .42, .06); for (const x of [-.28, .28]) place(rod('frame'), [x, .02, .06], [x, .38, .06], .03); for (const x of [-.28, .28]) place(rod('frame'), [x, .02, -.10], [x, .02, .22], .022); },
    'hand-stool'() {
      const g = new T.Group(), top = slab('wood', .30, .05, .32, .016); scene.add(g); g.add(top); top.position.set(0, .435, .06);
      for (const x of [-.12, .12]) for (const z of [-.07, .19]) { const leg = rod('frame'); g.add(leg); place(leg, [x * 1.12, 0, z], [x, .42, z], .014); }
      updates.push((k, side) => { g.position.x = k.wrists[side ? 0 : 1][0]; });
    },
    'row-bench'() { bench(.02, .60, .27, .31); const plate = put(slab('frame', .44, .34, .03, .012), 0, .43, .775, .42); plate.updateMatrix(); },
    'leg-press'() {
      put(slab('pad', .36, .70, .08, .035), 0, .68, -.285, -.66); put(slab('pad', .34, .08, .34, .035), 0, .295, .03, -.08);
      place(rod('frame'), [0, .02, -.45], [0, .42, -.27], .03); place(rod('frame'), [-.26, .02, -.45], [.26, .02, -.45], .028);
      const plate = slab('steel', .54, .46, .035, .014); for (const x of [-.23, .23]) place(rod('frame'), [x, .10, .22], [x, .74, 1.24], .022);
      for (const x of [-.23, .23]) place(rod('frame'), [x, .02, 1.24], [x, .74, 1.24], .022);
      updates.push(k => { const c = v3(k.ankles[0]).add(v3(k.ankles[1])).multiplyScalar(.5); plate.position.set(0, c.y + .115, c.z + .062); plate.rotation.x = 1.08 - Math.PI / 2; });
    },
    dumbbells() { const items = each(() => dumbbell()); updates.push((k, side, hands) => items.forEach((d, i) => { d.position.copy(hands[i].center); turn(d, hands[i].handle); })); },
    'dumbbell-one'() { const item = dumbbell(); updates.push((k, side, hands) => { const h = hands[side ? 1 : 0]; item.position.copy(h.center); turn(item, h.handle); }); },
    'dumbbells-across'() { makers.dumbbells(); },
    'goblet-dumbbell'() { const item = dumbbell(.066, .075, .068); updates.push((k, side, hands) => { const c = hands[0].center.clone().add(hands[1].center).multiplyScalar(.5); item.position.set(0, c.y - .085, c.z - .005); item.rotation.set(k.pitch * .4 * Math.PI / 180, 0, 0); }); },
    'goblet-kettlebell'() { const item = kettlebell(); updates.push((k, side, hands) => { const c = hands[0].center.clone().add(hands[1].center).multiplyScalar(.5); item.position.set(0, c.y + .02, c.z + .03); item.rotation.set(k.pitch * .4 * Math.PI / 180, 0, 0); }); },
    kettlebell() { const item = kettlebell(); updates.push((k, side, hands) => { const c = hands[0].center.clone().add(hands[1].center).multiplyScalar(.5); item.position.copy(c); }); },
    'kettlebell-one'() {
      const item = kettlebell();
      updates.push((k, side, hands) => {
        const i = side ? 1 : 0, g = hands[i], up = k.wrists[i][1] > k.elbows[i][1];
        item.position.copy(g.center); const x = g.handle, y = up ? g.palm.clone().multiplyScalar(.9).addScaledVector(g.finger, .5).normalize() : g.finger.clone().negate(), z = new T.Vector3().crossVectors(x, y).normalize();
        item.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, new T.Vector3().crossVectors(z, x), z));
      });
    },
    'band-feet'() { const parts = each(() => rod('band')), under = rod('band'); updates.push((k, side, hands) => { const feet = k.ankles.map(a => new T.Vector3(a[0], .012, a[2] + .07)); parts.forEach((m, i) => strap(m, feet[i], hands[i].center)); strap(under, feet[0], feet[1]); }); },
    'band-soles'() { const parts = each(() => rod('band')), across = rod('band'); updates.push((k, side, hands) => { const ends = k.ankles.map((a, i) => new T.Vector3(a[0], a[1] + .09, a[2] + .075)); parts.forEach((m, i) => strap(m, ends[i], hands[i].center)); strap(across, ends[0], ends[1]); }); },
    'band-high'() { const parts = each(() => rod('band')); place(rod('frame'), [-.42, 1.92, .16], [.42, 1.92, .16], .024); updates.push((k, side, hands) => parts.forEach((m, i) => strap(m, [0, 1.90, .16], hands[i].center))); },
    'low-cable'() { const cable = rod('steel'), bars = each(() => rod('steel')), links = each(() => rod('frame')); put(slab('frame', .12, 1.2, .12, .02), 0, .60, 1.16); updates.push((k, side, hands) => { const c = hands[0].center.clone().add(hands[1].center).multiplyScalar(.5), knot = c.clone().add(new T.Vector3(0, 0, .13)); place(cable, [0, .50, 1.10], knot, .004); bars.forEach((m, i) => { const h = hands[i]; place(m, h.center.clone().addScaledVector(h.handle, .06), h.center.clone().addScaledVector(h.handle, -.06), .014); place(links[i], h.center, knot, .008); }); }); },
    'lat-bar'() { const cable = rod('steel'), bar = rod('steel'), tips = each(() => rod('steel')); put(slab('frame', .10, .10, .36, .02), 0, 2.10, .06); updates.push((k, side, hands) => { const a = hands[0].center, b = hands[1].center, axis = b.clone().sub(a).normalize(), ends = [a.clone().addScaledVector(axis, -.07), b.clone().addScaledVector(axis, .07)]; place(bar, ends[0], ends[1], .014); tips.forEach((m, i) => place(m, ends[i], ends[i].clone().addScaledVector(axis, i ? .10 : -.10).add(new T.Vector3(0, -.05, 0)), .014)); const c = a.clone().add(b).multiplyScalar(.5); place(cable, [0, 2.06, .12], c, .004); }); },
    'press-handles'() { machineArms([.40, .70, -.36], .072); },
    'shoulder-machine'() { machineArms([.40, 1.02, -.34], .07); },
  };
  function machineArms(pivot, half) {
    const bars = each(() => rod('steel')), arms = each(() => rod('frame')), elbows = each(() => rod('frame'));
    each(i => place(rod('frame'), [(i ? 1 : -1) * pivot[0], .02, pivot[2]], [(i ? 1 : -1) * pivot[0], pivot[1], pivot[2]], .024)); place(rod('frame'), [-pivot[0], pivot[1], pivot[2]], [pivot[0], pivot[1], pivot[2]], .022);
    updates.push((k, side, hands) => hands.forEach((h, i) => { const out = i ? 1 : -1, a = h.center.clone().addScaledVector(h.handle, half), b = h.center.clone().addScaledVector(h.handle, -half), outer = a.x * out > b.x * out + .01 ? a : b.x * out > a.x * out + .01 ? b : a.y < b.y ? a : b, corner = new T.Vector3(out * (Math.abs(h.center.x) + .13), outer.y, h.center.z); place(bars[i], a, b, .015); place(elbows[i], outer, corner, .014); place(arms[i], corner, [out * pivot[0], pivot[1], pivot[2]], .018); }));
  }
  for (const name of names) { if (!makers[name]) throw Error(`沒有這個器材：${name}`); makers[name](); }
  return (k, side, hands) => updates.forEach(run => run(k, side, hands));
}

/* ---------- Demo ---------- */
// Returns controls at once; the figure appears when `ready` resolves.
// muscles / helpers: working muscles by name, as in the exercise data.
export function createStrengthDemo(canvas, id, {muscles = [], helpers = [], onPhase, base} = {}) {
  const clip = getClip(id);
  if (!clip) throw Error('沒有這個動作的示範。');
  const context = canvas.getContext('webgl2', {antialias:true, alpha:true, powerPreference:'low-power'});
  if (!context) throw Error('這個瀏覽器無法顯示 3D 示範，請看文字要領。');
  const renderer = new T.WebGLRenderer({canvas, context, antialias:true, alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24, 1, .1, 30), env = studio(renderer);
  scene.environment = env.texture; scene.environmentIntensity = .50;
  const key = new T.DirectionalLight(0xf3fbff, 2.5), rim = new T.DirectionalLight(0x7dffd0, 3.4);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.blurSamples = 16; key.shadow.bias = -.0004; key.shadow.normalBias = .012;
  Object.assign(key.shadow.camera, {left:-1.7, right:1.7, top:1.9, bottom:-1.7, near:.5, far:9}); scene.add(key, key.target, rim, rim.target);
  const kit = toolkit(scene);
  const ground = new T.Mesh(kit.keep(new T.CircleGeometry(4, 64)), kit.keep(new T.ShadowMaterial({color:0x000000, opacity:.55})));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // The stage: a pool of light on the floor with a thin ring, so the figure stands somewhere on a dark page.
  const pool = new T.Mesh(kit.keep(new T.CircleGeometry(1.7, 72)), kit.keep(new T.ShaderMaterial({transparent:true, depthWrite:false, vertexShader:'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader:'varying vec2 p; void main() { float r = length(p) / 1.7, ring = exp(-pow((r - .72) / .008, 2.)) * .30; gl_FragColor = vec4(mix(vec3(.20, .27, .26), vec3(.18, .89, .60), step(.05, ring)), pow(max(0., 1. - r), 1.6) * .75 + ring); }'})));
  pool.rotation.x = -Math.PI / 2; pool.position.y = -.002; scene.add(pool);
  const update = makeProps(clip.props, kit, scene);

  const bounds = new T.Box3();
  for (let i = 0; i <= 12; i++) for (const side of [0, 1]) { const k = skeleton(clip.pose(i / 12, side)); for (const p of [k.head, k.pelvis, ...k.wrists, ...k.ankles, ...k.knees, ...k.elbows]) bounds.expandByPoint(v3(p)); for (const w of k.wrists) if (w[1] > k.chest[1] + .3) bounds.expandByPoint(v3(w).add(new T.Vector3(0, .12, 0))); }
  bounds.expandByScalar(.14); bounds.min.y = Math.max(0, bounds.min.y - .02);
  const center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
  ground.position.set(center.x, 0, center.z); pool.position.set(center.x, -.002, center.z); pool.scale.setScalar(Math.max(.62, Math.hypot(size.x, size.z) / 2.1)); key.target.position.copy(center); rim.target.position.copy(center);

  let body = null, disposed = false, angle = clip.view * Math.PI / 180, elapsed = 0, running = false, previous = null, raf = 0, speed = 1, lastPhase = '';
  function render() {
    if (disposed || !body) return;
    const now = progressAt(clip, elapsed), k = skeleton(clip.pose(now.u, now.side));
    body.pose(k); body.effort(now.u); update(k, now.side, body.grip); renderer.render(scene, camera);
    if (now.phase !== lastPhase) { lastPhase = now.phase; onPhase?.(now.phase, now); }
  }
  function view(radians) {
    angle = radians;
    const half = Math.tan(camera.fov * Math.PI / 360), wide = Math.abs(Math.cos(angle)) * size.x + Math.abs(Math.sin(angle)) * size.z;
    const distance = Math.max(size.y / 2 / half, wide / 2 / (half * camera.aspect)) * 1.05 + .45, lift = !clip.floor ? .10 : muscles.some(m => /Back|Trapezius/.test(m)) ? .62 : .24; // look down on the back when it is the working part
    const from = (turn, up, far) => new T.Vector3(center.x + Math.sin(angle + turn) * far * Math.cos(up), center.y + far * Math.sin(up), center.z + Math.cos(angle + turn) * far * Math.cos(up));
    camera.position.copy(from(0, lift, distance)); camera.lookAt(center);
    key.position.copy(from(-.7, 1.12, 4)); rim.position.copy(from(2.5, .55, 4)); render();
  }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height || disposed) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); view(angle);
  }
  function step(now) {
    if (!running) return;
    if (previous !== null) elapsed += Math.min((now - previous) / 1000, .1) * speed;
    previous = now; render(); raf = requestAnimationFrame(step);
  }
  const observer = new ResizeObserver(resize); observer.observe(canvas); resize();
  const ready = loadBody(base).then(data => { if (disposed) return; body = createBody(data, renderer, {primary:muscles, secondary:helpers}); scene.add(body.mesh); render(); });
  function play(value) {
    if (running === value) return;
    running = value; previous = null;
    if (value) raf = requestAnimationFrame(step); else cancelAnimationFrame(raf);
  }
  return {ready, play, view, resize, defaultView:clip.view * Math.PI / 180, speed:value => { speed = value; }, seek:value => { elapsed = value * clip.seconds; render(); },
    dispose() { if (disposed) return; play(false); disposed = true; observer.disconnect(); body?.dispose(); kit.dispose(); env.dispose(); renderer.dispose(); renderer.forceContextLoss(); }};
}
