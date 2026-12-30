/* 3D road with all papers. Its landscape is the background of the whole front
   page: sky and mountains behind the text, the road below it. The landscape
   follows the season and moves in the wind (see paper-road-nature.js).
   A small figure walks a road from the first paper to the newest one. To a paper
   far away it takes a ride, another one in every season (see paper-road-rides.js).
   Every paper has its own branch, with a house and a sign that always turns to
   the reader. If 3D is not available, the section hides itself and the list
   of papers below it opens instead. */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const load = (name) => import(new URL(`paper-road-${name}.js${new URL(import.meta.url).search}`, import.meta.url));

// Gives up after some seconds, so a blocked library or picture does not leave "Loading" on the page.
const inTime = (work, seconds, what) => Promise.race([work, new Promise((_, reject) => {
  setTimeout(() => reject(new Error(`${what} took too long`)), seconds * 1000);
})]);

const root = document.getElementById('paper-road');
if (root) {
  inTime(Promise.all([import(THREE_URL), load('nature'), load('rides')]), 10, '3D library').then(start).catch((err) => {
    console.warn('3D road not available:', err);
    root.hidden = true;
    document.body.classList.remove('road-page');
    const list = document.getElementById('paper-list');
    if (list) list.open = true;
  });
}

async function start([THREE, { createNature, PLANTS, SUN }, { createRide }]) {
  const data = JSON.parse(document.getElementById('paper-road-data').textContent);
  const papers = data.papers;
  const areas = Object.fromEntries(data.areas.map((a) => [a.key, a]));

  const stage = root.querySelector('.paper-road__stage');
  const panel = root.querySelector('.paper-road__panel');
  const button = (name) => root.querySelector(`[data-road="${name}"]`);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
  const NAVY = '#003057';
  const GOLD = '#B3A369';

  /* ---------- Small helpers ---------- */
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const smooth = (t) => t * t * (3 - 2 * t);
  const ramp = (a, b, x) => smooth(clamp01((x - a) / (b - a)));
  const mix = (a, b, t) => a + (b - a) * t;
  // Repeatable random numbers, so the landscape is the same on every visit.
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const hash = (x, z) => {
    const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  function noise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const u = smooth(x - ix);
    const v = smooth(z - iz);
    return mix(mix(hash(ix, iz), hash(ix + 1, iz), u), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
  }
  // Noise with finer and finer detail on top, as in clouds and coast lines.
  function cloudy(x, z, steps = 4) {
    let sum = 0;
    let part = 0.5;
    for (let k = 0; k < steps; k += 1) {
      sum += part * noise(x, z);
      x = x * 2.03 + 11.7;
      z = z * 2.03 + 5.3;
      part /= 2;
    }
    return sum / (1 - 2 * part);
  }

  /* ---------- Views ---------- */
  const PITCH = 0.68;            // how steeply the whole road is seen from above
  const MAP_VIEW = 14;           // narrow field of view, so far signs stay large
  const SIGN_W = 4.7;
  const SIGN_H = 2.4;
  const SIGN_ROUND = 0.62;       // corner radius of the signs
  const PLATE_ROUND = 0.26;      // corner radius of the venue plates

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const phone = Math.min(window.screen.width, window.screen.height) < 600;       // gets smaller pictures
  const landscape = (season) => inTime(createNature(THREE, renderer, season, phone), 40, 'pictures of the landscape');
  const seasonNow = () => document.documentElement.dataset.season;
  let nature = await landscape(seasonNow());
  while (nature.season !== seasonNow()) {        // the visitor has chosen another one in the meantime
    nature.dispose();
    nature = await landscape(seasonNow());
  }
  const PALE = new THREE.Color(nature.now.pale);
  const HAZE = new THREE.Color().setHex(0xdfe9f3, THREE.LinearSRGBColorSpace);      // mixed as it looks, not as light
  stage.textContent = '';
  const picture = document.createElement('div');   // fades in over the still landscape
  picture.className = 'paper-road__picture';
  picture.addEventListener('animationend', () => document.body.classList.add('road-ready'));     // from now on the page goes on as a meadow below the road
  picture.append(renderer.domElement);
  stage.append(picture);
  const camera = new THREE.PerspectiveCamera(MAP_VIEW, 1, 0.5, 500);

  let world = null;              // rebuilt when the page changes between wide and narrow
  let current = -1;              // -1 = before the first paper
  let here = 0;                  // distance walked along the road
  let facing = Math.PI / 2;
  let pose = 1;                  // 1 = one arm up towards the sign, 0 = walking
  let stride = 0;                // how far the legs swing
  let speed = 0;                 // of a ride: 0 = it stands, 1 = the middle of a usual trip
  let room = 0;                  // for a trailer that comes nearer to the reader than the figure, in the bends
  let walk = null;
  let map = 1;                   // 1 = whole road, 0 = next to the figure
  let mapGoal = 1;
  let lit = [];                  // the chosen labels: one field, or one or more topics; empty = all papers
  const fits = (p, label) => (label.dataset.topic ? p.topics.includes(label.dataset.topic) : p.area === label.dataset.area);
  const shown = (p) => lit.every((label) => fits(p, label));
  let yaw = 0;                   // turned by dragging
  let home = null;               // on the way back to the straight view
  let last = 0;
  let queued = false;
  let above = 0;                 // height of the page above the road, all sky and mountains
  let canvas = [1, 1];           // size of the whole picture on the page
  // The meadow goes on this far below the road (whole numbers, or the picture is not sharp). On wide pages the road
  // starts down there; on extremely wide ones it must stay short, or the end of the road shows.
  const below = (wide) => (wide > 3300 ? 250 : Math.round(Math.min(430, Math.max(250, wide * 0.3 - 200))));

  /* ---------- Where the road and the papers go ---------- */
  // Things further away are built slightly larger, so all signs look the same size.
  const grow = (z) => 1 + Math.abs(z) * 0.0086;

  function layout(narrow) {
    const v = (x, z) => new THREE.Vector3(x, 0, z);
    const points = [];
    const spots = [];            // { road: point on the road, plot: point of the house }

    if (narrow) {
      // Phone: the road runs away from the reader, papers left and right of it.
      points.push(v(-9, 24), v(-5.6, 13), v(-2.6, 7), v(-0.9, 3.2));
      let z = 0;
      papers.forEach((_, i) => {
        const side = i % 2 ? -1 : 1;
        const g = grow(z);
        const road = v(-side * 0.55 * g, z);
        points.push(road);
        spots.push({ road, plot: v(side * 3.35 * g, z - 0.9) });
        z -= 3.2 * g;
      });
      points.push(v(0.5, z - 1), v(-1.6, z - 5), v(1.5, z - 11));
    } else {
      // Wide: the road sweeps left and right in rows, papers behind each row.
      const rows = Math.ceil(papers.length / 5);
      let z = 0;
      let done = 0;
      let way = 1;
      for (let r = 0; r < rows; r += 1) {
        const count = Math.ceil((papers.length - done) / (rows - r));
        const g = grow(z);
        const gap = 5.25 * g;
        const xs = Array.from({ length: count }, (_, i) => way * (i - (count - 1) / 2) * gap);
        if (r === 0) points.push(v(xs[0] - 58, z + 17), v(xs[0] - 34, z + 14), v(xs[0] - 21, z + 9.6), v(xs[0] - 13, z + 5), v(xs[0] - 8, z + 1.6), v(xs[0] - 4, z + 0.3));
        else points.push(v(xs[0] - way * 3.4, z + 0.5));
        xs.forEach((x, i) => {
          const road = v(x, z + (i % 2 ? 0.35 : -0.25));
          points.push(road);
          spots.push({ road, plot: v(x, road.z - 2.75) });
        });
        const end = xs[count - 1];
        const next = z - 11 * g;
        if (r < rows - 1) {
          const reach = Math.abs(end) + 4.9;
          points.push(v(end + way * 3, z - 0.6), v(way * reach, mix(z, next, 0.5)));
        } else {
          points.push(v(end + way * 4, z - 0.4), v(end + way * 7.5, z - 3.5), v(end + way * 5, z - 8.5), v(end + way * 9, z - 15));
        }
        z = next;
        way = -way;
        done += count;
      }
    }

    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    curve.arcLengthDivisions = 1600;
    const length = curve.getLength();
    const count = Math.round(length / 0.22);
    const path = Array.from({ length: count + 1 }, (_, i) => curve.getPointAt(i / count));
    spots.forEach((spot) => {
      let best = 0;
      path.forEach((p, i) => {
        if (p.distanceToSquared(spot.road) < path[best].distanceToSquared(spot.road)) best = i;
      });
      spot.at = (best / count) * length;
    });
    const at = (s) => curve.getPointAt(clamp01(s / length));
    const along = (s) => curve.getTangentAt(clamp01(s / length));
    return { spots, path, length, at, along };
  }

  /* ---------- Drawing text and pictures ---------- */
  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.paint = () => {
      const ctx = c.getContext('2d');
      ctx.save();
      draw(ctx, w, h);
      ctx.restore();
      t.needsUpdate = true;
    };
    t.paint();
    // When the graphics chip is reset, for example after sleep, the drawing is lost.
    c.addEventListener('contextrestored', () => {
      t.paint();
      wake();
    });
    return t;
  }

  // Best way to break a short name over at most two lines.
  function twoLines(ctx, text) {
    const words = text.split(' ');
    let best = [text];
    let width = ctx.measureText(text).width;
    for (let i = 1; i < words.length; i += 1) {
      const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if (w < width) {
        width = w;
        best = lines;
      }
    }
    return { lines: best, width };
  }

  // A coloured board with a thin rounded line along its edge.
  function drawBoard(ctx, w, h, fill, edge, round, inset) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 7;
    const curve = round * 200 - inset;
    ctx.beginPath();
    ctx.moveTo(w / 2, inset);
    ctx.arcTo(w - inset, inset, w - inset, h - inset, curve);
    ctx.arcTo(w - inset, h - inset, inset, h - inset, curve);
    ctx.arcTo(inset, h - inset, inset, inset, curve);
    ctx.arcTo(inset, inset, w - inset, inset, curve);
    ctx.closePath();
    ctx.stroke();
  }

  const signTextures = papers.map((paper) => canvasTexture(940, 480, (ctx, w, h) => {
    const area = areas[paper.area];
    drawBoard(ctx, w, h, area ? area.color : '#ffffff', area ? 'rgba(255,255,255,0.8)' : '#9aa3ad', SIGN_ROUND, 17);
    ctx.fillStyle = area ? '#ffffff' : '#3d4650';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 100px ${FONT}`;
    const { lines, width } = twoLines(ctx, paper.short);
    const size = Math.min(lines.length > 1 ? 134 : 156, (100 * (w - 130)) / width);
    ctx.font = `700 ${size}px ${FONT}`;
    lines.forEach((l, i) => ctx.fillText(l, w / 2, 190 + (i - (lines.length - 1) / 2) * size * 1.08));
    ctx.font = `600 82px ${FONT}`;
    ctx.globalAlpha = 0.92;
    ctx.fillText(paper.date, w / 2, 402);
  }));

  // A plate at the bottom of the house: white with the venue for accepted papers,
  // quiet gray with the status for papers under review and preprints.
  // Long names get slightly smaller letters, so no plate is wider than the sign.
  const plates = papers.map((paper) => {
    const text = paper.venue || paper.status;
    if (!text) return null;
    const area = areas[paper.area];
    const ink = area && paper.venue ? area.color : '#3d4650';
    const weight = paper.venue ? 700 : 600;
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = `${weight} 100px ${FONT}`;
    const width = pen.measureText(text).width / 100;
    const size = Math.min(90, (SIGN_W * 200 - 76) / width);
    const w = Math.ceil(width * size) + 76;
    const h = Math.ceil(size * 1.1) + 52;
    const map = canvasTexture(w, h, (ctx) => {
      drawBoard(ctx, w, h, paper.venue ? '#ffffff' : '#e3e6e1', area && paper.venue ? ink : '#9aa3ad', PLATE_ROUND, 13);
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.fillText(text, w / 2, h / 2 + 4);
    });
    return { map, w: w / 200, h: h / 200 };
  });

  /* ---------- Rounded solids ---------- */
  // A solid with rounded corners (r) and soft edges (soft).
  function rounded(corners, d, r, soft) {
    const shape = new THREE.Shape();
    const n = corners.length;
    corners.forEach(([x, y], i) => {
      const towards = ([ax, ay]) => {
        const t = Math.min(0.5, r / Math.hypot(ax - x, ay - y));
        return [x + (ax - x) * t, y + (ay - y) * t];
      };
      const from = towards(corners[(i + n - 1) % n]);
      const to = towards(corners[(i + 1) % n]);
      if (i) shape.lineTo(...from);
      else shape.moveTo(...from);
      shape.bezierCurveTo(mix(from[0], x, 0.55), mix(from[1], y, 0.55), mix(to[0], x, 0.55), mix(to[1], y, 0.55), ...to);
    });
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: d - 2 * soft, curveSegments: 10, bevelEnabled: soft > 0, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 5,
    });
    return roundLight(g.translate(0, 0, soft - d / 2));
  }
  // Curves are made of flat pieces. Pieces that meet in a wide angle share their light and look round; edges stay sharp.
  function roundLight(g) {
    const { position, normal } = g.attributes;
    const meet = new Map();
    const corners = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
    const place = (p) => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
    const pieces = corners.map((p, i) => {
      const [a, b, c] = corners.slice(i - (i % 3), i - (i % 3) + 3);
      const large = c.clone().sub(b).cross(a.clone().sub(b));       // large pieces count more
      const piece = { large, facing: large.clone().normalize() };
      meet.set(place(p), [...(meet.get(place(p)) || []), piece]);
      return piece;
    });
    pieces.forEach(({ facing }, i) => {
      const sum = new THREE.Vector3();
      meet.get(place(corners[i])).forEach((other) => { if (other.facing.dot(facing) > 0.7) sum.add(other.large); });
      normal.setXYZ(i, ...sum.normalize());
    });
    return g;
  }
  const block = (w, h, d, r, soft = 0) => rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, r, soft);

  // Several solids as one; a part can have its own colour: [geometry, colour].
  function merge(parts) {
    const g = new THREE.BufferGeometry();
    const position = [];
    const normal = [];
    const color = [];
    const index = [];
    const tint = new THREE.Color();
    parts.forEach(([part, paint = '#ffffff']) => {
      const first = position.length / 3;
      const count = part.attributes.position.count;
      tint.set(paint);
      position.push(...part.attributes.position.array);
      normal.push(...part.attributes.normal.array);
      for (let i = 0; i < count; i += 1) color.push(tint.r, tint.g, tint.b);
      if (part.index) index.push(...Array.from(part.index.array, (i) => i + first));
      else for (let i = 0; i < count; i += 1) index.push(first + i);
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    return g;
  }

  // A tuft of grass: thin curved blades, darker at the root.
  const tuft = (() => {
    seed = 21;
    const g = new THREE.BufferGeometry();
    const position = [];
    const color = [];
    const index = [];
    for (let k = 0; k < 10; k += 1) {
      const a = random() * 6.28;
      const x = (random() - 0.5) * 0.22;
      const z = (random() - 0.5) * 0.22;
      const tall = 0.13 + random() * 0.19;
      const over = 0.04 + random() * 0.12;
      const thin = 0.006 + random() * 0.006;
      const first = position.length / 3;
      [0, 0.4, 0.75].forEach((t) => [-1, 1].forEach((side) => {
        const half = thin * (1 - t * 0.55) * side;
        position.push(x + Math.cos(a) * over * t * t - Math.sin(a) * half, tall * t, z + Math.sin(a) * over * t * t + Math.cos(a) * half);
        const light = mix(0.45, 1.05, t);
        color.push(light, light, light * 0.9);
      }));
      position.push(x + Math.cos(a) * over, tall * 0.97, z + Math.sin(a) * over);
      color.push(1.15, 1.15, 1);
      [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6].forEach((i) => index.push(first + i));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    return g;
  })();

  /* ---------- Winter: caps of snow and icicles ---------- */
  const snow = new THREE.MeshLambertMaterial({ color: '#e4ebf5', toneMapped: false });
  // Clear ice: pale inside, deeper blue towards the edges, with a streak of light.
  const ice = new THREE.MeshLambertMaterial({ transparent: true, toneMapped: false });
  ice.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
  vec3 face = normalize(vNormal);
  float rim = 1.0 - abs(dot(face, normalize(vViewPosition)));
  outgoingLight = mix(vec3(0.58, 0.79, 0.92), vec3(0.16, 0.36, 0.55), rim * rim) + 0.45 * smoothstep(0.22, 0.05, abs(face.x + 0.3));
  diffuseColor.a = mix(0.78, 0.96, rim);
#include <opaque_fragment>`);
  };

  // Snow on the upper edge of a board of size w x h with corner radius r.
  function snowOn(w, h, r, thick, luck) {
    const top = (x) => h - r + Math.sqrt(Math.max(0, r * r - Math.max(0, Math.abs(x) - w / 2 + r) ** 2));
    const wide = w / 2 - r * 0.3;
    const xs = Array.from({ length: 41 }, (_, i) => wide * (i / 20 - 1));
    const shape = new THREE.Shape();
    xs.forEach((x, i) => {
      const bulge = Math.sqrt(1 - Math.min(1, (x / wide) ** 6)) * thick * (0.62 + 0.75 * noise(x * 1.4 + luck * 7.3, luck));
      if (i) shape.lineTo(x, top(x) + bulge);
      else shape.moveTo(x, top(x));
    });
    xs.reverse().forEach((x) => shape.lineTo(x, top(x) - 0.03));
    return new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.03, bevelOffset: -0.02, bevelSegments: 4 }).translate(0, 0, -0.07);
  }
  const snowRoof = rounded([[-1.09, -0.02], [-1.05, 0.12], [0, 0.95], [1.05, 0.12], [1.09, -0.02], [0, 0.8]], 1.5, 0.08, 0.05);
  // A row of icicles below a line.
  function icicles(w, count, long, luck) {
    return merge(Array.from({ length: count }, (_, k) => {
      const [a, b, c] = [hash(k, luck), hash(k + 0.5, luck + 3), hash(k + 0.25, luck + 7)];
      const len = long * (0.25 + 0.75 * a * a);
      return [new THREE.ConeGeometry(0.02 + 0.08 * len, len, 9).rotateX(Math.PI).translate(((k + 0.2 + 0.6 * b) / count - 0.5) * w, -len / 2, (c - 0.5) * 0.06)];
    }));
  }

  /* ---------- Autumn: a pumpkin ---------- */
  const pumpkin = (() => {
    const flesh = new THREE.SphereGeometry(1, 60, 24);
    const { position } = flesh.attributes;
    const groove = [];
    for (let i = 0; i < position.count; i += 1) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const deep = (1 - Math.abs(Math.sin(Math.atan2(z, x) * 5))) ** 2.2;
      const r = 1 - 0.13 * deep;
      const dent = 0.24 * Math.exp(-((x * x + z * z) / 0.09));
      position.setXYZ(i, x * r, (y - Math.sign(y) * dent) * 0.76 * (1 - 0.06 * deep), z * r);
      groove.push(1 - 0.45 * deep);
    }
    flesh.computeVertexNormals();
    const stem = new THREE.CylinderGeometry(0.07, 0.15, 0.42, 9, 4).translate(0, 0.72, 0);
    for (let i = 0; i < stem.attributes.position.count; i += 1) stem.attributes.position.setX(i, stem.attributes.position.getX(i) + Math.max(0, stem.attributes.position.getY(i) - 0.6) ** 1.5 * 0.55);
    const g = merge([[flesh, '#dc6d17'], [stem, '#6f6b3c']]);
    groove.forEach((light, i) => [0, 1, 2].forEach((k) => { g.attributes.color.array[i * 3 + k] *= light * (k ? light : 1); }));
    return g;
  })();

  /* ---------- The walking figure: a little pig hero, dressed like the picture above it ---------- */
  function pigHero(season) {
    const paint = (color, roughness = 0.65) => new THREE.MeshStandardMaterial({ color, roughness });
    const skin = paint('#f2989f');
    const rosy = paint('#e2707e');
    const suit = paint('#b9211c');
    const gold = paint('#eda32c', 0.5);
    const lens = paint('#ecd64e', 0.3);
    const black = paint('#1d1a1c', 0.25);
    const silver = new THREE.MeshStandardMaterial({ color: '#c9ced5', roughness: 0.38, metalness: 0.25, side: THREE.DoubleSide });
    const me = new THREE.Group();
    // One part: shape, colour, place, size and tilt.
    function part(geometry, material, [x, y, z], [sx, sy, sz] = [1, 1, 1], [rx, ry, rz] = [0, 0, 0], parent = me) {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }
    const ball = new THREE.SphereGeometry(1, 32, 24);
    const joint = (x, y) => {
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      me.add(g);
      return g;
    };

    const legs = [-1, 1].map((k) => {
      const leg = joint(k * 0.2, 0.52);
      part(new THREE.CapsuleGeometry(0.14, 0.16, 6, 16), suit, [0, -0.14, 0], undefined, undefined, leg);
      part(ball, suit, [0, -0.38, 0.05], [0.17, 0.13, 0.23], undefined, leg);
      part(new THREE.TorusGeometry(0.135, 0.035, 10, 24), gold, [0, -0.24, 0], undefined, [Math.PI / 2, 0, 0], leg);
      return leg;
    });
    const arms = [-1, 1].map((k) => {
      const arm = joint(k * 0.4, 1.08);
      part(new THREE.CapsuleGeometry(0.1, 0.24, 6, 16), suit, [k * 0.07, -0.16, 0.02], undefined, [0, 0, k * 0.35], arm);
      part(ball, suit, [k * 0.17, -0.42, 0.03], [0.12, 0.13, 0.12], undefined, arm);
      part(new THREE.TorusGeometry(0.1, 0.04, 10, 24), gold, [k * 0.125, -0.3, 0.025], undefined, [Math.PI / 2, k * -0.35, 0], arm);
      return arm;
    });

    // Round body with a golden pig nose on the chest, and a curly tail.
    part(ball, suit, [0, 0.82, 0], [0.46, 0.48, 0.42]);
    part(ball, gold, [0, 0.9, 0.385], [0.17, 0.12, 0.06], [-0.2, 0, 0]);
    [-1, 1].forEach((k) => {
      part(ball, suit, [k * 0.05, 0.905, 0.44], [0.025, 0.04, 0.015], [-0.2, 0, 0]);
      part(ball, gold, [k * 0.11, 1.06, 0.355], [0.035, 0.035, 0.03]);
    });
    part(new THREE.TorusGeometry(0.33, 0.05, 10, 32), suit, [0, 1.2, 0], undefined, [Math.PI / 2, 0, 0]);
    part(new THREE.TorusGeometry(0.075, 0.028, 8, 20, 5), skin, [0, 0.62, -0.46], undefined, [0, 0.6, 0]);

    // Big head with a snout and a smile, in a silver helmet with yellow goggles.
    part(ball, skin, [0, 1.58, 0], [0.56, 0.5, 0.5]);
    part(new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.6), silver, [0, 1.6, -0.02], [0.6, 0.545, 0.545], [-0.62, 0, 0]);
    part(new THREE.TorusGeometry(0.55, 0.075, 12, 40, 1.9), silver, [0, 1.62, 0], undefined, [0, -Math.PI / 2, 0.42]);
    [-1, 1].forEach((k) => {
      part(ball, silver, [k * 0.6, 1.58, 0.02], [0.08, 0.24, 0.17], [0, 0, k * -0.08]);
      part(ball, lens, [k * 0.215, 1.7, 0.43], [0.165, 0.135, 0.1], [-0.15, k * 0.38, k * 0.12]);
      part(ball, rosy, [k * 0.39, 1.47, 0.32], [0.085, 0.055, 0.05], [0, k * 0.75, 0]);
      part(ball, rosy, [k * 0.065, 1.51, 0.63], [0.03, 0.045, 0.02]);
    });
    part(ball, paint('#ee8590'), [0, 1.51, 0.51], [0.19, 0.135, 0.13]);
    part(new THREE.TorusGeometry(0.2, 0.02, 8, 28, 2), black, [0, 1.5, 0.47], undefined, [0.3, 0, Math.PI * 1.5 - 1]);
    return { me, legs, arms, ...dress(season, { part, ball, legs, arms, me, lens }) };
  }

  /* ---------- Its clothes: warm in winter, flowers in spring, a straw hat in summer, a beret in autumn ---------- */
  // Knitted wool in stripes. Every pattern is made only once.
  const wools = {};
  function knit(colors, across, along) {
    const pattern = [colors, across, along].join();
    if (wools[pattern]) return wools[pattern];
    const t = canvasTexture(128, 128, (ctx) => {
      for (let y = 0; y < 8; y += 1) {
        for (let x = 0; x < 8; x += 1) {
          ctx.fillStyle = colors[Math.floor((y / 8) * colors.length)];
          ctx.fillRect(x * 16, y * 16, 16, 16);
          [-1, 1].forEach((side) => {
            ctx.save();
            ctx.translate(x * 16 + 8 + side * 4, y * 16 + 8);
            ctx.rotate(side * -0.45);
            const light = ctx.createLinearGradient(-4, 0, 4, 0);
            light.addColorStop(0, 'rgba(0, 0, 0, 0.28)');
            light.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
            light.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
            ctx.fillStyle = light;
            ctx.beginPath();
            ctx.ellipse(0, 0, 3.8, 9.5, 0, 0, 6.29);
            ctx.fill();
            ctx.restore();
          });
        }
      }
    });
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(across, along);
    wools[pattern] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide });
    return wools[pattern];
  }

  function dress(season, { part, ball, legs, arms, me, lens }) {
    const paint = (color, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
    const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const lying = [Math.PI / 2, 0, 0];
    const moving = [];
    let top = 2.32;                        // the pin with the portrait starts above the hat

    // Fur and pompoms: a solid covered with short soft hairs.
    function furry(geometry, hairs, long) {
      const { position, normal } = geometry.attributes;
      const up = new THREE.Vector3(0, 1, 0);
      const out = new THREE.Vector3();
      const turn = new THREE.Quaternion();
      const parts = [[geometry]];
      for (let i = 0; i < hairs; i += 1) {
        const k = Math.floor(random() * position.count);
        const hair = new THREE.ConeGeometry(long * 0.2, long * (0.7 + random() * 0.6), 3, 1, true).translate(0, long * 0.3, 0);
        out.fromBufferAttribute(normal, k);
        const { normal: light, position: at } = hair.attributes;
        for (let j = 0; j < light.count; j += 1) light.setXYZ(j, out.x, out.y, out.z);      // lit like the solid below
        turn.setFromUnitVectors(up, out.add(new THREE.Vector3(random() - 0.5, random() - 0.7, random() - 0.5).multiplyScalar(0.9)).normalize());
        for (let j = 0; j < at.count; j += 1) {
          out.fromBufferAttribute(at, j).applyQuaternion(turn);
          at.setXYZ(j, out.x + position.getX(k), out.y + position.getY(k), out.z + position.getZ(k));
        }
        parts.push([hair]);
      }
      return merge(parts);
    }
    // Boots and gloves cover the red suit.
    const shoes = (color, rim) => legs.forEach((leg) => {
      part(ball, color, [0, -0.375, 0.055], [0.19, 0.15, 0.25], undefined, leg);
      part(new THREE.CylinderGeometry(0.165, 0.16, 0.15, 24), color, [0, -0.27, 0], undefined, undefined, leg);
      part(rim[0], rim[1], [0, -0.19, 0], undefined, lying, leg);
    });
    // The end of a scarf, blown by the wind: a chain of short pieces. It lies on the round body,
    // never in it, and shows its broad side.
    function ribbon(material, from, { long, wide, lag, light, skin }) {
      const pieces = 10;
      const g = new THREE.PlaneGeometry(1, 1, 1, pieces);
      const m = part(g, material, [0, 0, 0]);
      m.frustumCulled = false;
      const at = g.attributes.position;
      const p = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const flat = new THREE.Vector3();
      let behind = 0;                      // on a trip the ends fly behind the back
      moving.push(({ time, wind, strength, pace, reader }) => {
        behind += (pace - behind) * 0.3;
        p.set(from[0] + 0.3 * Math.sin(behind * Math.PI), from[1], mix(from[2], -0.42, behind));
        for (let i = 0; i <= pieces; i += 1) {
          const k = i / pieces;
          const wave = Math.sin(time * 6.3 - i * 0.77 + lag) * (0.1 + 0.3 * strength) * k;
          const lift = Math.min(1.45, light * (0.15 + 1.05 * strength) * (0.65 + 0.5 * k) + wave);     // 0 = hangs down
          const side = Math.sin(time * 4.1 - i * 0.54 + lag * 2) * 0.25 * strength;
          dir.set(wind.x * Math.sin(lift) - wind.z * side, -Math.cos(lift), wind.z * Math.sin(lift) + wind.x * side).normalize();
          if (i) p.addScaledVector(dir, long / pieces);
          const out = flat.set(p.x / 0.46, (p.y - 0.82) / 0.48, p.z / 0.42).length();          // 1 = the skin of the body
          if (out < skin) p.set(p.x * (skin / out), 0.82 + (p.y - 0.82) * (skin / out), p.z * (skin / out));
          const free = clamp01((out - skin) / 0.4);
          flat.set(p.x / 0.21, (p.y - 0.82) / 0.23, p.z / 0.18).normalize().lerp(reader, free);
          flat.cross(dir).normalize().applyAxisAngle(dir, 0.45 * free * Math.sin(time * 2.7 - i * 0.4 + lag));
          [-0.5, 0.5].forEach((half, c) => at.setXYZ(i * 2 + c, p.x + flat.x * half * wide, p.y + flat.y * half * wide, p.z + flat.z * half * wide));
        }
        at.needsUpdate = true;
        g.computeVertexNormals();
      });
    }
    function scarf(material, ends) {
      part(new THREE.TorusGeometry(0.35, 0.105, 14, 44), material, [0, 1.19, 0.01], [1, 1, 1.05], [Math.PI / 2 - 0.06, 0, 0]);
      part(ball, material, [0.17, 1.13, 0.37], [0.12, 0.11, 0.08], [0, 0, 0.4]);
      ribbon(ends, [0.15, 1.1, 0.42], { long: 0.6, wide: 0.19, lag: 0, light: 0.45, skin: 1.19 });
      ribbon(ends, [0.2, 1.12, 0.45], { long: 0.56, wide: 0.19, lag: 1.9, light: 1.15, skin: 1.28 });
    }
    // Small blossoms and leaves around a ring.
    function flowers(count, radius, colors, size) {
      const parts = [];
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2;
        const place = (geometry, x, y, z) => geometry.translate(x, y, z).rotateX(0.8).translate(0, 0, radius).rotateY(a);      // the blossoms face outwards
        const color = colors[i % colors.length];
        for (let k = 0; k < 5; k += 1) {
          const b = (k / 5) * Math.PI * 2 + i;
          parts.push([place(new THREE.SphereGeometry(1, 10, 8).scale(size * 0.62, size * 0.25, size * 0.62), Math.cos(b) * size * 0.75, 0.02, Math.sin(b) * size * 0.75), color]);
        }
        parts.push([place(new THREE.SphereGeometry(size * 0.42, 10, 8), 0, 0.045, 0), color === '#ffffff' ? '#f2c230' : '#fff3c4']);
        const c = a + Math.PI / count;
        [-1, 1].forEach((k) => parts.push([new THREE.SphereGeometry(1, 10, 6).scale(size * 0.45, size * 0.16, size * 1.05).rotateY(k * 0.7).rotateX(0.3).translate(0, k * 0.02, radius).rotateY(c), k > 0 ? '#5d8f3c' : '#487a33']));
      }
      return merge(parts);
    }

    if (season === 'winter') {
      const wool = knit(['#12406b', '#12406b', '#12406b', '#f2ead2', '#c9a94e', '#f2ead2'], 14, 2);
      const ends = knit(['#12406b', '#f2ead2', '#c9a94e', '#f2ead2'], 1.4, 2);
      const cap = knit(['#12406b', '#12406b', '#f2ead2', '#c9a94e', '#f2ead2', '#12406b'], 12, 1.6);
      const fur = paint('#f7f5ef', 1);
      const ring = (r, thick, hairs) => furry(new THREE.TorusGeometry(r, thick, 12, 60), hairs, thick * 0.75);
      const tilt = -0.14;
      part(new THREE.SphereGeometry(1, 44, 22, 0, Math.PI * 2, 0, Math.PI * 0.34), cap, [0, 1.62, -0.03], [0.62, 0.72, 0.61], [tilt, 0, 0]);
      part(ring(0.535, 0.075, 900), fur, [0, 1.965, -0.08], undefined, [Math.PI / 2 + tilt, 0, 0]);
      part(furry(new THREE.IcosahedronGeometry(0.115, 4), 700, 0.075), fur, [0, 2.4, -0.14]);
      [-1, 1].forEach((k) => part(furry(new THREE.SphereGeometry(0.2, 28, 20).scale(0.62, 1.15, 0.95), 900, 0.045), fur, [k * 0.62, 1.55, 0.02]));
      scarf(wool, ends);
      part(ring(0.38, 0.055, 700), fur, [0, 0.52, 0], [1, 0.92, 1], lying);
      const gloves = paint('#12406b');
      arms.forEach((arm, i) => {
        const k = i ? 1 : -1;
        part(ball, gloves, [k * 0.175, -0.44, 0.03], [0.135, 0.155, 0.135], undefined, arm);
        part(ball, gloves, [k * 0.09, -0.41, 0.12], [0.05, 0.075, 0.05], [0.4, 0, 0], arm);
        part(ring(0.105, 0.045, 260), fur, [k * 0.125, -0.3, 0.025], undefined, [Math.PI / 2, k * -0.35, 0], arm);
      });
      shoes(paint('#7a4f30'), [ring(0.15, 0.045, 300), fur]);
      // Its breath in the cold air: soft little clouds.
      const breath = [0, 1, 2].map(() => {
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: mist, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        me.add(puff);
        return puff;
      });
      moving.push(({ time, wind }) => breath.forEach((puff, i) => {
        const age = ((time + i * 0.22) % 3.4) / 1.5;
        puff.visible = age < 1;
        puff.position.set(wind.x * age * 0.3, 1.47 + age * 0.22, 0.66 + age * 0.42 + wind.z * age * 0.3);
        puff.scale.setScalar(0.12 + age * 0.4);
        puff.material.opacity = 0.8 * Math.sin(Math.min(1, age) * Math.PI) ** 1.5;
      }));
      top = 2.74;
    } else if (season === 'spring') {
      part(flowers(13, 0.535, ['#ffffff', '#f6b3c8', '#ffffff', '#f7d95a'], 0.085), painted, [0, 1.92, -0.05], undefined, [-0.14, 0, 0]);
      const cloth = paint('#7fb069');
      part(new THREE.TorusGeometry(0.345, 0.062, 12, 40), cloth, [0, 1.2, 0], undefined, lying);
      part(rounded([[-0.2, 0.05], [0.2, 0.05], [0, -0.24]], 0.035, 0.05, 0.012), cloth, [0, 1.14, 0.385], undefined, [-0.24, 0, 0]);
      part(ball, cloth, [0, 1.17, 0.4], [0.06, 0.05, 0.045]);
      shoes(paint('#f2c230', 0.35), [new THREE.TorusGeometry(0.165, 0.022, 10, 30), paint('#e0ac1c', 0.4)]);
      top = 2.38;
    } else if (season === 'summer') {
      const straw = knit(['#e2c27e', '#d9b56c', '#ecd196'], 18, 5);
      const profile = [[0, 0.44], [0.2, 0.44], [0.38, 0.41], [0.49, 0.31], [0.53, 0.16], [0.55, 0], [0.66, -0.02], [0.82, -0.005], [0.93, 0.045], [0.94, 0.03], [0.82, -0.03], [0.66, -0.045], [0.54, -0.03]];
      const hat = new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(60), 48);
      part(hat, straw, [0, 1.93, -0.1], undefined, [-0.26, 0, 0]);
      part(new THREE.CylinderGeometry(0.538, 0.557, 0.12, 48, 1, true), paint('#003057', 0.7), [0, 1.995, -0.117], undefined, [-0.26, 0, 0]);
      part(flowers(16, 0.385, ['#f2776b', '#ffffff', '#f7d95a', '#f59ac0'], 0.08), painted, [0, 1.17, 0.03], [1, 1, 1.05], [0.12, 0, 0]);
      lens.color.set('#16202c');
      lens.roughness = 0.12;
      top = 2.52;
    } else {
      const wool = knit(['#c9662b', '#c9662b', '#f0dfb8', '#8d3b22'], 14, 2);
      const ends = knit(['#c9662b', '#f0dfb8', '#8d3b22', '#c9662b'], 1.4, 2);
      const felt = paint('#7b4a2c', 0.95);
      part(ball, felt, [0.05, 2.06, -0.08], [0.69, 0.25, 0.66], [-0.16, 0, -0.1]);
      part(new THREE.TorusGeometry(0.53, 0.05, 12, 40), felt, [0, 1.94, -0.06], undefined, [Math.PI / 2 - 0.16, 0, 0]);
      part(new THREE.CapsuleGeometry(0.025, 0.05, 4, 8), felt, [0.07, 2.33, -0.1]);
      scarf(wool, ends);
      shoes(paint('#5d3a24', 0.6), [new THREE.TorusGeometry(0.15, 0.035, 10, 30), paint('#d8b98a')]);
      top = 2.48;
    }

    // Called for every picture: what hangs loose follows the wind and the pace of the figure.
    const wind = new THREE.Vector3();
    const reader = new THREE.Vector3();    // where the reader is
    const upright = new THREE.Vector3(0, 1, 0);
    const flow = (time, turned, pace) => {
      const g = 0.5 + 0.35 * Math.sin(time * 0.9) + 0.2 * Math.sin(time * 2.3 + 1);
      wind.set(1, 0, 0.15).applyAxisAngle(upright, -turned);
      wind.z -= pace * 1.4;                // its own speed blows from the front
      wind.normalize();
      reader.set(0, 0, 1).applyAxisAngle(upright, -turned);
      const strength = Math.min(1, 0.25 + 0.45 * g + pace * 0.5);
      moving.forEach((move) => move({ time, wind, strength, pace, reader }));
    };
    return { flow, top };
  }

  // The picture on the pin above the figure.
  const photo = new Image();
  const portrait = canvasTexture(512, 608, (ctx) => {
    ctx.fillStyle = NAVY;
    ctx.beginPath();
    ctx.moveTo(168, 472);
    ctx.lineTo(256, 604);
    ctx.lineTo(344, 472);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(256, 252, 248, 0, Math.PI * 2);
    ctx.fill();
    if (!photo.naturalWidth) return;           // not loaded yet
    ctx.beginPath();
    ctx.arc(256, 252, 222, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, 4, 0, 102, 102, 34, 30, 444, 444);   // without the caption
  });
  photo.onload = () => {
    portrait.paint();
    wake();
  };
  photo.src = data.photo;

  // A soft little cloud, for its breath in winter.
  const mist = canvasTexture(64, 64, (ctx) => {
    const soft = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    soft.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    soft.addColorStop(0.4, 'rgba(255, 255, 255, 0.45)');
    soft.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, 64, 64);
  });

  /* ---------- Building the landscape ---------- */
  function build(narrow, nature) {
    const plan = layout(narrow);
    const { spots, path, length } = plan;
    const ROAD = narrow ? 1.45 : 1.9;
    const stand = narrow ? 0.7 : 2.2;      // the figure stops this far before a branch
    const startAt = Math.max(1, spots[0].at - (narrow ? 2.6 : 4.4));
    seed = 7;

    const { now, season } = nature;
    const scene = new THREE.Scene();
    scene.add(nature.backdrop, nature.falling, nature.fade);
    scene.fog = new THREE.Fog(now.haze, 1, 1000);
    scene.add(new THREE.HemisphereLight(...now.air));
    const sun = new THREE.DirectionalLight(...now.sun);
    sun.castShadow = true;

    const xs = spots.flatMap((s) => [s.road.x, s.plot.x - 2.6, s.plot.x + 2.6]);
    const box3 = {
      left: Math.min(...xs) - (narrow ? 1 : 5), right: Math.max(...xs) + (narrow ? 1 : 5),
      front: 1.5, back: Math.min(...spots.map((s) => s.plot.z)) - 2,
    };
    const stretch = narrow ? 1 : Math.max(1, window.innerWidth / 2800, window.screen.width / 2800);      // very wide screens see more land
    const reach = narrow ? 12 : 60 * stretch;                                  // land on both sides of the road
    const midX = (box3.left + box3.right) / 2;
    const midZ = (box3.front + box3.back) / 2;
    const span = Math.hypot(box3.right - box3.left, box3.front - box3.back) / 2 + (narrow ? 8 : 22);
    sun.position.set(midX, 0, midZ).addScaledVector(new THREE.Vector3(...SUN), span * 2);
    sun.target.position.set(midX, 0, midZ);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: span * 4 });
    sun.shadow.mapSize.setScalar(narrow || phone ? 2048 : 4096);
    sun.shadow.normalBias = 0.05;
    sun.shadow.intensity = now.shadow;
    scene.add(sun, sun.target);

    const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
    const mats = {
      wall: paint('#fbf6e9'), post: paint('#a08d6c'),
      navy: paint(NAVY), gold: paint(GOLD), skin: paint('#ecc6a4'), hair: paint('#26211f'),
      dark: paint('#2b3440'), glass: paint('#cfe3ec'), stone: paint('#cdd3d8'),
      pumpkin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
    };
    function mesh(geometry, material, parent, x = 0, y = 0, z = 0) {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

    // Distance from a place to the nearest road or house.
    const coarse = path.filter((_, i) => i % 3 === 0);
    function clearance(x, z) {
      let d = Infinity;
      coarse.forEach((p) => { d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); });
      d = Math.sqrt(d) - ROAD / 2;
      spots.forEach(({ road, plot }) => {
        // the side path from the road to the house
        const px = plot.x - road.x;
        const pz = narrow ? 0 : plot.z - road.z;
        const t = clamp01(((x - road.x) * px + (z - road.z) * pz) / (px * px + pz * pz || 1));
        d = Math.min(d, Math.hypot(road.x + px * t - x, road.z + pz * t - z) - 0.45);
        const dx = Math.max(0, Math.abs(plot.x - x) - 2.3);
        const dz = Math.max(0, Math.abs(plot.z - z) - 1.4);
        d = Math.min(d, Math.hypot(dx, dz));
      });
      return d;
    }
    // The land is the top of a hill. This is how far a place lies beyond its uneven edge (negative = on the hill).
    const CORNER = 11;
    const beyond = (x, z) => {
      const side = Math.max(box3.left - reach - x, x - box3.right - reach);
      const back = (box3.back - 3.5 - z) * 1.1;
      // Phone: the corners of the hill are round, because they come into view when the reader turns.
      const over = narrow ? Math.min(Math.max(side, back) + CORNER, 0) + Math.hypot(Math.max(side + CORNER, 0), Math.max(back + CORNER, 0)) - CORNER : Math.max(side, back);
      return (cloudy(x * 0.11 + 9, z * 0.11) - 0.5) * 9 + over;
    };
    // There it falls away, so its edge is a clear line in front of the valley.
    const drop = (x, z) => 0.09 * Math.max(0, beyond(x, z) + 2.5) ** 2;
    // A pond beside the road, frozen in winter. This is the distance to its shore (negative = in the water).
    const pond = narrow
      ? { x: spots[0].plot.x + 2, z: spots[0].road.z + 4.6, wide: 3.3, deep: 2.1, bays: 1.5 }
      : { x: box3.left - 6.4, z: mix(box3.front, box3.back, 0.42), wide: 7.4, deep: 4.3, bays: 3.4 };
    function shore(x, z) {
      const u = (x - pond.x) / pond.wide;
      const v = (z - pond.z) / pond.deep;
      const r = Math.hypot(u, v) || 0.001;
      const bays = (cloudy(x * 0.23 + 31, z * 0.23 + 8, 3) - 0.5) * pond.bays;
      return (r - 1) * Math.hypot(x - pond.x, z - pond.z) / r + bays;
    }
    function height(x, z, free) {
      const bank = shore(x, z);
      const open = ramp(0.4, 6, free) * ramp(0.2, 5, bank);
      const behind = ramp(1, 16, box3.back - z + 2);
      const roll = noise(x * 0.13, z * 0.13) * 1.5 + noise(x * 0.34 + 5, z * 0.34) * 0.4;
      return open * (roll * 0.75 + behind * (1.2 + noise(x * 0.1 + 3, z * 0.1) * 4.5)) - drop(x, z) - 0.75 * (1 - ramp(-1.6, 0.9, bank));
    }

    /* Woods, shrubs and flowers. Tall trees stay beside and behind the road. */
    const plants = [];
    const places = new Map();              // what stands where, to keep a distance
    const around = (x, z, r, test) => {
      for (let i = Math.floor((x - r) / 3); i <= Math.floor((x + r) / 3); i += 1) {
        for (let j = Math.floor((z - r) / 3); j <= Math.floor((z + r) / 3); j += 1) {
          if ((places.get(`${i},${j}`) || []).some(test)) return true;
        }
      }
      return false;
    };
    const one = (list) => list[Math.floor(random() * list.length)];
    function sow(kind, x, z, y, tall, strength, leaves, light) {
      const warm = (random() - 0.5) * now.tint;
      const bright = light * (0.9 + random() * 0.2);
      const p = {
        kind, x, y, z, height: tall, crown: (kind.box[0] / kind.box[1]) * tall,
        phase: random() * 100,                                     // every plant has its own rhythm,
        speed: (1.35 + random() * 1.3) / Math.sqrt(tall / 2.6),    // small ones swing faster,
        bend: (0.05 + random() * 0.08) * strength,                 // and some bend more than others
        leaves: (0.0045 + random() * 0.0055) * leaves,
        tone: [bright * (1 + warm), bright * (1 + warm * 0.35), bright * (1 - warm * 0.6)],
      };
      plants.push(p);
      return p;
    }

    const wanted = narrow ? 420 : 1450 * stretch;
    for (let k = 0, done = 0; k < 30000 * stretch && done < wanted; k += 1) {
      const x = mix(box3.left - reach, box3.right + reach, random());
      const z = mix(box3.front + (narrow ? 1 : 16), box3.back - 11, random() ** 0.9);
      const rim = narrow ? 0.2 : 3.2;
      const behind = z < box3.back - 1.8;
      const inside = x > box3.left + rim && x < box3.right - rim && !behind;
      const beside = ramp(0, 9, Math.max(box3.left - x, x - box3.right));
      const wood = cloudy(x * 0.13 + 60, z * 0.13 + 3, 3) + beside * 0.05 + (behind ? 0.09 : 0);    // trees stand in groups
      if (inside || random() > ramp(0.42, 0.56, wood) || beyond(x, z) > 3.5) continue;
      const kind = one(cloudy(x * 0.09, z * 0.09 + 30, 2) + (random() - 0.5) * 0.36 > 0.5 ? PLANTS.pine : PLANTS.leaf);
      const tall = kind.tall * (0.62 + random() * 0.62 + (random() < 0.12 ? 0.2 : 0)) * (behind ? 0.85 : 1) * (narrow ? 0.85 : 1);
      const crown = (kind.box[0] / kind.box[1]) * tall;
      if (clearance(x, z) < 0.55 + crown || clearance(x, z - tall * 0.7) < crown * 0.5 || clearance(x, z - tall * 1.25) < crown * 0.3) continue;
      if (shore(x, z) < 0.5 + crown * 0.4 || shore(x, z - tall * 0.9) < 0) continue;      // the pond stays in view
      if (around(x, z, 3, (t) => Math.hypot(t.x - x, t.z - z) < 0.62 * (crown + t.crown))) continue;
      const p = sow(kind, x, z, height(x, z, clearance(x, z)) - 0.06, tall, PLANTS.pine.includes(kind) ? 0.72 : 1, PLANTS.pine.includes(kind) ? 0.55 : 1, 1);
      const key = `${Math.floor(x / 3)},${Math.floor(z / 3)}`;
      places.set(key, [...(places.get(key) || []), p]);
      done += 1;
    }
    // Inside a wood the lower parts of the trees are dark.
    plants.forEach((p) => {
      let crowd = 0;
      around(p.x, p.z, 3.2, (t) => {
        if (t !== p && Math.hypot(t.x - p.x - SUN[0] * 1.4, t.z - p.z - SUN[2] * 1.4) < 2.4) crowd += 1;
        return false;
      });
      p.shade = mix(0.95, now.wood, Math.min(1, crowd / 4));
    });
    const trees = plants.slice();

    for (let k = 0, done = 0; k < 1500 && done < (narrow ? 40 : 110); k += 1) {
      const x = mix(box3.left - 14, box3.right + 14, random());
      const z = mix(box3.front + 9, box3.back - 5, random());
      const free = clearance(x, z);
      if (free < 0.45 || shore(x, z) < 0.3 || beyond(x, z) > 1 || cloudy(x * 0.2 + 80, z * 0.2, 3) < 0.51) continue;
      sow(one(PLANTS.shrub), x, z, height(x, z, free) - 0.06, 0.45 + random() * 0.55, 0.55, 0.8, 1);
      done += 1;
    }
    // Wild flowers and other small things of the season stand in groups along the road.
    for (let k = 0, done = 0; k < 9000 && done < now.clumps * (narrow ? 0.5 : 1); k += 1) {
      const x = mix(box3.left - 8, box3.right + 8, random());
      const z = mix(box3.front + 7, box3.back - 3, random());
      const free = clearance(x, z);
      const patch = cloudy(x * 0.33 + 20, z * 0.33 + 50, 3);
      if (free < 0.12 || shore(x, z) < 0.15 || beyond(x, z) > 0 || random() > ramp(0.5, 0.62, patch)) continue;
      if (spots.some(({ plot }) => Math.abs(plot.x - x) < 2.6 && z > plot.z && z < plot.z + 3.4)) continue;      // the plates stay in view
      const kind = PLANTS.clump[Math.floor((cloudy(x * 0.16 + 7, z * 0.16, 2) * 1.6 + random() * 0.55 - 0.55) * 4 + 4) % 4];
      sow(kind, x, z, height(x, z, free) - 0.05, 0.3 + random() * 0.18, 0.8, 0.8, 1);
      done += 1;
    }

    // Meadow: the picture of the season, with large soft changes of tone and the shade under the trees on top.
    const wide = box3.right - box3.left + 2 * reach + 16;
    const deep = box3.front - box3.back + 68;
    const land = new THREE.PlaneGeometry(wide, deep, narrow ? 150 : Math.round(320 * stretch), 220);
    land.rotateX(-Math.PI / 2);
    land.translate(midX, 0, (box3.front + 38 + box3.back - 30) / 2);
    const pos = land.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const white = season === 'winter' ? 0.35 : 1;          // snow has only faint patches
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const free = clearance(x, z);
      const y = height(x, z, free);
      pos.setY(i, y - 0.05);
      const patch = (cloudy(x * 0.09 + 4, z * 0.09, 4) - 0.5) * white;
      const dry = ramp(0.5, 0.76, cloudy(x * 0.05 + 40, z * 0.05 + 7, 3)) * white;
      const wet = 1 - ramp(-0.4, 0.5, shore(x, z)) * 0.45 - 0.55;      // the shore is damp and dark
      const light = (0.97 + patch * 0.42 + Math.max(0, y) * 0.012 * white) * (1 - wet * white);
      colors.set([light * (1 + dry * 0.12), light * (1 + dry * 0.02), light * (1 - dry * 0.1)], i * 3);
    }
    // Every tree darkens the ground around its trunk.
    const cols = land.parameters.widthSegments + 1;
    const stepX = wide / (cols - 1);
    const stepZ = deep / land.parameters.heightSegments;
    const x0 = pos.getX(0);
    const z0 = pos.getZ(0);
    trees.forEach((t) => {
      const r = t.crown * 1.25;
      for (let i = Math.max(0, Math.ceil((t.x - r - x0) / stepX)); i <= Math.min(cols - 1, (t.x + r - x0) / stepX); i += 1) {
        for (let j = Math.max(0, Math.ceil((t.z - r - z0) / stepZ)); j <= Math.min(land.parameters.heightSegments, (t.z + r - z0) / stepZ); j += 1) {
          const q = (j * cols + i) * 3;
          const dark = 1 - 0.3 * (1 - ramp(0.15, 1, Math.hypot(x0 + i * stepX - t.x, z0 + j * stepZ - t.z) / r));
          colors[q] *= dark;
          colors[q + 1] *= dark;
          colors[q + 2] *= mix(dark, 1, 0.15);
        }
      }
    });
    land.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    land.computeVertexNormals();
    const ground = mesh(land, nature.land, scene);
    ground.castShadow = false;
    const surface = new THREE.PlaneGeometry(pond.wide * 2 + 8, pond.deep * 2 + 6, 60, 40).rotateX(-Math.PI / 2).translate(pond.x, -0.2, pond.z);
    const at = surface.attributes.position;
    const edges = Array.from({ length: at.count }, (_, i) => {
      const [x, z] = [at.getX(i), at.getZ(i)];
      let far = 0;                       // how far the water reaches behind this place
      while (far < 6 && shore(x, z - far) < 0) far += 0.25;
      return [-shore(x, z), far];
    });
    surface.setAttribute('shore', new THREE.Float32BufferAttribute(edges.flat(), 2));
    const water = mesh(surface, nature.water, scene);
    water.castShadow = false;
    water.renderOrder = -3;

    // A strip along a list of points. across: [place from -1 (left edge) to 1 (right edge), height] of its cross-section.
    // The height can change along the way. long: its length, if it gets the dashed line in the middle.
    const FLAT = [[-1, 0], [0, 0], [1, 0]];
    function strip(points, width, y, material, order, { across = FLAT, rise = () => 1, long = 0 } = {}) {
      const n = points.length;
      const w = across.length;
      const p = [];
      const rim = [];
      const mark = [];
      const index = [];
      points.forEach((q, i) => {
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(n - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const nx = -(b.z - a.z) / len;
        const nz = (b.x - a.x) / len;
        across.forEach(([side, up], k) => {
          const x = q.x + (nx * side * width) / 2;
          const z = q.z + (nz * side * width) / 2;
          p.push(x, y + up * rise(x, z) - drop(x, z), z);
          rim.push(((1 - Math.abs(side)) * width) / 2);
          mark.push(long ? (side * width) / 2 : 9, (i / (n - 1)) * long);
          if (i < n - 1 && k < w - 1) index.push(i * w + k, i * w + k + 1, (i + 1) * w + k, i * w + k + 1, (i + 1) * w + k + 1, (i + 1) * w + k);
        });
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('rim', new THREE.Float32BufferAttribute(rim, 1));
      g.setAttribute('mark', new THREE.Float32BufferAttribute(mark, 2));
      g.setIndex(index);
      g.computeVertexNormals();
      const s = mesh(g, material, scene);
      s.castShadow = false;
      s.renderOrder = order;
    }
    // In winter the plough has left low banks of snow along the road, open at every branch.
    const SNOWBANK = [[-1, 0], [-0.88, 0.07], [-0.78, 0.17], [-0.68, 0.19], [-0.58, 0.05], [-0.5, 0], [0.5, 0], [0.58, 0.05], [0.68, 0.19], [0.78, 0.17], [0.88, 0.07], [1, 0]];
    const bank = (x, z) => {
      let gap = Infinity;
      spots.forEach(({ road, plot }) => {
        const along = narrow ? Math.abs(z - road.z) : Math.abs(x - road.x);
        const side = narrow ? (x - road.x) * Math.sign(plot.x - road.x) : road.z - z;
        if (side > 0 && side < 3) gap = Math.min(gap, along);
      });
      return ramp(0.55, 1.1, gap) * (0.45 + noise(x * 1.3, z * 1.3) * 0.7 + noise(x * 4.1, z * 4.1) * 0.25);
    };
    const snowy = season === 'winter';
    strip(path, ROAD + (snowy ? 1.9 : 1.1), 0, nature.verge, -2, snowy ? { across: SNOWBANK, rise: bank } : {});
    strip(path, ROAD + 0.08, 0.02, nature.asphalt, -1, { long: length });

    /* One branch, house and sign per paper */
    // The picture on a sign covers its whole front.
    function pictured(w, h, r) {
      const shape = block(w, h, 0.14, r);
      const { uv: spread, position } = shape.attributes;
      for (let i = 0; i < spread.count; i += 1) spread.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
      return shape;
    }
    // Its front, which can be washed out (wash: 1 = full colour, lower = paler) and lie in the haze (far: 0 = not at all).
    function front(picture, wash, far) {
      const face = new THREE.MeshBasicMaterial({ map: picture, toneMapped: false });
      face.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { wash, far, pale: { value: PALE }, haze: { value: HAZE } });
        shader.fragmentShader = `uniform float wash;\nuniform float far;\nuniform vec3 pale;\nuniform vec3 haze;\n${shader.fragmentShader}`
          .replace('#include <map_fragment>', `#include <map_fragment>
            diffuseColor.rgb = pow(mix(pow(diffuseColor.rgb, vec3(0.4545)), haze, far), vec3(2.2));
            diffuseColor.rgb = mix(pale, diffuseColor.rgb, wash);`);
      };
      return face;
    }
    const board = pictured(SIGN_W, SIGN_H, SIGN_ROUND);
    const walls = block(1.5, 0.95, 1.05, 0.2, 0.08);
    const roof = rounded([[-1.02, 0], [1.02, 0], [0, 0.84]], 1.4, 0.3, 0.1);
    const entrance = block(0.34, 0.6, 0.06, 0.16);
    const pane = block(0.28, 0.28, 0.06, 0.12);
    const signs = [];
    papers.forEach((paper, i) => {
      const { road, plot } = spots[i];
      const area = areas[paper.area];
      const color = area ? paint(area.color) : mats.stone;
      if (area) color.color.multiplyScalar(0.78);      // sunlight lifts it back to the sign's tone
      const door = narrow
        ? new THREE.Vector3(plot.x + Math.sign(plot.x) * 0.5, 0, road.z)
        : new THREE.Vector3(plot.x, 0, plot.z + 0.5);
      const lane = Array.from({ length: 15 }, (_, j) => road.clone().lerp(door, j / 14));
      strip(lane, 1.5, 0.005, nature.verge, -1.9);         // after the road side, which shows through its soft edge
      strip(lane, 0.84, 0.018, nature.asphalt, -1.5);      // before the road, so the road's soft edge lies on top

      const g = new THREE.Group();
      g.position.copy(plot);
      g.userData.paper = i;
      scene.add(g);
      const house = new THREE.Group();
      house.scale.setScalar(narrow ? 0.72 : 1);
      g.add(house);
      mesh(walls, mats.wall, house, 0, 0.425, 0);
      mesh(roof, color, house, 0, 0.78, 0);
      mesh(entrance, color, house, 0, 0.27, 0.52);
      mesh(pane, mats.glass, house, -0.46, 0.46, 0.52);
      mesh(pane, mats.glass, house, 0.46, 0.46, 0.52);
      const k = house.scale.x;
      [[-1.2, 0.35, 0.5], [1.22, 0.3, 0.46], [1.66, 0.45, 0.36], [-1.62, 0.2, 0.4]].forEach(([x, z, tall]) => {
        sow(one(PLANTS.shrub), plot.x + x * k, plot.z + z * k, -0.05, tall * k * (0.85 + random() * 0.3), 0.5, 0.8, 1);
      });
      [[-0.98, 0.84], [1.02, 0.8], [-1.4, 0.68], [1.46, 0.74]].forEach(([x, z], j) => {      // a few flowers in front
        sow(PLANTS.clump[(i * 2 + (j > 1 ? 1 : 0)) % 4], plot.x + x * k, plot.z + z * k, -0.05, (0.36 + random() * 0.14) * k, 0.8, 0.8, 1);
      });
      if (season === 'autumn') {
        [[0.44, 0.8, 0.19], [0.76, 0.92, 0.13], [-0.47, 0.82, 0.15]].forEach(([x, z, size]) => {
          const m = mesh(pumpkin, mats.pumpkin, house, x, size * 0.7, z);
          m.rotation.y = random() * 6.28;
          m.scale.setScalar(size * (0.9 + random() * 0.25));
        });
      }

      // The board hangs on two posts and turns to the reader (see placeSigns).
      const low = narrow ? 1.05 : 1.45;
      const back = narrow ? -0.6 : -0.8;
      const sign = new THREE.Group();
      sign.position.set(0, low, back);
      g.add(sign);
      const wash = { value: 1 };
      const far = { value: 0 };
      mesh(board, [front(signTextures[i], wash, far), color], sign, 0, SIGN_H / 2, 0);
      sign.userData = { lit: shown(paper) ? 1 : 0, wash, far, paints: area ? [color] : [], full: color.color.clone() };
      const posts = new THREE.Group();
      g.add(posts);
      [-1.5, 1.5].forEach((x) => mesh(new THREE.CylinderGeometry(0.07, 0.07, low + 0.06, 12), mats.post, posts, x, (low + 0.06) / 2, back - 0.05));
      sign.userData.posts = posts;
      signs.push(sign);

      // The plate stands in front of the house and turns with the sign.
      if (plates[i]) {
        const { map: name, w, h } = plates[i];
        const plate = new THREE.Group();
        plate.position.set(0, 0.06, narrow ? 1.12 : 1.62);
        g.add(plate);
        mesh(pictured(w, h, PLATE_ROUND), [front(name, wash, far), color], plate, 0, h / 2, 0);
        sign.userData.plate = plate;
        if (snowy) mesh(snowOn(w, h, PLATE_ROUND, 0.06, i), snow, plate, 0, 0, 0);
      }
      if (snowy) {
        mesh(snowRoof, snow, house, 0, 0.78, 0);
        mesh(icicles(1.9, 13, 0.36, i), ice, house, 0, 0.8, 0.7);
        mesh(snowOn(SIGN_W, SIGN_H, SIGN_ROUND, 0.13, i + 50), snow, sign, 0, 0, 0);
        mesh(icicles(3.6, 17, 0.6, i + 20), ice, sign, 0, 0.02, 0);
      }

      const hit = new THREE.Mesh(box(SIGN_W, SIGN_H + low + 0.4, 1.8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(0, (SIGN_H + low) / 2, back + 0.5);
      posts.add(hit);                                         // folds away together with the sign (see placeSigns)
    });
    const wood = nature.plant(plants);
    scene.add(wood);

    // Blades of grass, only up close.
    const upClose = [];
    const room = Math.round((narrow ? 9000 : 26000) * now.tufts);
    if (room) {
      const blades = [];
      for (let k = 0; k < room; k += 1) {
        const x = mix(box3.left - 11, box3.right + 11, random());
        const z = mix(box3.front + 6, box3.back - 4, random());
        const free = clearance(x, z);
        if (free < 0.1 || shore(x, z) < 0.1 || beyond(x, z) > 0) continue;
        blades.push({ x, z, y: height(x, z, free) - 0.06, size: (0.65 + random() * 0.8) * mix(0.6, 1, ramp(0.05, 0.6, free)) });
      }
      const tufts = new THREE.InstancedMesh(tuft, nature.blade, blades.length);
      const tone = new THREE.Color();
      const helper = new THREE.Object3D();
      blades.forEach((t, i) => {
        helper.position.set(t.x, t.y, t.z);
        helper.rotation.set(0, random() * 6.28, 0);
        helper.scale.setScalar(t.size);
        helper.updateMatrix();
        tufts.setMatrixAt(i, helper.matrix);
        const light = 0.85 + random() * 0.5;
        const warm = (random() - 0.4) * 0.2;
        tufts.setColorAt(i, tone.setRGB(...nature.grass.map((v, j) => v * light * (1 + warm * [1, 0.45, -0.5][j]))));
      });
      tufts.receiveShadow = true;
      scene.add(tufts);
      upClose.push(tufts);
    }

    /* The figure */
    const { me, legs, arms, flow, top } = pigHero(season);
    scene.add(me);
    // What it rides on long trips. Dogs and trailers follow the road on their own.
    const ride = createRide(season, { THREE, block, rounded, merge, knit, snow, pumpkin });
    ride.parts = [{ group: ride.body, ahead: 0 }, ...ride.others];
    [me, ...ride.parts.map(({ group }) => group)].forEach((o) => { o.rotation.order = 'YXZ'; });      // first tilt, then turn
    scene.add(...ride.parts.map(({ group }) => group));
    const smoke = (ride.puffs ? [0, 1, 2, 3] : []).map(() => {
      const puff = mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: ride.puffs.color, roughness: 1, transparent: true }), scene);
      puff.castShadow = false;
      return puff;
    });

    // Its portrait on a pin above it.
    const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: portrait, transparent: true, depthTest: false, fog: false, toneMapped: false }));
    pin.renderOrder = 5;
    pin.center.set(0.5, 0);
    scene.add(pin);

    return { narrow, plan, spots, stand, startAt, scene, sun, signs, me, legs, arms, flow, top, ride, smoke, pin, box3, wood, upClose, mapEye: new THREE.Vector3(), mapLook: new THREE.Vector3() };
  }

  /* ---------- Cameras ---------- */
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const spin = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  // Up close: at least so wide that the figure and the house fit into a slim picture.
  const nearView = () => Math.max(50, 2 * THREE.MathUtils.radToDeg(Math.atan((world.narrow ? 0.38 : 0.55) / camera.aspect)));

  // Sideways step of the camera, so road and house are both in the picture.
  const lean = (i) => (i < 0 ? 0 : (world.spots[i].plot.x - world.spots[i].road.x) * (world.narrow ? 0.6 : 0.73));
  const sideways = () => (walk ? mix(walk.leanFrom, walk.leanTo, smooth(walk.t)) : lean(current));
  // On a ride it steps back to show more of the road: 0 = not at all, 1 = as far as it goes.
  const underWay = (end = 2.6) => (walk.drive ? smooth(clamp01(walk.t * 2.6)) * smooth(clamp01((1 - walk.t) * end)) : 0);
  const stillOld = () => 1 - smooth(clamp01(walk.t * 2.2));      // what is left of the trip before this one
  function stepBack() {
    return walk ? 1 - (1 - underWay()) * (1 - walk.back * stillOld()) : 0;
  }
  // It looks this far ahead along the road: at rest to the next branch, on a ride to where it goes.
  function lookAhead() {
    const { stand, ride } = world;
    if (!walk) return stand;
    const far = walk.to - walk.from;
    const goal = (stand + ride.reach) * Math.sign(far);
    // On a short trip back it turns to the branch early, or the view would slide past it and return.
    const end = Math.min(2.6, Math.sqrt(Math.abs(far / (goal - stand || 1))));
    return mix(mix(stand, goal, underWay(end)), walk.ahead, stillOld());
  }

  function placeCamera() {
    const { plan, mapEye, mapLook } = world;
    const p = plan.at(here + lookAhead());
    const side = sideways();
    if (world.narrow) eye.set(p.x + side, 7, p.z + 10.5);
    else eye.set(p.x + side, 4.5, p.z + 5.7);
    look.set(p.x + side, world.narrow ? 1.4 : 1.1, p.z - 2.6);
    const back = stepBack();
    eye.y += 3.4 * back;
    eye.z += (world.narrow ? 3.6 : 3.6 + room) * back;
    const m = smooth(map);
    world.upClose.forEach((o) => { o.visible = map < 0.7; });   // too small to see from far away
    world.wood.userData.sort(yaw);
    eye.lerp(mapEye, m);
    look.lerp(mapLook, m);
    camera.fov = mix(nearView(), MAP_VIEW, smooth(Math.sqrt(m)));      // starts and ends gently
    if (yaw) {
      spin.subVectors(eye, look).applyAxisAngle(UP, yaw);
      eye.addVectors(look, spin);
    }
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const { fog } = world.scene;             // clear air: only the far end of the land turns a little blue
    fog.near = mix(26, 600, m);
    fog.far = mix(230, 1200, m);
    nature.shared.hazeRange.value.set(fog.near, fog.far);
    nature.shared.breeze.value = mix(0.75, 1.35, m);       // trees look larger up close, so they bend less there
    // The mountains stand behind the far end of the land, wherever that is in the picture.
    const end = ((1 - spot.set(look.x, 0, world.box3.back - 4).project(camera).y) / 2) * canvas[1];
    nature.placePeaks(end, m, eye.x * 4 * (1 - m) + yaw * 200);
  }

  // Signs turn towards the reader and look equally large from far away. Their colours depend on labels and distance.
  function placeSigns() {
    const m = smooth(map);
    const base = camera.position.distanceTo(spot.set(0, 2, -3));
    world.signs.forEach((sign, i) => {
      sign.getWorldPosition(spot);
      const dx = camera.position.x - spot.x;
      const dz = camera.position.z - spot.z;
      const away = Math.hypot(dx, dz);
      sign.rotation.set(-Math.atan2(camera.position.y - spot.y - 1, away) * 0.95, Math.max(-0.5, Math.min(0.5, Math.atan2(dx, dz))) * mix(0.6, 0.15, m), 0, 'YXZ');
      sign.scale.setScalar(mix(1, camera.position.distanceTo(spot) / base, m));
      const { plate, posts, lit: chosen, wash, far, paints, full } = sign.userData;
      // Signs that do not fit the chosen labels are pale. Up close the rows behind lie in a light haze.
      wash.value = mix(0.2, 1, chosen);
      far.value = 0.42 * clamp01((camera.position.distanceTo(spot) - 13) / 26) * (1 - m);
      paints.forEach(({ color }) => color.copyLinearToSRGB(full).lerp(HAZE, far.value).convertSRGBToLinear().lerp(PALE, 1 - wash.value));
      if (world.narrow) {
        // Phone: a sign the figure has passed folds away, or it would hide the next house.
        const passed = (here + world.stand - world.spots[i].at) / grow(world.spots[i].road.z);
        const left = Math.max(0.001, mix(1 - ramp(3.9, 5.9, passed), 1, m));
        sign.scale.multiplyScalar(left);
        posts.scale.setScalar(left);
      }
      if (plate) {
        plate.rotation.copy(sign.rotation);
        plate.scale.copy(sign.scale).multiplyScalar(mix(0.66, 1, m));   // up close it leaves room for the figure
      }
    });
  }

  // Find the closest camera from which every sign fits, with room for the mountains.
  function fitMap() {
    const { spots, mapEye, mapLook, narrow } = world;
    const top = narrow ? 0.84 : 0.68;
    const bottom = -0.8;
    const wide = 0.93;
    const marks = [];
    spots.forEach(({ road, plot }) => {
      const g = grow(plot.z);
      [-1, 1].forEach((k) => {
        marks.push(new THREE.Vector3(plot.x + (k * SIGN_W * g) / 2, 1.2 + SIGN_H * g * 0.78, plot.z - 0.8 - SIGN_H * g * 0.62));
      });
      marks.push(new THREE.Vector3(road.x, 0, road.z + 1.2));
    });
    if (!narrow) world.plan.path.forEach((p, i) => { if (i % 12 === 0 && p.z < 0.6 && p.z > world.box3.back) marks.push(p); });
    const begin = world.plan.at(world.startAt);
    marks.push(new THREE.Vector3(begin.x - (narrow ? 0 : 2.6), 0, begin.z));
    const toEye = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
    const v = new THREE.Vector3();
    camera.fov = MAP_VIEW;
    camera.clearViewOffset();      // the road is fitted into the part below the text
    mapLook.set(0, 0, (world.box3.front + world.box3.back) / 2);
    for (let distance = 40; distance < 320; distance += 2) {
      let ok = false;
      for (let k = 0; k < 4; k += 1) {
        camera.position.copy(toEye).multiplyScalar(distance).add(mapLook);
        camera.lookAt(mapLook);
        camera.updateMatrixWorld();
        const b = { l: 9, r: -9, t: -9, b: 9 };
        marks.forEach((q) => {
          v.copy(q).project(camera);
          b.l = Math.min(b.l, v.x);
          b.r = Math.max(b.r, v.x);
          b.t = Math.max(b.t, v.y);
          b.b = Math.min(b.b, v.y);
        });
        const half = distance * Math.tan(THREE.MathUtils.degToRad(MAP_VIEW / 2));
        ok = b.r - b.l < 2 * wide && b.t - b.b < top - bottom;
        mapLook.x += ((b.l + b.r) / 2) * half * camera.aspect;
        mapLook.z -= (((b.t + b.b) / 2 - (top + bottom) / 2) * half) / Math.sin(PITCH);
      }
      if (ok) {
        mapEye.copy(toEye).multiplyScalar(distance).add(mapLook);
        return;
      }
    }
  }

  // 0 = on foot, 1 = on the ride of the season (slightly more while it pops up).
  function riding() {
    if (!walk || !walk.drive) return 0;
    const t = clamp01(Math.min(walk.mounted ? 1 : walk.t / 0.09, (1 - walk.t) / 0.07));
    return t * (1 + 0.35 * Math.sin(t * Math.PI));
  }

  const heading = () => Math.sign(walk.to - walk.from) || 1;      // 1 = towards the newest paper, -1 = back
  function course(place) {                                         // the direction of travel there
    const t = world.plan.along(place);
    return Math.atan2(t.x * heading(), t.z * heading());
  }

  function placeFigure() {
    const { plan, me, legs, arms, flow, top, ride, smoke, pin } = world;
    const on = riding();
    const up = Math.min(1, on);
    const p = plan.at(here);
    me.position.set(p.x, 0.03 + Math.abs(Math.sin(here * 2.6)) * 0.06 * stride, p.z);
    me.rotation.set(0, facing, 0);
    [...legs, ...arms].forEach((limb) => {
      limb.rotation.set(0, 0, 0);
      limb.scale.setScalar(1);
      limb.visible = true;
    });
    const swing = Math.sin(here * 2.6) * 0.75 * stride;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    arms[0].rotation.x = -swing * 0.8;
    arms[1].rotation.x = swing * 0.8;
    const left = Math.sin(facing) < 0;      // the sign is on this side
    arms[0].rotation.z = left ? -1.9 * pose : 0;
    arms[1].rotation.z = left ? 0 : 1.9 * pose;

    // Long trips: the ride pops up, the figure gets on, and the car leaves small puffs of smoke.
    // The ride is already in the first picture, too small to be seen, so that the first trip starts without a pause.
    if (!world.drawn) ride.parts.forEach(({ group }) => { group.position.copy(p); group.scale.setScalar(0.001); });
    ride.parts.forEach(({ group }) => { group.visible = on > 0 || !world.drawn; });
    world.drawn = true;
    smoke.forEach((puff) => { puff.visible = on > 0.9; });
    if (on > 0) {
      const way = heading();
      // Dogs and trailers follow the road and grow with the ride, as one toy.
      ride.parts.forEach(({ group, ahead }) => {
        const at = here + way * ahead;
        group.position.copy(plan.at(at)).sub(p).multiplyScalar(on).applyAxisAngle(group.up, walk.swing).add(p).setY(0.03);
        group.rotation.y = ahead ? course(at) + walk.swing : facing;
        group.scale.setScalar(on);
      });
      me.position.y = 0.03 + ride.seat * up;
      ride.move({ up, far: here * way, time: last / 1000, pace: speed, me, legs, arms });
      smoke.forEach((puff, i) => {
        const { back, high, rise, size, grows, dense } = ride.puffs;
        const age = (here * 0.55 + i / smoke.length) % 1;
        const old = way > 0 ? age : 1 - age;
        const q = plan.at(here - way * (back + old * 1.5));
        puff.position.set(q.x, high + old * rise, q.z);
        puff.scale.setScalar(size + old * grows);
        puff.material.opacity = dense * (1 - old) * up;
      });
    }
    const size = mix(world.narrow ? 1.05 : 0.88, 1.9 * grow(p.z), smooth(map));
    pin.scale.set(size, size * (304 / 256), 1);
    pin.position.set(p.x, top + ride.seat * up, p.z);
    flow(nature.shared.time.value, facing, on > 0 ? 1 : stride);
  }

  /* ---------- Animation ---------- */
  // The wind blows as long as the road is on the screen, unless the reader prefers a still page.
  let seen = true;
  let busy = false;              // something else than the wind moves
  let tooSlow = false;
  const windy = () => seen && !tooSlow && !calm.matches;
  new IntersectionObserver((entries) => {
    seen = entries[entries.length - 1].isIntersecting;
    tooSlow = false;
    if (seen) wake();
  }).observe(picture);
  calm.addEventListener('change', wake);

  /* A computer that cannot draw 30 pictures per second gets a slightly coarser picture, if that
     helps, and the fine one again once it keeps up. Where the wind would still be jerky it stops:
     a clear still picture is better than a blurred one. */
  let sharp = 1;
  let gaps = [];
  let before = 0;                // usual time between two pictures before the last change
  let settled = false;
  let pause = 8;                 // seconds without wind before the next try
  function keepPace(gap) {
    if (gaps.push(gap) < (gap > 150 ? 12 : 45)) return;
    const usual = gaps.sort((a, b) => a - b)[gaps.length >> 1];
    gaps = [];
    if (usual < 37) {
      before = 0;
      if (usual > 18 || sharp === 1) return;
      sharp = Math.min(1, sharp * 1.25);
      settled = false;
    } else if (usual > 200 || (settled && usual > 120)) {
      tooSlow = true;
      sharp = 1;
      if (pause < 100) setTimeout(() => { tooSlow = false; wake(); }, pause * 1000);      // perhaps it was only busy
      pause *= 3;
    } else if (settled) {
      return;
    } else {
      const helped = !before || usual < before * 0.9;
      settled = !helped || (sharp < 1 && renderer.getPixelRatio() < 1.25);      // never much coarser than the screen
      if (settled && helped) return;
      sharp *= helped ? 0.8 : 1.25;
      before = usual;
    }
    setSharpness();
  }

  const turned = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));      // the same angle, at most half a turn
  const share = (diff, amount) => diff * Math.min(1, amount / Math.max(1, Math.abs(diff)));      // a big turn takes longer
  function turnToward(goal, amount) {
    const diff = turned(goal - facing);
    facing += share(diff, amount);
    return Math.abs(diff) > 0.01;
  }

  let asked = 0;
  let evenPicture = false;
  function frame(now) {
    queued = false;
    const gap = now - asked;
    asked = now;
    if (!busy && windy() && now - last < 28) {     // 30 pictures per second are enough for the wind
      wake();
      return;
    }
    if (windy()) keepPace(gap);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    busy = false;
    if (windy()) nature.shared.time.value += dt;
    nature.shared.gust.value = Math.max(0, nature.shared.gust.value - dt / 4);

    if (walk) {
      walk.t = clamp01((now - walk.t0) / walk.time);
      const before = here;
      here = mix(walk.from, walk.to, smooth(walk.t)) + walk.push * walk.t * (1 - walk.t) ** 2;
      speed += (Math.min(1, Math.abs(here - before) / dt / 19.5) - speed) * Math.min(1, dt * 12);
      const behind = walk.drive ? world.ride.others.filter(({ ahead }) => ahead < 0) : [];
      const nearer = Math.max(0, ...behind.map(({ group }) => group.position.z - world.me.position.z));
      room += (nearer - room) * Math.min(1, dt * 5);
      turnToward(course(here), dt * 10);
      walk.swing -= share(walk.swing, dt * 10);
      busy = true;
      if (walk.t === 1) walk = null;
    } else if (current >= 0) {
      const { plot } = world.spots[current];
      busy = turnToward(plot.x > world.plan.at(here).x ? 0.45 : -0.45, dt * 8);
    } else {
      busy = turnToward(0.45, 1);
    }

    const raise = walk ? 0 : 1;
    pose += (raise - pose) * Math.min(1, dt * 9);
    if (Math.abs(raise - pose) > 0.01) busy = true;
    else pose = raise;
    // The steps get smaller towards the end, so it stops on both feet.
    const steps = walk && !walk.drive ? smooth(clamp01((1 - walk.t) * 4)) : 0;
    stride = walk || stride > 0.01 ? stride + (steps - stride) * Math.min(1, dt * 14) : 0;

    if (map !== mapGoal) {
      const step = calm.matches ? 1 : dt / 1.4;
      map = mapGoal > map ? Math.min(mapGoal, map + step) : Math.max(mapGoal, map - step);
      busy = true;
    }

    if (home) {
      home.t = calm.matches ? 1 : Math.min(1, home.t + dt / 0.8);
      yaw = home.from * (1 - smooth(home.t));
      if (home.t === 1) home = null;
      busy = true;
    }

    // Signs that do not fit every chosen label turn pale.
    world.signs.forEach(({ userData: sign }, i) => {
      const goal = shown(papers[i]) ? 1 : 0;
      if (sign.lit === goal) return;
      const change = calm.matches ? 1 : dt / 0.35;
      sign.lit = goal > sign.lit ? Math.min(goal, sign.lit + change) : Math.max(goal, sign.lit - change);
      busy = true;
    });

    const onTheWay = calm.matches ? 0 : map !== mapGoal ? 1 : walk ? 0.45 : 0;
    const { moving } = nature.shared;
    if (moving.value !== onTheWay) {
      moving.value = moving.value < onTheWay ? Math.min(onTheWay, moving.value + dt / 0.15) : Math.max(onTheWay, moving.value - dt / 0.4);
      busy = true;
    }

    nature.falling.visible = !calm.matches && !tooSlow;      // in a still picture nothing hangs in the air
    evenPicture = !evenPicture;
    draw(busy || evenPicture || !windy());      // while only the wind moves, every second picture gets new shadows
    if (busy || windy()) wake();
  }

  function draw(shadows) {
    placeFigure();
    placeCamera();
    placeSigns();
    renderer.shadowMap.needsUpdate = shadows;
    renderer.render(world.scene, camera);
  }

  function wake() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }
  renderer.domElement.addEventListener('webglcontextrestored', wake);      // draw again after a reset of the graphics chip

  /* ---------- Paper details under the road ---------- */
  function line(className, html) {
    const p = document.createElement('p');
    if (className) p.className = className;
    p.innerHTML = html;
    panel.appendChild(p);
    return p;
  }

  // What the chosen labels have in common, with a button to every paper.
  function showChoice() {
    const found = papers.map((p, i) => i).filter((i) => shown(papers[i]));
    const names = lit.map((label) => `<b>${label.textContent}</b>`);
    const last = names.pop();
    const all = names.length ? `${names.join(', ')} and ${last}` : last;
    line('', `${found.length} ${found.length === 1 ? 'paper' : 'papers'} ${lit[0].dataset.topic ? 'on' : 'in'} ${all}`);
    const row = line('paper-road__found', '');
    found.forEach((i) => {
      const go = document.createElement('button');
      go.type = 'button';
      go.textContent = papers[i].short;
      go.addEventListener('click', () => goTo(i));
      row.append(go);
    });
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'is-clear';
    clear.textContent = 'Show all papers';
    clear.addEventListener('click', () => {
      light([]);
      showPanel();
      wake();
    });
    row.append(clear);
  }

  const intro = panel.firstElementChild;       // the sentence that is there before the road
  function showPanel() {
    panel.textContent = '';
    button('prev').disabled = step(-1) < 0;
    button('next').disabled = step(1) < 0;
    if (lit.length && mapGoal === 1) {
      showChoice();
      return;
    }
    if (current < 0) {
      panel.append(intro);
      return;
    }
    const p = papers[current];
    const area = areas[p.area];
    const top = line('paper-road__area', `${area ? area.name : data.plain} &middot; ${current + 1} of ${papers.length}`);
    if (area) top.style.color = area.color;
    const link = document.createElement('a');
    link.href = p.url;
    link.textContent = p.title;
    line('paper-road__title', '').appendChild(link);
    line('', p.authors);
    if (p.note) line('paper-road__note', p.note);
    const more = line('', `${p.date} &middot; `);
    const paper = document.createElement('a');
    paper.href = p.paper;
    paper.textContent = 'Read the paper';
    more.appendChild(paper);
    if (p.project) {
      const work = document.createElement('a');
      work.href = p.project;
      work.textContent = 'Project summary';
      more.append(' \u00b7 ', work);
    }
  }

  /* ---------- Moving around ---------- */
  function setMap(on) {
    mapGoal = on ? 1 : 0;
    if (yaw && !drag?.moved) home = { from: yaw, t: 0 };
    tooSlow = false;             // the other view may be easier to draw
    button('map').textContent = on && current >= 0 ? 'Back to the road' : 'See whole road';
    button('map').disabled = on && current < 0;
    wake();
  }

  const FAR = 3;                 // from this many papers away, the figure takes the ride of the season
  const stopAt = (i) => (i < 0 ? world.startAt : world.spots[i].at - world.stand);

  function goTo(index) {
    if (index < 0 || index >= papers.length) return;
    if (!shown(papers[index])) light([]);
    const from = here;
    const to = stopAt(index);
    const leanFrom = sideways();
    const back = stepBack();
    const ahead = lookAhead();
    const mounted = riding() > 0.5;            // already on the ride: stay there
    const passed = world.spots.filter((_, i) => (stopAt(i) - from) * (stopAt(i) - to) < -0.01).length;
    const drive = mounted || passed >= FAR - 1;
    current = index;
    if (calm.matches || Math.abs(to - from) < 0.01) {
      here = to;
      walk = null;
    } else {
      const far = Math.abs(to - from);
      const time = drive ? Math.min(5200, Math.max(mounted ? 1500 : 2600, (far / 13) * 1000)) : Math.min(3800, Math.max(900, (far / 5.5) * 1000));
      // On the way already: keep the pace, if it is in the right direction.
      const pace = walk ? (6 * (walk.to - walk.from) * walk.t * (1 - walk.t) + walk.push * (1 - walk.t) * (1 - 3 * walk.t)) / walk.time : 0;
      const push = pace * (to - from) > 0 ? Math.sign(pace) * Math.min(Math.abs(pace) * time, 2.5 * far) : 0;
      // Dogs and trailers cannot turn round at once: they swing round together with the ride.
      const bend = mounted ? turned(facing - course(here)) - walk.swing : 0;
      walk = { drive, mounted, from, to, leanFrom, leanTo: lean(index), back, ahead, push, swing: 0, t: 0, t0: performance.now(), time };
      if (mounted) walk.swing = turned(facing - course(here)) - bend;
    }
    setMap(false);
    showPanel();
  }

  // The neighbouring paper, within the lit papers; -1 = none.
  function step(way) {
    for (let i = current + way; i >= 0 && i < papers.length; i += way) {
      if (shown(papers[i])) return i;
    }
    return -1;
  }
  const next = () => goTo(step(1));
  const previous = () => goTo(step(-1));

  // Light up the papers that fit every chosen label; all other signs turn pale.
  // Labels in the same row that share no paper with the choice turn pale too.
  const labels = [...root.querySelectorAll('.paper-road__key button')];
  const together = (list) => papers.some((p) => list.every((label) => fits(p, label)));
  function light(chosen) {
    lit = chosen;
    labels.forEach((label) => {
      const on = lit.includes(label);
      const sameRow = lit.length > 0 && label.closest('ul') === lit[0].closest('ul');
      label.setAttribute('aria-pressed', String(on));
      label.classList.toggle('is-pale', sameRow && !on && !together([...lit, label]));
    });
  }
  // Topics add up. A label that shares no paper with the choice starts a new one.
  function choose(label) {
    if (lit.includes(label)) return light(lit.filter((other) => other !== label));
    const more = [...lit, label];
    const add = more.every((other) => other.dataset.topic) && together(more);
    return light(add ? more : [label]);
  }
  labels.forEach((label) => label.addEventListener('click', () => {
    choose(label);
    setMap(true);
    showPanel();
  }));
  button('next').addEventListener('click', next);
  button('prev').addEventListener('click', previous);
  button('map').addEventListener('click', () => {
    setMap(mapGoal === 0);
    showPanel();
  });
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') previous();
    else return;
    e.preventDefault();
  });
  // The frame around the road is only for readers who come with the Tab key, never after a click.
  stage.addEventListener('focus', () => stage.classList.toggle('is-tabbed', stage.matches(':focus-visible')));
  stage.addEventListener('blur', () => stage.classList.remove('is-tabbed'));

  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const view = renderer.domElement;
  // The paper whose sign, house or plate is seen under the pointer, or else the one whose place it is.
  function paperUnder(e) {
    const r = view.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(world.signs.map((sign) => sign.parent), true);
    let found = (hits.find((hit) => hit.object.material.visible !== false) || hits[0])?.object;
    while (found && found.userData.paper === undefined) found = found.parent;
    return found ? found.userData.paper : -1;
  }

  let drag = null;
  view.addEventListener('pointerdown', (e) => {
    // Not with the right button (it opens the menu of the browser) and not with a second finger (it zooms the page).
    drag = e.button || e.ctrlKey || !e.isPrimary ? null : { x: e.clientX, moved: false };
  });
  view.addEventListener('pointermove', (e) => {
    if (!e.buttons) drag = null;                 // let go outside of the picture
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6 && !drag.moved) {
        drag.moved = true;
        drag.yaw = yaw;
        home = null;
        view.setPointerCapture(e.pointerId);
      }
      if (drag.moved) {
        yaw = Math.max(-0.45, Math.min(0.45, drag.yaw - dx * 0.003));
        busy = true;
        wake();
      }
    } else if (e.pointerType === 'mouse') {
      view.style.cursor = paperUnder(e) >= 0 ? 'pointer' : 'grab';
    }
  });
  view.addEventListener('pointerup', (e) => {
    const clicked = drag && !drag.moved;
    drag = null;
    if (!clicked) return;
    const i = paperUnder(e);
    if (i >= 0) goTo(i);
  });
  view.addEventListener('pointercancel', () => { drag = null; });

  /* ---------- Size ---------- */
  const page = root.closest('.page__inner-wrap') || root;
  document.body.classList.add('road-page');     // lifts the text above the picture (see the styles)
  let lastSize = '';
  function clear({ scene, sun }, { backdrop, falling, fade }) {
    scene.remove(backdrop, falling, fade);
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
      if (o.isSkinnedMesh) o.skeleton.dispose();
    });
    sun.dispose();
  }
  function setSharpness() {
    const [wide, tall] = canvas;
    renderer.setPixelRatio(sharp * Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(9000000 / (wide * tall))));
    renderer.setSize(wide, tall, false);
  }
  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const box = stage.getBoundingClientRect();
    const up = Math.round(box.top + window.scrollY);
    const side = Math.round(box.left);
    const wide = document.documentElement.clientWidth;
    const size = [w, h, up, side, wide].join();
    if (size === lastSize) return;
    lastSize = size;
    const narrow = w < 600;
    if (!world || world.narrow !== narrow) {
      if (world) clear(world, nature);
      world = build(narrow, nature);
      walk = null;
      here = stopAt(current);
    }
    // The camera is fitted to the stage; the canvas shows more of the same view around it.
    above = up;
    const tall = above + h + below(wide);
    const whole = document.documentElement.getBoundingClientRect().width;     // to the exact edge of the page
    Object.assign(picture.style, { top: `${-box.top - window.scrollY}px`, left: `${-box.left}px`, width: `${whole}px`, height: `${tall}px` });
    canvas = [wide, tall];
    setSharpness();
    nature.fitSky(wide, tall, above, h, side, narrow);
    camera.aspect = w / h;
    fitMap();
    camera.setViewOffset(w, h, -side, -above, wide, tall);
    if (last) draw(true);        // at once, a canvas of a new size is empty
    wake();
  }
  resize();
  const watcher = new ResizeObserver(resize);
  watcher.observe(stage);
  watcher.observe(page);
  watcher.observe(document.documentElement);
  setMap(true);
  showPanel();

  /* ---------- Another season ---------- */
  // Everything is made ready while the old landscape goes on. Then season.js shows it, or drops it if the visitor
  // has changed their mind.
  async function prepare(season) {
    const fresh = await landscape(season);
    const next = build(world.narrow, fresh);
    await renderer.compileAsync(next.scene, camera);
    for (const t of fresh.pictures) {                 // one after the other, so the wind does not stop
      renderer.initTexture(t);
      await new Promise((done) => { setTimeout(done, 8); });
    }
    const drop = (oldWorld, oldNature) => {
      clear(oldWorld, oldNature);
      oldNature.dispose();
    };
    return {
      show() {
        fresh.shared.time.value = nature.shared.time.value;       // the clouds stay where they are
        fresh.shared.gust.value = 1;
        drop(world, nature);
        nature = fresh;
        world = next;
        PALE.set(nature.now.pale);
        lastSize = '';
        resize();
      },
      drop: () => drop(next, fresh),
    };
  }
  document.addEventListener('season', ({ detail }) => detail.parts.push(prepare(detail.season)));
  // Chosen just before the road was ready, so nobody asked it: it follows on its own.
  new MutationObserver(async () => {
    const season = seasonNow();
    if (season === nature.season) return;
    const { show, drop } = await prepare(season);
    if (season === seasonNow() && season !== nature.season) show();
    else drop();
  }).observe(document.documentElement, { attributeFilter: ['data-season'] });
}
