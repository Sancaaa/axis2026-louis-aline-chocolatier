import { PATHS, rng, scallopPath } from './shapes';
import { PRALINE_SIZE } from '../lib/format';
import { SkuItem } from '../types';

const S = 4;
const cache = new Map<string, HTMLCanvasElement | string>();
const photoCache = new Map<string, HTMLImageElement | null>();
const photoPromises = new Map<string, Promise<HTMLImageElement | null>>();

/** Loads an extracted real-photo cutout PNG from /assets/Praline/top/<id>.png (fallback /assets/pralines/<id>.png) with caching. */
export function loadPralinePhoto(id: string): Promise<HTMLImageElement | null> {
  if (!id) return Promise.resolve(null);
  if (photoCache.has(id)) return Promise.resolve(photoCache.get(id) ?? null);
  if (photoPromises.has(id)) return photoPromises.get(id)!;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let triedFallback = false;
    img.onload = () => {
      photoCache.set(id, img);
      // Invalidate any procedural fallback cached earlier for this SKU
      cache.delete('p:' + id);
      for (const k of Array.from(cache.keys())) {
        if (k.startsWith('t:' + id + ':')) cache.delete(k);
      }
      resolve(img);
    };
    img.onerror = () => {
      if (!triedFallback) {
        triedFallback = true;
        img.src = `/assets/pralines/${id}.png`;
        return;
      }
      photoCache.set(id, null);
      resolve(null);
    };
    img.src = `/assets/Praline/top/${id}.png`;
  });
  photoPromises.set(id, p);
  return p;
}

/** Preloads real praline photos; returns true if at least one new photo became available. */
export async function preloadPralinePhotos(ids: string[]): Promise<boolean> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const unloaded = unique.filter((id) => !photoCache.has(id));
  if (!unloaded.length) return false;
  const loaded = await Promise.all(unloaded.map((id) => loadPralinePhoto(id)));
  return loaded.some(Boolean);
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * S);
  c.height = Math.ceil(h * S);
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.scale(S, S);
  return { c, ctx };
}

const lin = (
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: Array<[number, string]>
) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};

const rad = (
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  stops: Array<[number, string]>
) => {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};

function shade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const r = Math.max(w, h) / 2;
  ctx.fillStyle = rad(ctx, -w * 0.08, -h * 0.1, r * 0.22, 0, 0, r * 1.04, [
    [0, 'rgba(0,0,0,0)'],
    [0.72, 'rgba(0,0,0,0.06)'],
    [1, 'rgba(0,0,0,0.38)'],
  ]);
  ctx.fillRect(-w, -h, w * 2, h * 2);
}

