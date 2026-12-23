// Procedural praline + cavity renderer. Produces offscreen canvases ("sprites")
// that Konva displays as images and the panel uses as thumbnails.
import { PATHS, rng, scallopPath } from './shapes.js';
import { PRALINE_SIZE } from '../data/flavors.js';

const S = 4; // px per box unit — sprites stay crisp when zoomed / exported at 2×
const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * S);
  c.height = Math.ceil(h * S);
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.scale(S, S);
  return { c, ctx };
}

const lin = (ctx, x0, y0, x1, y1, stops) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};
const rad = (ctx, x0, y0, r0, x1, y1, r1, stops) => {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};

// ---------------------------------------------------------------- finishing passes
function shade(ctx, w, h) {
  // darker rim → gives volume
  const r = Math.max(w, h) / 2;
  ctx.fillStyle = rad(ctx, -w * 0.08, -h * 0.1, r * 0.2, 0, 0, r * 1.05, [
    [0, 'rgba(0,0,0,0)'],
    [0.7, 'rgba(0,0,0,0.08)'],
    [1, 'rgba(0,0,0,0.45)'],
  ]);
  ctx.fillRect(-w, -h, w * 2, h * 2);
}

function gloss(ctx, w, h, strength = 0.7) {
  ctx.save();
  ctx.translate(-w * 0.2, -h * 0.24);
  ctx.rotate(-0.5);
  ctx.scale(1, 0.55);
  const r = Math.min(w, h) * 0.32;
  ctx.fillStyle = rad(ctx, 0, 0, 0, 0, 0, r, [
    [0, `rgba(255,255,255,${strength})`],
    [0.45, `rgba(255,255,255,${strength * 0.35})`],
    [1, 'rgba(255,255,255,0)'],
  ]);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // small specular dot
  ctx.fillStyle = `rgba(255,255,255,${strength * 0.9})`;
  ctx.beginPath();
  ctx.ellipse(-w * 0.24, -h * 0.28, w * 0.035, h * 0.022, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function squiggle(ctx, rand, x, y, len, step, wobble) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  let a = rand() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    a += (rand() - 0.5) * wobble;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- flavour artwork
const ART = {
  pistachio(ctx, w, h, rand) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#2f9a4a'], [0.45, '#13682f'], [1, '#073d1b'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#e2c25a';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      squiggle(ctx, rand, (rand() - 0.5) * w * 0.8, (rand() - 0.5) * h * 0.85, 14, 3.2, 2.4);
    }
  },
  mango(ctx, w, h) {
    ctx.fillStyle = lin(ctx, w * 0.1, -h / 2, -w * 0.1, h / 2, [
      [0, '#9c0f18'], [0.3, '#e0391a'], [0.62, '#f58a1f'], [1, '#f9c62a'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'orange-cointreau'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, 0, -h / 2, 0, h / 2, [
      [0, '#c8341a'], [0.6, '#e5622a'], [1, '#f08a3a'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = 'rgba(255,236,205,0.92)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.42);
    ctx.quadraticCurveTo(w * 0.05, 0, 0, h * 0.44);
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const y = -h * 0.28 + i * h * 0.15;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.02 * sx, y);
        ctx.quadraticCurveTo(w * 0.22 * sx, y - h * 0.02, w * 0.36 * sx, y - h * 0.1);
        ctx.stroke();
      }
    }
  },
  raspberry(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#9b2d3a'], [0.5, '#6d1622'], [1, '#3c0812'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = rad(ctx, w * 0.15, h * 0.1, 0, w * 0.15, h * 0.1, w * 0.6, [
      [0, 'rgba(190,80,60,0.45)'], [1, 'rgba(190,80,60,0)'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'heart-feuilletine'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, 0, w / 2, 0, [
      [0, '#c3141c'], [0.55, '#d8261c'], [1, '#b3121a'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = rad(ctx, w * 0.25, -h * 0.15, 0, w * 0.25, -h * 0.15, w * 0.45, [
      [0, 'rgba(240,180,70,0.85)'], [0.6, 'rgba(225,140,50,0.35)'], [1, 'rgba(225,140,50,0)'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'dark-primo'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [[0, '#2a201c'], [1, '#0b0706']]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#f1ece4';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.26);
    ctx.bezierCurveTo(-w * 0.05, -h * 0.05, w * 0.05, h * 0.05, w * 0.32, h * 0.28);
    ctx.stroke();
  },
  'dark-valrhona'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [[0, '#2a201c'], [1, '#0b0706']]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = lin(ctx, -w / 2, 0, w / 2, 0, [[0, '#f2b24a'], [1, '#d07a1c']]);
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, h * 0.22);
    ctx.bezierCurveTo(-w * 0.05, h * 0.05, w * 0.05, -h * 0.05, w * 0.32, -h * 0.26);
    ctx.stroke();
  },
  hazelnut(ctx, w, h, rand) {
    ctx.fillStyle = '#6a3716';
    ctx.fillRect(-w, -h, w * 2, h * 2);
    const cols = ['#c98d48', '#e8b56c', '#3a1a0a', '#a5652c', '#f2cf8a'];
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = cols[Math.floor(rand() * cols.length)];
      ctx.globalAlpha = 0.55 + rand() * 0.4;
      ctx.lineWidth = 0.6 + rand() * 1.6;
      const r = 4 + rand() * w * 0.5;
      const a0 = rand() * Math.PI * 2;
      const cx = (rand() - 0.5) * w * 0.4;
      const cy = (rand() - 0.5) * h * 0.4;
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.05) {
        const a = a0 + t * (1.2 + rand() * 0.4);
        const rr = r * (1 + Math.sin(t * 9 + i) * 0.08);
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr * 0.85;
        t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
  'salted-caramel'(ctx, w, h, rand) {
    ctx.fillStyle = rad(ctx, -w * 0.15, -h * 0.2, 2, 0, 0, w * 0.6, [
      [0, '#e9a868'], [0.5, '#b8682e'], [1, '#6e3613'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = 'rgba(255,215,150,0.28)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 40; i++) {
      const y = (rand() - 0.5) * h;
      ctx.beginPath();
      ctx.moveTo(-w / 2, y);
      ctx.quadraticCurveTo(0, y + (rand() - 0.5) * 6, w / 2, y + (rand() - 0.5) * 4);
      ctx.stroke();
    }
  },
  baileys(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [[0, '#f6ecd8'], [1, '#d9c3a0']]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = '#3b1d10';
    ctx.beginPath();
    ctx.moveTo(-w * 0.6, -h * 0.05);
    ctx.bezierCurveTo(-w * 0.2, -h * 0.55, w * 0.15, -h * 0.1, w * 0.05, h * 0.12);
    ctx.bezierCurveTo(-w * 0.05, h * 0.35, w * 0.35, h * 0.3, w * 0.6, h * 0.05);
    ctx.lineTo(w * 0.6, h * 0.7);
    ctx.lineTo(-w * 0.6, h * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#c8955a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.55, h * 0.02);
    ctx.bezierCurveTo(-w * 0.18, -h * 0.45, w * 0.12, -h * 0.05, w * 0.02, h * 0.16);
    ctx.stroke();
  },
  coconut(ctx, w, h, rand) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [[0, '#fbf5ea'], [1, '#e2d3bb']]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    // shell ridges
    ctx.strokeStyle = 'rgba(150,110,70,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a + 0.3) * w * 0.3, Math.sin(a + 0.3) * h * 0.3, Math.cos(a) * w * 0.5, Math.sin(a) * h * 0.5);
      ctx.stroke();
    }
    // chocolate drizzle
    ctx.strokeStyle = '#4a2512';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let x = -w * 0.4;
    let y = -h * 0.25;
    ctx.moveTo(x, y);
    for (let i = 0; i < 7; i++) {
      x += w * 0.12;
      y = (i % 2 ? -1 : 1) * h * (0.12 + rand() * 0.12) + h * 0.05;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  },
  'milky-crunchy'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, 0, 0, 1, 0, 0, w * 0.55, [[0, '#b77d47'], [1, '#6a3b1b']]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 0.5) / n) * Math.PI * 2;
      ctx.fillStyle = i % 2 ? 'rgba(255,220,170,0.18)' : 'rgba(40,15,5,0.22)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = rad(ctx, 0, 0, 0, 0, 0, w * 0.08, [[0, '#ffe8a0'], [1, '#c99a2e']]);
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.075, 0, Math.PI * 2);
    ctx.fill();
  },
  mochachino(ctx, w, h) {
    const faces = [
      ['#e8c98e', [[-1, -1], [1, -1]]], // top face (lit)
      ['#c9a364', [[1, -1], [1, 1]]], // right
      ['#a57d44', [[1, 1], [-1, 1]]], // bottom (shadow)
      ['#d8b778', [[-1, 1], [-1, -1]]], // left
    ];
    faces.forEach(([col, [[ax, ay], [bx, by]]]) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo((ax * w) / 2, (ay * h) / 2);
      ctx.lineTo((bx * w) / 2, (by * h) / 2);
      ctx.closePath();
      ctx.fill();
    });
    ctx.strokeStyle = 'rgba(120,80,40,0.35)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2);
    ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2);
    ctx.stroke();
    ctx.fillStyle = '#3a1c0c';
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.07, 0, Math.PI * 2);
    ctx.fill();
  },
};

const FINISH = {
  // gloss strength per flavour (matte ones lower)
  mochachino: 0.15,
  coconut: 0.35,
  baileys: 0.5,
  'salted-caramel': 0.55,
};

/** Returns an offscreen canvas of the praline (natural size × S). */
export function pralineSprite(flavor) {
  const key = 'p:' + flavor.id;
  if (cache.has(key)) return cache.get(key);
  const { w, h } = PRALINE_SIZE[flavor.shape];
  const { c, ctx } = makeCanvas(w, h);
  const rand = rng(flavor.id);
  ctx.save();
  if (flavor.id === 'coconut') scallopPath(ctx, w, h, 11, 0.06);
  else PATHS[flavor.shape](ctx, w, h);
  ctx.clip();
  (ART[flavor.id] || ART.mango)(ctx, w, h, rand);
  if (flavor.shape !== 'pyramid') shade(ctx, w, h);
  gloss(ctx, w, h, FINISH[flavor.id] ?? 0.75);
  ctx.restore();
  cache.set(key, c);
  return c;
}

/** Cavity (hole in the insert), natural size + margin. */
export function cavitySprite(shape) {
  const key = 'c:' + shape;
  if (cache.has(key)) return cache.get(key);
  const size = shape === 'cup' ? { w: 128, h: 128 } : PRALINE_SIZE[shape === 'round' ? 'round' : shape];
  const m = shape === 'cup' ? 0 : 10;
  const w = size.w + m;
  const h = size.h + m;
  const { c, ctx } = makeCanvas(w + 4, h + 4);
  const path = PATHS[shape];

  if (shape === 'cup') {
    // black fluted paper liner
    path(ctx, w, h);
    ctx.fillStyle = rad(ctx, 0, 0, 4, 0, 0, w / 2, [[0, '#2a2523'], [0.75, '#141110'], [1, '#050404']]);
    ctx.fill();
    ctx.save();
    path(ctx, w, h);
    ctx.clip();
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * Math.PI * 2;
      ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * w * 0.33, Math.sin(a) * h * 0.33);
      ctx.lineTo(Math.cos(a) * w * 0.52, Math.sin(a) * h * 0.52);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    path(ctx, w, h);
    ctx.fillStyle = rad(ctx, 0, h * 0.1, 2, 0, 0, Math.max(w, h) * 0.6, [
      [0, '#1d1310'], [1, '#080504'],
    ]);
    ctx.fill();
    // inner shadow along the top edge (light from above)
    ctx.save();
    path(ctx, w, h);
    ctx.clip();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 6 * S;
    ctx.shadowOffsetY = 3 * S;
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#000';
    ctx.translate(0, -3);
    path(ctx, w + 6, h + 6);
    ctx.stroke();
    ctx.restore();
    // cut cardboard edge catching light at the bottom
    ctx.save();
    path(ctx, w, h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,230,200,0.22)';
    ctx.lineWidth = 2.4;
    ctx.translate(0, 1.2);
    path(ctx, w, h);
    ctx.stroke();
    ctx.restore();
    path(ctx, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  cache.set(key, c);
  return c;
}

export function cavitySize(shape) {
  if (shape === 'cup') return { w: 132, h: 132 };
  const s = PRALINE_SIZE[shape];
  return { w: s.w + 14, h: s.h + 14 };
}

/** Square thumbnail (dataURL) for the panel. */
export function thumbnail(flavor, px = 120) {
  const key = 't:' + flavor.id + px;
  if (cache.has(key)) return cache.get(key);
  const sprite = pralineSprite(flavor);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d');
  const k = (px * 0.82) / Math.max(sprite.width, sprite.height);
  const dw = sprite.width * k;
  const dh = sprite.height * k;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = px * 0.05;
  ctx.shadowOffsetY = px * 0.03;
  ctx.drawImage(sprite, (px - dw) / 2, (px - dh) / 2, dw, dh);
  const url = c.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
