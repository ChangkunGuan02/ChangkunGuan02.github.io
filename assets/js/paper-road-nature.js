/* The living landscape around the 3D road (see paper-road.js): sky and mountains,
   trees, meadow and road surface of the current season, and the wind.
   The pictures in images/landscape are renderings from our own programs.
   Every tree has its own random speed, strength and rhythm, and gusts roll over
   the land, so no two trees move alike. */

// What changes with the season. The page picks it, or the visitor (see _includes/head/custom.html).
// bright: how sunny the meadow and the plants look compared with their pictures.
// wood: light on the lower branches in the middle of a wood; snow makes it brighter.
// tint: how much the plants differ in colour; snow is white on all of them.
// phoneSky: the first screen of a phone is almost only sky, so there the sky shows the season, too.
// falling: what is in the air, and how many more fly by when a visitor has just chosen this season (gust).
export const SEASONS = {
  winter: {
    sky: ['#4a92dc', '#9dcaf0', '#e3f0fa'], haze: '#dbe9f8',
    sun: ['#fff0dc', 3.3], air: ['#c9defa', '#dfe9f6', 1.45],
    sway: 0.85, flutter: 0.2, waves: 0, sparkle: 1,
    tufts: 0.05,
    clumps: 90, falling: { kind: 'snow', count: 230, gust: 700 },
    shadow: 0.72, wood: 0.76, tint: 0.04, pale: '#dfe5ec', bright: [1.06, 1.05],
  },
  spring: {
    sky: ['#58a0e4', '#abd4f4', '#e6f3fb'], phoneSky: ['#56aee6', '#b2dff3', '#e9f6f4'], haze: '#dcebf7',
    sun: ['#fff0d6', 3.4], air: ['#cfe3f8', '#a9b98a', 1.3],
    sway: 1, flutter: 0.9, waves: 0.13, sparkle: 0,
    tufts: 0.8,
    clumps: 420, falling: { kind: 'petal', count: 46, gust: 170 },
    shadow: 0.8, wood: 0.5, tint: 0.14, pale: '#bccb9f', bright: [1.16, 1.1],
  },
  summer: {
    sky: ['#4b96e0', '#a3d0f3', '#e4f1f9'], phoneSky: ['#2b80dc', '#6fb5f1', '#dcecf8'], haze: '#d8e8f5',
    sun: ['#fff0d2', 3.5], air: ['#cbe0f7', '#a3b27f', 1.25],
    sway: 1, flutter: 1, waves: 0.14, sparkle: 0,
    tufts: 1,
    clumps: 320, falling: { kind: 'seed', count: 16, gust: 110 },
    shadow: 0.82, wood: 0.48, tint: 0.14, pale: '#b4c49b', bright: [1.24, 1.16],
  },
  autumn: {
    sky: ['#5598dc', '#aed0ec', '#f0f0ea'], phoneSky: ['#5f9dda', '#d3dfe0', '#ffe0a8'], haze: '#e2e8ec',
    sun: ['#ffe8c2', 3.5], air: ['#d2e0ef', '#b8a981', 1.25],
    sway: 1.15, flutter: 0.9, waves: 0.17, sparkle: 0,
    tufts: 1,
    clumps: 200, falling: { kind: 'leaf', count: 40, gust: 150 },
    shadow: 0.8, wood: 0.5, tint: 0.14, pale: '#cfc09a', bright: [1.2, 1.1],
  },
};

// The sun stands at the upper left, a little behind the reader, in all pictures too.
export const SUN = [-0.6, 0.68, 0.42];

/* Every plant in the picture of a season (4096 x 1280): where it stands, how much of
   its cell it fills (half width, height) and how tall it is in the landscape.
   Trees and shrubs are there twice: seen from 12 degrees and from 38 degrees above. */
const tree = (column, wide, high, tall) => ({ a: [column * 512, 0], b: [column * 512, 512], cell: 512, box: [wide, high], tall });
const small = (column, wide, high, tall) => ({ a: [column * 256, 1024], b: [column * 256, 1024], cell: 256, box: [wide, high], tall });
const shrub = (column, wide, high, tall) => ({ ...small(column, wide, high, tall), b: [(column + 4) * 256, 1024] });
export const PLANTS = {
  leaf: [tree(0, 0.482, 0.838, 2.5), tree(1, 0.321, 0.916, 2.45), tree(2, 0.223, 0.873, 2.6), tree(3, 0.412, 0.912, 2.3), tree(4, 0.332, 0.916, 2.05)],
  pine: [tree(5, 0.188, 0.897, 3.3), tree(6, 0.25, 0.885, 2.9), tree(7, 0.25, 0.9, 3)],
  shrub: [shrub(0, 0.446, 0.702, 1), shrub(1, 0.433, 0.534, 1), shrub(2, 0.426, 0.795, 1), shrub(3, 0.422, 0.627, 1)],
  clump: [small(8, 0.446, 0.799, 1), small(9, 0.418, 0.866, 1), small(10, 0.395, 0.799, 1), small(11, 0.438, 0.815, 1)],
};

