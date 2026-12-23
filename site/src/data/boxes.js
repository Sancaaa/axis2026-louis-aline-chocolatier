// Box catalogue. Coordinates are in "box units" inside the insert (w × h).
// Each slot: { x, y, shape, rot } — x/y is the cavity centre, rot in degrees.
// Layouts are traced from Louis-Aline's real gift-box inserts.

const mirror = (W, slots) => [
  ...slots,
  ...slots.map((s) => ({ ...s, x: W - s.x, rot: -(s.rot || 0) })),
];

// ---- 12 pralines (Love / Birthday style insert) -------------------------------------
const B12_W = 1000;
const box12Slots = [
  // top row
  { x: 120, y: 100, shape: 'round' },
  { x: 305, y: 100, shape: 'leaf', rot: 55 },
  // middle row
  { x: 255, y: 310, shape: 'heart', rot: -18 },
  // bottom row
  { x: 120, y: 520, shape: 'round' },
  { x: 305, y: 520, shape: 'leaf', rot: -55 },
];
const box12 = {
  id: 'p12',
  name: '12 Pralines',
  short: '12',
  price: 200000,
  w: B12_W,
  h: 620,
  themable: true,
  topper: { x: 500, y: 310, w: 300, h: 190 },
  slots: [
    ...mirror(B12_W, box12Slots),
    { x: 500, y: 100, shape: 'heart', rot: 0 },
    { x: 500, y: 520, shape: 'heart', rot: 180 },
  ],
};

// ---- 20 pralines ---------------------------------------------------------------------
const B20_W = 1000;
const box20 = {
  id: 'p20',
  name: '20 Pralines',
  short: '20',
  price: 300000,
  w: B20_W,
  h: 640,
  themable: true,
  topper: { x: 500, y: 185, w: 300, h: 250 },
  slots: [
    ...mirror(B20_W, [
      { x: 95, y: 92, shape: 'round' },
      { x: 220, y: 92, shape: 'heart', rot: -8 },
      { x: 95, y: 300, shape: 'leaf', rot: -6 },
      { x: 220, y: 232, shape: 'round' },
      { x: 220, y: 385, shape: 'leaf', rot: 8 },
      { x: 95, y: 540, shape: 'leaf', rot: 4 },
      { x: 220, y: 545, shape: 'leaf', rot: -6 },
      { x: 345, y: 420, shape: 'round' },
      { x: 365, y: 565, shape: 'square', rot: 0 },
    ]),
    { x: 500, y: 420, shape: 'square', rot: 0 },
    { x: 500, y: 565, shape: 'round' },
  ],
};

// ---- 10 pralines (2 × 5) ----------------------------------------------------------------
const row5 = (y, shapes) =>
  shapes.map((shape, i) => ({ x: 115 + i * 192.5, y, shape, rot: 0 }));

const box10 = {
  id: 'p10',
  name: '10 Pralines',
  short: '10',
  price: 170000,
  w: 1000,
  h: 430,
  themable: true,
  slots: [
    ...row5(110, ['round', 'leaf', 'heart', 'round', 'round']),
    ...row5(320, ['round', 'leaf', 'heart', 'round', 'round']),
  ],
};

// ---- 15 pralines (3 × 5) ----------------------------------------------------------------
const box15 = {
  id: 'p15',
  name: '15 Pralines',
  short: '15',
  price: 230000,
  w: 1000,
  h: 620,
  themable: true,
  slots: [
    ...row5(105, ['round', 'leaf', 'round', 'leaf', 'round']),
    ...row5(310, ['heart', 'square', 'round', 'square', 'heart']),
    ...row5(515, ['round', 'leaf', 'round', 'leaf', 'round']),
  ],
};

// ---- 24 pralines in paper cups (any shape fits) ------------------------------------
const CUP = 152;
const box24 = {
  id: 'p24',
  name: '24 Pralines (paper cups)',
  short: '24',
  price: 350000,
  w: 6 * CUP + 40,
  h: 4 * CUP + 40,
  themable: false,
  cupGrid: { cols: 6, rows: 4, cell: CUP, pad: 20 },
  slots: Array.from({ length: 24 }, (_, i) => ({
    x: 20 + (i % 6) * CUP + CUP / 2,
    y: 20 + Math.floor(i / 6) * CUP + CUP / 2,
    shape: 'cup',
    rot: 0,
  })),
};

export const BOXES = [box10, box12, box15, box20, box24];
export const BOX_BY_ID = Object.fromEntries(BOXES.map((b) => [b.id, b]));
export const DEFAULT_BOX = 'p12';

export const THEMES = [
  { id: 'classic', name: 'Classic', insert: '/assets/inserts/classic.jpg', scene: '/assets/scenes/classic.jpg', ribbon: ['#7a4a22', '#d8b25a'] },
  { id: 'love', name: 'Love', insert: '/assets/inserts/love.jpg', scene: '/assets/scenes/love.jpg', ribbon: ['#e48bb4', '#d8b25a'] },
  { id: 'birthday', name: 'Birthday', insert: '/assets/inserts/birthday.jpg', scene: '/assets/scenes/birthday.jpg', ribbon: ['#7a4a22', '#e0bb55'] },
  { id: 'thankyou', name: 'Thank You', insert: '/assets/inserts/thankyou.jpg', scene: '/assets/scenes/classic.jpg', ribbon: ['#8a5a2b', '#e0bb55'] },
];
export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));

export const TOPPERS = [
  { id: 'none', label: 'No topper' },
  { id: 'birthday', label: 'Happy Birthday', text: 'Happy Birthday' },
  { id: 'love', label: 'I Love You', text: 'I Love You' },
  { id: 'thanks', label: 'Thank You', text: 'Thank You' },
  { id: 'xmas', label: 'Merry Christmas', text: 'Merry Christmas' },
  { id: 'custom', label: 'Custom text…' },
];
export const TOPPER_BY_ID = Object.fromEntries(TOPPERS.map((t) => [t.id, t]));
export const TOPPER_MAX = 22;

/** Index of the slot that mirrors `i` horizontally (same shape), or -1. */
export function mirrorIndex(box, i) {
  const s = box.slots[i];
  if (box.cupGrid) {
    const { cols } = box.cupGrid;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const j = r * cols + (cols - 1 - c);
    return j === i ? -1 : j;
  }
  const tx = box.w - s.x;
  if (Math.abs(tx - s.x) < 2) return -1;
  let best = -1;
  let bestD = 12;
  box.slots.forEach((o, j) => {
    if (j === i || o.shape !== s.shape) return;
    const d = Math.hypot(o.x - tx, o.y - s.y);
    if (d < bestD) { bestD = d; best = j; }
  });
  return best;
}

export const formatRp = (n) => 'Rp ' + n.toLocaleString('id-ID');
