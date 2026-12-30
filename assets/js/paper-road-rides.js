/* What the figure rides on long trips along the 3D road (see paper-road.js): every season has its own.
   A ride stands on the road at y = 0 and looks along +z, the direction of travel.
   The figure sits at its origin.

   body    the ride itself
   others  parts that follow the road on their own: { group, ahead }, so many units in front (or behind: negative)
   seat    how high the figure sits
   reach   how much further than usual the camera looks ahead
   puffs   small clouds that stay behind: how far back they start, how high, how much they rise and grow (null = none)
   move    called for every picture on the way:
           up    0 to 1, how far the ride has popped up
           far   distance along the road, for wheels
           time  a clock in seconds, pace: 0 to 1, how fast it goes
           me, legs, arms  the figure */

const RIDES = { winter: sled, spring: bicycle, summer: car, autumn: tractor };

export function createRide(season, tools) {
  return RIDES[season](tools);
}

/* ---------- Winter: a wooden sled, pulled by four huskies ---------- */
function sled({ THREE, merge, knit, snow }) {
  const { clamp, lerp, smoothstep, euclideanModulo } = THREE.MathUtils;
  const hash = (k) => Math.abs(Math.sin(k * 127.1 + 311.7) * 43758.5453) % 1;
  const both = (make) => [-1, 1].flatMap(make);                 // left and right
  const boxy = (v, by) => Math.sign(v) * Math.abs(v) ** by;     // makes a circle squarer (by < 1)
  const show = (mesh, parent) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // A smooth solid around a line of rings: [x, y, z, half width, half height, joint]. "side" is the direction of the width.
  // On a husky, shade gives the tone of every place, and joint 2.3 means: moves mostly with joint 2 and a little with 3.
  function tube(rings, { side = [1, 0, 0], around = 12, fine = 3, square = 1, shade } = {}) {
    const last = rings.length - 1;
    const curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    const line = Array.from({ length: last * fine + 1 }, (_, n) => {
      const i = Math.floor(n / fine);
      const t = n / fine - i;
      const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((k) => rings[clamp(k, 0, last)]);
      return b.map((v, j) => (j < 5 ? curve(a[j], v, c[j], d[j], t) : lerp(v, c[j], t)));
    });
    const [position, uv, index, tone, joint] = [[], [], [], [], []];
    const [across, along, up, at] = [new THREE.Vector3(...side), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    line.forEach(([x, y, z, wide, high, bone], i) => {
      const [p, q] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      up.crossVectors(along.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]), across).normalize();
      for (let k = 0; k < around; k += 1) {
        const a = ((k + 0.5) / around - 0.25) * Math.PI * 2;    // the seam is at the bottom
        const s = boxy(Math.sin(a), square);
        at.set(x, y, z).addScaledVector(across, boxy(Math.cos(a), square) * wide).addScaledVector(up, s * high);
        position.push(at.x, at.y, at.z);
        uv.push(k / around, i / line.length);
        if (shade) {
          tone.push(shade(s, at.x, at.y, at.z, bone));
          joint.push(bone);
        }
        const [here, next] = [i * around + k, i * around + ((k + 1) % around)];
        if (i < line.length - 1) index.push(here, next, here + around, next, next + around, here + around);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return Object.assign(g, { tone, joint });
  }

  // Tufts of hair on a part, lit like the skin below. lay gives the direction of the hair at a place, null = no hair.
  function tufts(part, count, long, lay) {
    const { position, normal } = part.attributes;
    const [spots, light, index, tone, joint] = [[], [], [], [], []];
    const [at, out, tip, side, over, p] = Array.from({ length: 6 }, () => new THREE.Vector3());
    for (let i = 0; i < count; i += 1) {
      const n = Math.floor(hash(i + count) * position.count);
      out.fromBufferAttribute(normal, n);
      const hair = lay(at.fromBufferAttribute(position, n), out, part.joint[n]);
      if (hair) {
        tip.set(...hair).normalize();
        tip.x += hash(i * 3 + 1) * 0.6 - 0.3;
        tip.y += hash(i * 3 + 2) * 0.6 - 0.3;
        tip.addScaledVector(out, 0.35 - tip.dot(out));           // it lies on the skin, never in it
        side.crossVectors(tip.normalize(), out).normalize();
        over.crossVectors(side, tip);
        const size = long * (0.6 + 0.8 * hash(i * 3 + 3));
        const first = spots.length / 3;
        for (let k = 0; k < 4; k += 1) {                        // three corners at the skin, then the tip
          const a = (k / 3) * Math.PI * 2;
          p.copy(at).addScaledVector(out, -0.006);
          if (k === 3) p.addScaledVector(tip, size);
          else p.addScaledVector(side, Math.cos(a) * size * 0.22).addScaledVector(over, Math.sin(a) * size * 0.22);
          spots.push(p.x, p.y, p.z);
          light.push(out.x, out.y, out.z);
          tone.push(part.tone[n]);
          joint.push(part.joint[n]);
          if (k < 3) index.push(first + k, first + ((k + 1) % 3), first + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(light, 3));
    g.setIndex(index);
    return Object.assign(g, { tone, joint });
  }

  /* The huskies: one soft shape for all four, moved by joints. A joint: [the one it hangs on, x, y, z] */
  const CORE = [0.56, 0];                                       // y and z of the middle, hips and chest turn around it
  const JOINTS = [
    [-1, 0, ...CORE], [-1, 0, ...CORE], [1, 0, 0.62, 0.3], [2, 0, 0.8, 0.42], [3, 0, 1.02, 0.47],     // hips, chest, neck, head, ears
    [0, 0, 0.64, -0.345], [5, 0, 0.83, -0.42], [6, 0, 0.935, -0.28],                                  // tail
    [3, 0, 0.81, 0.6], [8, 0, 0.785, 0.75],                                                           // jaw, tongue
  ];
  const PAW = [
    [0.104, 0.095, 0.188, 0.05, 0.052, 3], [0.104, 0.062, 0.22, 0.06, 0.053, 3], [0.104, 0.047, 0.262, 0.06, 0.045, 3],
    [0.104, 0.04, 0.292, 0.042, 0.032, 3], [0.104, 0.038, 0.305, 0, 0, 3],
  ];
  // A leg: the joint it hangs on, [y, z] of hip, knee, ankle and toe, whether the knee bends forwards (1) or backwards (-1),
  // how far its steps are shifted to the front and how high the paw is lifted. Its rings count their joints from the hip.
  const FRONT = {
    on: 1, bends: -1, hip: [0.46, 0.2], knee: [0.335, 0.138], ankle: [0.14, 0.17], toe: [0, 0.27], shift: 0.03, lift: 0.17,
    rings: [
      [0.07, 0.55, 0.19, 0, 0, 0], [0.085, 0.51, 0.195, 0.065, 0.085, 0], [0.102, 0.43, 0.175, 0.075, 0.092, 0.8],
      [0.11, 0.335, 0.138, 0.06, 0.068, 1.45], [0.11, 0.24, 0.148, 0.05, 0.054, 2], [0.106, 0.15, 0.168, 0.046, 0.05, 2.4], ...PAW,
    ],
  };
  const HIND = {
    on: 0, bends: 1, hip: [0.5, -0.22], knee: [0.35, -0.16], ankle: [0.19, -0.318], toe: [0, -0.19], shift: -0.03, lift: 0.11,
    rings: [
      [0.06, 0.61, -0.22, 0, 0, 0], [0.075, 0.565, -0.225, 0.075, 0.11, 0], [0.1, 0.47, -0.218, 0.095, 0.132, 0.25],
      [0.112, 0.38, -0.19, 0.085, 0.096, 1], [0.114, 0.31, -0.2, 0.065, 0.074, 1.7], [0.11, 0.25, -0.265, 0.05, 0.057, 2],
      [0.106, 0.2, -0.315, 0.043, 0.05, 2.5], [0.104, 0.135, -0.312, 0.041, 0.043, 3], ...PAW.map(([x, y, z, ...ring]) => [x, y, z - 0.472, ...ring]),
    ],
  };
  const LEGS = [FRONT, HIND].flatMap((leg) => both((k) => {
    const first = JOINTS.length;
    // The hip is there twice, each one turns half as far. So the fur above it stretches softly.
    const at = (on, [y, z]) => [on, k * 0.1, y, z];
    JOINTS.push(at(leg.on, leg.hip), at(first, leg.hip), at(first + 1, leg.knee), at(first + 2, leg.ankle));
    return { ...leg, k, first };
  }));

  // Tones: 0 = light fur, 1 = dark fur, 2 = harness, 3 = tongue, 4 = lips. up: -1 = lower side, 1 = upper side of a part.
  const coat = (up, x, y, z) => {
    const edge = 0.55 + 1.1 * Math.max(0, z - 0.2) + 0.25 * Math.min(0, z) - Math.sin(z * 71 + y * 9) * 0.018 - Math.sin(z * 133) * 0.012;
    return smoothstep(y - edge, -0.05, 0.085);
  };
  const thigh = (up, x, y, z) => coat(up, x, y + (z + 0.22) * 0.5, z);
  const mask = (up, x, y, z) => {
    if (z > 0.655 && Math.abs(up + (z < 0.69 ? 0.47 : 0.63)) < 0.05) return 4;      // the mouth: a little smile
    const edge = (z - 0.525) * 3.4 + 0.1 + Math.max(0, z - 0.64) * 14;
    const stripe = z > 0.6 && up > 0.3 ? 0.8 * (1 - smoothstep(Math.abs(x), 0.016, 0.04)) * (1 - smoothstep(z, 0.7, 0.77)) : 0;
    return Math.max(stripe, smoothstep(up, edge - 0.07, edge + 0.07));
  };
  // A part in the middle of the dog (its rings have no x), and one on each side.
  const middle = (rings, options) => tube(rings.map((ring) => [0, ...ring]), options);
  const sides = (rings, options) => both((k) => tube(rings.map(([x, ...ring]) => [k * x, ...ring]), options));
  const torso = middle([
    [0.585, -0.392, 0, 0, 0], [0.585, -0.38, 0.065, 0.07, 0], [0.572, -0.33, 0.125, 0.13, 0], [0.56, -0.22, 0.16, 0.16, 0],
    [0.55, -0.08, 0.158, 0.155, 0.25], [0.545, 0.05, 0.165, 0.168, 0.75], [0.545, 0.17, 0.182, 0.195, 1], [0.565, 0.27, 0.18, 0.2, 1.1],
    [0.625, 0.345, 0.168, 0.185, 1.5], [0.705, 0.4, 0.162, 0.168, 2], [0.79, 0.44, 0.155, 0.152, 2.6], [0.865, 0.465, 0.12, 0.115, 3], [0.9, 0.475, 0, 0, 3],
  ], { around: 22, shade: coat });
  const head = middle([
    [0.9, 0.34, 0, 0, 3], [0.9, 0.352, 0.08, 0.075, 3], [0.9, 0.395, 0.148, 0.132, 3], [0.896, 0.455, 0.195, 0.168, 3], [0.888, 0.525, 0.21, 0.178, 3],
    [0.876, 0.59, 0.19, 0.16, 3], [0.854, 0.64, 0.146, 0.13, 3], [0.832, 0.685, 0.108, 0.096, 3], [0.822, 0.735, 0.092, 0.08, 3], [0.818, 0.778, 0.075, 0.066, 3],
    [0.818, 0.804, 0.046, 0.04, 3], [0.818, 0.812, 0, 0, 3],
  ], { around: 32, shade: mask });
  const tail = middle([
    [0.62, -0.33, 0.035, 0.035, 5], [0.7, -0.395, 0.055, 0.055, 5], [0.79, -0.42, 0.08, 0.082, 5.4], [0.88, -0.39, 0.1, 0.102, 6], [0.935, -0.31, 0.108, 0.11, 6.5],
    [0.935, -0.215, 0.1, 0.1, 7], [0.89, -0.145, 0.075, 0.074, 7], [0.84, -0.115, 0.04, 0.04, 7], [0.815, -0.105, 0, 0, 7],
  ], { around: 14, fine: 2, shade: (up, x, y, z, bone) => smoothstep(up * 0.8 - (bone - 6.5) * 1.3, -0.35, 0.5) });
  const parts = [
    torso, head, tail,
    ...LEGS.map(({ on, k, first, rings }) => (
      tube(rings.map(([x, y, z, wide, high, bone]) => [k * x, y, z, wide, high, first + bone]), { around: 10, fine: 2, shade: on ? () => 0 : thigh }))),
    // Hair where it shows: at the rump, the belly and the chest, around the cheeks and on the tail
    tufts(torso, 1300, 0.06, ({ x, z }, out, bone) => {
      if (z < -0.27) return [0, -0.5, -1];
      if (bone < 1.2) return out.y < -0.35 && Math.abs(z - 0.02) > 0.08 ? [0, -0.4, -1] : null;
      return bone > 2 && out.z > -0.2 && out.y < 0.5 ? [x * 2, -1, 0] : null;
    }),
    tufts(head, 330, 0.06, ({ x, z }) => (z < 0.41 || (z < 0.52 && Math.abs(x) > 0.1) ? [x * 3, -0.9, -0.7] : null)),
    tufts(tail, 260, 0.068, ({ y, z }) => [0, z + 0.27, 0.86 - y]),
    // Jaw, tongue, ears and their light inside
    middle([
      [0.79, 0.58, 0, 0, 8], [0.788, 0.6, 0.058, 0.03, 8], [0.776, 0.68, 0.066, 0.032, 8],
      [0.77, 0.735, 0.054, 0.028, 8], [0.77, 0.768, 0.024, 0.014, 8], [0.77, 0.772, 0, 0, 8],
    ], { around: 10, fine: 2, shade: (up) => (up > 0.5 ? 4 : 0) }),
    middle([
      [0.8, 0.66, 0, 0, 8], [0.8, 0.67, 0.034, 0.012, 8], [0.798, 0.755, 0.04, 0.013, 8.5], [0.765, 0.797, 0.04, 0.013, 9],
      [0.71, 0.805, 0.038, 0.012, 9], [0.668, 0.8, 0.022, 0.009, 9], [0.66, 0.799, 0, 0, 9],
    ], { around: 8, fine: 2, shade: () => 3 }),
    ...sides([
      [0.105, 0.985, 0.475, 0.09, 0.05, 4], [0.112, 1.045, 0.475, 0.083, 0.04, 4], [0.121, 1.1, 0.47, 0.062, 0.03, 4],
      [0.13, 1.15, 0.462, 0.034, 0.02, 4], [0.135, 1.18, 0.455, 0, 0, 4],
    ], { fine: 2, shade: () => 1 }),
    ...sides([
      [0.112, 1, 0.504, 0.048, 0.03, 4], [0.117, 1.05, 0.501, 0.047, 0.026, 4], [0.124, 1.1, 0.489, 0.031, 0.019, 4], [0.13, 1.135, 0.475, 0.006, 0.006, 4],
    ], { around: 8, fine: 2, shade: () => 0.1 }),
    // Harness: around the neck, around the chest and along the back
    middle([
      [0.615, 0.335, 0.15, 0.17, 1.45], [0.625, 0.345, 0.184, 0.202, 1.5], [0.655, 0.366, 0.18, 0.195, 1.7], [0.665, 0.373, 0.145, 0.16, 1.75],
    ], { around: 20, fine: 2, shade: () => 2 }),
    middle([
      [0.54, -0.055, 0.15, 0.15, 0.4], [0.54, -0.05, 0.177, 0.182, 0.4], [0.54, -0.01, 0.181, 0.188, 0.55], [0.54, -0.005, 0.15, 0.15, 0.55],
    ], { around: 20, fine: 2, shade: () => 2 }),
    middle([
      [0.755, 0.2, 0.03, 0.018, 1.4], [0.727, 0.08, 0.026, 0.016, 0.82], [0.71, -0.08, 0.026, 0.016, 0.25],
      [0.72, -0.22, 0.026, 0.016, 0], [0.7, -0.33, 0.026, 0.02, 0],
    ], { around: 6, fine: 2, shade: () => 2 }),
  ];
  const husky = merge(parts.map((g) => [g]));
  const tones = parts.flatMap(({ tone }) => tone);
  const moves = parts.flatMap(({ joint }) => joint);
  husky.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(moves.flatMap((j) => [Math.floor(j), Math.ceil(j), 0, 0]), 4));
  husky.setAttribute('skinWeight', new THREE.Float32BufferAttribute(moves.flatMap((j) => [1 - (j % 1), j % 1, 0, 0]), 4));

  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 });
  const dome = new THREE.SphereGeometry(1, 14, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
  function dog(about, pair) {
    const { dark, eyes, size, x, z, tongue } = about;
    const colors = ['#f5f3ee', dark, '#c4262a', '#f08a92', '#1c1a1d'].map((c) => new THREE.Color(c));
    const tint = new THREE.Color();
    const paint = new Float32Array(tones.length * 3);
    tones.forEach((t, i) => {
      tint.lerpColors(colors[Math.floor(t)], colors[Math.ceil(t)], t % 1).multiplyScalar(0.92 + 0.16 * hash(i)).toArray(paint, i * 3);
    });
    const shape = new THREE.BufferGeometry().setIndex(husky.index);
    Object.entries(husky.attributes).forEach(([name, values]) => shape.setAttribute(name, values));
    shape.setAttribute('color', new THREE.BufferAttribute(paint, 3));
    const mesh = show(new THREE.SkinnedMesh(shape, fur), pair);

    // Eyes and nose shine. An eye: rim, iris, pupil and sparkle, each a dome: [half width, half height, depth, right, up, out, colour].
    const eye = [
      [0.066, 0.053, 0.034, 0, 0.003, 0.004, '#17151a'], [0.046, 0.045, 0.01, 0, -0.003, 0.029, eyes],
      [0.03, 0.035, 0.005, 0, -0.001, 0.0375, '#08070a'], [0.013, 0.013, 0.005, 0.013, 0.014, 0.042, '#ffffff'],
    ];
    const face = show(new THREE.Mesh(merge([
      ...both((k) => eye.map(([wide, high, deep, right, up, out, color]) => {
        const g = dome.clone().scale(wide, high, deep).translate(right, up, out);
        return [g.rotateZ(k * 0.12).rotateX(-0.2).rotateY(k * 0.66).translate(k * 0.115, 0.912, 0.644), color];
      })),
      [dome.clone().scale(0.04, 0.031, 0.029).translate(0, 0.856, 0.8), '#17151a'],
    ]), shiny), mesh);

    const joints = [];
    JOINTS.forEach(([on, ...at], i) => {
      joints[i] = new THREE.Bone();
      joints[i].position.set(...at);
      (joints[on] || mesh).attach(joints[i]);
    });
    joints[3].attach(face);
    mesh.bind(new THREE.Skeleton(joints));
    if (!tongue) joints[9].scale.setScalar(0.01);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1);
    mesh.position.set(x, 0, z);
    mesh.scale.setScalar(size);
    return { ...about, joints };
  }
  // The wheel dogs run in front of the sled, the lead dogs in front of them. Each has its own colours, size and leap.
  const pairs = [[2.5, [
    { dark: '#7a4a33', eyes: '#c98435', size: 1, x: -0.32, z: 0.03, start: 0, stride: 3.05, tongue: true },
    { dark: '#4a515c', eyes: '#8fd6fa', size: 0.96, x: 0.32, z: -0.03, start: 0.37, stride: 2.95 },
  ]], [3.98, [
    { dark: '#2b2e35', eyes: '#8fd6fa', size: 1.03, x: -0.24, z: -0.03, start: 0.62, stride: 3, tongue: true },
    { dark: '#6f7985', eyes: '#8fd6fa', size: 0.98, x: 0.24, z: 0.03, start: 0.2, stride: 3.1 },
  ]]].map(([ahead, team]) => {
    const group = new THREE.Group();
    return { group, ahead, dogs: team.map((about) => dog(about, group)) };
  });
  const [wheelers, leaders] = pairs;

  // Places are [y, z] here. turn goes around the side axis, angle is measured from straight down.
  const turn = ([y, z], a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  const plus = ([a, b], [c, d]) => [a + c, b + d];
  const minus = ([a, b], [c, d]) => [a - c, b - d];
  const angle = ([y, z]) => Math.atan2(-z, -y);
  const ON_GROUND = 0.18;                                       // so much of every leap a paw stands on the road
  const LANDS = [0.46, 0.57, 0, 0.11];                          // when the paws land: front ones, hind ones
  // run: 0 = it stands, 1 = it gallops; right: 1 = to the right in the picture, -1 = to the left.
  function gallop({ joints, size, start, stride, tongue }, far, time, run, right) {
    const leap = far / stride + start;
    const wave = (late, times = 1) => Math.sin((leap - late) * times * Math.PI * 2) * run;      // so many times per leap
    const rise = 0.005 * run + 0.035 * wave(0.25, 2);
    const flex = 0.12 * wave(0.61);                             // the back bends: legs together, legs apart
    const tilt = [-0.08 * wave(0) - flex, -0.08 * wave(0) + flex * 0.6];
    tilt.forEach((a, i) => {
      joints[i].position.y = CORE[0] + rise;
      joints[i].rotation.x = a;
    });
    joints[2].rotation.x = 0.1 * run - tilt[1] * 0.5;
    joints[3].rotation.x = 0.05 * wave(0.1) - 0.08 * run - tilt[1] * 0.4;
    joints[3].rotation.y = -right * (0.2 + 0.2 * Math.sin(time * 1.6 + start * 9)) * run;       // now and then a look at the reader
    joints[4].rotation.x = -0.12 * run - 0.14 * wave(0.3, 2);
    joints[5].rotation.set(0.1 * wave(0.4), 0.16 * wave(0.2), 0);
    joints[6].rotation.x = 0.14 * wave(0.5);
    joints[7].rotation.x = 0.2 * wave(0.6);
    joints[8].rotation.x = tongue ? 0.32 + 0.05 * Math.sin(time * 14 + start * 9) : 0;
    joints[9].rotation.x = -0.3 + 0.3 * wave(0.2, 2);
    LEGS.forEach(({ on, bends, hip, knee, ankle, toe, shift, lift, first }, i) => {
      // The paw stays where it is on the road, then it swings forward.
      const age = euclideanModulo(leap - LANDS[i], 1);
      const swing = Math.max(0, (age - ON_GROUND) / (1 - ON_GROUND));
      const half = (ON_GROUND * stride) / size / 2;
      const ahead = swing ? -half * Math.cos(swing * Math.PI) - 0.07 * Math.sin(swing * Math.PI * 2) : half * (1 - (2 * age) / ON_GROUND);
      const fold = run * (swing ? 0.55 * (1 - swing) + 1.2 * Math.sin(swing * Math.PI) * (1 - 1.2 * swing) : 0.55 * smoothstep(age / ON_GROUND, 0.4, 1));
      const ground = [run * lift * Math.sin(swing * Math.PI), lerp(toe[1], hip[1] + shift + ahead, run)];
      // Hip and knee turn so that the leg reaches there.
      const root = plus(turn(minus(hip, CORE), tilt[on]), [CORE[0] + rise, 0]);
      const foot = minus(plus(ground, turn(minus(ankle, toe), fold)), root);
      const [upper, lower] = [Math.hypot(...minus(knee, hip)), Math.hypot(...minus(ankle, knee))];
      const long = Math.min(upper + lower - 0.002, Math.hypot(...foot));
      const a = angle(foot) - bends * Math.acos((upper ** 2 + long ** 2 - lower ** 2) / (2 * upper * long));
      const b = angle(plus(foot, [upper * Math.cos(a), upper * Math.sin(a)]));
      const [hipTurn, kneeTurn] = [a - angle(minus(knee, hip)), b - angle(minus(ankle, knee))];
      joints[first].rotation.x = (hipTurn - tilt[on]) / 2;
      joints[first + 1].rotation.x = (hipTurn - tilt[on]) / 2;
      joints[first + 2].rotation.x = kneeTurn - hipTurn;
      joints[first + 3].rotation.x = fold - kneeTurn;
    });
  }

  /* The sled */
  const body = new THREE.Group();
  const [WOOD, PALE, IRON, BRASS, CORD, LEATHER] = ['#a86c38', '#cf9c5e', '#4a4d55', '#b98a2e', '#eadfc6', '#6b4526'];
  const POSTS = [[0.6, 0.655], [0.86, 0.58], [1.12, 0.535]];    // z and height
  // A stick along a line of places; the line of an arch; three turns of cord around a joint.
  const stick = (places, wide, high, color, options) => {
    const rings = [[...places[0], 0, 0], ...places.map((p) => [...p, wide, high]), [...places[places.length - 1], 0, 0]];
    return [tube(rings, { around: 8, fine: places.length > 2 ? 3 : 1, square: 0.7, ...options }), color];
  };
  const arch = (half, top) => [...half.map(([x, y, z]) => [-x, y, z]), top, ...[...half].reverse()];
  const tie = (x, y, z) => {
    const cord = Array.from({ length: 7 }, (_, i) => [x, y + (i - 3) * 0.012, z, ...(i % 2 ? [0.031, 0.035] : [0.023, 0.027])]);
    return [tube(cord, { around: 8, fine: 1 }), CORD];
  };
  // The load, a rolled blanket: [z, half width, half height], and a strap that goes around it at z.
  const LOAD = [
    [0.605, 0.18, 0.12], [0.66, 0.262, 0.18], [0.74, 0.272, 0.19], [0.8, 0.236, 0.158], [0.835, 0.236, 0.158], [0.9, 0.28, 0.195], [0.975, 0.28, 0.195],
    [1.035, 0.236, 0.158], [1.07, 0.236, 0.158], [1.13, 0.262, 0.178], [1.2, 0.232, 0.15], [1.24, 0.14, 0.09],
  ];
  const strap = (z) => stick(Array.from({ length: 21 }, (_, i) => {
    const a = i * Math.PI * 0.1;
    return [boxy(Math.cos(a), 0.75) * 0.245, 0.515 + boxy(Math.sin(a), 0.75) * 0.167, z];
  }), 0.015, 0.015, LEATHER, { side: [0, 0, 1], around: 5, fine: 1 });
  const wood = merge([
    ...both((k) => {
      const beam = (places, ...look) => stick(places.map(([x, y, z]) => [k * x, y, z]), ...look);
      return [
        // Runner, its steel, foot pad, side rail and brace
        beam([
          [0.3, 0.05, -0.68], [0.3, 0.05, 0], [0.3, 0.05, 0.8], [0.3, 0.065, 1.07], [0.3, 0.14, 1.27], [0.3, 0.27, 1.39], [0.3, 0.41, 1.43], [0.3, 0.52, 1.39],
        ], 0.036, 0.026, WOOD),
        beam([
          [0.3, 0.014, -0.69], [0.3, 0.014, 0], [0.3, 0.014, 0.8], [0.3, 0.028, 1.08], [0.3, 0.11, 1.3], [0.3, 0.255, 1.43], [0.3, 0.4, 1.47],
        ], 0.03, 0.014, IRON),
        beam([[0.3, 0.084, -0.6], [0.3, 0.084, 0.3]], 0.06, 0.016, '#33343a'),
        beam([[0.345, 0.68, 0.55], [0.34, 0.585, 0.85], [0.325, 0.535, 1.12], [0.3, 0.52, 1.36]], 0.022, 0.026, WOOD),
        beam([[0.3, 0.06, 0.36], [0.335, 0.5, 0.58]], 0.017, 0.02, PALE),
        ...POSTS.flatMap(([z, top]) => [
          beam([[0.3, 0.05, z + 0.03], [0.335, top, z - 0.02]], 0.022, 0.026, PALE),
          tie(k * 0.303, 0.1, z + 0.026), tie(k * 0.318, 0.29, z + 0.006), tie(k * 0.334, top - 0.02, z - 0.018),
        ]),
      ];
    }),
    // Cross beams, slats, bow, handlebar and the bar below it
    ...POSTS.map(([z]) => stick([[-0.34, 0.285, z], [0.34, 0.285, z]], 0.024, 0.02, WOOD, { side: [0, 0, 1] })),
    ...[-0.225, -0.135, -0.045, 0.045, 0.135, 0.225].map((x) => (
      stick([[x, 0.315, 0.5], [x, 0.315, 0.8], [x, 0.325, 1.07], [x, 0.36, 1.33]], 0.034, 0.011, PALE, { fine: 2 }))),
    stick(arch([[0.32, 0.37, 1.08], [0.3, 0.385, 1.35], [0.18, 0.4, 1.54]], [0, 0.405, 1.6]), 0.024, 0.024, WOOD, { side: [0, 1, 0] }),
    stick(arch([[0.31, 0.06, 0.74], [0.335, 0.4, 0.65], [0.35, 0.75, 0.565], [0.345, 0.99, 0.505], [0.3, 1.085, 0.48], [0.17, 1.105, 0.474]], [0, 1.108, 0.474]),
      0.026, 0.026, WOOD, { side: [0, 0.24, 0.97] }),
    stick([[-0.35, 0.8, 0.553], [0.35, 0.8, 0.553]], 0.018, 0.018, PALE, { side: [0, 0, 1] }),
    // Straps, and a hook for the lantern
    strap(0.817), strap(1.052), stick(LOAD.map(([z, , high]) => [0, 0.52 + high, z]), 0.015, 0.015, LEATHER, { around: 5, fine: 2 }),
    stick([[0, 0.41, 1.6], [0, 0.6, 1.585], [0, 0.76, 1.6], [0, 0.81, 1.65], [0, 0.79, 1.7]], 0.011, 0.011, IRON, { around: 6 }),
  ]);
  const varnish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  show(new THREE.Mesh(wood, varnish), body);
  const bundle = middle([[0.515, 0.6, 0, 0], ...LOAD.map((ring) => [0.515, ...ring]), [0.515, 1.245, 0, 0]], { around: 20, fine: 2, square: 0.75 });
  show(new THREE.Mesh(bundle, knit(['#f2ead2', '#2f6b57', '#a8322b', '#2f6b57', '#f2ead2', '#2f6b57', '#2f6b57', '#2f6b57'], 14, 1.4)), body);
  const lantern = new THREE.Group();
  lantern.position.set(0, 0.79, 1.7);
  body.add(lantern);
  const drum = (top, bottom, high, y) => new THREE.CylinderGeometry(top, bottom, high, 14).translate(0, y, 0);
  const frame = [drum(0.012, 0.012, 0.05, 0), drum(0.02, 0.062, 0.05, -0.045), drum(0.066, 0.066, 0.03, -0.21)];
  show(new THREE.Mesh(merge(frame.map((g) => [g, BRASS])), varnish), lantern);
  const flame = new THREE.MeshStandardMaterial({ color: '#ffd97a', emissive: '#ffb429', emissiveIntensity: 0.8, roughness: 0.3 });
  show(new THREE.Mesh(drum(0.05, 0.056, 0.13, -0.133), flame), lantern);

  // Ropes and snow are drawn many times. All of it belongs to the sled, also what follows the dogs.
  const [spot, from, to] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const place = new THREE.Matrix4();
  const toSled = (group, at) => body.worldToLocal(group.localToWorld(at));
  const many = (shape, material, count) => {
    const mesh = show(new THREE.InstancedMesh(shape, material, count), body);
    mesh.frustumCulled = false;
    return mesh;
  };

  // Ropes: what both ends hang on, and where. Two start at the runners and meet in the main rope between the dogs. From there
  // one goes to every rump and to the collars of the wheel dogs. The last one joins the collars of the lead dogs.
  const rear = ({ group }) => [group, [0, 0.47, -0.68]];
  const front = ({ group }) => [group, [0, 0.49, 0.46]];
  const collar = ({ joints }, k) => [joints[1], [k * 0.15, 0.03, 0.33]];
  const lines = [
    ...both((k) => [[[body, [k * 0.3, 0.34, 1.42]], rear(wheelers)]]), [rear(wheelers), front(wheelers)], [front(wheelers), rear(leaders)],
    ...pairs.flatMap((pair) => pair.dogs.map(({ joints }) => [rear(pair), [joints[0], [0, 0.14, -0.35]]])),
    ...wheelers.dogs.map((one, i) => [front(wheelers), collar(one, i ? -1 : 1)]),
    [collar(leaders.dogs[0], 1), collar(leaders.dogs[1], -1)],
  ];
  const rope = middle([[0, 0], [0.02, 0.021], [0.06, 0.0145], [0.25, 0.0145], [0.5, 0.0145], [0.75, 0.0145], [0.94, 0.0145], [0.98, 0.021], [1, 0]]
    .map(([t, r]) => [0.24 * t * (t - 1), t, r, r]), { around: 6, fine: 1 });      // it hangs down a little, with a knot at both ends
  const ropes = many(rope, knit(['#e6c793'], 0.5, 4), lines.length);
  function hang(far) {
    lines.forEach((ends, i) => {
      [from, to].forEach((at, k) => toSled(ends[k][0], at.set(...ends[k][1])));
      const long = from.distanceTo(to);
      place.lookAt(to, from, body.up).scale(spot.set(1, long * (1 + 0.4 * Math.sin(far * 2.9 + i * 2.1)), long)).setPosition(from);
      ropes.setMatrixAt(i, place);
    });
    ropes.instanceMatrix.needsUpdate = true;
  }

  // Crumbs of snow fly up at the runners and behind the hind paws.
  // Each one: [what it belongs to, x, z, starts again every so many units, how much later, how much of that time it is in the air]
  const crumbs = [
    ...Array.from({ length: 96 }, (_, i) => [body, i % 2 ? 0.3 : -0.3, i % 5 ? -0.64 : 1, 1.4 + 1.6 * hash(i), hash(i + 40), 1]),
    ...pairs.flatMap(({ group, dogs }) => dogs.flatMap(({ x, z, start, stride }) => (
      Array.from({ length: 8 }, (_, i) => [group, x + (i % 2 ? 0.1 : -0.1), z - 0.45, stride, start - LANDS[2 + (i % 2)] - ON_GROUND * 0.8, 0.55])))),
  ];
  const lump = new THREE.IcosahedronGeometry(1, 0);
  lump.setAttribute('normal', lump.attributes.position);        // lit like a ball
  const flakes = many(lump, snow, crumbs.length);
  // Around every one a cloud of powder: a ball that fades out towards its edge.
  const powder = new THREE.MeshLambertMaterial({ color: '#edf2fa', transparent: true, depthWrite: false, toneMapped: false });
  const fade = 'diffuseColor.a = 0.6 * pow(abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);';
  powder.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', fade); };
  const clouds = many(lump, powder, crumbs.length);
  clouds.castShadow = false;
  function fly(far, run) {
    crumbs.forEach(([on, x, z, every, late, share], i) => {
      const flight = far / every + late;
      const age = Math.min(1, euclideanModulo(flight, 1) / share);
      const luck = (k) => hash(Math.floor(flight) * 7 + i * 11 + k * 101);
      const grown = run * Math.sin(Math.PI * Math.sqrt(age));   // grows quickly, melts slowly
      const [size, wide] = [grown * (0.01 + 0.015 * luck(0)), grown * (0.05 + 0.17 * luck(1))];
      const high = 0.02 + (0.06 + 0.26 * luck(2) ** 2) * 4 * age * (1 - age);
      toSled(on, spot.set(x + (luck(3) - 0.5) * 0.3 * age, high, z - age * share * every * (0.6 + 0.25 * luck(4))));
      flakes.setMatrixAt(i, place.makeScale(size, size, size).setPosition(spot));
      clouds.setMatrixAt(i, place.makeScale(wide, wide * 0.7, wide).setPosition(spot.setY(0.35 * spot.y + 0.3 * wide)));
    });
    flakes.instanceMatrix.needsUpdate = true;
    clouds.instanceMatrix.needsUpdate = true;
  }

  return {
    body,
    others: pairs,
    seat: 0.1,
    reach: 2,
    puffs: null,
    move({ up, far, time, me, legs, arms }) {
      // The dogs pull the front of the sled towards them.
      const { x, z } = wheelers.group.position;
      const off = Math.atan2(x - body.position.x, z - body.position.z) - body.rotation.y;
      const bend = up * clamp(Math.atan2(Math.sin(off), Math.cos(off)), -0.8, 0.8);
      // It rocks a little and leans into the bend, on one runner. The lift keeps its ends out of the road.
      const nod = 0.012 * Math.sin(far * 2.3) * up;
      const lean = 0.012 * Math.sin(far * 1.6 + 1) * up - 0.17 * Math.sin(bend);
      [body, me].forEach((o) => {
        o.position.y += 0.3 * Math.abs(lean) + Math.max(nod, -0.7 * nod);
        o.rotation.set(nod, o.rotation.y + bend, lean);
      });
      lantern.rotation.set(0.16 * Math.sin(time * 9) * up, 0, 0.12 * Math.sin(time * 7) * up - lean);
      // The figure holds on and pushes, now with one foot, now with the other one.
      const beat = time * 0.8 - 0.11;
      const push = up * Math.max(0, Math.sin(beat * Math.PI * 2)) ** 2;
      me.rotation.x += 0.05 * push - 0.04 * up;
      legs.forEach((leg, i) => {
        const back = Math.floor(beat) % 2 === i ? push : 0;
        leg.rotation.set(0.95 * back, 0, (i ? 0.2 : -0.2) * (up - back));
      });
      arms.forEach((arm, i) => {
        arm.rotation.x = -1.3 * up;
        arm.rotation.z = (i ? -0.5 : 0.5) * up;
      });
      pairs.forEach(({ group, dogs }) => dogs.forEach((one) => gallop(one, far, time, up, Math.sin(group.rotation.y))));
      [body, ...pairs.map(({ group }) => group)].forEach((group) => group.updateMatrixWorld());
      hang(far);
      fly(far, up);
    },
  };
}

/* ---------- Spring: a bicycle with a basket and a cart full of flowers ---------- */
function bicycle({ THREE, block, merge }) {
  const { clamp } = THREE.MathUtils;
  const WHEEL = 0.38;                                                  // radius of the wheels
  const SMALL = 0.3;                                                   // and of those of the cart
  const CRANK = 0.115;                                                 // from the middle of the crank to a pedal
  const GEAR = 3.4;                                                    // turns of the wheels for one turn of the pedals
  const seat = 0.34;                                                   // height of the figure
  const grips = [[-0.55, 1.146, 0.442], [0.55, 1.146, 0.442]];         // the hands hold these
  const hitch = [0, 0.4, -1.16];                                       // the cart hangs here
  const [mint, cream, steel, leather, rubber] = ['#96e3c9', '#ffedc9', '#dfe4e8', '#b06d40', '#4b4643'];
  const [wood, oak, moss, leaf] = ['#dba868', '#c48e4c', '#4d6b30', '#67a746'];
  const colors = ['#ff8fb1', '#ffcd38', '#fffaf2', '#f4584f', '#c295ec', '#ff9650'];
  const [pink, yellow, white, red, lilac, orange] = colors;
  const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, side: THREE.DoubleSide });
  const dull = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.3 });
  const glow = new THREE.MeshStandardMaterial({ color: '#fff4d0', roughness: 0.15, emissive: '#ffd76a', emissiveIntensity: 0.5 });
  const body = new THREE.Group();
  const cart = new THREE.Group();

  // Solids with the same surface are one mesh: a list of [geometry, colour], or one geometry that is ready.
  function mesh(parent, material, parts) {
    const m = new THREE.Mesh(Array.isArray(parts) ? merge(parts) : parts, material);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const circle = Math.PI * 2;
  const quarter = Math.PI / 2;
  const both = (make) => [-1, 1].flatMap(make);
  const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));
  const ball = new THREE.SphereGeometry(1, 20, 14);
  const dot = new THREE.SphereGeometry(1, 10, 7);
  const pill = (r, long, sides = 10) => new THREE.CapsuleGeometry(r, long, 5, sides);
  const ring = (r, thick, sides = 8, along = 40) => new THREE.TorusGeometry(r, thick, sides, along);
  // A straight bar between two points, and a bent one through several.
  const points = (list) => list.map((p) => new THREE.Vector3(...p));
  const bar = (from, to, r, sides = 10) => new THREE.TubeGeometry(new THREE.LineCurve3(...points([from, to])), 1, r, sides);
  const tube = (list, r, along = 20, sides = 8, closed = false) => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points(list), closed), along, r, sides, closed);
  // A copy of a solid at its place, with its size (one number or three) and its tilt.
  const spot = new THREE.Object3D();
  spot.rotation.order = 'YXZ';
  function put(geometry, at, size = 1, tilt = [0, 0, 0]) {
    spot.position.set(...at);
    spot.scale.set(...(size.length ? size : [size, size, size]));
    spot.rotation.set(...tilt);
    spot.updateMatrix();
    return geometry.clone().applyMatrix4(spot.matrix);
  }
  // A solid in another shape: every corner gets a new place.
  function form(geometry, place) {
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i += 1) position.setXYZ(i, ...place(position.getX(i), position.getY(i), position.getZ(i)));
    geometry.computeVertexNormals();
    return geometry;
  }

  /* Flowers */
  // A petal or a leaf, hollow like a spoon. From its root to its tip (t = 0 to 1) it leans out more or less: 0 = up, 1.57 = level.
  function blade(long, wide, lean, rows = 3) {
    const g = new THREE.PlaneGeometry(1, 1, 4, rows);
    let y = 0;
    let z = 0;
    for (let i = 0; i <= rows; i += 1) {
      const a = lean(i / rows);
      const half = wide * Math.sin(Math.PI * (0.13 + (0.84 * i) / rows)) ** 0.7;
      for (let c = 0; c < 5; c += 1) {
        const side = c / 2 - 1;
        const curl = side * side * half * 0.5;
        g.attributes.position.setXYZ(i * 5 + c, side * half, y + curl * Math.sin(a), z - curl * Math.cos(a));
      }
      y += (Math.cos(a) * long) / rows;
      z += (Math.sin(a) * long) / rows;
    }
    g.computeVertexNormals();
    return g;
  }
  const around = (count, petal, from = 0) => many(count, (i) => [petal.clone().rotateY(from + (i / count) * circle)]);
  const onStem = (geometry, tilt = 0) => geometry.rotateX(tilt).translate(0, 0.29, 0);
  const stem = merge([
    [bar([0, 0, 0], [0, 0.285, 0], 0.012, 5)],
    [blade(0.3, 0.042, (t) => 0.1 + 0.8 * t)],
    [blade(0.25, 0.038, (t) => 0.15 + t).rotateY(2.4)],
  ]);
  const cup = (long, wide) => blade(long, wide, (t) => 1.45 - 1.9 * (1 - (1 - t) ** 2), 6);
  const ray = put(new THREE.SphereGeometry(1, 6, 4), [0, 0.004, 0.056], [0.018, 0.008, 0.042], [-0.12, 0, 0]);
  // Every kind of flower: its solids with their colours. A solid without a colour gets the one of the single flower.
  const tulip = [
    [onStem(merge([...around(3, cup(0.225, 0.068)), ...around(3, cup(0.215, 0.06), circle / 6)]))],
    [stem, leaf],
  ];
  const daisy = [
    [onStem(merge(around(11, ray)), 0.55)],
    [onStem(put(dot, [0, 0.014, 0], [0.036, 0.024, 0.036]), 0.55), yellow],
    [stem, leaf],
  ];
  const daffodil = [
    [onStem(merge(around(6, blade(0.115, 0.042, (t) => 1.15 + 0.35 * t))), 0.75)],
    [onStem(new THREE.CylinderGeometry(0.05, 0.026, 0.075, 10, 1, true).translate(0, 0.04, 0), 0.75), orange],
    [stem, leaf],
  ];
  // A bunch, evenly spread like the seeds of a sunflower but a little squarish, lower and more tilted towards the edge.
  function bunch(parent, flowers, at, wide, deep) {
    const m = mesh(parent, dull, flowers.flatMap(([kind, color], i) => {
      const a = i * 2.4;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const out = Math.sqrt((i + 0.5) / flowers.length);
      const away = out * Math.max(Math.abs(x), Math.abs(z)) ** -0.6;
      const tall = 1.1 - 0.3 * out * out + 0.1 * Math.sin(i * 1.7);
      return kind.map(([solid, own = color]) => [put(solid, [x * away * wide, 0, z * away * deep], [1, tall, 1], [out * 0.65, a, 0]), own]);
    }));
    m.position.set(...at);
    // Less light reaches the leaves below.
    const { position, color } = m.geometry.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const light = Math.min(1.12, 0.45 + position.getY(i) * 1.6);
      color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
    }
    return m;
  }
  // A blossom painted on a board.
  const petals = merge(around(5, put(dot, [0, 0, 0.6], [0.42, 0.16, 0.42]))).rotateX(-quarter);
  const blossom = (at, size, facing) => [
    [put(petals, at, size, [0, facing, 0]), pink],
    [put(dot, at, [size * 0.32, size * 0.32, size * 0.26], [0, facing, 0]), yellow],
  ];

  /* Wheels with thick cream tyres. The beads on the spokes show how they turn. */
  const tyre = merge([[ring(0.32, 0.06, 10, 44).rotateY(quarter), cream]]);
  const spokes = merge([
    [ring(0.26, 0.022, 6, 44).rotateY(quarter), steel],
    [pill(0.036, 0.1, 12).rotateZ(quarter), steel],
    ...many(15, (i) => [bar([i % 2 ? 0.045 : -0.045, 0.03, 0], [0, 0.26, 0], 0.008, 5).rotateX((i / 15) * circle), steel]),
  ]);
  const beads = merge([pink, yellow, white].map((color, i) => [put(dot, [0, 0.16, 0], 0.036).rotateX((i / 3) * circle), color]));
  function wheel(parent, r, x, z) {
    const g = new THREE.Group();
    g.position.set(x, r, z);
    g.scale.setScalar(r / WHEEL);
    parent.add(g);
    mesh(g, dull, tyre);
    mesh(g, metal, spokes);
    mesh(g, shiny, beads);
    return g;
  }
  // A bent mudguard with round ends over the wheel at z, from one place to another (0 = in front of the wheel, 0.5 = on top, 1 = behind).
  const mudguard = (z, from, to) => form(new THREE.PlaneGeometry(2, 2, 8, 32), (side, along) => {
    const a = (from + ((to - from) * (along + 1)) / 2) * Math.PI;
    const b = side * 1.3 * Math.sqrt(1 - Math.max(0, Math.abs(along) * 5 - 4) ** 2);
    const out = 0.36 + 0.075 * Math.cos(b);
    return [0.088 * Math.sin(b), WHEEL + Math.sin(a) * out, z + Math.cos(a) * out];
  });

  /* The bicycle: a low curved frame, a closed case for the chain, a wide saddle on springs */
  mesh(body, shiny, [
    [tube([[0, 0.92, 0.68], [0, 0.72, 0.6], [0, 0.5, 0.42], [0, 0.39, 0.18]], 0.055, 20, 12), mint],
    [tube([[0, 0.99, 0.65], [0, 0.82, 0.56], [0, 0.635, 0.34], [0, 0.56, 0.03]], 0.04, 20, 10), mint],
    [bar([0, 0.39, 0.185], [0, 0.61, -0.015], 0.042), mint],
    [bar([0, 0.79, 0.726], [0, 1.03, 0.638], 0.06, 16), mint],
    ...both((k) => [
      [tube([[k * 0.06, 0.38, 0.16], [k * 0.09, 0.38, -0.3], [k * 0.09, 0.38, -0.66]], 0.028), mint],
      [tube([[k * 0.03, 0.57, 0.02], [k * 0.09, 0.55, -0.24], [k * 0.09, 0.38, -0.66]], 0.024), mint],
    ]),
    [mudguard(-0.66, 0.28, 0.79), mint],
    [put(ball, [0, 0.7, -0.957], [0.05, 0.05, 0.036], [0.9, 0, 0]), red],
    [form(new THREE.CapsuleGeometry(1, 2, 6, 24), (x, y, z) => {
      const [r, middle] = y > 0 ? [0.15, 0.18] : [0.065, -0.66];                    // large around the pedals, small around the wheel
      return [0.02 * Math.cbrt(x) - 0.108, 0.387 - z * r, middle + (y - Math.sign(y)) * r];
    }), cream],
    ...blossom([-0.126, 0.41, -0.2], 0.075, quarter),
  ]);
  const coil = ring(0.04, 0.01, 6, 14).rotateX(quarter);
  mesh(body, metal, [
    [bar([0, 0.58, 0.007], [0, 0.68, -0.087], 0.024), steel],
    ...[[0.797, 0.723], [1.018, 0.643]].map(([y, z]) => [put(ring(0.062, 0.015, 8, 20), [0, y, z], 1, [quarter - 0.35, 0, 0]), steel]),
    ...both((k) => many(4, (i) => [put(coil, [k * 0.13, 0.565 + i * 0.024, -0.22]), steel])),
    [put(ring(0.051, 0.012, 6, 20), [0, 0.697, -0.953], 1, [0.9, 0, 0]), steel],
    ...both((k) => [[put(dot, [k * 0.11, WHEEL, -0.66], 0.036), steel]]),
    // around the wheel to the cart
    [tube([[-0.1, 0.38, -0.66], [-0.1, 0.39, -0.98], [0, 0.4, -1.14], [0.1, 0.39, -0.98], [0.1, 0.38, -0.66]], 0.02), steel],
    [put(ball, hitch, 0.042), steel],
  ]);
  mesh(body, dull, [[form(new THREE.SphereGeometry(1, 28, 14).rotateY(quarter), (x, y, z) => {
    const t = Math.max(0, Math.min(1, (0.5 - z) / 1.1));                            // 0 = the narrow nose, 1 = the wide back
    const wide = (0.06 + 0.17 * t * t * (3 - 2 * t)) / Math.max(0.05, 1 - z * z) ** 0.25;
    return [x * wide, 0.67 + 0.055 * Math.cbrt(y) + 0.035 * z * z, z * 0.3 - 0.05];
  }), leather]]);

  const crank = new THREE.Group();
  crank.position.set(0, 0.39, 0.18);
  body.add(crank);
  mesh(crank, metal, [
    [bar([-0.16, 0, 0], [0.16, 0, 0], 0.028), steel],
    ...both((k) => [
      [pill(0.028, CRANK).translate(k * 0.155, k * CRANK * -0.5, 0), steel],
      [bar([k * 0.16, -k * CRANK, 0], [k * 0.22, -k * CRANK, 0], 0.016), steel],
    ]),
  ]);
  const reflector = pill(0.017, 0.1, 8).rotateX(quarter);
  const pedal = merge([
    [block(0.17, 0.054, 0.24, 0.025).rotateY(quarter), rubber],
    ...both((k) => [[put(reflector, [k * 0.122, 0, 0], [0.6, 1, 1]), orange]]),
  ]);
  const pedals = both(() => mesh(body, dull, pedal));

  // Everything that turns with the handlebar, around the tilted head of the frame. All places are still those of the bicycle.
  const head = new THREE.Group();
  head.position.set(0, 0.8, 0.722);
  head.rotation.x = -0.35;
  head.updateMatrix();
  const front = new THREE.Group();
  front.applyMatrix4(head.matrix.clone().invert());
  head.add(front);
  body.add(head);
  const wheels = [wheel(body, WHEEL, 0, -0.66), wheel(front, WHEEL, 0, 0.98)];
  // The lamp is a ball: the case is long at the back, the glass only bulges a little.
  const lamp = (back, bulge) => form(ball.clone(), (x, y, z) => [x * 0.078, 0.815 + y * 0.078, 1.3 + z * (z < 0 ? back : bulge)]);
  mesh(front, shiny, [
    ...both((k) => [[tube([[k * 0.03, 0.79, 0.725], [k * 0.1, 0.7, 0.755], [k * 0.108, 0.52, 0.85], [k * 0.1, 0.38, 0.98]], 0.028), mint]]),
    [mudguard(0.98, 0.25, 0.88), mint],
    [lamp(0.15, 0.01), mint],
    [bar([0, 0.71, 1.24], [0, 0.79, 1.24], 0.02), mint],
  ]);
  mesh(front, glow, lamp(0.01, 0.045));
  mesh(front, metal, [
    [bar([0, 0.98, 0.656], [0, 1.14, 0.604], 0.026), steel],
    [tube([[-0.66, 1.13, 0.355], grips[0], [-0.4, 1.17, 0.57], [-0.2, 1.17, 0.68], [0, 1.12, 0.66],
      [0.2, 1.17, 0.68], [0.4, 1.17, 0.57], grips[1], [0.66, 1.13, 0.355]], 0.024, 48), steel],
    [ring(0.076, 0.013, 8, 24).translate(0, 0.815, 1.31), steel],
    // a bell, two rods below the basket, two nuts on the axle
    [put(ball, [0.3, 1.225, 0.64], [0.055, 0.045, 0.055]), steel],
    [put(dot, [0.3, 1.27, 0.64], 0.012), steel],
    ...both((k) => [
      [bar([k * 0.12, 0.38, 0.98], [k * 0.15, 0.92, 1.1], 0.01, 6), steel],
      [put(dot, [k * 0.115, WHEEL, 0.98], 0.036), steel],
    ]),
  ]);
  // The basket is woven: every strand swings in and out, against the one below.
  const strand = tube(many(48, (i) => {
    const a = (i / 48) * circle;
    const r = 1 + 0.05 * Math.cos(a * 12);
    return [Math.sin(a) * r, 0, Math.cos(a) * r];
  }), 0.078, 72, 4, true);
  const handle = pill(0.036, 0.24, 12).rotateX(quarter - 0.13);
  mesh(front, dull, [
    ...grips.map((at, i) => [put(handle, at, 1, [0, i ? -0.9 : 0.9, 0]), leather]),
    ...many(7, (i) => {
      const next = strand.clone().rotateY((i % 2) * (circle / 24));
      return [put(next, [0, 0.92 + i * 0.037, 1], [0.205 + i * 0.011, 0.25, 0.15 + i * 0.009]), i % 2 ? wood : oak];
    }),
    [ring(1, 0.09, 6, 32).rotateX(quarter).scale(0.285, 0.27, 0.215).translate(0, 1.18, 1), wood],
    [new THREE.CylinderGeometry(1, 0.75, 0.24, 24).scale(0.262, 1, 0.195).translate(0, 1.03, 1), moss],
  ]);
  const bouquet = bunch(front, [
    [tulip, pink], [daffodil, yellow], [tulip, white], [daisy, white], [tulip, orange], [tulip, red], [daisy, white],
    [tulip, lilac], [daffodil, yellow], [tulip, pink], [daisy, white], [tulip, yellow], [daisy, white], [daffodil, yellow],
  ], [0, 1.12, 1], 0.21, 0.155);
  // A tassel of ribbons at both ends of the handlebar.
  const ribbons = merge(many(9, (i) => [form(new THREE.PlaneGeometry(0.03, 1, 1, 6), (x, y) => {
    const t = 0.5 - y;                                                              // 0 to 1 along the ribbon
    const [side, up] = [Math.sin(i * 2.4), Math.cos(i * 2.4)];
    return [up * x + side * 0.05 * t, up * 0.05 * t - side * x - 0.06 * t * t, -(0.18 + (i % 3) * 0.03) * t];
  }), colors[(i * 2) % 5]]));
  const tassels = both((k) => {
    const m = mesh(front, dull, ribbons);
    m.position.set(k * 0.672, 1.126, 0.345);
    return m;
  });

  /* The cart: a wooden box full of tulips */
  const plank = block(0.036, 0.086, 1, 0.016);
  const post = pill(0.036, 0.34);
  mesh(cart, dull, [
    ...both((k) => many(3, (i) => [put(plank, [k * 0.39, 0.4 + i * 0.096, 0], [1, 1, 0.94]), i % 2 ? wood : oak])),
    ...both((k) => many(3, (i) => [put(plank, [0, 0.4 + i * 0.096, k * 0.46], [1, 1, 0.78], [0, quarter, 0]), i % 2 ? wood : oak])),
    ...both((k) => both((n) => [[put(post, [k * 0.39, 0.52, n * 0.46]), oak]])),
    ...both((k) => [[put(post, [k * 0.3, 0.33, 0], [1, 0.3, 1.4]), oak]]),          // these hold the axle
    [new THREE.BoxGeometry(0.76, 0.2, 0.9).translate(0, 0.46, 0), moss],
    ...blossom([0, 0.496, -0.48], 0.125, 0),
  ]);
  mesh(cart, metal, [[bar([-0.5, SMALL, 0], [0.5, SMALL, 0], 0.022), steel]]);
  const rolling = [wheel(cart, SMALL, -0.5, 0), wheel(cart, SMALL, 0.5, 0)];
  const tulips = bunch(cart, many(30, (i) => [tulip, colors[(i * 5) % 6]]), [0, 0.56, 0], 0.33, 0.4);
  // Two bars go from the cart to the hitch of the bicycle.
  const bars = both((k) => {
    const m = mesh(cart, shiny, [[bar([0, 0, 0], [0, 0, 1], 0.024), mint]]);
    m.position.set(k * 0.24, 0.38, 0.46);
    return m;
  });
  // The wind takes some petals along.
  const petal = blade(0.13, 0.055, (t) => 0.9 * t - 0.45, 5).translate(0, -0.065, 0);
  const loose = many(8, (i) => mesh(cart, dull, [[petal, colors[(i * 2) % 5]]]));

  const goal = new THREE.Vector3();
  const now = new THREE.Vector3();
  const swing = new THREE.Quaternion();
  let [curve, before] = [0, 0];
  return {
    body,
    others: [{ group: cart, ahead: -1.94 }],
    seat,
    reach: -1,
    puffs: null,
    move({ up, far, time, pace, me, legs, arms }) {
      const tread = far / WHEEL / GEAR;
      wheels.forEach((w) => { w.rotation.x = far / WHEEL; });
      rolling.forEach((w) => { w.rotation.x = far / SMALL; });
      crank.rotation.x = tread;
      // It leans softly into the bends, and a little to the side with every push. The figure looks where it goes.
      goal.subVectors(body.position, cart.position);
      const bend = clamp(2 * Math.sin(Math.atan2(goal.x, goal.z) - cart.rotation.y), -0.9, 0.9) * pace;
      curve += (bend - curve) * clamp((time - before) * 7, 0, 1);
      before = time;
      const push = Math.sin(tread) * 0.035;
      body.rotation.z = push - curve * 0.35;
      head.rotation.y = curve * 0.5 - push;
      body.updateMatrixWorld();
      me.position.copy(body.localToWorld(goal.set(0, seat + Math.sin(tread * 2) * 0.018, 0)));
      me.rotation.x = (0.07 + Math.sin(tread * 2) * 0.02) * up;
      me.rotation.y += curve * 0.25 * up;
      me.rotation.z = body.rotation.z * up;
      me.updateMatrixWorld();
      // Turns and stretches an arm or a leg until its end (x, y, z) touches a place on the bicycle.
      function hold(limb, [x, y, z], part, place) {
        me.worldToLocal(part.localToWorld(goal.set(...place))).sub(limb.position);
        const long = Math.sqrt(goal.lengthSq() - x * x - z * z) / -y;
        limb.scale.y = 1 + (long - 1) * up;
        limb.quaternion.slerp(swing.setFromUnitVectors(now.set(x, y * long, z).normalize(), goal.normalize()), up);
      }
      pedals.forEach((p, i) => {
        const k = i ? 1 : -1;
        const a = tread + i * Math.PI;
        p.position.set(k * 0.33, crank.position.y + Math.cos(a) * CRANK, crank.position.z + Math.sin(a) * CRANK);
        hold(legs[i], [0, -0.505, 0.055], body, [k * 0.33, p.position.y + 0.027, p.position.z]);
        hold(arms[i], [k * 0.17, -0.42, 0.03], front, grips[i]);
        p.rotation.x = legs[i].rotation.x;
      });
      cart.rotation.x = Math.sin(far * 1.9) * 0.012;
      cart.updateMatrixWorld();
      bars.forEach((m) => {                                              // always connected
        cart.worldToLocal(body.localToWorld(goal.set(...hitch))).sub(m.position);
        m.scale.z = goal.length();
        m.quaternion.setFromUnitVectors(now.set(0, 0, 1), goal.normalize());
      });
      // Flowers, ribbons and loose petals in the wind.
      tulips.rotation.set(Math.sin(far * 1.2) * 0.04 - 0.05 * pace, 0, Math.sin(far * 0.9) * 0.04);
      bouquet.rotation.set(Math.sin(far * 1.5) * 0.05 - 0.05 * pace, 0, Math.sin(far * 1.1) * 0.05);
      tassels.forEach((m, i) => { m.rotation.x = Math.sin(time * 11 + i * 2) * 0.15 - 1.2 * (1 - pace); });
      loose.forEach((m, i) => {
        const trip = time * 0.7 + far * 0.05 + i / loose.length;
        const age = trip - Math.floor(trip);
        m.position.set(Math.sin(i * 2.4 + age * 5) * 0.4, 1.12 + Math.sin(i * 1.7 + age * 7) * 0.12, 0.3 - age ** 1.4 * 2.3);
        m.rotation.set(age * 12 + i, age * 7, i);
        m.scale.setScalar(up * Math.min(1, age * 6, (1 - age) * 4));
      });
    },
  };
}