/* How the wind blows. The same lines move trees, shadows, grass and flowers. */
const WIND = /* glsl */`
uniform float time;
uniform float breeze;

// Gusts roll over the land from left to right: 0 = calm, 1 = a strong gust.
float gust(vec2 place) {
  float a = sin(place.x * 0.17 + place.y * 0.06 - time * 0.62 + 1.6 * sin(place.y * 0.11 - time * 0.13));
  float b = sin(place.x * 0.41 - place.y * 0.23 - time * 1.07 + 2.0);
  return smoothstep(-1.2, 1.5, a + 0.45 * b);
}

// How far a part of a plant moves (sideways, upwards), measured in heights of the plant.
// habit: the plant's own rhythm (start, speed) and strength (bending, fluttering).
vec2 sway(vec2 foot, float side, float up, vec4 habit) {
  float g = gust(foot);
  float t = time * habit.y + habit.x;
  float whole = 0.45 * g + (0.22 + 0.5 * g) * (sin(t) + 0.5 * sin(t * 2.3 + habit.x * 3.0) + 0.3 * sin(t * 0.41));
  float bough = sin(t * 2.7 + side * 9.0 + up * 5.0) + 0.7 * sin(t * 4.1 - side * 15.0 + up * 9.0 + 2.0);
  float lift = sin(t * 2.2 - side * 11.0 + 1.0) + 0.6 * sin(t * 3.6 + side * 7.0 + up * 6.0);
  float bend = up * up * whole * habit.z;
  return breeze * vec2(bend + bough * up * (0.3 + g) * habit.w, lift * up * abs(side) * (0.3 + g) * habit.w * 1.6 - abs(bend) * 0.25);
}
`;

const HAZE = /* glsl */`
uniform vec3 hazeColor;
uniform vec2 hazeRange;
float hazeAt(float distance) { return smoothstep(hazeRange.x, hazeRange.y, distance); }
`;

export async function createNature(THREE, renderer, season, small) {
  const now = SEASONS[season];
  const folder = new URL('../../images/landscape/', import.meta.url);

  /* ---------- Pictures ---------- */
  async function picture(name, { kind = 'raw', repeat = '' } = {}) {
    const image = new Image();
    image.src = new URL(`${name}.webp`, folder);
    await image.decode().catch(() => {      // one more try
      image.src += '?again';
      return image.decode();
    });
    const t = new THREE.Texture(image);
    t.colorSpace = kind === 'surface' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.premultiplyAlpha = kind === 'cut';
    if (repeat.includes('x')) t.wrapS = THREE.RepeatWrapping;
    if (repeat.includes('y')) t.wrapT = THREE.RepeatWrapping;
    if (repeat === 'mirror') t.wrapS = THREE.MirroredRepeatWrapping;
    t.anisotropy = kind === 'surface' ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
    t.needsUpdate = true;
    return t;
  }
  const size = small ? '-phone' : '';
  const [mountains, clouds, plants, bits, far, near, asphalt, verge] = await Promise.all([
    picture(`mountains-${season}${size}`, { kind: 'cut', repeat: 'mirror' }),
    picture('clouds', { kind: 'cut', repeat: 'x' }),
    picture(`plants-${season}${size}`, { kind: 'cut' }),
    now.falling.kind === 'snow' ? null : picture('bits', { kind: 'cut' }),
    picture(`meadow-far-${season}${size}`, { kind: 'surface', repeat: 'xy' }),
    picture(`meadow-near-${season}${size}`, { kind: 'surface', repeat: 'xy' }),
    picture(`asphalt-${season}${size}`, { kind: 'surface', repeat: 'xy' }),
    picture(`verge-${season}${size}`, { kind: 'surface', repeat: 'xy' }),
  ]);

  // Soft random patches that repeat without a seam: cloud shadows, ragged edges.
  const patches = (() => {
    const n = 128;
    const data = new Uint8Array(n * n * 4);
    let seed = 11;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const layers = [4, 8, 16, 32, 64].map((cells) => ({ cells, dots: Array.from({ length: cells * cells }, random) }));
    const soft = (t) => t * t * (3 - 2 * t);
    const value = ({ cells, dots }, x, y) => {
      const px = (x / n) * cells;
      const py = (y / n) * cells;
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const at = (a, b) => dots[(a % cells) + (b % cells) * cells];
      const u = soft(px - ix);
      const v = soft(py - iy);
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
    };
    for (let i = 0; i < n * n; i += 1) {
      const [a, b, c, d, e] = layers.map((l) => value(l, i % n, Math.floor(i / n)));
      data[i * 4] = 255 * (a * 0.55 + b * 0.3 + c * 0.15);        // large and soft
      data[i * 4 + 1] = 255 * (c * 0.4 + d * 0.35 + e * 0.25);    // fine
      data[i * 4 + 3] = 255;
    }
    const t = new THREE.DataTexture(data, n, n);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  })();

  // The usual colour of the meadow; in winter dry stalks stick out of the snow.
  const grass = season === 'winter' ? [0.42, 0.33, 0.2] : (() => {
    const n = 64;
    const c = document.createElement('canvas');
    c.width = n;
    c.height = n;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(near.image, 0, 0, n, n);
    const sum = [0, 0, 0];
    ctx.getImageData(0, 0, n, n).data.forEach((value, i) => { if (i % 4 < 3) sum[i % 4] += value; });
    const [r, g, b] = sum.map((s) => s / (n * n * 255));
    return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace).multiplyScalar(now.bright[0]).toArray();
  })();

  const flat = (hex) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);   // shown exactly as written
  const sky = (small && now.phoneSky) || now.sky;
  const shared = {
    time: { value: 40 },
    breeze: { value: 1 },
    gust: { value: 0 },            // 1 = this season has just been chosen, then slowly back to 0
    moving: { value: 0 },          // 1 = the camera goes up or down, less = it follows the walk, 0 = it rests
    patches: { value: patches },
    hazeColor: { value: flat(now.haze) },
    hazeRange: { value: new THREE.Vector2(600, 1200) },
    sunward: { value: new THREE.Vector3(...SUN).normalize() },
  };
  // Shadows of clouds drift over the land.
  const CLOUDY = /* glsl */`
uniform sampler2D patches;
float cloudShade(vec2 place) {
  return 1.0 - 0.2 * smoothstep(0.52, 0.72, texture2D(patches, place * 0.0085 - vec2(time * 0.0028, 0.0)).r);
}
`;

  /* ---------- Sky, clouds and mountains: one picture behind everything ---------- */
  const view = {
    page: { value: new THREE.Vector2(1, 1) }, foot: { value: 1 }, shift: { value: 0 }, right: { value: 0 },
    peaks: { value: 0.58 }, puffs: { value: 0.6 },
  };
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      ...view, time: shared.time, patches: shared.patches, mountains: { value: mountains }, clouds: { value: clouds },
      top: { value: flat(sky[0]) }, middle: { value: flat(sky[1]) }, low: { value: flat(sky[2]) },
    },
    vertexShader: /* glsl */`
varying vec2 at;
void main() {
  at = position.xy * vec2(0.5, -0.5) + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
    fragmentShader: /* glsl */`
