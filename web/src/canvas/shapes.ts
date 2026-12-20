// Path builders on a native CanvasRenderingContext2D, centred at (0,0).
export function roundPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.beginPath();
  ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.closePath();
}

export function scallopPath(ctx: CanvasRenderingContext2D, w: number, h: number, lobes = 11, depth = 0.06) {
  ctx.beginPath();
  const steps = 180;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const k = 1 - depth + depth * Math.cos(t * lobes);
    const x = Math.cos(t) * (w / 2) * k;
    const y = Math.sin(t) * (h / 2) * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function leafPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const hw = w / 2;
  const hh = h / 2;
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.bezierCurveTo(hw * 1.32, -hh * 0.45, hw * 1.32, hh * 0.45, 0, hh);
  ctx.bezierCurveTo(-hw * 1.32, hh * 0.45, -hw * 1.32, -hh * 0.45, 0, -hh);
  ctx.closePath();
}

export function heartPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const hw = w / 2;
  const hh = h / 2;
  ctx.beginPath();
  ctx.moveTo(0, -hh * 0.72);
  ctx.bezierCurveTo(hw * 0.24, -hh * 1.02, hw * 0.96, -hh * 1.0, hw * 0.99, -hh * 0.34);
  ctx.bezierCurveTo(hw * 0.98, hh * 0.22, hw * 0.38, hh * 0.66, 0, hh);
  ctx.bezierCurveTo(-hw * 0.38, hh * 0.66, -hw * 0.98, hh * 0.22, -hw * 0.99, -hh * 0.34);
  ctx.bezierCurveTo(-hw * 0.96, -hh * 1.0, -hw * 0.24, -hh * 1.02, 0, -hh * 0.72);
  ctx.closePath();
}

export function rectPath(ctx: CanvasRenderingContext2D, w: number, h: number, r = Math.min(w, h) * 0.08) {
  const x = -w / 2;
  const y = -h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function cupPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  scallopPath(ctx, w, h, 28, 0.035);
}

export const PATHS: Record<string, (ctx: CanvasRenderingContext2D, w: number, h: number) => void> = {
  round: roundPath,
  leaf: leafPath,
  heart: heartPath,
  square: rectPath,
  pyramid: (ctx, w, h) => rectPath(ctx, w, h, w * 0.06),
  cup: cupPath,
};

export function rng(seed: string): () => number {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