/* ---------- Summer: a little open car ---------- */
function car({ THREE, block }) {
  const paint = (color, roughness = 0.4) => new THREE.MeshStandardMaterial({ color, roughness });
  const yellow = paint('#f5bd2e');
  const cream = paint('#fff4d8');
  const dark = paint('#2b2a30', 0.8);
  const white = paint('#ffffff', 0.3);
  const pink = paint('#f0909a', 0.6);
  const rosy = paint('#cf5a6a', 0.6);
  const silver = new THREE.MeshStandardMaterial({ color: '#cfd4da', roughness: 0.3, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: '#d8f0fa', roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const body = new THREE.Group();
  function part(geometry, material, [x, y, z], [sx, sy, sz] = [1, 1, 1], [rx, ry, rz] = [0, 0, 0], parent = body) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = material !== glass;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const ball = new THREE.SphereGeometry(1, 32, 24);

  // Round body, open at the top, with a bonnet and a boot.
  part(block(1.36, 0.52, 2.5, 0.24, 0.2), yellow, [0, 0.5, 0]);
  part(ball, yellow, [0, 0.64, 0.82], [0.6, 0.27, 0.52]);
  part(ball, yellow, [0, 0.66, -0.84], [0.6, 0.27, 0.46]);
  part(ball, dark, [0, 0.74, -0.05], [0.56, 0.07, 0.56]);
  part(new THREE.TorusGeometry(0.58, 0.075, 12, 40), cream, [0, 0.78, -0.05], undefined, [Math.PI / 2, 0, 0]);
  part(block(1.02, 0.42, 0.04, 0.17), glass, [0, 1.0, 0.56], undefined, [-0.32, 0, 0]);
  part(new THREE.TorusGeometry(0.17, 0.03, 8, 24), dark, [0, 0.98, 0.42], undefined, [-0.5, 0, 0]);

  // A friendly face: headlight eyes, a pig nose and a bumper.
  [-1, 1].forEach((k) => {
    part(ball, white, [k * 0.4, 0.72, 1.14], [0.18, 0.18, 0.12]);
    part(ball, dark, [k * 0.38, 0.72, 1.235], [0.085, 0.1, 0.04]);
    part(ball, white, [k * 0.38 + 0.03, 0.765, 1.27], [0.03, 0.03, 0.02]);
    part(ball, rosy, [k * 0.06, 0.56, 1.4], [0.03, 0.045, 0.02]);
    part(ball, paint('#d63a30'), [k * 0.45, 0.6, -1.22], [0.1, 0.08, 0.05]);
  });
  part(ball, pink, [0, 0.56, 1.29], [0.18, 0.125, 0.12]);
  [1.28, -1.28].forEach((z) => part(new THREE.CapsuleGeometry(0.065, 1.0, 6, 14), silver, [0, 0.33, z], undefined, [0, 0, Math.PI / 2]));

  const wheels = [[-1, 0.78], [1, 0.78], [-1, -0.78], [1, -0.78]].map(([k, z]) => {
    const wheel = new THREE.Group();
    wheel.position.set(k * 0.64, 0.29, z);
    body.add(wheel);
    part(new THREE.CylinderGeometry(0.29, 0.29, 0.22, 32), dark, [0, 0, 0], undefined, [0, 0, Math.PI / 2], wheel);
    part(ball, cream, [k * 0.1, 0, 0], [0.05, 0.18, 0.18], undefined, wheel);
    [0, 1, 2].forEach((i) => {
      const a = (i / 3) * Math.PI * 2;
      part(ball, yellow, [k * 0.14, Math.cos(a) * 0.1, Math.sin(a) * 0.1], [0.025, 0.04, 0.04], undefined, wheel);
    });
    part(new THREE.TorusGeometry(0.33, 0.07, 10, 24, Math.PI), yellow, [k * 0.64, 0.31, z], undefined, [0, Math.PI / 2, 0]);
    return wheel;
  });

  return {
    body,
    others: [],
    seat: 0.16,
    reach: 0,
    puffs: { color: '#ffffff', back: 1.45, high: 0.3, rise: 0.55, size: 0.07, grows: 0.17, dense: 0.75 },
    move({ up, far, me, legs, arms }) {
      const bounce = Math.sin(far * 2.2) * 0.025;
      body.position.y += bounce;
      me.position.y += bounce;
      wheels.forEach((wheel) => { wheel.rotation.x = far / 0.29; });
      legs.forEach((leg) => { leg.visible = up < 0.5; });
      arms.forEach((arm, i) => {
        arm.rotation.x = -1.15 * up;
        arm.rotation.z = (i ? -0.45 : 0.45) * up;
      });
    },
  };
}

/* ---------- Autumn: a small tractor with a trailer full of pumpkins ---------- */
function tractor({ THREE, rounded, merge, knit, pumpkin }) {
  const red = '#dc4a2c';
  const cream = '#f7e3b0';
  const steel = '#7a7780';
  const silver = '#cfd3d8';
  const black = '#2a2526';
  const ruby = '#c8281e';
  const leather = '#8a5a34';
  const wood = ['#a86c39', '#b67c45', '#9a6030', '#bd8850', '#a4683a'];
  const straw = ['#e2ae55', '#cf9a42', '#f0cb7c', '#c08a38', '#e9bf68'];
  const maple = ['#c5341c', '#e8952a', '#efc13a', '#a92f1f', '#d9661f'];
  const finish = (roughness, more) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, ...more });
  const enamel = finish(0.36);
  const matt = finish(0.9);
  const metal = finish(0.32, { metalness: 0.4 });
  const glass = finish(0.25, { emissive: '#ffd98a', emissiveIntensity: 0.3 });
  const leafy = finish(0.8, { side: THREE.DoubleSide });

  const body = new THREE.Group();
  const hull = new THREE.Group();        // shakes with the engine; the wheels stay on the road
  const trailer = new THREE.Group();
  const cart = new THREE.Group();        // the box with its load, sways a little
  const steerer = new THREE.Group();     // the front axle of the trailer, turned by the drawbar
  const scout = new THREE.Group();       // empty, feels where the road goes under the front wheels
  body.add(hull);
  trailer.add(cart, steerer);

  /* Tools */
  const quarter = Math.PI / 2;
  const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const both = (f) => [-1, 1].flatMap(f);          // left and right
  const luck = (k) => {                            // repeatable random numbers
    const h = Math.sin(k * 127.1 + 4.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const helper = new THREE.Object3D();
  helper.rotation.order = 'YXZ';                   // first tilt, then turn
  function matrix([x, y, z] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1], [rx, ry, rz] = [0, 0, 0]) {
    helper.position.set(x, y, z);
    helper.scale.set(sx, sy, sz);
    helper.rotation.set(rx, ry, rz);
    helper.updateMatrix();
    return helper.matrix;
  }
  // Many small pieces become one mesh. A piece: shape, colour, place, size and tilt.
  const piece = (shape, color, ...where) => [shape.clone().applyMatrix4(matrix(...where)), color];
  function mesh(shape, material, parent, [x, y, z] = [0, 0, 0]) {
    const m = new THREE.Mesh(shape, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  // The same shape many times in the cart: [colour, place, size, tilt]. Its material is not used for single meshes.
  function many(shape, material, list) {
    const m = new THREE.InstancedMesh(shape, material, list.length);
    const tone = new THREE.Color();
    list.forEach(([color, ...where], i) => {
      m.setMatrixAt(i, matrix(...where));
      m.setColorAt(i, tone.set(color));
    });
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;                       // some leaves fly far away from it
    cart.add(m);
    return m;
  }

  /* Shapes */
  const ball = new THREE.SphereGeometry(1, 16, 12);
  const bead = new THREE.SphereGeometry(1, 8, 6);
  const dome = new THREE.SphereGeometry(1, 16, 3, 0, Math.PI * 2, 0, quarter);
  const knob = new THREE.SphereGeometry(1, 8, 2, 0, Math.PI * 2, 0, quarter);
  const rod = new THREE.CylinderGeometry(1, 1, 1, 12);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const ring = (r, thick, steps, angle) => new THREE.TorusGeometry(r, thick, 6, steps, angle);
  const lathe = (points, ...rest) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), ...rest);
  // Moves every corner of a shape. The soft light of rounded() stays as it is.
  function reshape(shape, f) {
    const { position } = shape.attributes;
    for (let i = 0; i < position.count; i += 1) position.setXYZ(i, ...f(position.getX(i), position.getY(i), position.getZ(i)));
    if (shape.index) shape.computeVertexNormals();
    return shape;
  }
  // A board with soft edges, much lighter than block().
  function board(w, h, d, r = 0.016) {
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
    const { position, normal } = g.attributes;
    const out = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      const p = [position.getX(i), position.getY(i), position.getZ(i)];
      out.set(...p.map((v) => (Math.abs(v) > 0.4 ? Math.sign(v) : 0))).normalize();
      position.setXYZ(i, ...p.map((v, k) => Math.sign(v) * ([w, h, d][k] / 2 - r) + out.getComponent(k) * r));
      normal.setXYZ(i, out.x, out.y, out.z);
    }
    return g;
  }
  // A thin rounded plate, narrower at the top like the front of the bonnet.
  function plate(w, h) {
    const points = times(30, (i) => {
      const [x, y] = [Math.cos((i / 15) * Math.PI), Math.sin((i / 15) * Math.PI)].map((v) => Math.sign(v) * Math.abs(v) ** 0.62);
      return new THREE.Vector2(x * w * (0.46 - 0.07 * y), (y * h) / 2);
    });
    return new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: 0.02, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  }

  /* Wheels, made lying flat with the outer side up. Only the big ones have lugs. */
  const rolling = [];
  const lug = new THREE.CylinderGeometry(0.6, 0.74, 1, 4).rotateY(quarter / 2).rotateX(quarter);
  function wheelShapes(r, w, lugs, k) {
    const turned = (points) => lathe(points.map(([a, b]) => [a * r, b * w]), lugs ? 34 : 20);
    const around = (n, f) => times(n, (i) => f((i / n) * Math.PI * 2, i));
    const tread = lugs ? [[0.9, -0.42], [0.93, -0.2], [0.93, 0.2], [0.9, 0.42]] : [[0.95, -0.4], [1, -0.18], [1, 0.18], [0.95, 0.4]];
    const tyre = [
      piece(turned([[0.62, -0.36], [0.68, -0.48], [0.79, -0.5], ...tread, [0.79, 0.5], [0.68, 0.48], [0.62, 0.36]]), '#454043'),
      ...around(lugs * 2, (a, i) => {
        const side = i % 2 ? 1 : -1;
        const place = [Math.sin(a) * r * 0.94, side * w * 0.25, Math.cos(a) * r * 0.94];
        return piece(lug, '#524c50', place, [r * 0.15, w * 0.66, r * 0.12], [0, a, side * k * 0.6]);
      }),
    ];
    const spots = (n, color, far, y, size) => around(n, (a) => (
      piece(knob, color, [Math.sin(a) * r * far, w * y, Math.cos(a) * r * far], [r * size, w * 0.08, r * size])
    ));
    const rim = [
      piece(turned([
        [0, -0.2], [0.58, -0.32], [0.65, -0.42], [0.66, 0.4], [0.61, 0.47], [0.54, 0.23], [0.42, 0.14], [0.28, 0.2], [0.23, 0.42], [0, 0.46],
      ]), cream),
      ...spots(6, '#594636', 0.41, 0.12, 0.085),                    // holes
      ...spots(lugs ? 6 : 0, '#b5aea2', 0.175, 0.43, 0.03),         // nuts
      piece(dome, red, [0, w * 0.44, 0], [r * 0.12, w * 0.18, r * 0.12]),
    ];
    return [[merge(tyre), matt], [merge(rim), enamel]];
  }
  function wheel(shapes, r, k, parent, place, size = 1) {
    const g = new THREE.Group();
    g.position.set(...place);
    g.scale.setScalar(size);
    g.rotation.order = 'YXZ';
    parent.add(g);
    shapes.forEach(([shape, material]) => { mesh(shape, material, g).rotation.z = -k * quarter; });
    rolling.push([g, r * size]);
    return g;
  }
  const R = 0.62;
  const axle = -0.42;                              // where the big wheels are
  const small = wheelShapes(0.3, 0.17, 0, 1);
  both((k) => wheel(wheelShapes(R, 0.26, 14, k), R, k, body, [k * 0.585, R, axle]));
  const front = both((k) => wheel(small, 0.3, k, body, [k * 0.5, 0.3, 1.45]));

  /* The tractor */
  const seat = 0.56;
  const hub = [0, seat + 0.94, 0.57];              // of the steering wheel
  const slope = 0.7;
  const pipe = [0.14, 1.93, 1.38];                 // where the smoke comes out
  const eye = (k, z) => [k * 0.38, 1.08, z];
  // The bonnet gets a little slimmer and lower towards the front.
  const bonnet = reshape(rounded([[-0.3, 0], [0.3, 0], [0.3, 0.4], [0.16, 0.61], [-0.16, 0.61], [-0.3, 0.4]], 1.26, 0.16, 0.1),
    (x, y, z) => [x * (0.93 - z * 0.12), y * (0.93 - z * 0.12), z]);
  const [start, stop] = [0.8, 3.35];               // of the mudguards around the wheels
  const guard = lathe([
    [0.655, 0.155], [0.68, 0.15], [0.68, -0.15], [0.655, -0.155], [0.66, -0.167], [0.692, -0.167],
    [0.713, -0.13], [0.72, 0], [0.713, 0.13], [0.692, 0.167], [0.66, 0.167], [0.655, 0.155],
  ], 28, -stop, stop - start);
  const edge = new THREE.CapsuleGeometry(0.027, 0.28, 3, 8);
  const wall = new THREE.ExtrudeGeometry(new THREE.Shape().absarc(0, 0, 0.67, start, stop), {
    depth: 0.02, curveSegments: 20, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1,
  });
  mesh(merge([
    // bonnet and radiator grille
    piece(bonnet, red, [0, 0.65, 1.19]),
    piece(plate(0.375, 0.4), cream, [0, 0.89, 1.805]),
    piece(plate(0.28, 0.305), black, [0, 0.885, 1.82]),
    ...times(5, (i) => piece(rod, cream, [(i - 2) * 0.049, 0.885, 1.857], [0.011, 0.325 - (i - 2) ** 2 * 0.012, 0.011])),
    ...both((k) => [
      piece(box, cream, [k * 0.2845, 0.93, 1.09], [0.008, 0.045, 0.8], [0.034, k * -0.036, 0]),
      ...times(5, (i) => piece(box, '#5b1f16', [k * (0.294 - i * 0.0033), 0.79, 0.84 + i * 0.09], [0.008, 0.14, 0.032], [0.35, 0, 0])),
      piece(dome, black, [k * 0.364, 1.083, 1.7], [0.05, 0.02, 0.058], [quarter, 0, 0]),
      // mudguards with a red light
      piece(guard, red, [k * 0.585, R, axle], undefined, [0, 0, -quarter]),
      piece(wall, red, [k * 0.425 + 0.01, R, axle], undefined, [0, -quarter, 0]),
      ...[start, stop].map((a) => piece(edge, red, [k * 0.585, R + Math.sin(a) * 0.69, axle + Math.cos(a) * 0.69], undefined, [0, 0, quarter])),
      piece(dome, ruby, [k * 0.62, 0.78, axle - 0.69], [0.05, 0.04, 0.05], [-quarter, 0, 0]),
      // footrests, rising towards the bonnet
      piece(board(0.29, 0.03, 0.5), steel, [k * 0.285, 0.56, 0]),
      piece(board(0.29, 0.03, 0.5), steel, [k * 0.285, 0.725, 0.4], undefined, [-0.75, 0, 0]),
    ]),
    // engine, gearbox and axles
    piece(board(0.42, 0.36, 0.92, 0.05), steel, [0, 0.52, 1.05]),
    ...times(4, (i) => piece(board(0.53, 0.24, 0.08, 0.035), '#a9a6ad', [0, 0.52, 0.72 + i * 0.15])),
    piece(board(0.28, 0.36, 1.05, 0.06), steel, [0, 0.6, 0.15]),
    piece(board(0.24, 0.24, 0.22, 0.04), steel, [0, 0.46, 1.45]),
    piece(board(0.92, 0.07, 0.1, 0.03), steel, [0, 0.31, 1.45]),
    piece(rod, steel, [0, R, axle], [0.1, 1.09, 0.1], [0, 0, quarter]),
    piece(ball, steel, [0, R, axle], [0.2, 0.2, 0.24]),
    // leather seat with a padded back
    piece(ball, leather, [0, 0.9, -0.1], [0.28, 0.06, 0.26]),
    piece(ring(0.4, 0.05, 20, Math.PI), leather, [0, 1.06, -0.03], [1, 1, 1.7], [-quarter, 0, 0]),
  ]), enamel, hull);
  mesh(merge([
    // exhaust pipe with silencer
    piece(rod, silver, [pipe[0], 1.53, pipe[2]], [0.036, 0.8, 0.036]),
    piece(dome, silver, [pipe[0], 1.175, pipe[2]], [0.08, 0.05, 0.08]),
    piece(ring(0.036, 0.01, 12), silver, pipe, undefined, [quarter, 0, 0]),
    piece(lathe([[0.03, -0.16], [0.066, -0.145], [0.08, -0.11], [0.08, 0.11], [0.066, 0.145], [0.03, 0.16]], 16), steel, [pipe[0], 1.5, pipe[2]]),
    // radiator cap, bumper, steering column, post of the seat, tow bar
    piece(dome, silver, [0, 1.17, 1.65], [0.05, 0.05, 0.05]),
    piece(ring(0.36, 0.028, 18, 1.8), silver, [0, 0.99, 1.85], undefined, [0, 0, -quarter - 0.9]),
    piece(rod, silver, [0, hub[1] - Math.sin(slope) * 0.25, hub[2] + Math.cos(slope) * 0.25], [0.024, 0.5, 0.024], [slope - quarter, 0, 0]),
    piece(rod, silver, [0, 0.82, -0.05], [0.05, 0.12, 0.05]),
    piece(board(0.1, 0.05, 0.6), steel, [0, 0.41, axle - 0.36]),
    piece(rod, silver, [0, 0.42, axle - 0.62], [0.025, 0.14, 0.025]),
    ...both((k) => [
      piece(ring(0.079, 0.009, 16), silver, [pipe[0], 1.5 + k * 0.08, pipe[2]], undefined, [quarter, 0, 0]),
      piece(bead, silver, [k * 0.282, 0.766, 1.85], [0.028, 0.028, 0.028]),
      // headlights and the rims of the red lights
      piece(lathe([[0, -0.18], [0.06, -0.165], [0.1, -0.12], [0.122, -0.05], [0.126, 0.02]], 18), silver, eye(k, 1.65), undefined, [quarter, 0, 0]),
      piece(ring(0.12, 0.018, 18), silver, eye(k, 1.67)),
      piece(rod, silver, [k * 0.29, 1, 1.6], [0.018, 0.18, 0.018], [0, 0, quarter]),
      piece(ring(0.05, 0.012, 14), silver, [k * 0.62, 0.78, axle - 0.7]),
    ]),
  ]), metal, hull);
  mesh(merge(both((k) => [
    piece(dome, '#fff3d0', eye(k, 1.655), [0.112, 0.055, 0.112], [quarter, 0, 0]),
    piece(knob, '#ffffff', [k * 0.364 + 0.018, 1.108, 1.713], [0.017, 0.012, 0.017], [quarter, 0, 0]),
  ])), glass, hull);
  const flap = mesh(merge([piece(rod, silver, [0, 0, 0.045], [0.05, 0.012, 0.05])]), metal, hull, [pipe[0], pipe[1] + 0.015, pipe[2] - 0.045]);
  const steering = mesh(merge([
    piece(ring(0.23, 0.025, 24), black),
    piece(ball, cream, [0, 0, -0.01], [0.05, 0.05, 0.03]),
    ...times(3, (i) => piece(rod, silver, [Math.sin(i * 2.094) * 0.11, Math.cos(i * 2.094) * 0.11, 0], [0.013, 0.22, 0.013], [0, 0, -i * 2.094])),
  ]), enamel, hull, hub);

  /* The trailer: a wooden box on four wheels */
  mesh(merge([
    piece(board(1.2, 0.05, 1.58), wood[2], [0, 0.55, 0]),
    ...both((k) => [
      ...times(2, (i) => piece(board(0.045, 0.165, 1.58), wood[(i * 2 + k + 5) % 5], [k * 0.6, 0.665 + i * 0.18, 0])),
      ...times(2, (i) => piece(board(1.2, 0.165, 0.045), wood[(i + k + 6) % 5], [0, 0.665 + i * 0.18, k * 0.78])),
      ...times(3, (i) => piece(board(0.04, 0.44, 0.09), wood[(i + 2) % 5], [k * 0.64, 0.74, i * 0.7 - 0.7])),
      piece(board(0.08, 0.08, 1.66), wood[4], [k * 0.3, 0.49, 0]),
    ]),
  ]), matt, cart);
  mesh(merge(both((k) => [
    ...[0.665, 0.845].flatMap((y) => [-0.7, 0, 0.7].map((z) => piece(knob, black, [k * 0.66, y, z], [0.018, 0.014, 0.018], [0, 0, -k * quarter]))),
    piece(dome, ruby, [k * 0.48, 0.66, -0.802], [0.045, 0.03, 0.045], [-quarter, 0, 0]),
  ])), metal, cart);
  steerer.position.z = 0.52;
  [[steerer, 0], [trailer, -0.52]].forEach(([parent, z]) => {
    both((k) => wheel(small, 0.3, k, parent, [k * 0.5, 0.25, z], 0.25 / 0.3));
    mesh(merge([piece(board(0.94, 0.06, 0.07), steel, [0, 0.25, z]), piece(board(0.5, 0.2, 0.1), wood[4], [0, 0.37, z])]), matt, parent);
  });
  const behind = -2.52;                            // so far behind the figure
  const long = axle - 0.62 - behind - 0.52;        // from the front axle to the tow bar
  const drawbar = mesh(merge([
    piece(board(0.07, 0.06, long, 0.02), wood[1], [0, 0, long / 2]),
    piece(ring(0.045, 0.018, 14), steel, [0, 0, long], undefined, [quarter, 0, 0]),
  ]), matt, steerer, [0, 0.38, 0]);

  /* The load: straw, pumpkins, corn and leaves */
  // A layer of straw and a bale with two strings, both with loose stalks.
  const pressed = knit(['#e9b04a', '#f2c766', '#d99c38', '#eeb853'], 9, 3);
  mesh(board(1.12, 0.2, 1.5, 0.08), pressed, cart, [0, 0.81, 0]);
  mesh(board(1.04, 0.36, 0.38, 0.06), pressed, cart, [0, 1.05, 0.54]);
  mesh(merge(both((k) => [piece(board(1.09, 0.41, 0.022, 0.01), '#9c4a26', [0, 1.05, 0.54 + k * 0.1])])), matt, cart);
  many(merge([[new THREE.CylinderGeometry(0.4, 1, 1, 3, 1, true)]]), finish(0.9), times(320, (i) => {
    const [a, b, c, d, e] = times(5, (k) => luck(i + k / 6) - 0.5);
    const size = [0.012, 0.18 + d * 0.14, 0.012];
    return [straw[i % 5], ...[
      [[a * 1.18, 0.93 + d * 0.03, b * 1.54], size, [quarter + d * 0.3, e * 6.3, 0]],                        // in the box, a few over its edge
      [[a * 0.95, 1.232, 0.54 + b * 0.34], size, [quarter + d * 0.2, quarter + e * 0.8, 0]],                 // on top of the bale
      [[a * 0.95, 1.05 + b * 0.32, 0.54 + Math.sign(c) * 0.192], size, [d * 0.2, 0, quarter + e * 0.8]],     // on its long sides
      [[Math.sign(a) * 0.522, 1.05 + b * 0.3, 0.54 + c * 0.36], size, [e * 1.1, 0, d * 0.3]],                // at its ends
    ][i % 4]];
  }));
  // Pumpkins: [x, y, z, radius]
  const heap = [
    [-0.3, 1.05, -0.02, 0.3], [0.31, 1.06, 0.05, 0.28], [0.29, 1.05, -0.53, 0.3], [-0.3, 1.04, -0.57, 0.27], [0.02, 1.42, -0.27, 0.28],
    [0, 1, -0.76, 0.15], [0.53, 1, -0.24, 0.14], [-0.53, 0.99, -0.3, 0.13], [-0.3, 1.37, 0.52, 0.19], [0.12, 1.34, 0.57, 0.14],
  ];
  const tones = [[1, 1, 1], [1.15, 1.55, 1.4], [0.88, 0.7, 1], [1.05, 1.2, 1]].map((t) => new THREE.Color(...t));
  const lie = ([x, y, z, r], i, jolt = 0) => [
    [x, y + Math.abs(jolt) * 0.012, z],
    [r, r * (0.92 + luck(i + 0.7) * 0.25), r],
    [(luck(i) - 0.5) * 0.7 + jolt * 0.02, i * 2.4, (luck(i + 0.5) - 0.5) * 0.7],
  ];
  const pumpkins = many(pumpkin, finish(0.55), heap.map((p, i) => [tones[i % 4], ...lie(p, i)]));
  // Corn cobs in their husks
  const cobs = [
    ['#ffffff', [0.4, 1.3, 0.54], undefined, [1.4, 0.9, 0]],
    ['#ffffff', [0.5, 1.02, -0.72], undefined, [-1, 0.5, 0]],
    ['#ffffff', [-0.05, 1.12, 0.26], undefined, [0.5, 0.4, 0.3]],
  ];
  const husk = new THREE.SphereGeometry(1, 4, 6, 0, 1.5, 1.2, 1.94);
  many(new THREE.SphereGeometry(1, 14, 12).scale(0.068, 0.17, 0.068).translate(0, 0.03, 0), knit(['#f6c32f', '#eeb021'], 1.5, 1.5), cobs);
  many(merge(times(4, (i) => piece(husk, i % 2 ? '#a7ad58' : '#c6bd76', [0, -0.03, 0], [0.085, 0.15, 0.085], [0.12, i * quarter, 0]))), leafy, cobs);
  // Maple leaves; the last three fly off now and then.
  const half = [
    [0.02, -0.95], [0.03, -0.5], [0.5, -0.62], [0.46, -0.34], [0.95, -0.12], [0.7, 0.04], [0.8, 0.38], [0.4, 0.26], [0.3, 0.6], [0.15, 0.56],
  ];
  const outline = [...half, [0, 1], ...half.map(([x, y]) => [-x, y]).reverse()].map(([x, y]) => new THREE.Vector2(x, y));
  const leaf = reshape(new THREE.ShapeGeometry(new THREE.Shape(outline)), (x, y) => [x, y, Math.abs(x) * 0.35 - y ** 2 * 0.25]);
  const fallen = [
    [-0.62, 0.97, 0.2], [0.6, 0.97, -0.45], [-0.12, 1.25, 0.42], [0.2, 1.25, 0.44], [0, 1, 0.18], [-0.2, 0.98, -0.78],
    [0.32, 0.97, -0.8], [-0.55, 0.97, -0.65], [0.56, 0.97, 0.25], [-0.48, 1.26, 0.6], [0.1, 0.98, -0.5],
  ];
  const leaves = many(merge([[leaf]]), leafy, [
    ...fallen.map((place, i) => [maple[i % 5], place, [0.105, 0.105, 0.105], [luck(i) * 0.5 - 1.3, i * 2.1, 0]]),
    ...times(3, (i) => [maple[i * 2], [0, 1, 0], [0, 0, 0]]),
  ]);

  /* Smoke: small clouds, thin at the rim. A cloud is the outline of four balls: [x, y, z, radius]. */
  const lumps = [[0, 0, 0, 0.75], [0.45, 0.2, 0.2, 0.55], [-0.3, 0.38, -0.32, 0.55], [-0.22, -0.2, 0.42, 0.55]];
  const cloud = reshape(new THREE.SphereGeometry(1, 16, 12), (x, y, z) => {
    const out = Math.max(...lumps.map(([a, b, c, r]) => {
      const along = a * x + b * y + c * z;
      return along + Math.sqrt(Math.max(0, r * r - a * a - b * b - c * c + along * along));
    }));
    return [x * out, y * out, z * out];
  });
  const smoke = times(5, () => {
    const soft = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#6d6963', transparent: true, depthWrite: false });
    soft.onBeforeCompile = (shader) => {
      const thin = 'diffuseColor.a *= smoothstep(0.0, 0.7, dot(normalize(vNormal), normalize(vViewPosition)));';
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `${thin}\n#include <opaque_fragment>`);
    };
    const puff = new THREE.Mesh(cloud, soft);
    body.add(puff);
    return puff;
  });

  const spot = new THREE.Vector3();
  const shoulder = new THREE.Vector3();
  // How far b is turned against a, the short way round.
  const angle = (a, b) => Math.atan2(Math.sin(b.rotation.y - a.rotation.y), Math.cos(b.rotation.y - a.rotation.y));
  return {
    body,
    others: [{ group: trailer, ahead: behind }, { group: scout, ahead: 1.45 }],
    seat,
    reach: -1.3,
    puffs: null,
    move({ up, far, time, pace, me, legs, arms }) {
      const shake = Math.sin(time * 52) * 0.006 + Math.sin(far * 2.1) * 0.01;
      hull.position.y = shake;
      hull.rotation.z = Math.sin(time * 43) * 0.004;
      me.position.y += (shake + Math.sin(far * 2.1 - 1) * 0.012) * up;     // the seat is on springs
      cart.position.y = Math.sin(far * 2.6 + 1) * 0.008;
      cart.rotation.z = Math.sin(far * 1.7) * 0.012;
      rolling.forEach(([g, r]) => { g.rotation.x = far / r; });

      // The front wheels follow the road.
      const steer = Math.max(-0.5, Math.min(0.5, angle(body, scout)));
      front.forEach((g) => { g.rotation.y = steer; });
      steering.rotation.set(slope, 0, -steer * 1.4);
      steering.updateMatrix();

      // The drawbar points to the tow bar.
      trailer.worldToLocal(body.localToWorld(spot.set(0, 0.4, axle - 0.62))).sub(steerer.position);
      steerer.rotation.y = Math.atan2(spot.x, spot.z);
      drawbar.scale.z = Math.hypot(spot.x, spot.z) / long;

      legs.forEach((leg, i) => {
        leg.rotation.x = -0.75 * up;
        leg.rotation.z = (i ? 0.2 : -0.2) * up;
      });
      // The hands hold the steering wheel, wherever it turns. A hand is 0.42 below its shoulder and 0.17 further out.
      arms.forEach((arm, i) => {
        const k = i ? 1 : -1;
        const span = spot.set(k * 0.21, -0.08, 0).applyMatrix4(steering.matrix).sub(shoulder.set(k * 0.4, seat + 1.08, 0)).length();
        arm.scale.y = 1 + (Math.sqrt(span ** 2 - 0.17 ** 2) / 0.42 - 1) * up;
        arm.rotation.x = -Math.atan2(spot.z, -spot.y) * up;
        arm.rotation.z = (Math.asin(spot.x / span) - k * Math.asin(0.17 / span)) * up;
      });

      heap.forEach((p, i) => pumpkins.setMatrixAt(i, matrix(...lie(p, i, Math.sin(far * 2.9 + i * 1.7) * pace))));
      pumpkins.instanceMatrix.needsUpdate = true;
      times(3, (i) => {
        const age = (time * 0.6 + i / 3) % 1;
        const size = 0.105 * Math.min(1, age * 8, (1 - age) * 5) * up;
        const place = [Math.sin(age * 7 + i * 2) * 0.3, 1.3 + age * 1.5 - age ** 2 * 2.2, -0.4 - age * 1.2 - age ** 2 * 2.5];
        leaves.setMatrixAt(fallen.length + i, matrix(place, [size, size, size], [age * 9 + i, age * 5, i]));
      });
      leaves.instanceMatrix.needsUpdate = true;

      // The flap jumps open with every puff. The wind of the landscape blows the smoke to the right, that of the ride
      // to the back. On the way towards the viewer there is less of it, so that the face stays free.
      const beat = time * 1.15;
      const facing = Math.cos(body.rotation.y);
      const back = Math.sin(body.rotation.y) * 0.15 - 0.55 * pace;
      const dense = 0.95 - 0.75 * Math.max(0, facing);
      flap.rotation.x = -0.15 - 1.1 * (1 - ((beat * 5) % 1)) ** 2;
      smoke.forEach((puff, i) => {
        const age = (beat + i / 5) % 1;
        puff.position.set(pipe[0] + facing * 0.8 * age ** 1.2, pipe[1] + 0.04 + age ** 0.85 * 1.05, pipe[2] + back * age ** 1.3);
        puff.rotation.set(i * 1.3, i * 2.1 + age * 1.5, 0);
        puff.scale.setScalar(0.055 + age * 0.2);
        puff.material.opacity = Math.min(1, age * 9) * (1 - age) ** 1.3 * dense * up;
      });
    },
  };
}
