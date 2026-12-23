// Tiny reactive store + undo + share-link encoding.
import { BOX_BY_ID, DEFAULT_BOX, THEME_BY_ID, TOPPER_BY_ID, TOPPER_MAX } from './data/boxes.js';
import { FLAVOR_BY_CODE, FLAVOR_BY_ID } from './data/flavors.js';

const STORAGE_KEY = 'la-box-design-v1';

export function emptyDesign(boxId = DEFAULT_BOX) {
  const box = BOX_BY_ID[boxId];
  return {
    boxId,
    theme: 'classic',
    slots: Array(box.slots.length).fill(null), // flavour ids
    topper: box.topper ? 'none' : 'none',
    topperText: '',
    message: '',
  };
}

class Store {
  constructor() {
    this.design = emptyDesign();
    this.ui = { selected: -1, mirror: true, noAlcohol: false, noNuts: false };
    this.past = [];
    this.future = [];
    this.listeners = new Set();
  }
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(kind) {
    this.listeners.forEach((fn) => fn(kind, this));
    if (kind !== 'ui') this.persist();
  }
  get box() {
    return BOX_BY_ID[this.design.boxId];
  }
  /** Mutate design with undo support. */
  update(mutator, { record = true } = {}) {
    const before = JSON.stringify(this.design);
    const draft = JSON.parse(before);
    mutator(draft);
    const after = JSON.stringify(draft);
    if (after === before) return;
    if (record) {
      this.past.push(before);
      if (this.past.length > 80) this.past.shift();
      this.future = [];
    }
    this.design = draft;
    this.emit('design');
  }
  setUI(patch) {
    Object.assign(this.ui, patch);
    this.emit('ui');
  }
  undo() {
    if (!this.past.length) return;
    this.future.push(JSON.stringify(this.design));
    this.design = JSON.parse(this.past.pop());
    this.ui.selected = -1;
    this.emit('design');
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(JSON.stringify(this.design));
    this.design = JSON.parse(this.future.pop());
    this.emit('design');
  }
  load(design, { record = true } = {}) {
    if (record) {
      this.past.push(JSON.stringify(this.design));
      this.future = [];
    }
    this.design = design;
    this.ui.selected = -1;
    this.emit('design');
  }
  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, encodeDesign(this.design));
    } catch { /* private mode */ }
  }
  restore() {
    const fromHash = new URLSearchParams(location.hash.slice(1)).get('d');
    const raw = fromHash || safeGet(STORAGE_KEY);
    const d = raw && decodeDesign(raw);
    if (d) this.design = d;
    return !!fromHash && !!d;
  }
}

const safeGet = (k) => {
  try { return localStorage.getItem(k); } catch { return null; }
};

// ---------------------------------------------------------------- encoding
// Compact, URL-safe: box.theme.slotCodes.topper.base64(text).base64(message)
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function encodeDesign(d) {
  const slots = d.slots.map((id) => (id ? FLAVOR_BY_ID[id].code : '-')).join('');
  return [d.boxId, d.theme, slots, d.topper, b64(d.topperText || ''), b64(d.message || '')].join('.');
}

export function decodeDesign(str) {
  try {
    const [boxId, theme, slots, topper, t, m] = str.split('.');
    const box = BOX_BY_ID[boxId];
    if (!box) return null;
    const d = emptyDesign(boxId);
    d.theme = THEME_BY_ID[theme] ? theme : 'classic';
    d.slots = d.slots.map((_, i) => FLAVOR_BY_CODE[slots?.[i]]?.id || null);
    d.topper = TOPPER_BY_ID[topper] ? topper : 'none';
    d.topperText = (t ? unb64(t) : '').slice(0, TOPPER_MAX);
    d.message = (m ? unb64(m) : '').slice(0, 300);
    return d;
  } catch {
    return null;
  }
}

export function shareUrl(d) {
  const url = new URL(location.href);
  url.hash = 'd=' + encodeDesign(d);
  return url.toString();
}

export const store = new Store();