uniform vec2 page;          // size of the picture in pixels of the page
uniform float foot;         // the mountains stand on this line
uniform float shift;        // moves a little when the reader walks or turns
uniform float right;        // the high peak keeps this distance from the right edge
uniform float peaks, puffs; // sizes
uniform float time;
uniform vec3 top, middle, low;
uniform sampler2D mountains, clouds, patches;
varying vec2 at;
void main() {
  vec2 p = at * page;
  float down = clamp(p.y / foot, 0.0, 1.0);
  vec3 color = down < 0.45 ? mix(top, middle, down / 0.45) : mix(middle, low, (down - 0.45) / 0.55);

  vec2 c = vec2((p.x + shift * 0.5 - time * 2.2) / (2560.0 * puffs), (foot + 26.0 - p.y) / (1024.0 * puffs));
  vec4 cloud = texture2D(clouds, vec2(c.x, clamp(c.y, 0.002, 0.998))) * step(0.0, c.y) * step(c.y, 1.0);
  color = color * (1.0 - cloud.a) + cloud.rgb;

  vec2 m = vec2((p.x + shift - page.x + right) / (2560.0 * peaks) + 0.86, (945.0 + (p.y - foot) / peaks) / 1280.0);      // place in the picture, from its top
  vec2 dx = dFdx(m);
  vec2 dy = dFdy(m);
  vec4 rock = vec4(0.0);
  float over = m.y * 1280.0 - 1252.0;
  if (over < 0.0) {
    if (m.y > 0.0) rock = textureGrad(mountains, vec2(m.x, 1.0 - m.y), dx, -dy);
  } else {
    // Below the lower edge the forest goes on: its last rows again and again, each time from another place.
    float turn = floor(over / 72.0);
    float rows = over - turn * 72.0;
    rock = textureGrad(mountains, vec2(m.x + (turn + 1.0) * 0.383, 1.0 - (1180.0 + rows) / 1280.0), dx, -dy);
    float mixed = smoothstep(0.3, 0.7, rows / 26.0 + texture2D(patches, m * vec2(14.0, 9.0)).g - 0.5);      // the tops of these trees cover the feet of the last ones
    if (mixed < 1.0) rock = mix(textureGrad(mountains, vec2(m.x + turn * 0.383, 1.0 - (1252.0 + rows) / 1280.0), dx, -dy), rock, mixed);
  }
  color = color * (1.0 - rock.a) + rock.rgb;

  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;   // no visible steps in the sky
  gl_FragColor = vec4(color + grain / 255.0, 1.0);
}`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;

  // The canvas is `wide` x `tall` pixels; the road starts `above` pixels below its top, `side` pixels from its left edge, and is `h` pixels tall.
  let foot = 1;
  function fitSky(wide, tall, above, h, side, narrow) {
    // The mountains go on as a mirror image. That joint stays outside the page, on wide pages behind the card at the left.
    const joint = wide < 1560 ? -30 : side - 123;
    const size = narrow ? 0.4 : Math.min(1.05, Math.max(0.56, above / 860, (wide - joint) / 2470));
    foot = above + h * (narrow ? 0.045 : 0.065);
    view.page.value.set(wide, tall);
    view.foot.value = foot;
    view.peaks.value = size;
    view.puffs.value = Math.max(0.62, (foot + 26) / 1010, wide / 2560);      // no cloud shows twice
    view.right.value = narrow ? Math.min(wide * 0.36, 113) : Math.min(wide * 0.13, 268 * size);
  }
  // end: where the land ends in the picture, far: 1 = whole road, 0 = next to the figure, shift: sideways.
  function placePeaks(end, far, shift) {
    view.foot.value = foot * far + (end - 200 * view.peaks.value) * (1 - far);
    view.shift.value = 30 * Math.tanh(shift / 50);
  }

  /* ---------- Trees, shrubs and flowers: pictures on cards that stand upright and face the reader ---------- */
  const ATLAS = [4096, 1280];
  const card = new THREE.PlaneGeometry(1, 1, 4, 6).translate(0, 0.5, 0);
  const cardUniforms = { ...shared, picture: { value: plants } };
  const cardHead = /* glsl */`
