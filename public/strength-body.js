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

export function createBody(data, renderer, {primary = [], secondary = []} = {}) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(data.position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(data.normals, 3, true));
  geometry.setAttribute('uv', new T.BufferAttribute(data.uv, 2, true));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(data.joints, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(data.weights, 4, true));
  geometry.setIndex(new T.BufferAttribute(data.index, 1));

  // One soft channel: 1 where a working muscle is, less for helpers.
  const strength = GROUPS.map(name => primary.includes(name) ? 1 : secondary.includes(name) ? .34 : 0), {width, height, data:px} = data.mask;
  const glow = new Uint8Array(width * height * 4);
  for (let i = 0; i < px.length; i += 4) glow[i] = glow[i + 1] = glow[i + 2] = px[i + 1] * (strength[px[i]] ?? 0), glow[i + 3] = 255;
  const active = new T.DataTexture(glow, width, height, T.RGBAFormat); active.magFilter = T.LinearFilter; active.minFilter = T.LinearMipmapLinearFilter; active.generateMipmaps = true; active.needsUpdate = true;
  const normalMap = texture(data.normal, renderer), shadeMap = texture(data.shade, renderer);
  const material = new T.MeshPhysicalMaterial({color:0xffffff, roughness:.50, normalMap, normalScale:new T.Vector2(1.1, 1.1), map:shadeMap, sheen:.35, sheenRoughness:.6, sheenColor:new T.Color(0xaab6ba)});
  material.onBeforeCompile = shader => {
    shader.uniforms.activeMap = {value:active};
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform sampler2D activeMap;')
      .replace('#include <map_fragment>', `float shade = smoothstep(.22, .64, texture2D(map, vMapUv).r);
        float work = smoothstep(.02, .95, texture2D(activeMap, vMapUv).r);
        vec3 rest = mix(vec3(.105, .12, .13), vec3(.43, .465, .48), shade);
        vec3 lit = mix(vec3(.30, .012, .012), vec3(.86, .085, .055), shade);
        diffuseColor.rgb = mix(rest, lit, work);`);
  };

  const bones = data.head.bones.map(b => { const bone = new T.Bone(); bone.name = b.name; return bone; });
  const rest = {}, parent = {}, bone = {};
  data.head.bones.forEach((b, i) => {
    rest[b.name] = {head:v3(b.head), tail:v3(b.tail)}; bone[b.name] = bones[i]; parent[b.name] = b.parent < 0 ? null : data.head.bones[b.parent].name;
    bones[i].position.copy(rest[b.name].head); if (b.parent >= 0) { bones[i].position.sub(v3(data.head.bones[b.parent].head)); bones[b.parent].add(bones[i]); }
  });
  const mesh = new T.SkinnedMesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new T.Skeleton(bones));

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

  return {mesh, pose, grip, place, dispose() { geometry.dispose(); material.dispose(); normalMap.dispose(); shadeMap.dispose(); active.dispose(); mesh.skeleton.dispose(); }};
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
