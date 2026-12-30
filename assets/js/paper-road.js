/* 3D road with all papers. Its landscape is the background of the whole front
   page: sky and mountains behind the text, the road below it.
   A small figure walks a road from the first paper to the newest one.
   Every paper has its own branch, with a house and a sign that always turns to
   the reader. If 3D is not available, the section hides itself and the list
   of papers below it opens instead. */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const root = document.getElementById('paper-road');
if (root) {
  // Give up after 10 seconds, so a blocked library does not leave "Loading" on the page.
  const tooSlow = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('3D library took too long')), 10000);
  });
  Promise.race([import(THREE_URL), tooSlow]).then(start).catch((err) => {
    console.warn('3D road not available:', err);
    root.hidden = true;
    const list = document.getElementById('paper-list');
    if (list) list.open = true;
  });
}

function start(THREE) {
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
  const PALE = new THREE.Color('#b4c49b');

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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const sky = document.createElement('canvas');
  stage.textContent = '';
  const picture = document.createElement('div');   // fades out at its edges (see the styles)
  picture.className = 'paper-road__picture';
  picture.append(sky, renderer.domElement);
  stage.append(picture);
  const camera = new THREE.PerspectiveCamera(MAP_VIEW, 1, 0.5, 500);

  let world = null;              // rebuilt when the page changes between wide and narrow
  let current = -1;              // -1 = before the first paper
  let here = 0;                  // distance walked along the road
  let facing = Math.PI / 2;
  let pose = 1;                  // 1 = one arm up towards the sign, 0 = walking
  let walk = null;
  let map = 1;                   // 1 = whole road, 0 = next to the figure
  let mapGoal = 1;
  let lit = [];                  // the chosen labels: one field, or one or more topics; empty = all papers
  const fits = (p, label) => (label.dataset.topic ? p.topics.includes(label.dataset.topic) : p.area === label.dataset.area);
  const shown = (p) => lit.every((label) => fits(p, label));
  let yaw = 0;                   // turned by dragging
  let last = 0;
  let queued = false;
  let above = 0;                 // height of the page above the road, all sky and mountains
  const BELOW = 250;             // the meadow goes on this far below the road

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
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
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

  // Morning sky and mountain ridges behind the land, paler the further away.
  // The last ridge is so pale that the text can stand on it.
  function paintSky(w, h, tall) {
    seed = 5;
    sky.width = w * 1.5;
    sky.height = h * 1.5;
    const ctx = sky.getContext('2d');
    ctx.scale(1.5, 1.5);
    const air = ctx.createLinearGradient(0, 0, 0, above + tall * 0.2);
    air.addColorStop(0, '#d5e6f2');
    air.addColorStop(0.55, '#e6f0f5');
    air.addColorStop(1, '#f8f4ea');
    ctx.fillStyle = air;
    ctx.fillRect(0, 0, w, h);
    const sunX = w * 0.86;
    const sunY = above * 0.42;
    const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 330);
    sun.addColorStop(0, 'rgba(255, 244, 214, 1)');
    sun.addColorStop(1, 'rgba(255, 244, 214, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    const slim = w < 600 ? 0.35 : 1;
    const ridges = [
      { base: 0.1, tall: Math.min(0.42, (above * 0.75) / tall, (w * 0.5) / tall), color: [207, 221, 231], f: 0.0024, p: 71, right: 1 },
      { base: 0.13, tall: 0.24, color: [186, 206, 219], f: 0.0023, p: 3, right: 0.7 },
      { base: 0.17, tall: 0.17, color: [165, 189, 204], f: 0.0029, p: 17, right: 0.3 },
      { base: 0.21, tall: 0.12, color: [140, 168, 180], f: 0.0039, p: 31, right: 0 },
      { base: 0.25, tall: 0.09, color: [118, 147, 146], f: 0.0056, p: 47, right: 0 },
    ];
    ridges.forEach((ridge) => {
      const { color, f, p } = ridge;
      const base = above + ridge.base * tall;
      const rise = ridge.tall * tall;
      const top = (x) => {
        const sharp = 1 - Math.abs(2 * cloudy(x * f, p, 6) - 1);   // folds the noise into crests
        const free = mix(1, 0.45 + ramp(0.55, 0.92, x / w), ridge.right * slim);   // higher where there is no text
        return base - rise * (0.25 + 0.95 * sharp * sharp) * free;
      };
      const mist = ctx.createLinearGradient(0, base - rise, 0, base + 0.05 * tall);
      mist.addColorStop(0, `rgb(${color})`);
      mist.addColorStop(1, `rgb(${color.map((c) => Math.round(mix(c, 240, 0.72)))})`);
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 1) ctx.lineTo(x, top(x));
      ctx.lineTo(w, h);
      ctx.fill();
    });
    // Thin bands of cloud in the valleys.
    for (let k = 0; k < 46; k += 1) {
      const x = random() * w;
      const y = above + (0.08 + random() * 0.18) * tall;
      const wide = 90 + random() * 240;
      const puff = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      puff.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
      puff.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(wide, 9 + random() * 16);
      ctx.fillStyle = puff;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }

  /* ---------- Grass, leaves and needles, drawn once and used everywhere ---------- */
  function drawNature() {
    seed = 21;
    const grey = (v, a = 1) => `rgba(${Math.round(v * 250)}, ${Math.round(v * 255)}, ${Math.round(v * 225)}, ${a})`;

    const grass = canvasTexture(1024, 1024, (ctx, w) => {
      ctx.fillStyle = '#748f50';
      ctx.fillRect(0, 0, w, w);
      ctx.lineCap = 'round';
      for (let k = 0; k < 42000; k += 1) {
        const x = random() * w;
        const y = random() * w;
        const len = 5 + random() * 11;
        const lean = (random() - 0.5) * 7;
        const l = 28 + random() * 24;
        ctx.strokeStyle = `hsla(${80 + random() * 28}, ${26 + random() * 16}%, ${l}%, 0.5)`;
        ctx.lineWidth = 1 + random() * 1.4;
        // Drawn again on the other side, so the tiles join without a seam.
        [0, x < 20 ? w : x > w - 20 ? -w : null].forEach((dx) => [0, y < 20 ? w : y > w - 20 ? -w : null].forEach((dy) => {
          if (dx === null || dy === null) return;
          ctx.beginPath();
          ctx.moveTo(x + dx, y + dy);
          ctx.lineTo(x + dx + lean, y + dy - len);
          ctx.stroke();
        }));
      }
    });
    const gravel = canvasTexture(256, 256, (ctx, w) => {
      ctx.fillStyle = '#e4e4e4';
      ctx.fillRect(0, 0, w, w);
      for (let k = 0; k < 9000; k += 1) {
        const v = 170 + Math.floor(random() * 85);
        ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.5)`;
        ctx.fillRect(random() * w, random() * w, 1 + random() * 2, 1 + random() * 2);
      }
    });
    [grass, gravel].forEach((t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    });

    const leafPicture = cutOut('#c3c9ac', (ctx, w) => {
      for (let k = 0; k < 230; k += 1) {
        const a = random() * 6.28;
        const d = Math.sqrt(random()) * 104;
        ctx.save();
        ctx.translate(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d);
        ctx.rotate(random() * 6.28);
        ctx.fillStyle = grey(0.68 + random() * 0.32);
        ctx.beginPath();
        ctx.ellipse(0, 0, 9 + random() * 9, 4 + random() * 5, 0, 0, 6.28);
        ctx.fill();
        ctx.restore();
      }
    });
    const needlePicture = cutOut('#b4bba2', (ctx, w) => {
      ctx.lineCap = 'round';
      const twig = (x, y, angle, len, depth) => {
        const ex = x + Math.cos(angle) * len;
        const ey = y + Math.sin(angle) * len;
        for (let k = 0; k < len / 2.2; k += 1) {
          const t = k / (len / 2.2);
          const px = mix(x, ex, t);
          const py = mix(y, ey, t);
          [-1, 1].forEach((side) => {
            const b = angle + side * (0.7 + random() * 0.4);
            const reach = (depth ? 15 : 20) * (1 - t * 0.5);
            ctx.strokeStyle = grey(0.5 + random() * 0.5);
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(b) * reach, py + Math.sin(b) * reach);
            ctx.stroke();
          });
          if (!depth && k % 9 === 4) [-1, 1].forEach((side) => twig(px, py, angle + side * 0.75, 78 * (1 - t * 0.75), 1));
        }
      };
      twig(4, w / 2, 0, 238, 0);
    });

    // One picture for the colour and one for the outline, so leaves have no dark rim.
    function cutOut(fill, draw) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      draw(c.getContext('2d'), 256);
      const paintOn = (back, white) => canvasTexture(256, 256, (ctx, w) => {
        ctx.drawImage(c, 0, 0);
        if (white) {
          ctx.globalCompositeOperation = 'source-in';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, w);
        }
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = back;
        ctx.fillRect(0, 0, w, w);
      });
      const outline = paintOn('#000000', true);
      outline.colorSpace = THREE.NoColorSpace;
      return { map: paintOn(fill, false), alphaMap: outline };
    }

    // Light falls on leaves as on a rounded crown, on both sides of each leaf.
    function foliage(picture) {
      const m = new THREE.MeshStandardMaterial({ ...picture, alphaTest: picture ? 0.4 : 0, vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
          'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
      };
      return m;
    }
    function gather(cards) {
      const g = new THREE.BufferGeometry();
      const flat = (key, size) => g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(cards.flatMap((c) => c[key])), size));
      flat('position', 3);
      flat('normal', 3);
      flat('uv', 2);
      flat('color', 3);
      const index = [];
      cards.forEach((_, i) => index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2));
      g.setIndex(index);
      return g;
    }
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    // A crown of leaf clusters around a few round boughs.
    function crown(boughs, cards, size) {
      const low = Math.min(...boughs.map((b) => b[1] - b[3]));
      const high = Math.max(...boughs.map((b) => b[1] + b[3]));
      const heart = V(0, mix(low, high, 0.35), 0);
      return gather(Array.from({ length: cards }, (_, i) => {
        const b = boughs[i % boughs.length];
        const dir = V(random() * 2 - 1, random() * 1.7 - 0.7, random() * 2 - 1).normalize();
        const c = V(b[0], b[1], b[2]).addScaledVector(dir, b[3] * (0.62 + random() * 0.38));
        const out = dir.clone().add(V(random() - 0.5, random() - 0.5, random() - 0.5)).normalize();
        const right = V(0, 1, 0.01).cross(out).normalize().applyAxisAngle(out, random() * 6.28);
        const up = out.clone().cross(right);
        const half = (size * (0.75 + random() * 0.5)) / 2;
        const card = { position: [], normal: [], uv: [], color: [] };
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([u, v]) => {
          const q = c.clone().addScaledVector(right, u * half).addScaledVector(up, v * half);
          const n = q.clone().sub(heart).normalize();
          const dark = mix(0.58, 1.1, ramp(low, high, q.y)) * mix(0.82, 1, clamp01(q.distanceTo(heart) / (high - low)));
          card.position.push(q.x, q.y, q.z);
          card.normal.push(n.x, n.y, n.z);
          card.uv.push((u + 1) / 2, (v + 1) / 2);
          card.color.push(dark, dark, dark);
        });
        return card;
      }));
    }
    // Pine: rings of drooping branches, shorter towards the top.
    function pineTree() {
      const cards = [];
      const rings = 12;
      for (let r = 0; r < rings; r += 1) {
        const t = r / (rings - 1);
        const y = mix(0.75, 3.35, t);
        const reach = mix(1.05, 0.2, t ** 0.85);
        const count = Math.round(mix(11, 5, t));
        for (let k = 0; k < count; k += 1) {
          const a = ((k + random() * 0.6) / count) * 6.28 + r;
          const dir = V(Math.cos(a), 0, Math.sin(a));
          const side = V(-dir.z, 0, dir.x);
          const long = reach * (0.85 + random() * 0.3);
          const drop = long * (0.42 + random() * 0.2);
          const half = long * 0.46;
          const tilt = (random() - 0.5) * 0.5;
          const card = { position: [], normal: [], uv: [], color: [] };
          [[0, -1], [1, -1], [0, 1], [1, 1]].forEach(([u, v]) => {
            const q = V(0, y + 0.12, 0).addScaledVector(dir, u * long).addScaledVector(side, v * half);
            q.y += -u * drop + v * half * tilt;
            const n = dir.clone().multiplyScalar(0.8).add(V(0, 0.75, 0)).addScaledVector(side, v * 0.3).normalize();
            const dark = mix(0.42, 1.1, u * 0.65 + t * 0.35);
            card.position.push(q.x, q.y, q.z);
            card.normal.push(n.x, n.y, n.z);
            card.uv.push(u, (v + 1) / 2);
            card.color.push(dark, dark, dark);
          });
          cards.push(card);
        }
      }
      return gather(cards);
    }
    // A few blades of grass, darker at the root.
    function tuftOfGrass() {
      const g = new THREE.BufferGeometry();
      const position = [];
      const normal = [];
      const color = [];
      for (let k = 0; k < 6; k += 1) {
        const a = random() * 6.28;
        const x = (random() - 0.5) * 0.16;
        const z = (random() - 0.5) * 0.16;
        const tall = 0.13 + random() * 0.15;
        const lean = 0.03 + random() * 0.09;
        const w = 0.012 + random() * 0.008;
        position.push(x - Math.sin(a) * w, 0, z + Math.cos(a) * w, x + Math.sin(a) * w, 0, z - Math.cos(a) * w, x + Math.cos(a) * lean, tall, z + Math.sin(a) * lean);
        normal.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        color.push(0.6, 0.62, 0.52, 0.6, 0.62, 0.52, 0.98, 1, 0.8);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      return g;
    }
    const pole = (top, foot, tall) => new THREE.CylinderGeometry(top, foot, tall, 8).translate(0, tall / 2, 0);

    return {
      grass,
      gravel,
      leaves: foliage(leafPicture),
      needles: foliage(needlePicture),
      blade: foliage(null),
      crowns: [
        crown([[0, 1.75, 0, 0.72], [0.45, 1.45, 0.2, 0.5], [-0.42, 1.5, -0.15, 0.52], [0.05, 1.4, -0.45, 0.45], [-0.1, 1.35, 0.45, 0.45]], 150, 0.62),
        crown([[0, 1.95, 0, 0.6], [0.3, 1.5, 0.25, 0.55], [-0.35, 1.55, 0.1, 0.5], [0.1, 1.2, -0.35, 0.42]], 130, 0.58),
        crown([[0.1, 1.6, 0, 0.7], [-0.55, 1.4, 0.1, 0.46], [0.6, 1.35, -0.1, 0.46], [0, 1.3, 0.5, 0.46], [0.1, 2.05, -0.1, 0.42]], 150, 0.6),
      ],
      shrub: crown([[0, 0.45, 0, 0.55], [0.4, 0.35, 0.1, 0.4], [-0.38, 0.35, -0.1, 0.42]], 60, 0.55),
      pine: pineTree(),
      trunk: pole(0.06, 0.12, 1.5),
      pineTrunk: pole(0.03, 0.1, 3),
      tuft: tuftOfGrass(),
    };
  }
  const art = drawNature();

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
    return g.translate(0, 0, soft - d / 2);
  }
  const block = (w, h, d, r, soft = 0) => rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, r, soft);

  /* ---------- The walking figure: a little pig hero, dressed like the picture above it ---------- */
  function pigHero() {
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
    return { me, legs, arms };
  }

  /* ---------- Its little open car, for long trips ---------- */
  function pigCar() {
    const paint = (color, roughness = 0.4) => new THREE.MeshStandardMaterial({ color, roughness });
    const body = paint('#f5bd2e');
    const cream = paint('#fff4d8');
    const dark = paint('#2b2a30', 0.8);
    const white = paint('#ffffff', 0.3);
    const pink = paint('#f0909a', 0.6);
    const rosy = paint('#cf5a6a', 0.6);
    const silver = new THREE.MeshStandardMaterial({ color: '#cfd4da', roughness: 0.3, metalness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({ color: '#d8f0fa', roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
    const car = new THREE.Group();
    function part(geometry, material, [x, y, z], [sx, sy, sz] = [1, 1, 1], [rx, ry, rz] = [0, 0, 0], parent = car) {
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
    part(block(1.36, 0.52, 2.5, 0.24, 0.2), body, [0, 0.5, 0]);
    part(ball, body, [0, 0.64, 0.82], [0.6, 0.27, 0.52]);
    part(ball, body, [0, 0.66, -0.84], [0.6, 0.27, 0.46]);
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
      car.add(wheel);
      part(new THREE.CylinderGeometry(0.29, 0.29, 0.22, 32), dark, [0, 0, 0], undefined, [0, 0, Math.PI / 2], wheel);
      part(ball, cream, [k * 0.1, 0, 0], [0.05, 0.18, 0.18], undefined, wheel);
      [0, 1, 2].forEach((i) => {
        const a = (i / 3) * Math.PI * 2;
        part(ball, body, [k * 0.14, Math.cos(a) * 0.1, Math.sin(a) * 0.1], [0.025, 0.04, 0.04], undefined, wheel);
      });
      part(new THREE.TorusGeometry(0.33, 0.07, 10, 24, Math.PI), body, [k * 0.64, 0.31, z], undefined, [0, Math.PI / 2, 0]);
      return wheel;
    });
    return { car, wheels };
  }

  // The picture on the pin above the figure.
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
  });
  const photo = new Image();
  photo.onload = () => {
    const ctx = portrait.image.getContext('2d');
    ctx.beginPath();
    ctx.arc(256, 252, 222, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, 4, 0, 102, 102, 34, 30, 444, 444);   // without the caption
    portrait.needsUpdate = true;
    wake();
  };
  photo.src = data.photo;

  /* ---------- Building the landscape ---------- */
  function build(narrow) {
    const plan = layout(narrow);
    const { spots, path, length } = plan;
    const ROAD = narrow ? 1.45 : 1.9;
    const stand = narrow ? 0.7 : 2.2;      // the figure stops this far before a branch
    const startAt = Math.max(1, spots[0].at - (narrow ? 2.6 : 4.4));
    seed = 7;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#dce9f0', 1, 1000);
    scene.add(new THREE.HemisphereLight('#dcebf5', '#8f9a68', 1.9));
    const sun = new THREE.DirectionalLight('#ffe9c4', 3.1);
    sun.castShadow = true;

    const xs = spots.flatMap((s) => [s.road.x, s.plot.x - 2.6, s.plot.x + 2.6]);
    const box3 = {
      left: Math.min(...xs) - (narrow ? 1 : 5), right: Math.max(...xs) + (narrow ? 1 : 5),
      front: 1.5, back: Math.min(...spots.map((s) => s.plot.z)) - 2,
    };
    const reach = narrow ? 12 : 46;        // land on both sides of the road
    const midX = (box3.left + box3.right) / 2;
    const midZ = (box3.front + box3.back) / 2;
    const span = Math.hypot(box3.right - box3.left, box3.front - box3.back) / 2 + (narrow ? 8 : 22);
    sun.position.set(midX - span * 0.55, span * 1.1, midZ + span * 0.5);
    sun.target.position.set(midX, 0, midZ);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: span * 4 });
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.normalBias = 0.06;
    sun.shadow.intensity = 0.55;
    scene.add(sun, sun.target);

    const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
    const mats = {
      wall: paint('#fbf6e9'), post: paint('#a08d6c'), dash: paint('#f7edcf'),
      navy: paint(NAVY), gold: paint(GOLD), skin: paint('#ecc6a4'), hair: paint('#26211f'),
      dark: paint('#2b3440'), glass: paint('#cfe3ec'), stone: paint('#cdd3d8'),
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
    // How solid the land is: 1 in the middle, dissolving into the mist far out.
    function solid(x, z) {
      const wobble = (cloudy(x * 0.11 + 9, z * 0.11) - 0.5) * 9;
      const out = Math.max(box3.left - reach - x, x - box3.right - reach, z - box3.front - 28, (box3.back - 3.5 - z) * 1.1);
      return 1 - ramp(-2, 6, out + wobble);
    }
    function height(x, z, free) {
      const open = ramp(0.4, 6, free);
      const behind = ramp(1, 16, box3.back - z + 2);
      const roll = noise(x * 0.13, z * 0.13) * 1.5 + noise(x * 0.34 + 5, z * 0.34) * 0.4;
      return open * (roll * 0.75 + behind * (1.2 + noise(x * 0.1 + 3, z * 0.1) * 4.5));
    }

    // Meadow: a drawn grass texture, with large soft changes of tone on top.
    const wide = box3.right - box3.left + 2 * reach + 16;
    const deep = box3.front - box3.back + 68;
    const land = new THREE.PlaneGeometry(wide, deep, narrow ? 120 : 260, 190);
    land.rotateX(-Math.PI / 2);
    land.translate(midX, 0, (box3.front + 38 + box3.back - 30) / 2);
    const pos = land.attributes.position;
    const uv = land.attributes.uv;
    const colors = new Float32Array(pos.count * 4);
    const tone = new THREE.Color();
    const shade = (x, z, free, y) => {
      const patch = cloudy(x * 0.09 + 4, z * 0.09, 4);
      const dry = ramp(0.52, 0.78, cloudy(x * 0.05 + 40, z * 0.05 + 7, 3));
      const worn = 1 - ramp(0, 0.7, free);
      const light = 0.72 + patch * 0.5 + y * 0.03;
      return tone.setRGB(light * (1 + dry * 0.18 + worn * 0.2), light * (1 + dry * 0.03 + worn * 0.04), light * (0.92 - dry * 0.1 + worn * 0.05));
    };
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const free = clearance(x, z);
      const y = height(x, z, free);
      pos.setY(i, y - 0.05);
      uv.setXY(i, x / 9, z / 9);
      shade(x, z, free, y);
      colors.set([tone.r, tone.g, tone.b, solid(x, z)], i * 4);
    }
    land.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    land.computeVertexNormals();
    const ground = mesh(land, new THREE.MeshStandardMaterial({ map: art.grass, vertexColors: true, transparent: true, roughness: 1 }), scene);
    ground.castShadow = false;
    ground.renderOrder = -3;

    // A flat strip along a list of points; its ends can fade out.
    function strip(points, width, y, color, order, ragged = 0, fade = () => 1) {
      const n = points.length;
      const p = new Float32Array(n * 6);
      const c = new Float32Array(n * 8);
      const t = new Float32Array(n * 4);
      const index = [];
      const tint = new THREE.Color(color);
      points.forEach((q, i) => {
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(n - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const nx = -(b.z - a.z) / len;
        const nz = (b.x - a.x) / len;
        [-1, 1].forEach((side, k) => {
          const o = side * (width / 2 + ragged * (noise(q.x * 1.7 + side * 9, q.z * 1.7) - 0.4));
          p.set([q.x + nx * o, y, q.z + nz * o], i * 6 + k * 3);
          t.set([(q.x + nx * o) / 3, (q.z + nz * o) / 3], i * 4 + k * 2);
          c.set([tint.r, tint.g, tint.b, fade(q)], i * 8 + k * 4);
        });
        if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('color', new THREE.BufferAttribute(c, 4));
      g.setAttribute('uv', new THREE.BufferAttribute(t, 2));
      g.setIndex(index);
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ map: art.gravel, vertexColors: true, transparent: true, roughness: 0.95, side: THREE.DoubleSide });
      const s = mesh(g, m, scene);
      s.castShadow = false;
      s.renderOrder = order;
    }
    const edgeFade = (q) => ramp(0.15, 0.8, solid(q.x, q.z));
    const ASPHALT = '#8b8d8c';
    const DIRT = '#b7a67e';
    strip(path, ROAD + 0.3, 0.0, DIRT, -2, 0.55, edgeFade);
    strip(path, ROAD, 0.02, ASPHALT, -1, 0, edgeFade);

    const dashAt = [];
    for (let s = 0.6; s < length; s += 1.05) {
      const p = plan.at(s);
      if (edgeFade(p) > 0.9) dashAt.push(s);
    }
    const dashes = new THREE.InstancedMesh(box(0.09, 0.02, 0.48), mats.dash, dashAt.length);
    const helper = new THREE.Object3D();
    dashAt.forEach((s, i) => {
      const p = plan.at(s);
      const t = plan.along(s);
      helper.position.set(p.x, 0.035, p.z);
      helper.rotation.set(0, Math.atan2(t.x, t.z), 0);
      helper.scale.setScalar(1);
      helper.updateMatrix();
      dashes.setMatrixAt(i, helper.matrix);
    });
    scene.add(dashes);

    /* One branch, house and sign per paper */
    // The picture on a sign covers its whole front.
    function pictured(w, h, r) {
      const shape = block(w, h, 0.14, r);
      const { uv: spread, position } = shape.attributes;
      for (let i = 0; i < spread.count; i += 1) spread.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
      return shape;
    }
    // Its front, which can be washed out (wash: 1 = full colour, lower = paler).
    function front(picture, wash) {
      const face = new THREE.MeshBasicMaterial({ map: picture, toneMapped: false });
      face.onBeforeCompile = (shader) => {
        shader.uniforms.wash = wash;
        shader.uniforms.pale = { value: PALE };
        shader.fragmentShader = `uniform float wash;\nuniform vec3 pale;\n${shader.fragmentShader}`
          .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = mix(pale, diffuseColor.rgb, wash);');
      };
      return face;
    }
    const board = pictured(SIGN_W, SIGN_H, SIGN_ROUND);
    const walls = block(1.5, 0.95, 1.05, 0.2, 0.08);
    const roof = rounded([[-1.02, 0], [1.02, 0], [0, 0.84]], 1.4, 0.3, 0.1);
    const entrance = block(0.34, 0.6, 0.06, 0.16);
    const pane = block(0.28, 0.28, 0.06, 0.12);
    const targets = [];
    const signs = [];
    const hedges = [];
    papers.forEach((paper, i) => {
      const { road, plot } = spots[i];
      const area = areas[paper.area];
      const color = area ? paint(area.color) : mats.stone;
      if (area) color.color.multiplyScalar(0.78);      // sunlight lifts it back to the sign's tone
      const door = narrow
        ? new THREE.Vector3(plot.x + Math.sign(plot.x) * 0.5, 0, road.z)
        : new THREE.Vector3(plot.x, 0, plot.z + 0.5);
      const lane = Array.from({ length: 15 }, (_, j) => road.clone().lerp(door, j / 14));
      strip(lane, 1, 0.005, DIRT, -2, 0.35);
      strip(lane, 0.8, 0.018, ASPHALT, -1);

      const g = new THREE.Group();
      g.position.copy(plot);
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
      [[-1.15, 0.3, 0.3], [1.2, 0.2, 0.27], [1.6, 0.45, 0.2], [-1.58, 0.05, 0.22]].forEach(([x, z, size]) => {
        hedges.push({ x: plot.x + x * k, z: plot.z + z * k, y: -0.05, size: size * k * 1.5 });
      });

      // The board hangs on two posts and turns to the reader (see placeSigns).
      const low = narrow ? 1.05 : 1.45;
      const back = narrow ? -0.6 : -0.8;
      const sign = new THREE.Group();
      sign.position.set(0, low, back);
      g.add(sign);
      const wash = { value: 1 };
      mesh(board, [front(signTextures[i], wash), color], sign, 0, SIGN_H / 2, 0);
      sign.userData = { lit: 1, wash, paints: area ? [color] : [], full: color.color.clone() };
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
        const show = mesh(pictured(w, h, PLATE_ROUND), [front(name, wash), color], plate, 0, h / 2, 0);
        show.userData.paper = i;
        targets.push(show);
        sign.userData.plate = plate;
      }

      const hit = new THREE.Mesh(box(SIGN_W, SIGN_H + low + 0.4, 1.8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(0, (SIGN_H + low) / 2, back + 0.5);
      hit.userData.paper = i;
      g.add(hit);
      targets.push(hit);
    });

    /* Woods, shrubs, grass and flowers. Tall trees stay beside and behind the road. */
    function plant(geometry, material, list, color) {
      const m = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((t, i) => {
        helper.position.set(t.x, t.y, t.z);
        helper.rotation.set(0, t.turn ?? random() * 6.28, 0);
        helper.scale.set(t.size, t.size * (t.tall ?? 1), t.size);
        helper.updateMatrix();
        m.setMatrixAt(i, helper.matrix);
        m.setColorAt(i, color(t));
      });
      m.castShadow = true;
      m.receiveShadow = !material.alphaMap;    // leaves shade themselves through their colour
      scene.add(m);
      return m;
    }
    const green = (h, sat, light) => tone.setHSL(h + (random() - 0.5) * 0.035, sat * (0.85 + random() * 0.3), light * (0.85 + random() * 0.3)).clone();

    const trees = [];
    for (let k = 0; k < 16000 && trees.length < (narrow ? 260 : 520); k += 1) {
      const x = mix(box3.left - reach, box3.right + reach, random());
      const z = mix(box3.front + 1, box3.back - (narrow ? 9 : 6), random());
      const rim = narrow ? 0.2 : 3.2;
      const inside = x > box3.left + rim && x < box3.right - rim && z > box3.back - 1.8;
      const wood = cloudy(x * 0.13 + 60, z * 0.13 + 3, 3);         // trees stand in groups
      if (inside || random() > ramp(0.36, 0.56, wood) || solid(x, z) < 0.3) continue;
      const free = clearance(x, z);
      const size = (0.75 + random() * 0.65) * (z < box3.back - 1.8 ? 0.72 : 1);
      if (free < 0.9 + size * 0.9 || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.95 * Math.max(size, t.size))) continue;
      trees.push({ x, z, y: height(x, z, free) - 0.1, size, tall: 0.9 + random() * 0.3, turn: random() * 6.28, kind: cloudy(x * 0.09, z * 0.09 + 30, 2) + (random() - 0.5) * 0.3 > 0.5 ? 'pine' : 'leaf' });
    }
    const pines = trees.filter((t) => t.kind === 'pine');
    const leafy = trees.filter((t) => t.kind === 'leaf');
    plant(art.pine, art.needles, pines, () => green(0.3, 0.3, 0.27));
    plant(art.pineTrunk, paint('#ffffff'), pines, () => tone.set('#6d5c49'));
    [0, 1, 2].forEach((v) => {
      const some = leafy.filter((_, i) => i % 3 === v);
      plant(art.crowns[v], art.leaves, some, () => green(0.26, 0.36, 0.33));
      plant(art.trunk, paint('#ffffff'), some, () => tone.set('#75644f'));
    });

    const shrubs = hedges.slice();
    for (let k = 0; k < 900 && shrubs.length < hedges.length + 70; k += 1) {
      const x = mix(box3.left - 6, box3.right + 6, random());
      const z = mix(box3.front + 6, box3.back - 4, random());
      const free = clearance(x, z);
      if (free < 0.35 || solid(x, z) < 0.6 || cloudy(x * 0.2 + 80, z * 0.2, 3) < 0.53) continue;
      shrubs.push({ x, z, y: height(x, z, free) - 0.08, size: 0.22 + random() * 0.26 });
    }
    plant(art.shrub, art.leaves, shrubs, () => green(0.265, 0.34, 0.32));

    const blades = [];
    const flowers = [];
    const room = narrow ? 9000 : 21000;
    for (let k = 0; k < room; k += 1) {
      const x = mix(box3.left - 11, box3.right + 11, random());
      const z = mix(box3.front + 6, box3.back - 4, random());
      const free = clearance(x, z);
      if (free < 0.03 || solid(x, z) < 0.6) continue;
      const y = height(x, z, free) - 0.06;
      if (random() < 0.05 && cloudy(x * 0.3, z * 0.3 + 50, 2) > 0.5) flowers.push({ x, z, y: y + 0.16, size: 0.7 + random() * 0.6 });
      else blades.push({ x, z, y, size: 0.7 + random() * 0.8 });
    }
    const upClose = [plant(art.tuft, art.blade, blades, () => green(0.25, 0.38, 0.36))];
    const PETALS = ['#ffffff', '#fdf3c4', '#f3d774', '#e4dcf2'];
    upClose.push(plant(new THREE.IcosahedronGeometry(0.045, 0), paint('#ffffff'), flowers, () => tone.set(PETALS[Math.floor(random() * 4)])));
    upClose.forEach((m) => { m.castShadow = false; });

    /* The figure */
    const { me, legs, arms } = pigHero();
    scene.add(me);
    const { car, wheels } = pigCar();
    car.visible = false;
    scene.add(car);
    const smoke = [0, 1, 2, 3].map(() => {
      const puff = mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true }), scene);
      puff.castShadow = false;
      puff.visible = false;
      return puff;
    });

    // Its portrait on a pin above it.
    const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: portrait, transparent: true, depthTest: false, fog: false, toneMapped: false }));
    pin.renderOrder = 5;
    pin.center.set(0.5, 0);
    scene.add(pin);

    return { narrow, plan, spots, stand, startAt, scene, signs, targets, me, legs, arms, car, wheels, smoke, pin, box3, upClose, mapEye: new THREE.Vector3(), mapLook: new THREE.Vector3() };
  }

  /* ---------- Cameras ---------- */
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const spin = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const nearView = () => Math.max(50, 2 * THREE.MathUtils.radToDeg(Math.atan(0.36 / camera.aspect)));

  // Sideways step of the camera, so road and house are both in the picture.
  const lean = (i) => (i < 0 ? 0 : (world.spots[i].plot.x - world.spots[i].road.x) * 0.73);

  function placeCamera() {
    const { plan, stand, mapEye, mapLook } = world;
    const p = plan.at(here + stand);
    const side = walk ? mix(walk.leanFrom, walk.leanTo, smooth(clamp01(walk.t))) : lean(current);
    if (world.narrow) eye.set(p.x + side, 7, p.z + 10.5);
    else eye.set(p.x + side, 4.5, p.z + 5.7);
    look.set(p.x + side, world.narrow ? 1.4 : 1.1, p.z - 2.6);
    if (walk && walk.drive) {
      const high = Math.sin(walk.t * Math.PI) ** 0.8;      // steps back to show the car and the road
      eye.y += 3.4 * high;
      eye.z += 3.6 * high;
    }
    const m = smooth(map);
    world.upClose.forEach((o) => { o.visible = map < 0.7; });   // too small to see from far away
    eye.lerp(mapEye, m);
    look.lerp(mapLook, m);
    if (yaw) {
      spin.subVectors(eye, look).applyAxisAngle(UP, yaw);
      eye.addVectors(look, spin);
    }
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.fov = mix(nearView(), MAP_VIEW, Math.sqrt(m));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    world.scene.fog.near = mix(world.narrow ? 13 : 9, 600, m);
    world.scene.fog.far = mix(world.narrow ? 60 : 50, 1200, m);
    sky.style.transform = `translateX(${(-eye.x * 0.25 * (1 - m) - yaw * 60).toFixed(1)}px) scale(1.12)`;
  }

  // Signs turn towards the reader and look equally large from far away.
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
      const { plate, posts } = sign.userData;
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

  // 0 = on foot, 1 = in the car (slightly more while the car pops up).
  function inCar() {
    if (!walk || !walk.drive) return 0;
    const t = clamp01(Math.min(walk.riding ? 1 : walk.t / 0.09, (1 - walk.t) / 0.07));
    return t * (1 + 0.35 * Math.sin(t * Math.PI));
  }

  function placeFigure(stepping) {
    const { plan, me, legs, arms, car, wheels, smoke, pin } = world;
    const ride = inCar();
    stepping = stepping && !walk.drive;
    const p = plan.at(here);
    me.position.set(p.x, 0.03 + (stepping ? Math.abs(Math.sin(here * 2.6)) * 0.06 : 0), p.z);
    me.rotation.y = facing;
    const swing = stepping ? Math.sin(here * 2.6) * 0.75 : 0;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    arms[0].rotation.x = -swing * 0.8;
    arms[1].rotation.x = swing * 0.8;
    const left = Math.sin(facing) < 0;      // the sign is on this side
    arms[0].rotation.z = left ? -1.9 * pose : 0;
    arms[1].rotation.z = left ? 0 : 1.9 * pose;

    // Long trips: the car pops up, the pig sits in it, and it leaves small puffs of smoke.
    car.visible = ride > 0;
    legs.forEach((leg) => { leg.visible = ride < 0.5; });
    if (ride > 0) {
      const way = Math.sign(walk.to - walk.from) || 1;
      const bounce = Math.sin(here * 2.2) * 0.025;
      car.position.set(p.x, 0.03 + bounce, p.z);
      car.rotation.y = facing;
      car.scale.setScalar(Math.max(0.01, ride));
      wheels.forEach((wheel) => { wheel.rotation.x = (here * way) / 0.29; });
      me.position.y = 0.03 + bounce + 0.16 * Math.min(1, ride);
      arms.forEach((arm, i) => {
        arm.rotation.x = -1.15 * Math.min(1, ride);
        arm.rotation.z = (i ? -0.45 : 0.45) * Math.min(1, ride);
      });
      smoke.forEach((puff, i) => {
        const age = (here * 0.55 + i / smoke.length) % 1;
        const old = way > 0 ? age : 1 - age;
        const back = plan.at(here - way * (1.45 + old * 1.5));
        puff.position.set(back.x, 0.3 + old * 0.55, back.z);
        puff.scale.setScalar(0.07 + old * 0.17);
        puff.material.opacity = 0.75 * (1 - old) * Math.min(1, ride);
      });
    }
    smoke.forEach((puff) => { puff.visible = ride > 0.9; });
    const size = mix(world.narrow ? 1.05 : 0.88, 1.9 * grow(p.z), smooth(map));
    pin.scale.set(size, size * (304 / 256), 1);
    pin.position.set(p.x, 2.32 + 0.16 * Math.min(1, ride), p.z);
  }

  /* ---------- Animation: only runs while something moves ---------- */
  function turnToward(goal, amount) {
    const diff = Math.atan2(Math.sin(goal - facing), Math.cos(goal - facing));
    facing += diff * Math.min(1, amount);
    return Math.abs(diff) > 0.01;
  }

  function frame(now) {
    queued = false;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    let busy = false;

    if (walk) {
      walk.t = clamp01((now - walk.t0) / walk.time);
      here = mix(walk.from, walk.to, smooth(walk.t));
      const t = world.plan.along(here);
      const way = Math.sign(walk.to - walk.from) || 1;
      turnToward(Math.atan2(t.x * way, t.z * way), dt * 10);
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

    if (map !== mapGoal) {
      const step = calm.matches ? 1 : dt / 1.2;
      map = mapGoal > map ? Math.min(mapGoal, map + step) : Math.max(mapGoal, map - step);
      busy = true;
    }

    // Signs that do not fit every chosen label turn pale.
    world.signs.forEach(({ userData: sign }, i) => {
      const goal = shown(papers[i]) ? 1 : 0;
      if (sign.lit === goal) return;
      const change = calm.matches ? 1 : dt / 0.35;
      sign.lit = goal > sign.lit ? Math.min(goal, sign.lit + change) : Math.max(goal, sign.lit - change);
      sign.wash.value = mix(0.2, 1, sign.lit);
      sign.paints.forEach((m) => m.color.lerpColors(PALE, sign.full, sign.wash.value));
      busy = true;
    });

    placeFigure(Boolean(walk));
    placeCamera();
    placeSigns();
    renderer.render(world.scene, camera);
    if (busy) wake();
  }

  function wake() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }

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

  function showPanel() {
    panel.textContent = '';
    button('prev').disabled = step(-1) < 0;
    button('next').disabled = step(1) < 0;
    if (lit.length && mapGoal === 1) {
      showChoice();
      return;
    }
    if (current < 0) {
      line('', `My papers in time order, from ${papers[0].date} to ${papers[papers.length - 1].date}. Press <b>Next paper</b> to walk the road, or click a sign, a field or a topic.`);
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
    yaw = 0;
    button('map').textContent = on && current >= 0 ? 'Back to the road' : 'See whole road';
    button('map').disabled = on && current < 0;
    wake();
  }

  const FAR = 3;                 // from this many papers away, the figure takes the car
  const stopAt = (i) => (i < 0 ? world.startAt : world.spots[i].at - world.stand);

  function goTo(index) {
    if (index < 0 || index >= papers.length) return;
    if (!shown(papers[index])) light([]);
    const from = here;
    const to = stopAt(index);
    const leanFrom = lean(current);
    const riding = inCar() > 0.5;              // already in the car: stay in it
    const passed = world.spots.filter((_, i) => (stopAt(i) - from) * (stopAt(i) - to) < -0.01).length;
    const drive = riding || passed >= FAR - 1;
    current = index;
    if (calm.matches || Math.abs(to - from) < 0.01) {
      here = to;
      walk = null;
    } else {
      const far = Math.abs(to - from);
      const time = drive ? Math.min(5200, Math.max(riding ? 1500 : 2600, (far / 13) * 1000)) : Math.min(3800, Math.max(900, (far / 5.5) * 1000));
      walk = { drive, riding, from, to, leanFrom, leanTo: lean(index), t: 0, t0: performance.now(), time };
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

  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const view = renderer.domElement;
  function paperUnder(e) {
    const r = view.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(mouse, camera);
    const found = ray.intersectObjects([...world.targets, ...world.signs], true)[0];
    if (!found) return -1;
    if (found.object.userData.paper !== undefined) return found.object.userData.paper;
    return world.signs.indexOf(found.object.parent);
  }

  let drag = null;
  view.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, yaw, moved: false };
  });
  view.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6 && !drag.moved) {
        drag.moved = true;
        view.setPointerCapture(e.pointerId);
      }
      if (drag.moved) {
        yaw = Math.max(-0.45, Math.min(0.45, drag.yaw - dx * 0.003));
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
      if (world) {
        const shared = new Set([...Object.values(art), ...art.crowns]);
        world.scene.traverse((o) => {
          if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
        });
      }
      world = build(narrow);
      walk = null;
      here = stopAt(current);
    }
    // The camera is fitted to the stage; the canvas shows more of the same view around it.
    above = up;
    const tall = above + h + BELOW;
    Object.assign(picture.style, { top: `${-above}px`, left: `${-side}px`, width: `${wide}px`, height: `${tall}px` });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(6500000 / (wide * tall))));
    renderer.setSize(wide, tall, false);
    paintSky(wide, tall, h);
    camera.aspect = w / h;
    fitMap();
    camera.setViewOffset(w, h, -side, -above, wide, tall);
    wake();
  }
  resize();
  const watcher = new ResizeObserver(resize);
  watcher.observe(stage);
  watcher.observe(page);
  watcher.observe(document.documentElement);
  setMap(true);
  showPanel();
}
