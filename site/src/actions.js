// Design operations shared by the canvas and the panel.
import { store, emptyDesign } from './state.js';
import { mirrorIndex, BOX_BY_ID } from './data/boxes.js';
import { FLAVORS, FLAVOR_BY_ID, fits } from './data/flavors.js';

export function allowedFlavors() {
  const { noAlcohol, noNuts } = store.ui;
  return FLAVORS.filter((f) => !(noAlcohol && f.alcohol) && !(noNuts && f.nuts));
}

/** Put `flavorId` in slot i (and its mirror when mirror mode is on). */
export function placeFlavor(i, flavorId, { mirror = store.ui.mirror } = {}) {
  const box = store.box;
  const flavor = FLAVOR_BY_ID[flavorId];
  if (!fits(box.slots[i].shape, flavor)) return false;
  store.update((d) => {
    d.slots[i] = flavorId;
    if (mirror) {
      const j = mirrorIndex(box, i);
      if (j >= 0 && fits(box.slots[j].shape, flavor)) d.slots[j] = flavorId;
    }
  });
  return true;
}

export function clearSlot(i, { mirror = false } = {}) {
  store.update((d) => {
    d.slots[i] = null;
    if (mirror) {
      const j = mirrorIndex(store.box, i);
      if (j >= 0) d.slots[j] = null;
    }
  });
}

/** Move/swap praline from slot a to slot b. Returns false if it doesn't fit. */
export function moveFlavor(a, b) {
  if (a === b) return false;
  const box = store.box;
  const fa = FLAVOR_BY_ID[store.design.slots[a]];
  const fb = FLAVOR_BY_ID[store.design.slots[b]];
  if (!fits(box.slots[b].shape, fa)) return false;
  if (fb && !fits(box.slots[a].shape, fb)) return false;
  store.update((d) => {
    d.slots[b] = fa.id;
    d.slots[a] = fb ? fb.id : null;
  });
  return true;
}

export function nextEmpty(from = -1, flavor = null) {
  const box = store.box;
  const n = box.slots.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k + n) % n;
    if (store.design.slots[i]) continue;
    if (flavor && !fits(box.slots[i].shape, flavor)) continue;
    return i;
  }
  return -1;
}

/**
 * Chef's mix: fill (empty or all) slots with a varied, symmetric selection.
 * Spreads flavours so the same one isn't used too often.
 */
export function chefsMix({ onlyEmpty = false } = {}) {
  const box = store.box;
  const pool = allowedFlavors();
  const usage = {};
  store.design.slots.forEach((id) => id && (usage[id] = (usage[id] || 0) + 1));
  const rand = Math.random;
  store.update((d) => {
    if (!onlyEmpty) {
      d.slots = d.slots.map(() => null);
      Object.keys(usage).forEach((k) => delete usage[k]);
    }
    const done = new Set();
    box.slots.forEach((slot, i) => {
      if (done.has(i) || d.slots[i]) return;
      const cands = pool.filter((f) => fits(slot.shape, f));
      if (!cands.length) return;
      const min = Math.min(...cands.map((f) => usage[f.id] || 0));
      const least = cands.filter((f) => (usage[f.id] || 0) === min);
      const pick = least[Math.floor(rand() * least.length)];
      d.slots[i] = pick.id;
      usage[pick.id] = (usage[pick.id] || 0) + 1;
      done.add(i);
      const j = mirrorIndex(box, i);
      if (j >= 0 && !d.slots[j] && fits(box.slots[j].shape, pick)) {
        d.slots[j] = pick.id;
        usage[pick.id] += 1;
        done.add(j);
      }
    });
  });
}

export function clearAll() {
  store.update((d) => {
    d.slots = d.slots.map(() => null);
  });
  store.setUI({ selected: -1 });
}

export function changeBox(boxId) {
  if (boxId === store.design.boxId) return;
  const prev = store.design;
  const next = emptyDesign(boxId);
  next.theme = BOX_BY_ID[boxId].themable ? prev.theme : 'classic';
  next.topper = BOX_BY_ID[boxId].topper ? prev.topper : 'none';
  next.topperText = prev.topperText;
  next.message = prev.message;
  // Carry over flavours where shapes line up so switching boxes isn't destructive.
  const leftovers = prev.slots.filter(Boolean);
  BOX_BY_ID[boxId].slots.forEach((s, i) => {
    const k = leftovers.findIndex((id) => fits(s.shape, FLAVOR_BY_ID[id]));
    if (k >= 0) next.slots[i] = leftovers.splice(k, 1)[0];
  });
  store.load(next);
}

export function summary(design = store.design) {
  const counts = {};
  design.slots.forEach((id) => id && (counts[id] = (counts[id] || 0) + 1));
  const items = Object.entries(counts)
    .map(([id, n]) => ({ flavor: FLAVOR_BY_ID[id], n }))
    .sort((a, b) => b.n - a.n || a.flavor.name.localeCompare(b.flavor.name));
  const filled = design.slots.filter(Boolean).length;
  return { items, filled, total: design.slots.length };
}
