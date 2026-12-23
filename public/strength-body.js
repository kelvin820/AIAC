// The anatomy figure: a CC0 MakeHuman body with AIAC's own muscle relief and muscle map (scripts/body/).
// Poses come from strength-motion.js as joint targets; this file turns them into bone rotations.
// Bones have no rest rotation, so each world rotation below is simply "how far from the rest pose".
import * as T from './vendor/three.module.js';
import {solveLimb} from './strength-motion.js';

const v3 = a => new T.Vector3(...a);
const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
const RAD = Math.PI / 180, clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const about = (axis, degrees) => new T.Quaternion().setFromAxisAngle(axis, degrees * RAD);
const flatten = (v, axis) => v.clone().addScaledVector(axis, -v.dot(axis));

// Order matches GROUPS in scripts/body/muscles.py; the mask's red channel stores this number.
const GROUPS = ['none', 'Chest', 'Back', 'Trapezius', 'Lower Back', 'Core', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Glutes', 'Quadriceps', 'Hamstrings', 'Adductors', 'Calves', 'Tibialis', 'Neck'];

const image = async url => {
  const response = await fetch(url);
  if (!response.ok) throw Error('人體模型載入失敗，請重新整理。');
  return createImageBitmap(await response.blob(), {imageOrientation:'flipY', colorSpaceConversion:'none', premultiplyAlpha:'none'});
};
let loading;
export function loadBody(base = './body/') {
  loading ??= (async () => {
    const [buffer, normal, shade, mask] = await Promise.all([
      fetch(`${base}body.bin`).then(r => { if (!r.ok) throw Error('人體模型載入失敗，請重新整理。'); return r.arrayBuffer(); }),
      image(`${base}body-normal.webp`), image(`${base}body-shade.webp`), image(`${base}body-mask.png`)]);
    const start = new DataView(buffer).getUint32(0, true) + 4, head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4)));
    const n = head.vertices, at = (Type, i, count) => new Type(buffer.slice(start + head.offsets[i], start + head.offsets[i] + count * Type.BYTES_PER_ELEMENT));
    const packed = at(Uint16Array, 0, n * 3), position = new Float32Array(n * 3);
    for (let i = 0; i < packed.length; i++) position[i] = head.min[i % 3] + packed[i] / 65535 * (head.max[i % 3] - head.min[i % 3]);
    const canvas = document.createElement('canvas'); canvas.width = mask.width; canvas.height = mask.height;
    const context = canvas.getContext('2d', {willReadFrequently:true}); context.drawImage(mask, 0, 0);
    const joints = at(Uint8Array, 3, n * 4), weights = at(Uint8Array, 4, n * 4);
    addTwistBones(head, position, joints, weights);
    return {head, position, normals:at(Int8Array, 1, n * 3), uv:at(Uint16Array, 2, n * 2), joints, weights, index:at(Uint16Array, 5, head.indices),
      normal, shade, mask:context.getImageData(0, 0, mask.width, mask.height)};
  })().catch(error => { loading = undefined; throw error; });
  return loading;
}

// Turning the arm must not wring the shoulder. Split each upper arm along its length into three: the shoulder end
// (no twist), the middle (half) and the elbow end (all of it, the original bone).
function addTwistBones(head, position, joints, weights) {
  for (const s of ['l', 'r']) {
    const full = head.bones.findIndex(b => b.name === `upperarm_${s}`), arm = head.bones[full], line = arm.tail.map((v, i) => v - arm.head[i]), length = line.reduce((n, v) => n + v * v, 0);
    const none = head.bones.push({name:`upperarm_none_${s}`, parent:arm.parent, head:arm.head, tail:arm.tail}) - 1, half = head.bones.push({name:`upperarm_half_${s}`, parent:arm.parent, head:arm.head, tail:arm.tail}) - 1;
    for (let v = 0; v < joints.length / 4; v++) for (let j = 0; j < 4; j++) {
      const at = v * 4 + j, weight = weights[at]; if (joints[at] !== full || !weight) continue;
      const t = clamp((line.reduce((n, d, i) => n + d * (position[v * 3 + i] - arm.head[i]), 0) / length - .12) / .76) * 2, [a, b, k] = t < 1 ? [none, half, t] : [half, full, t - 1];
      // Put the smaller share in the weakest slot, or drop it when the vertex has no room.
      const share = Math.round(weight * k); let spare = -1; for (let q = 0; q < 4; q++) if (!weights[v * 4 + q]) spare = v * 4 + q;
      if (spare >= 0 && share && share < weight) { joints[at] = a; weights[at] = weight - share; joints[spare] = b; weights[spare] = share; } else joints[at] = k < .5 ? a : b;
      break;
    }
  }
}