function gloss(ctx: CanvasRenderingContext2D, w: number, h: number, strength = 0.7) {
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
  ctx.fillStyle = `rgba(255,255,255,${strength * 0.9})`;
  ctx.beginPath();
  ctx.ellipse(-w * 0.24, -h * 0.28, w * 0.035, h * 0.022, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function squiggle(
  ctx: CanvasRenderingContext2D,
  rand: () => number,
  x: number,
  y: number,
  len: number,
  step: number,
  wobble: number
) {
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

type ArtFn = (ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number) => void;

const ART: Record<string, ArtFn> = {
  pistachio(ctx, w, h, rand) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#2f9a4a'],
      [0.45, '#13682f'],
      [1, '#073d1b'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#e2c25a';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      squiggle(ctx, rand, (rand() - 0.5) * w * 0.8, (rand() - 0.5) * h * 0.85, 14, 4.5, 2.4);
    }
  },
  mango(ctx, w, h) {
    ctx.fillStyle = lin(ctx, w * 0.1, -h / 2, -w * 0.1, h / 2, [
      [0, '#9c0f18'],
      [0.3, '#e0391a'],
      [0.62, '#f58a1f'],
      [1, '#f9c62a'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'orange-cointreau'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, 0, -h / 2, 0, h / 2, [
      [0, '#c8341a'],
      [0.6, '#e5622a'],
      [1, '#f08a3a'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = 'rgba(255,236,205,0.92)';
    ctx.lineWidth = 1.4;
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
      [0, '#9b2d3a'],
      [0.5, '#6d1622'],
      [1, '#3c0812'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'heart-feuilletine'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, 0, w / 2, 0, [
      [0, '#c3141c'],
      [0.55, '#d8261c'],
      [1, '#b3121a'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = rad(ctx, w * 0.25, -h * 0.15, 0, w * 0.25, -h * 0.15, w * 0.45, [
      [0, 'rgba(240,180,70,0.85)'],
      [0.6, 'rgba(225,140,50,0.35)'],
      [1, 'rgba(225,140,50,0)'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'caramel-coffee'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#d89b55'],
      [0.45, '#9d5928'],
      [1, '#4a210d'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  matcha(ctx, w, h) {
    ctx.fillStyle = rad(ctx, -w * 0.12, -h * 0.18, 2, 0, 0, w * 0.58, [
      [0, '#85d64f'],
      [0.5, '#4aa32e'],
      [1, '#1d5814'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'dark-primo'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#2a201c'],
      [1, '#0b0706'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#f1ece4';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.26);
    ctx.bezierCurveTo(-w * 0.05, -h * 0.05, w * 0.05, h * 0.05, w * 0.32, h * 0.28);
    ctx.stroke();
  },
  'dark-valrhona'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#2a201c'],
      [1, '#0b0706'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = lin(ctx, -w / 2, 0, w / 2, 0, [
      [0, '#f2b24a'],
      [1, '#d07a1c'],
    ]);
    ctx.lineWidth = 4.2;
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
    for (let i = 0; i < 65; i++) {
      ctx.strokeStyle = cols[Math.floor(rand() * cols.length)];
      ctx.globalAlpha = 0.55 + rand() * 0.4;
      ctx.lineWidth = 0.9 + rand() * 2.1;
      const r = 6 + rand() * w * 0.5;
      const a0 = rand() * Math.PI * 2;
      const cx = (rand() - 0.5) * w * 0.4;
      const cy = (rand() - 0.5) * h * 0.4;
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.05) {
        const a = a0 + t * (1.2 + rand() * 0.4);
        const rr = r * (1 + Math.sin(t * 9 + i) * 0.08);
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr * 0.85;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
  'salted-caramel'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, -w * 0.15, -h * 0.2, 2, 0, 0, w * 0.6, [
      [0, '#e9a868'],
      [0.5, '#b8682e'],
      [1, '#6e3613'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  baileys(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#f6ecd8'],
      [1, '#d9c3a0'],
    ]);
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
  },
  coconut(ctx, w, h, rand) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#fbf5ea'],
      [1, '#e2d3bb'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#4a2512';
    ctx.lineWidth = 2.6;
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
    ctx.fillStyle = rad(ctx, 0, 0, 1, 0, 0, w * 0.55, [
      [0, '#b77d47'],
      [1, '#6a3b1b'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    const n = 22;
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
    ctx.fillStyle = '#e2be58';
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.08, 0, Math.PI * 2);
    ctx.fill();
  },
  mochachino(ctx, w, h) {
    const faces: Array<[string, [[number, number], [number, number]]]> = [
      ['#e8c98e', [[-1, -1], [1, -1]]],
      ['#c9a364', [[1, -1], [1, 1]]],
      ['#a57d44', [[1, 1], [-1, 1]]],
      ['#d8b778', [[-1, 1], [-1, -1]]],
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
    ctx.fillStyle = '#3a1c0c';
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.075, 0, Math.PI * 2);
    ctx.fill();
  },
  'passion-hazelnut'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, 0, 0, 2, 0, 0, w * 0.56, [
      [0, '#4e2b18'],
      [0.65, '#2b140a'],
      [1, '#120804'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = rad(ctx, 0, 0, 0, 0, 0, w * 0.16, [
      [0, '#f5d477'],
      [1, 'rgba(210,160,60,0)'],
    ]);
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.18, 0, Math.PI * 2);
    ctx.fill();
  },
  'passion-coffee'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, 0, 0, 4, 0, 0, w * 0.55, [
      [0, '#3a2216'],
      [1, '#160b07'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'passion-cinnamon'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, 0, 0, 2, 0, 0, w * 0.55, [
      [0, '#442014'],
      [1, '#190a06'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#d93829';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let t = 0; t < 18; t++) {
      const a = t * 0.55;
      const rr = t * 2.1;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },
  'passion-almond'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, 0, 0, 2, 0, 0, w * 0.55, [
      [0, '#8d5730'],
      [0.6, '#583017'],
      [1, '#2b1408'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'passion-caramel'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, -w * 0.1, -h * 0.1, 2, 0, 0, w * 0.55, [
      [0, '#a66b3c'],
      [1, '#4f2a13'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'passion-truffe'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#361d14'],
      [1, '#120805'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.strokeStyle = '#cf854a';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-w * 0.35, 0);
    ctx.lineTo(w * 0.35, 0);
    ctx.stroke();
  },
  'passion-rhum-raisin'(ctx, w, h) {
    ctx.fillStyle = rad(ctx, 0, 0, 2, 0, 0, w * 0.54, [
      [0, '#46261d'],
      [0.7, '#22100b'],
      [1, '#0d0504'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
  'passion-creamy-milk'(ctx, w, h) {
    ctx.fillStyle = lin(ctx, -w / 2, -h / 2, w / 2, h / 2, [
      [0, '#a66b3c'],
      [0.5, '#7c4722'],
      [1, '#4b2610'],
    ]);
    ctx.fillRect(-w, -h, w * 2, h * 2);
  },
};

const FINISH: Record<string, number> = {
  mochachino: 0.15,
  coconut: 0.35,
  baileys: 0.5,
  'salted-caramel': 0.55,
};

/** Returns a crisp high-res canvas sprite: real extracted photo when available, 3D procedural fallback otherwise. */
export function pralineSprite(flavor: Pick<SkuItem, 'id' | 'shape'>): HTMLCanvasElement {
  const key = 'p:' + flavor.id;
  if (cache.has(key)) return cache.get(key) as HTMLCanvasElement;

  const shape = flavor.shape || 'round';
  const { w, h } = PRALINE_SIZE[shape] || PRALINE_SIZE.round;
  const { c, ctx } = makeCanvas(w, h);
  const realImg = photoCache.get(flavor.id);

  ctx.save();
  if (realImg && realImg.naturalWidth > 0) {
    // Draw the clean transparent top-down photo unclipped so leaf tips, heart clefts, and scalloped domes stay intact.
    const k = Math.min((w * 0.99) / realImg.naturalWidth, (h * 0.99) / realImg.naturalHeight);
    const dw = realImg.naturalWidth * k;
    const dh = realImg.naturalHeight * k;
    ctx.drawImage(realImg, -dw / 2, -dh / 2, dw, dh);
  } else {
    // Procedural 3D fallback while photo loads or if unavailable
    const rand = rng(flavor.id);
    if (flavor.id === 'coconut') scallopPath(ctx, w, h, 11, 0.06);
    else (PATHS[shape] || PATHS.round)(ctx, w, h);
    ctx.clip();
    (ART[flavor.id] || ART.hazelnut)(ctx, w, h, rand);
    if (shape !== 'pyramid') shade(ctx, w, h);
    gloss(ctx, w, h, FINISH[flavor.id] ?? 0.65);
  }
  ctx.restore();

  cache.set(key, c);
  return c;
}

/** Realistic tight die-cut paperboard cavity well (molded) or pleated matte-black glassine paper cup (`cup`). */
export function cavitySprite(shape: string): HTMLCanvasElement {
  const key = 'c:' + shape;
  if (cache.has(key)) return cache.get(key) as HTMLCanvasElement;
  const size = shape === 'cup' ? { w: 146, h: 146 } : PRALINE_SIZE[shape] || PRALINE_SIZE.round;
  const m = shape === 'cup' ? 0 : 3;
  const w = size.w + m;
  const h = size.h + m;
  const { c, ctx } = makeCanvas(w + 8, h + 8);
  const path = PATHS[shape] || PATHS.round;

  if (shape === 'cup') {
    // Authentic pleated matte-black glassine paper cup (matches real Passion & 24-cup boxes)
    const pleats = 36;
    ctx.save();
    // Soft outer contact shadow underneath cup
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.beginPath();
    ctx.ellipse(2.5, 4, w * 0.495, h * 0.495, 0, 0, Math.PI * 2);
    ctx.fill();

    // Scalloped cup outer wall
    scallopPath(ctx, w, h, pleats, 0.044);
    ctx.fillStyle = rad(ctx, -w * 0.08, -h * 0.1, w * 0.12, 0, 0, w * 0.52, [
      [0, '#2e2420'],
      [0.6, '#171210'],
      [0.88, '#0b0908'],
      [1, '#050404'],
    ]);
    ctx.fill();

    // Subtle radial paper pleats (alternating shadow/highlight ridges)
    scallopPath(ctx, w, h, pleats, 0.044);
    ctx.clip();
    for (let i = 0; i < pleats * 2; i++) {
      const a = (i / (pleats * 2)) * Math.PI * 2;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,245,235,0.12)' : 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * w * 0.25, Math.sin(a) * h * 0.25);
      ctx.lineTo(Math.cos(a) * w * 0.52, Math.sin(a) * h * 0.52);
      ctx.stroke();
    }
    // Delicate inner cup bottom well shadow
    ctx.fillStyle = rad(ctx, 1, 3, w * 0.04, 0, 0, w * 0.39, [
      [0, 'rgba(0,0,0,0.72)'],
      [0.65, 'rgba(0,0,0,0.44)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.39, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Tight realistic die-cut paperboard well matching the chocolate contour
    path(ctx, w, h);
    ctx.fillStyle = rad(ctx, 2, 4, 4, 0, 0, Math.max(w, h) * 0.62, [
      [0, '#1e1511'],
      [0.7, '#130d0a'],
      [1, '#090605'],
    ]);
    ctx.fill();

    // Directional top-left inner wall depth shadow
    ctx.save();
    path(ctx, w, h);
    ctx.clip();
    ctx.shadowColor = 'rgba(0,0,0,0.88)';
    ctx.shadowBlur = 5.5 * S;
    ctx.shadowOffsetX = 2.4 * S;
    ctx.shadowOffsetY = 3.2 * S;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#000';
    ctx.translate(-1.5, -2);
    path(ctx, w + 4, h + 4);
    ctx.stroke();
    ctx.restore();

    // Whisper-thin bottom-right cut-paperboard rim catch-light
    ctx.save();
    path(ctx, w, h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,240,220,0.16)';
    ctx.lineWidth = 1.2;
    ctx.translate(0.9, 1.1);
    path(ctx, w, h);
    ctx.stroke();
    ctx.restore();

    // Hairline die-cut edge
    path(ctx, w, h);
    ctx.strokeStyle = 'rgba(255,240,220,0.09)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  cache.set(key, c);
  return c;
}

export function cavitySize(shape: string): { w: number; h: number } {
  if (shape === 'cup') return { w: 146, h: 146 };
  const s = PRALINE_SIZE[shape] || PRALINE_SIZE.round;
  return { w: s.w + 3, h: s.h + 3 };
}

export function pralineThumbnail(flavor: Pick<SkuItem, 'id' | 'shape'>, px = 96, version = 0): string {
  const key = `t:${flavor.id}:${px}:${version}`;
  if (cache.has(key)) return cache.get(key) as string;
  const sprite = pralineSprite(flavor);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d')!;
  const k = (px * 0.86) / Math.max(sprite.width, sprite.height);
  const dw = sprite.width * k;
  const dh = sprite.height * k;
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = px * 0.05;
  ctx.shadowOffsetY = px * 0.03;
  ctx.drawImage(sprite, (px - dw) / 2, (px - dh) / 2, dw, dh);
  const url = c.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