attribute vec4 place;    // foot of the plant and size of its cell
attribute vec4 cells;    // left edge in the picture, lower edge seen from 12 and from 38 degrees, size of the cell
attribute vec4 habit;    // see sway()
attribute vec3 box;      // half width and height of the plant within the cell, light at its foot
varying vec2 low;
varying vec2 high;
const float LOW = 0.978;     // cos 12 degrees
const float HIGH = 0.788;    // cos 38 degrees
const vec2 ATLAS = vec2(${ATLAS.map((n) => n.toFixed(1))});
${WIND}
`;
  const cardMaterial = new THREE.ShaderMaterial({
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    shadowSide: THREE.DoubleSide,        // the sun sees the cards from both sides
    uniforms: cardUniforms,
    vertexShader: /* glsl */`
attribute vec3 tone;
varying vec3 light;
varying vec3 move;       // for the leaves: gust, own time, strength
varying float steep;     // 0 = seen from the side, 1 = from above
varying float haze;
${cardHead}${CLOUDY}${HAZE}
uniform float moving;
void main() {
  vec3 foot = place.xyz;
  float size = place.w;
  vec3 toEye = cameraPosition - foot;
  vec2 ahead = normalize(toEye.xz);
  // On the way one picture fades into the other. At rest the change is so short that hardly a plant shows both at once.
  float fade = mix(0.02, 0.2, moving);
  steep = smoothstep(0.46 - fade, 0.46 + fade, atan(toEye.y - size * 0.4, length(toEye.xz)));
  float tall = mix(1.0 / LOW, 1.0 / HIGH, steep);

  vec2 q = vec2(position.x * 2.0 * box.x, mix(-0.058, box.y, position.y));
  low = (cells.xy + vec2(0.5 + q.x, 0.06 + q.y * tall * LOW) * cells.w) / ATLAS;
  high = (cells.xz + vec2(0.5 + q.x, 0.06 + q.y * tall * HIGH) * cells.w) / ATLAS;

  float up = clamp(q.y / box.y, 0.0, 1.0);
  vec2 blown = sway(foot.xz, q.x, up, habit) * box.y;
  vec3 at = foot + vec3(ahead.y, 0.0, -ahead.x) * q.x * size + vec3(0.0, q.y * tall * size, 0.0);
  at += vec3(blown.x, blown.y, blown.x * 0.15) * size;

  float g = gust(foot.xz);
  move = vec3(g, time * habit.y + habit.x, habit.w * breeze);
  light = tone * cloudShade(foot.xz) * mix(box.z, 1.0, smoothstep(0.1, 0.75, up));
  haze = hazeAt(length(toEye));

  // The front of the crown reaches towards the reader, over the grass in front of the trunk.
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  vec4 front = projectionMatrix * viewMatrix * vec4(at + normalize(toEye) * size * 0.3, 1.0);
  gl_Position.z = front.z / front.w * gl_Position.w;
}`,
    fragmentShader: /* glsl */`
uniform sampler2D picture, patches;
uniform vec3 hazeColor;
varying vec2 low;
varying vec2 high;
varying vec3 light;
varying vec3 move;
varying float steep;
varying float haze;
void main() {
  // Leaves tremble: tiny shifts, and patches that turn lighter and darker.
  vec2 where = low * vec2(6.4, 2.0);
  float t = move.y * 0.045;
  float strong = (0.35 + move.x) * move.z;
  vec2 stir = vec2(texture2D(patches, where + vec2(t, t * 0.6)).g, texture2D(patches, where * 1.27 + vec2(0.37 - t * 0.8, t * 0.9)).g) - 0.5;
  vec2 tremble = stir * strong * vec2(0.4, 1.2);
  vec4 color = vec4(0.0);
  if (steep < 0.999) color += texture2D(picture, low + tremble, -0.6) * (1.0 - steep);      // -0.6: crisper than usual
  if (steep > 0.001) color += texture2D(picture, high + tremble, -0.6) * steep;
  if (color.a < 0.004) discard;
  color.rgb *= light * (1.0 + (stir.x + stir.y) * strong * 60.0);
  color.rgb = mix(color.rgb, hazeColor * color.a, haze);
  gl_FragColor = color;
}`,
  });

  // The same cards seen from the sun: their shadows on the ground sway along.
  const shadowMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: cardUniforms,
    vertexShader: /* glsl */`