const texture = (source, renderer) => {
  const t = new T.Texture(source); t.flipY = false; t.colorSpace = T.NoColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
};

// Where the shorts and the short hair sit, from the rest pose. Shared by the vertex and fragment shaders.
const REGIONS = `
float shortsAt(vec3 p) {
  float leg = (hipY - p.y) / (hipY - kneeY);
  return smoothstep(.098, .095, p.y - hipY) * smoothstep(.50, .485, leg) * step(abs(p.x), .27);
}
float hairAt(vec3 p) {
  vec3 q = p - headBase;
  float line = mix(-.005, .046, smoothstep(-.070, -.025, q.z)) + .066 * smoothstep(.030, .080, q.z);
  return smoothstep(line - .005, line + .007, q.y);
}`;

// Which texels the mesh uses, so the blur below does not darken along texture seams.
function coverage({index, uv}, N) {
  const out = new Uint8Array(N * N), at = i => uv[i] / 65535 * N;
  for (let i = 0; i < index.length; i += 3) {
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap(j => [at(index[i + j] * 2), at(index[i + j] * 2 + 1)]), area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (!area) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
      const u = ((bx - x - .5) * (cy - y - .5) - (by - y - .5) * (cx - x - .5)) / area, v = ((cx - x - .5) * (ay - y - .5) - (cy - y - .5) * (ax - x - .5)) / area;
      if (u >= -.2 && v >= -.2 && u + v <= 1.2) out[y * N + x] = 1;
    }
  }
  return out;
}

// Two channels: r = the working muscles with soft edges, g = the same light pooled in the belly of each muscle.
function glowTexture(data, primary, secondary) {
  const strength = GROUPS.map(name => primary.includes(name) ? 1 : secondary.includes(name) ? .42 : 0), {width, height, data:px} = data.mask, N = 512, step = width / N;
  const cover = data.cover ??= coverage(data, N);
  const value = new Float32Array(N * N), inside = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0; for (let v = 0; v < step; v++) for (let u = 0; u < step; u++) { const i = ((y * step + v) * width + x * step + u) * 4; sum += px[i + 1] / 255 * (strength[px[i]] ?? 0); }
    const at = y * N + x; inside[at] = cover[at]; value[at] = sum / (step * step);
  }
  const blur = (source, radius) => { let a = source; for (let pass = 0; pass < 2; pass++) for (const [along, across] of [[1, N], [N, 1]]) { const out = new Float32Array(N * N); for (let line = 0; line < N; line++) { let sum = 0; const get = i => i < 0 || i >= N ? 0 : a[line * across + i * along]; for (let i = -radius; i <= radius; i++) sum += get(i); for (let i = 0; i < N; i++) { out[line * across + i * along] = sum / (2 * radius + 1); sum += get(i + radius + 1) - get(i - radius); } } a = out; } return a; };
  const soft = blur(value, 2), wide = blur(value, 7), softCover = blur(inside, 2), wideCover = blur(inside, 7), out = new Uint8Array(N * N * 4);
  // Scale the pooled light per muscle group, so narrow muscles glow as clearly as broad ones.
  const group = new Uint8Array(N * N), peak = new Float32Array(GROUPS.length), pooled = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; group[i] = px[(y * step * width + x * step) * 4]; pooled[i] = wide[i] / Math.max(.05, wideCover[i]); if (value[i] > 0) peak[group[i]] = Math.max(peak[group[i]], pooled[i]); }
  for (let i = 0; i < N * N; i++) { const near = Math.min(1, soft[i] / Math.max(.05, softCover[i])), full = strength[group[i]] || 0, pool = peak[group[i]] ? Math.min(1, pooled[i] / peak[group[i]]) * full : pooled[i]; out[i * 4] = near * 255; out[i * 4 + 1] = Math.sqrt(near * pool) * 255; out[i * 4 + 3] = 255; }
  const t = new T.DataTexture(out, N, N, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export function createBody(data, renderer, {primary = [], secondary = []} = {}) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(data.position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(data.normals, 3, true));
  geometry.setAttribute('uv', new T.BufferAttribute(data.uv, 2, true));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(data.joints, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(data.weights, 4, true));
  geometry.setIndex(new T.BufferAttribute(data.index, 1));

  const glowMap = glowTexture(data, primary, secondary), normalMap = texture(data.normal, renderer), shadeMap = texture(data.shade, renderer);
  const landmarks = Object.fromEntries(data.head.bones.map(b => [b.name, b])), uniforms = {glowMap:{value:glowMap}, effort:{value:.5}, hipY:{value:landmarks.thigh_l.head[1]}, kneeY:{value:landmarks.calf_l.head[1]}, headBase:{value:v3(landmarks.head.head)}};
  const material = new T.MeshPhysicalMaterial({color:0xffffff, roughness:.46, normalMap, normalScale:new T.Vector2(1.5, 1.5), map:shadeMap, clearcoat:.22, clearcoatRoughness:.42});
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float hipY, kneeY; uniform vec3 headBase;\n${REGIONS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRest = position; transformed += objectNormal * (shortsAt(position) * .0055 + hairAt(position) * .006);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
        uniform sampler2D glowMap; uniform float effort, hipY, kneeY; uniform vec3 headBase; varying vec3 vRest; float cloth, hair, groove; vec2 heat;\n${REGIONS}`)
      .replace('#include <map_fragment>', `float detail = texture2D(map, vMapUv).r; groove = smoothstep(.24, .60, detail); heat = texture2D(glowMap, vMapUv).rg;
        cloth = shortsAt(vRest); hair = hairAt(vRest);
        vec3 skin = (1. - .70 * heat.g) * mix(vec3(.012, .021, .023), vec3(.088, .128, .130), groove);
        float weave = .85 + .15 * sin(vRest.y * 1500.) * sin((vRest.x + vRest.z) * 1500.);
        float band = smoothstep(.074, .077, vRest.y - hipY);
        vec3 fabric = mix(vec3(.020, .026, .027) * weave, vec3(.030, .42, .25), band);
        diffuseColor.rgb = mix(mix(skin, fabric, cloth), vec3(.012, .013, .014) * (.7 + .6 * fract(sin(dot(floor(vRest * 900.), vec3(12.9, 78.2, 37.7))) * 43758.5)), hair);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .88, max(cloth, hair));')
      .replace('#include <normal_fragment_maps>', 'vec3 smoothNormal = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, smoothNormal, cloth * .72));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Light from inside the muscle: brightest in the belly, dark in the grooves, gone before the edge.
        float facing = saturate(dot(normal, normalize(vViewPosition)));
        float core = heat.g * heat.g * mix(.05, 1., groove) * mix(.34, 1.18, smoothstep(.44, .60, detail)), skinDeep = heat.r * .16;
        float power = (core + skinDeep) * mix(.42, .88, effort) * mix(.55, 1., facing) * mix(1., .62, cloth);
        totalEmissiveRadiance += mix(vec3(.55, .005, .004), vec3(1.12, .034, .014), smoothstep(.25, 1., core)) * power;
        totalEmissiveRadiance += vec3(.05, .30, .21) * pow(1. - facing, 4.) * .55 * (1. - hair) * (1. - cloth * .6);`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nfloat matte = 1. - max(cloth, hair); material.clearcoat *= matte * (1. - .8 * heat.g); material.specularF90 *= mix(.35, 1., matte);');
  };
  // A thin halo around the working muscles, drawn as a slightly larger shell that fades towards its rim.
  const halo = new T.ShaderMaterial({uniforms:{glowMap:uniforms.glowMap, effort:uniforms.effort}, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    vertexShader:`#include <common>
      #include <skinning_pars_vertex>
      varying vec2 vUv; varying vec3 vN, vP;
      void main() { vUv = uv; vec3 transformed = position + normal * .020, objectNormal = normal;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <skinning_vertex>
        vN = normalMatrix * objectNormal; vec4 mv = modelViewMatrix * vec4(transformed, 1.); vP = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader:`uniform sampler2D glowMap; uniform float effort; varying vec2 vUv; varying vec3 vN, vP;
      void main() { float f = max(dot(normalize(vN), normalize(vP)), 0.), g = texture2D(glowMap, vUv).g; gl_FragColor = vec4(1., .07, .03, g * g * f * f * (1. - f * .55) * mix(.16, .34, effort)); }`});

  const bones = data.head.bones.map(b => { const bone = new T.Bone(); bone.name = b.name; return bone; });
  const rest = {}, parent = {}, bone = {};
  data.head.bones.forEach((b, i) => {
    rest[b.name] = {head:v3(b.head), tail:v3(b.tail)}; bone[b.name] = bones[i]; parent[b.name] = b.parent < 0 ? null : data.head.bones[b.parent].name;
    bones[i].position.copy(rest[b.name].head); if (b.parent >= 0) { bones[i].position.sub(v3(data.head.bones[b.parent].head)); bones[b.parent].add(bones[i]); }
  });
  const mesh = new T.SkinnedMesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new T.Skeleton(bones));
  const aura = new T.SkinnedMesh(geometry, halo); aura.frustumCulled = false; aura.renderOrder = 2; aura.bind(mesh.skeleton, mesh.bindMatrix); mesh.add(aura);

  const h = name => rest[name].head, side = i => i ? 'l' : 'r';
  const basis = (dir, pole) => { const y = dir.clone().normalize(), z = flatten(pole, y).normalize(); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(y, z), y, z)); };
  const from = (restBasis, dir, pole) => basis(dir, pole).multiply(restBasis.clone().invert());
  const hipMid = h('thigh_l').clone().add(h('thigh_r')).multiplyScalar(.5), restLean = 3;
  const limbs = [0, 1].map(i => {
    const s = side(i), S = h(`upperarm_${s}`), E = h(`lowerarm_${s}`), W = h(`hand_${s}`), line = W.clone().sub(S).normalize(), pole = flatten(E.clone().sub(S), line).normalize();
    const finger = h(`middle_01_${s}`).clone().sub(W).normalize(), across = h(`index_01_${s}`).clone().sub(h(`pinky_01_${s}`));
    const palm = new T.Vector3().crossVectors(finger, across).multiplyScalar(i ? 1 : -1).normalize();
    const H = h(`thigh_${s}`), K = h(`calf_${s}`), A = h(`foot_${s}`);
    return {upper:S.distanceTo(E), fore:E.distanceTo(W), thigh:H.distanceTo(K), shin:K.distanceTo(A), forearm:W.clone().sub(E).normalize(), upperDir:E.clone().sub(S).normalize(), finger, palm,
      upperBasis:basis(E.clone().sub(S), pole), foreBasis:basis(W.clone().sub(E), pole), handBasis:basis(finger, palm), curlAxis:new T.Vector3().crossVectors(finger, palm).normalize(),
      thighBasis:basis(K.clone().sub(H), Z), shinBasis:basis(A.clone().sub(K), Z)};
  });

  const world = {}, place = {};
  function set(name, q) {
    const p = parent[name]; world[name] = q;
    if (p) { place[name] = h(name).clone().sub(h(p)).applyQuaternion(world[p]).add(place[p]); bone[name].quaternion.copy(world[p]).invert().multiply(q); }
    else bone[name].quaternion.copy(q);
  }
  const grip = [0, 1].map(() => ({center:new T.Vector3(), palm:new T.Vector3(), finger:new T.Vector3(), handle:new T.Vector3()}));

  // k: output of skeleton(). hands: how each hand is held (see handStyle).
  function pose(k) {
    const low = k.pitch - k.bend - restLean, high = k.pitch + k.bend - restLean;
    const pelvis = about(X, low);
    place.pelvis = v3(k.pelvis).sub(hipMid.clone().sub(h('pelvis')).applyQuaternion(pelvis)); set('pelvis', pelvis); bone.pelvis.position.copy(place.pelvis);
    ['spine_01', 'spine_02', 'spine_03'].forEach((name, i) => { const t = (i + 1) / 3; set(name, about(X, low + (high - low) * t).multiply(about(Y, -k.roll * t))); });
    const chest = world.spine_03, neck = high * .5 + (k.headPitch - restLean) * .5;
    set('neck_01', about(X, neck).multiply(about(Y, -k.roll * .5))); set('head', about(X, k.headPitch - restLean).multiply(about(Y, -k.roll * .3)));

    for (const i of [0, 1]) {
      const s = side(i), out = i ? 1 : -1, L = limbs[i];
      // The collar bone follows the arm up, forward and back.
      const reach = v3(k.elbows[i]).sub(v3(k.shoulders[i])).normalize().applyQuaternion(chest.clone().invert());
      const lift = clamp((reach.y + .45) / 1.45) ** 1.3 * 30, swing = clamp(reach.z, -1, 1) * (1 - Math.max(0, reach.y)) * 13;
      set(`clavicle_${s}`, chest.clone().multiply(about(Z, lift * out)).multiply(about(Y, -swing * out)));
      const root = h(`upperarm_${s}`).clone().sub(h(`clavicle_${s}`)).applyQuaternion(world[`clavicle_${s}`]).add(place[`clavicle_${s}`]);
      // Hands that touch something stay put; free hands move with the raised shoulder so the arm keeps its shape.
      const fixed = ['floor', 'fist', 'hip', 'cup', 'chest'].includes(k.grips[i]), target = fixed ? k.wrists[i] : k.wrists[i].map((v, j) => v + root.getComponent(j) - k.shoulders[i][j]);
      const arm = solveLimb(root.toArray(), target, L.upper, L.fore, k.armPoles[i]), E = v3(arm.middle), W = v3(arm.tip), pole = v3(arm.pole);
      const upperDir = E.clone().sub(root).normalize(), foreDir = W.clone().sub(E).normalize();
      const turned = from(L.upperBasis, upperDir, pole), collar = world[`clavicle_${s}`];
      const plain = collar.clone().multiply(new T.Quaternion().setFromUnitVectors(L.upperDir, upperDir.clone().applyQuaternion(collar.clone().invert())));
      set(`upperarm_${s}`, turned); set(`upperarm_none_${s}`, plain); set(`upperarm_half_${s}`, plain.clone().slerp(turned, .5));
      const bent = from(L.foreBasis, foreDir, pole), style = handStyle(k.grips[i], foreDir, out, k, W.y);
      const hand = from(L.handBasis, style.finger, style.palm);
      // Turning the palm happens along the forearm: give it part of the twist so the wrist does not wring.
      const relative = bent.clone().invert().multiply(hand), along = L.forearm;
      let twist = 2 * Math.atan2(relative.x * along.x + relative.y * along.y + relative.z * along.z, relative.w); if (twist > Math.PI) twist -= 2 * Math.PI; if (twist < -Math.PI) twist += 2 * Math.PI;
      set(`lowerarm_${s}`, bent.clone().multiply(new T.Quaternion().setFromAxisAngle(along, twist * .55)));
      set(`hand_${s}`, hand);
      const wrist = place[`hand_${s}`], g = grip[i];
      g.finger.copy(L.finger).applyQuaternion(hand); g.palm.copy(L.palm).applyQuaternion(hand); g.handle.crossVectors(g.palm, g.finger).normalize();
      g.center.copy(wrist).addScaledVector(g.finger, .088).addScaledVector(g.palm, .034);
      for (const name of ['index', 'middle', 'ring', 'pinky']) {
        let q = hand; [64, 78, 46].forEach((degrees, j) => { q = q.clone().multiply(new T.Quaternion().setFromAxisAngle(L.curlAxis, (style.curl * degrees - (1 - style.curl) * [6, 8, 6][j] * style.flat) * RAD)); set(`${name}_0${j + 1}_${s}`, q); });
      }
      let q = hand; [14, 30, 34].forEach((degrees, j) => { q = q.clone().multiply(new T.Quaternion().setFromAxisAngle(L.curlAxis, style.curl * degrees * RAD)); set(`thumb_0${j + 1}_${s}`, q); });

      const hip = h(`thigh_${s}`).clone().sub(h('pelvis')).applyQuaternion(pelvis).add(place.pelvis);
      const leg = solveLimb(hip.toArray(), k.ankles[i], L.thigh, L.shin, k.legPoles[i]), K = v3(leg.middle), A = v3(leg.tip), knee = v3(leg.pole);
      set(`thigh_${s}`, from(L.thighBasis, K.clone().sub(hip), knee)); set(`calf_${s}`, from(L.shinBasis, A.clone().sub(K), knee));
      const toe = k.footPitch[i], foot = about(X, toe).multiply(about(Y, out * k.toeOut));
      set(`foot_${s}`, foot); set(`ball_${s}`, k.toes[i] ? about(X, toe - k.toes[i]).multiply(about(Y, out * k.toeOut)) : foot);
    }
    mesh.updateMatrixWorld(true);
  }

  return {mesh, pose, grip, place, effort(value) { uniforms.effort.value = value; }, dispose() { geometry.dispose(); material.dispose(); halo.dispose(); normalMap.dispose(); shadeMap.dispose(); glowMap.dispose(); mesh.skeleton.dispose(); }};
}