uniform vec3 sunward;
${cardHead}
void main() {
  vec2 q = vec2(position.x * 2.0 * box.x, mix(0.0, box.y, position.y));
  high = (cells.xz + vec2(0.5 + q.x, 0.06 + q.y) * cells.w) / ATLAS;
  low = high;
  vec2 blown = sway(place.xz, q.x, clamp(q.y / box.y, 0.0, 1.0), habit) * box.y;
  vec2 ahead = normalize(sunward.xz);
  vec3 at = place.xyz + vec3(ahead.y, 0.0, -ahead.x) * q.x * place.w + vec3(0.0, q.y / HIGH * place.w, 0.0);
  at += vec3(blown.x, blown.y, blown.x * 0.15) * place.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`,
    fragmentShader: /* glsl */`
#include <packing>
uniform sampler2D picture;
varying vec2 high;
void main() {
  // Thin leaves and twigs let some light through: only a part of the dots casts a shadow.
  vec2 d = floor(mod(gl_FragCoord.xy, 4.0));
  float dots = fract((d.x + 2.0 * mod(d.x + d.y, 2.0) + 4.0 * d.y) / 16.0 + 0.03);
  if (texture2D(picture, high).a < mix(0.12, 0.72, dots)) discard;
  gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}`,
  });

  /* list: { x, y, z, kind: one of PLANTS, height, wide, tone: [r, g, b], shade, phase, speed, bend, leaves } */
  function plant(list, castShadow = true) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = card.index;
    g.setAttribute('position', card.attributes.position);
    const spread = {
      place: [4, (p) => [p.x, p.y, p.z, p.height / p.kind.box[1]]],
      cells: [4, (p) => [p.kind.a[0], ATLAS[1] - p.kind.a[1] - p.kind.cell, ATLAS[1] - p.kind.b[1] - p.kind.cell, p.kind.cell]],
      habit: [4, (p) => [p.phase, p.speed, p.bend * now.sway, p.leaves * now.flutter]],
      box: [3, (p) => [p.kind.box[0], p.kind.box[1], p.shade ?? 1]],
      tone: [3, (p) => p.tone.map((v) => v * now.bright[1])],
    };
    Object.entries(spread).forEach(([key, [count, of]]) => {
      g.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(list.length * count), count));
      list.forEach((p, i) => g.attributes[key].array.set(of(p), i * count));
    });
    g.instanceCount = list.length;
    const m = new THREE.Mesh(g, cardMaterial);
    m.frustumCulled = false;
    m.castShadow = castShadow;
    m.customDepthMaterial = shadowMaterial;
    m.renderOrder = 1;
    // Plants further away are drawn first; the order changes when the reader turns.
    let turned = null;
    m.userData.sort = (yaw) => {
      if (turned !== null && Math.abs(yaw - turned) < 0.06) return;
      turned = yaw;
      const order = [...list].sort((p, q) => (p.x - q.x) * Math.sin(yaw) + (p.z - q.z) * Math.cos(yaw));
      Object.entries(spread).forEach(([key, [count, of]]) => {
        order.forEach((p, i) => g.attributes[key].array.set(of(p), i * count));
        g.attributes[key].needsUpdate = true;
      });
    };
    m.userData.sort(0);
    return m;
  }

  /* ---------- Ground ---------- */
  // Meadow: one tile for the view from far away and one for up close, with bands of light where the wind bends the grass.
  const sunny = new THREE.Color().setScalar(now.bright[0]);
  const land = new THREE.MeshLambertMaterial({ map: far, color: sunny, vertexColors: true, toneMapped: false });
  land.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { detail: { value: near }, waves: { value: now.waves }, sparkle: { value: now.sparkle } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vPlace;\nuniform sampler2D detail;\nuniform float waves, sparkle;${WIND}${CLOUDY}`)
      .replace('#include <map_fragment>', /* glsl */`
  vec2 tile = vec2(vPlace.x, -vPlace.y);
  float fine = 1.0 - smoothstep(0.007, 0.024, min(length(dFdx(vPlace)), length(dFdy(vPlace))));    // 1 = up close
  vec3 meadow = texture2D(map, tile / 12.0).rgb;
  if (fine > 0.0) meadow = mix(meadow, texture2D(detail, tile / 3.0).rgb, fine);
  diffuseColor.rgb *= meadow * cloudShade(vPlace) * (1.0 + waves * (gust(vPlace) - 0.45));`)
      .replace('#include <opaque_fragment>', /* glsl */`#include <opaque_fragment>
  if (sparkle > 0.0) {
    // Single snow crystals flash in the sun.
    vec2 grain = floor(vPlace * mix(26.0, 80.0, fine));
    float luck = fract(sin(dot(grain, vec2(127.1, 311.7))) * 43758.5453);
    gl_FragColor.rgb += step(0.9965, luck) * pow(max(0.0, sin(time * (0.8 + luck) + luck * 9000.0)), 6.0) * 0.5 * gl_FragColor.r;
  }`);
  };

  // Road and road side. Their edges crumble along the stones of the picture.
  // Each corner of the strip knows its distance to the edge ("rim").
  function surface(map, { soft, rough, fine, plain, color = '#ffffff', painted = false, snowed = false }) {
    const m = new THREE.MeshLambertMaterial({ map, color, transparent: true, toneMapped: false });
    m.customProgramCacheKey = () => [soft, rough, fine, plain, painted, snowed].join();      // the numbers are part of the program
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rim;\nattribute vec2 mark;\nvarying float vRim;\nvarying vec2 vPlace, vMark;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rim;\nvPlace = position.xz;\nvMark = mark;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vRim;\nvarying vec2 vPlace, vMark;${WIND}${CLOUDY}`)
        .replace('#include <map_fragment>', /* glsl */`
  vec2 tile = vec2(vPlace.x, -vPlace.y) / 3.0;
  float fine = 1.0 - smoothstep(0.007, 0.024, min(length(dFdx(vPlace)), length(dFdy(vPlace))));
  vec3 stones = mix(textureLod(map, tile, 5.0).rgb, texture2D(map, tile).rgb, mix(${plain.toFixed(2)}, ${(0.5 + plain * 0.5).toFixed(2)}, fine));      // calm from far away
${painted ? /* glsl */`
  // The dashed line is paint: flat, a little worn, with the pores of the asphalt in it.
  vec2 pixel = max(fwidth(vMark), vec2(0.0005));
  vec2 inside = vec2(0.045, 0.24) - abs(vec2(vMark.x, mod(vMark.y - 0.075, 1.05) - 0.525));
  float grain = dot(stones, vec3(0.333)) / max(dot(textureLod(map, tile, 6.0).rgb, vec3(0.333)), 0.01);
  float rub = texture2D(patches, vPlace * 1.7).g + 0.22 * grain + 0.3 * texture2D(patches, vPlace * 0.31).r;
  vec2 cover = clamp((inside + (rub - 0.85) * 0.02 * fine) / pixel + 0.5, 0.0, 1.0);
  float worn = mix(0.94, smoothstep(0.42, 0.74, rub), fine * 0.8);
  stones = mix(stones, vec3(0.86, 0.84, 0.76) * mix(1.0, clamp(0.45 + 0.55 * grain, 0.6, 1.15), fine), cover.x * cover.y * worn);` : ''}
${snowed ? /* glsl */`
  // A thin layer of blown snow for the sled. The asphalt shows through in patches,
  // and more of it from far away, where the road has to stand out from the white land.
  float drift = texture2D(patches, vPlace * vec2(0.09, 0.15) + 0.4).r * 0.55 + texture2D(patches, vPlace * vec2(0.5, 0.8)).g * 0.45;
  float layer = smoothstep(0.36, 0.6, drift);
  layer *= mix(0.75, 0.3, smoothstep(30.0, 90.0, vViewPosition.z));
  stones = mix(stones, vec3(0.6, 0.67, 0.76) * (0.88 + 0.24 * texture2D(patches, vPlace * 3.1).g), layer);` : ''}
  float crumb = texture2D(patches, vPlace * ${(0.23 * fine).toFixed(3)}).g - 0.5 + (texture2D(patches, vPlace * ${(0.9 * fine).toFixed(3)}).g - 0.5) * 0.6;
  diffuseColor.rgb *= stones * cloudShade(vPlace);
  diffuseColor.a *= smoothstep(0.0, ${soft.toFixed(3)}, vRim + crumb * ${rough.toFixed(3)} - ${(rough * 0.3).toFixed(3)});`);
    };
    return m;
  }

  /* The pond: ice with cracks and drifts of snow in winter, otherwise water with ripples.
     Each corner knows its distance to the shore, and to the bank opposite the reader. */
  const water = new THREE.MeshLambertMaterial({ toneMapped: false, transparent: true, depthWrite: false });
  water.customProgramCacheKey = () => `pond ${season === 'winter'}`;       // ice and water are two programs
  water.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { skyColor: { value: new THREE.Color(sky[1]) }, skyLow: { value: new THREE.Color(sky[2]) }, gravel: { value: verge } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 shore;\nvarying vec2 vShore;\nvarying vec2 vPlace;\nvarying vec3 vEye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShore = shore;\nvPlace = position.xz;\nvEye = cameraPosition - position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
varying vec2 vShore;
varying vec2 vPlace;
varying vec3 vEye;
uniform vec3 skyColor, skyLow;
uniform sampler2D gravel;
${WIND}${CLOUDY}
vec4 rough(vec2 p) { return texture2D(patches, p); }
vec2 spot(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// Distance to the nearest line between irregular floes.
float crack(vec2 p) {
  p += (rough(p * 0.07).rg - 0.5) * 0.9 + (rough(p * 0.6).gg - 0.5) * vec2(0.09, -0.09);
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 closest;
  float best = 9.0;
  for (int i = 0; i < 9; i++) {
    vec2 g = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
    vec2 r = g + spot(cell + g) - f;
    if (dot(r, r) < best) { best = dot(r, r); closest = r; }
  }
  best = 9.0;
  for (int i = 0; i < 25; i++) {
    vec2 g = vec2(float(i % 5) - 2.0, float(i / 5) - 2.0);
    vec2 r = g + spot(cell + g) - f;
    if (dot(closest - r, closest - r) > 0.0001) best = min(best, dot(0.5 * (closest + r), normalize(r - closest)));
  }
  return best;
}
// A thin line: far away it gets fainter instead of thicker.
float line(float d, float thin, float pixel) { return clamp((thin + pixel - d) / pixel, 0.0, 1.0) * min(1.0, 0.6 + 1.2 * thin / pixel); }
// Small waves that the wind drives over the water; their slope. Up close there are finer ones on top.
vec2 ripples(vec2 p, float fine) {
  vec2 slope = vec2(0.0);
  const float e = 1.0 / 128.0;
  for (int i = 0; i < 5; i++) {
    float k = float(i);
    if (i > 2 && fine <= 0.0) break;
    float dense = i > 2 ? 0.95 * k - 1.9 : 0.17 + 0.2 * k;
    vec2 q = p * vec2(1.5, 1.0) * dense + vec2(-time * (0.035 + 0.02 * k), time * 0.012 * (k - 1.0)) + k * 0.37;
    slope += vec2(rough(q + vec2(e, 0.0)).g - rough(q - vec2(e, 0.0)).g, rough(q + vec2(0.0, e)).g - rough(q - vec2(0.0, e)).g) * (i > 2 ? 2.4 * fine : 1.0);
  }
  return slope;
}`)
      .replace('#include <map_fragment>', (season === 'winter' ? /* glsl */`
  float pixel = max(length(fwidth(vPlace)), 0.002);
  float large = rough(vPlace * 0.043).r;
  float fine = rough(vPlace * 0.27).g;
  vec3 frozen = mix(vec3(0.035, 0.16, 0.25), vec3(0.2, 0.43, 0.56), smoothstep(0.3, 0.75, large * 0.65 + fine * 0.35));
  frozen = mix(frozen, vec3(0.42, 0.62, 0.72), (1.0 - smoothstep(0.1, 1.7, vShore.x)) * 0.75);
  // White cracks: a few long ones, many hair-thin ones, some of them healed.
  float healed = 0.35 + 0.65 * smoothstep(0.35, 0.65, rough(vPlace * 0.09 + 0.6).g);
  frozen = mix(frozen, vec3(0.8, 0.9, 0.95), 0.85 * healed * line(crack(vPlace * 0.3) / 0.3, 0.018, pixel));
  frozen = mix(frozen, vec3(0.7, 0.84, 0.92), 0.5 * healed * line(crack(vPlace * 0.8 + 7.0) / 0.8, 0.004, pixel));
  // Dry snow blown over the ice, most of it along the shore.
  float drift = rough(vPlace * vec2(0.07, 0.12) + 0.37).r * 0.62 + rough(vPlace * vec2(0.31, 0.55)).g * 0.38;
  float lying = max(smoothstep(0.5, 0.62, drift), 1.0 - smoothstep(0.0, 0.75, vShore.x + (fine - 0.5) * 1.6));
  float grains = 0.93 + 0.14 * rough(vPlace * 2.3).g;
  frozen = mix(frozen, vec3(0.76, 0.82, 0.9) * grains, lying * 0.96);
  float dust = smoothstep(0.35, 0.75, rough(vPlace * vec2(0.9, 1.5)).g) * 0.2;
  frozen = mix(frozen, vec3(0.74, 0.82, 0.9), dust * (1.0 - lying));
  float glance = pow(1.0 - clamp(normalize(vEye).y, 0.0, 1.0), 3.0);
  frozen = mix(frozen, skyLow, glance * 0.6 * (1.0 - lying));
  diffuseColor.rgb = frozen * cloudShade(vPlace);` : /* glsl */`
  float fine = 1.0 - smoothstep(0.006, 0.03, min(length(dFdx(vPlace)), length(dFdy(vPlace))));    // 1 = up close
  vec2 slope = ripples(vPlace, fine) * (0.18 + 0.42 * gust(vPlace));
  vec3 up = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 toEye = normalize(vEye);
  vec3 mirror = reflect(-toEye, up);
  float glance = 0.04 + 0.96 * pow(1.0 - clamp(dot(toEye, up), 0.0, 1.0), 5.0);
  // Clear water: gravel shines through at the shore, further out it is deep turquoise.
  float deep = vShore.x + (rough(vPlace * 0.8).g - 0.5) * 0.4;
  vec3 bottom = texture2D(gravel, vec2(vPlace.x, -vPlace.y) / 3.0 + slope * 0.02).rgb * vec3(0.95, 1.0, 0.86);
  bottom *= mix(vec3(1.0), vec3(0.5, 0.95, 0.88), smoothstep(0.0, 1.1, deep) * fine);
  vec3 body = mix(bottom, vec3(0.05, 0.2, 0.18), smoothstep(-0.05, mix(0.75, 1.7, fine), deep));
  body = mix(body, vec3(0.012, 0.1, 0.13), smoothstep(0.4, 2.4, vShore.x + (rough(vPlace * 0.06).r - 0.5) * 1.4));
  // It mirrors the sky, and at the far bank the dark trees behind it.
  vec3 sky = mix(mix(skyLow, skyColor, 0.55) * 0.82, skyColor * 0.75, smoothstep(0.1, 0.75, mirror.y));
  float bank = vShore.y + slope.y * mix(14.0, 5.0, fine) + (rough(vec2(vPlace.x * 0.16, 0.3)).g - 0.5) * 3.4;
  sky = mix(sky, vec3(0.03, 0.065, 0.03), (1.0 - smoothstep(1.0, 3.2, bank)) * 0.85);
  float wave = (slope.y - slope.x * 0.5) * mix(0.55, 0.9, fine);
  body *= 1.0 + clamp(wave * 1.6, -0.35, 0.5);
  diffuseColor.rgb = mix(body, sky, clamp(glance * 1.5 + 0.08 + wave * 0.6, 0.02, 0.9)) * cloudShade(vPlace);`) + /* glsl */`
  // The water line is uneven, like on real ground. Its edge is as thin as two dots of the screen, but softer from far away.
  float ragged = rough(vPlace * 0.35).g - 0.5 + (rough(vPlace * 1.4).g - 0.5) * 0.5 + (rough(vPlace * 5.3).g - 0.5) * 0.3;
  float edge = vShore.x + ragged * 0.34 - 0.02;
  diffuseColor.a *= smoothstep(0.0, clamp(fwidth(vPlace.x) * 3.0, ${season === 'winter' ? '0.09' : '0.03'}, 0.14), edge);`);
  };

  // Blades of grass up close.
  const blade = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  blade.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${WIND}`)
      .replace('#include <project_vertex>', /* glsl */`
vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
vec2 root = instanceMatrix[3].xz;
float own = fract(sin(dot(root, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
float push = gust(root) * 0.9 + 0.35 * sin(time * (2.2 + own * 0.25) + own * 5.0) + 0.2 * sin(time * 5.1 + own * 3.0 + position.x * 20.0);
mvPosition.x += breeze * push * position.y * position.y * 1.9;
mvPosition.y -= breeze * abs(push) * position.y * position.y * 0.5;
mvPosition = viewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`);
    // Light falls on the blades as on the meadow around them.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
  };

  /* ---------- What the wind carries through the air: snow, petals, seeds or leaves ---------- */
  // Many more of them blow over the page when a visitor chooses this season.
  const falling = (() => {
    const { kind, count, gust } = now.falling;
    const usual = small ? Math.round(count * 0.4) : count;
    const n = usual + (small ? Math.round(gust * 0.4) : gust);
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    let seed = 5;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 10; k += 1) random();
    g.setAttribute('own', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, random), 4));
    g.instanceCount = n;
    const cell = { petal: '0.0', leaf: '1.0 + step(0.45, own.w)', seed: '3.0', snow: '0.0' }[kind];
    const speed = { petal: [16, 26], leaf: [20, 34], seed: [5, 16], snow: [22, 9] }[kind];     // down, sideways (pixels per second)
    const wide = { petal: [7, 6], leaf: [10, 9], seed: [13, 8], snow: [2.2, 3.4] }[kind].map((v) => v * (small ? 0.65 : 1));      // smallest size and what comes on top
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { time: shared.time, gust: shared.gust, page: view.page, picture: { value: bits } },
      vertexShader: /* glsl */`
attribute vec4 own;
uniform vec2 page;
uniform float time;
uniform float gust;
varying vec2 at;
varying float fade;
void main() {
  float extra = step(${usual}.0, float(gl_InstanceID));      // 1 = only comes with the gust
  float near = own.z;                               // 1 = close to the reader: larger and faster
  float pace = 0.55 + 0.9 * near;
  float t = time * pace;
  float turn = own.w * 6.283;
  vec2 p = own.xy * page + vec2(${speed[1].toFixed(1)}, ${speed[0].toFixed(1)}) * t;
  p.x += sin(t * 0.9 + turn) * 26.0 + sin(t * 0.37 + turn * 3.0) * 40.0;
  p.y += sin(t * 1.3 + turn * 2.0) * 9.0;
  p += extra * (1.0 - gust * gust) * vec2(520.0, 60.0) * pace;
  p = mod(p, page + 60.0) - 30.0;
  float size = ${wide[0].toFixed(1)} + ${wide[1].toFixed(1)} * near * near;
  size *= mix(1.0, smoothstep(0.0, 0.4, gust), extra);
  ${kind === 'snow' ? 'vec2 q = position.xy * size * 2.0;' : /* glsl */`
  float spin = turn * 5.0 + t * (own.w - 0.5) * ${kind === 'seed' ? '0.4' : '2.4'};
  vec2 q = position.xy * size * 1.6;
  ${kind === 'seed' ? '' : 'q.y *= 0.35 + 0.65 * abs(cos(t * 1.7 + turn * 4.0));      // tumbles'}
  q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q;`}
  at = ${kind === 'snow' ? 'uv' : `vec2((uv.x + ${cell}) / 4.0, uv.y)`};
  fade = smoothstep(0.0, 0.08, p.y / page.y) * (1.0 - smoothstep(0.86, 1.0, p.y / page.y)) * ${kind === 'snow' ? '(0.55 + 0.4 * near)' : '1.0'};
  gl_Position = vec4((p + q) / page * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`,
      fragmentShader: /* glsl */`
uniform sampler2D picture;
varying vec2 at;
varying float fade;
void main() {
  ${kind === 'snow' ? 'vec4 color = vec4(1.0 - smoothstep(0.12, 0.5, length(at - 0.5)));' : 'vec4 color = texture2D(picture, at);'}
  gl_FragColor = color * fade;
}`,
    }));
    m.frustumCulled = false;
    m.renderOrder = 10;
    return m;
  })();

  // The meadow thins out into the page below the road: drawn last, it makes the lower edge see-through.
  const fade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcAlphaFactor,
    uniforms: { page: view.page },
    vertexShader: /* glsl */`
uniform vec2 page;
varying float up;
void main() {
  up = position.y * 0.5 + 0.5;
  gl_Position = vec4(position.x, up * 190.0 / page.y * 2.0 - 1.0, 0.0, 1.0);
}`,
    fragmentShader: /* glsl */`
varying float up;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, up); }`,
  }));
  fade.frustumCulled = false;
  fade.renderOrder = 20;

  const road = surface(asphalt, { ...(season === 'winter' ? { soft: 0.1, rough: 0.3, snowed: true } : { soft: 0.05, rough: 0.14 }), fine: 2.6, plain: 0.3, painted: true });
  const roadside = surface(verge, { soft: 0.12, rough: 0.5, fine: 1, plain: 0.8, color: sunny });
  const pictures = [mountains, clouds, plants, bits, far, near, asphalt, verge, patches].filter(Boolean);
  // Frees the memory of the graphics chip when another season takes over.
  function dispose() {
    [backdrop, falling, fade].forEach((o) => { o.geometry.dispose(); o.material.dispose(); });
    [...pictures, card, cardMaterial, shadowMaterial, land, road, roadside, water, blade].forEach((o) => o.dispose());
  }

  return {
    season, now, shared, fitSky, placePeaks, plant, pictures, dispose,
    backdrop, falling, fade,
    grass, land, water, blade, asphalt: road, verge: roadside,
  };
}