// Which way the palm and fingers point. f: forearm direction, out: +1 for the figure's left hand.
function handStyle(name, f, out, k, height) {
  const inward = new T.Vector3(-out, 0, 0), cross = (a, b) => new T.Vector3().crossVectors(a, b), plain = (palm, curl, flat = 0) => ({finger:f, palm:flatten(palm, f).lengthSq() > 1e-4 ? palm : Y, curl, flat});
  switch (name) {
    case 'grip': return plain(inward, 1);
    case 'over': return plain(cross(X, f), 1);
    case 'under': return plain(cross(f, X), 1);
    case 'side': return plain(cross(f, Z).multiplyScalar(out), 1);
    case 'cup': return {finger:f.clone().add(new T.Vector3(-out * .5, .4, 0)).normalize(), palm:inward, curl:.45, flat:0};
    case 'down': return plain(new T.Vector3(0, -1, 0), .08, 1);
    case 'hip': return {finger:new T.Vector3(-out * .15, -.62, .75).normalize(), palm:inward, curl:.3, flat:0};
    case 'chest': return plain(v3(k.front).negate(), .12, 1);
    case 'fist': return plain(inward, .95);
    case 'floor': {
      const w = clamp((height - .09) / .10), finger = new T.Vector3(-out * .06, 0, 1).lerp(f, w).normalize();
      return {finger, palm:new T.Vector3(0, -1, 0).lerp(inward, w * .9), curl:.04 + .1 * w, flat:1 - w};
    }
    default: return plain(inward, .18);
  }
}
