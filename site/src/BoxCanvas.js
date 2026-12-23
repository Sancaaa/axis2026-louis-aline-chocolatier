// Konva rendering of the gift box: frame, insert artwork, cavities, pralines, topper.
import Konva from 'konva';
import { THEME_BY_ID, TOPPER_BY_ID } from './data/boxes.js';
import { FLAVOR_BY_ID, PRALINE_SIZE, fits } from './data/flavors.js';
import { pralineSprite, cavitySprite, cavitySize } from './render/sprites.js';
import { PATHS } from './render/shapes.js';
import { moveFlavor, clearSlot } from './actions.js';

const FRAME = 38; // tray rim thickness in box units
const imgCache = new Map();

export function loadImage(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imgCache.set(src, p);
  return p;
}

export class BoxCanvas {
  constructor(container, store) {
    this.container = container;
    this.store = store;
    this.images = {};
    this.prevSlots = [];
    this.hintFlavor = null;

    this.stage = new Konva.Stage({ container, width: container.clientWidth, height: container.clientHeight });
    this.layer = new Konva.Layer();
    this.stage.add(this.layer);

    this.root = new Konva.Group();
    this.layer.add(this.root);
    this.frameGroup = new Konva.Group({ listening: false });
    this.insertGroup = new Konva.Group({ listening: false });
    this.cavityGroup = new Konva.Group();
    this.hintGroup = new Konva.Group({ listening: false });
    this.topperGroup = new Konva.Group({ listening: false });
    this.pralineGroup = new Konva.Group();
    this.uiGroup = new Konva.Group({ listening: false });
    this.root.add(this.frameGroup, this.insertGroup, this.cavityGroup, this.hintGroup,
      this.topperGroup, this.pralineGroup, this.uiGroup);

    this.selection = new Konva.Shape({
      stroke: '#f3d27a', strokeWidth: 3, dash: [10, 7], visible: false,
      shadowColor: '#f3d27a', shadowBlur: 12, shadowOpacity: 0.9,
    });
    this.uiGroup.add(this.selection);
    this.dashAnim = new Konva.Animation((frame) => {
      this.selection.dashOffset(-(frame.time / 40) % 34);
    }, this.layer);

    this.stage.on('click tap', (e) => {
      if (e.target === this.stage || e.target.getParent() === this.frameGroup) {
        this.store.setUI({ selected: -1 });
      }
    });

    new ResizeObserver(() => this.fit()).observe(container);
    this.bindDrop();
    this.preload();
  }

  async preload() {
    const srcs = ['/assets/logo.png', ...Object.values(THEME_BY_ID).map((t) => t.insert)];
    await Promise.all(srcs.map(async (s) => { this.images[s] = await loadImage(s); }));
    if (document.fonts?.load) {
      try { await document.fonts.load('60px "Great Vibes"'); } catch { /* ignore */ }
    }
    this.render();
  }

  get box() { return this.store.box; }

  // ------------------------------------------------------------------ layout
  fit() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.stage.size({ width: w, height: h });
    const box = this.box;
    const tw = box.w + FRAME * 2;
    const th = box.h + FRAME * 2;
    const pad = Math.max(16, Math.min(w, h) * 0.06);
    const s = Math.min((w - pad * 2) / tw, (h - pad * 2) / th);
    this.root.scale({ x: s, y: s });
    this.root.position({ x: (w - tw * s) / 2 + FRAME * s, y: (h - th * s) / 2 + FRAME * s });
    this.layer.batchDraw();
  }

  render() {
    this.layoutKey = this.store.design.boxId + '|' + this.store.design.theme;
    this.renderFrame();
    this.renderInsert();
    this.renderCavities();
    this.renderTopper();
    this.renderPralines(false);
    this.renderSelection();
    this.fit();
  }

  onChange(kind) {
    if (kind === 'ui') {
      this.renderSelection();
      return;
    }
    const d = this.store.design;
    const key = d.boxId + '|' + d.theme;
    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.prevSlots = [];
      this.render();
      return;
    }
    this.renderTopper();
    this.renderPralines(true);
    this.renderSelection();
    this.layer.batchDraw();
  }

  // ------------------------------------------------------------------ pieces
  renderFrame() {
    const g = this.frameGroup;
    g.destroyChildren();
    const { w, h } = this.box;
    const wood = this.images['/assets/inserts/classic.jpg'];
    // soft drop shadow under the whole box
    g.add(new Konva.Rect({
      x: -FRAME, y: -FRAME, width: w + FRAME * 2, height: h + FRAME * 2, cornerRadius: 10,
      fill: '#1a100b', shadowColor: '#000', shadowBlur: 40, shadowOffsetY: 18, shadowOpacity: 0.45,
    }));
    if (wood) {
      g.add(new Konva.Rect({
        x: -FRAME, y: -FRAME, width: w + FRAME * 2, height: h + FRAME * 2, cornerRadius: 10,
        fillPatternImage: wood, fillPatternScale: { x: 0.9, y: 0.9 }, opacity: 0.85,
      }));
    }
    // rim bevel: light top edge, dark bottom edge
    g.add(new Konva.Rect({
      x: -FRAME, y: -FRAME, width: w + FRAME * 2, height: h + FRAME * 2, cornerRadius: 10,
      fillLinearGradientStartPoint: { x: 0, y: -FRAME },
      fillLinearGradientEndPoint: { x: 0, y: h + FRAME },
      fillLinearGradientColorStops: [0, 'rgba(255,220,180,0.16)', 0.08, 'rgba(0,0,0,0.1)', 1, 'rgba(0,0,0,0.45)'],
      stroke: 'rgba(0,0,0,0.6)', strokeWidth: 2,
    }));
    // inner wall (depth of the tray)
    g.add(new Konva.Rect({
      x: -12, y: -12, width: w + 24, height: h + 24, cornerRadius: 3,
      fill: '#0d0806',
    }));
  }

  renderInsert() {
    const g = this.insertGroup;
    g.destroyChildren();
    const box = this.box;
    const { w, h } = box;
    const theme = THEME_BY_ID[box.themable ? this.store.design.theme : 'classic'];
    const img = this.images[theme.insert];
    g.add(new Konva.Rect({ width: w, height: h, fill: '#2a1a12' }));
    if (img) {
      // cover-fit crop
      const ar = w / h;
      const iar = img.width / img.height;
      const crop = iar > ar
        ? { x: (img.width - img.height * ar) / 2, y: 0, width: img.height * ar, height: img.height }
        : { x: 0, y: (img.height - img.width / ar) / 2, width: img.width, height: img.width / ar };
      g.add(new Konva.Image({ image: img, width: w, height: h, crop }));
    }
    if (box.cupGrid) {
      // darken + cardboard partitions
      g.add(new Konva.Rect({ width: w, height: h, fill: 'rgba(20,10,6,0.45)' }));
      const { cols, rows, cell, pad } = box.cupGrid;
      for (let c = 0; c <= cols; c++) {
        g.add(new Konva.Line({ points: [pad + c * cell, pad - 6, pad + c * cell, pad + rows * cell + 6], stroke: '#3b2519', strokeWidth: 7, shadowColor: '#000', shadowBlur: 6, shadowOpacity: 0.6, shadowOffsetX: 2 }));
      }
      for (let r = 0; r <= rows; r++) {
        g.add(new Konva.Line({ points: [pad - 6, pad + r * cell, pad + cols * cell + 6, pad + r * cell], stroke: '#4a2f20', strokeWidth: 7, shadowColor: '#000', shadowBlur: 6, shadowOpacity: 0.6, shadowOffsetY: 2 }));
      }
    }
    // inner shadow at the top/left where the tray wall meets the insert
    g.add(new Konva.Rect({
      width: w, height: 40,
      fillLinearGradientStartPoint: { x: 0, y: 0 }, fillLinearGradientEndPoint: { x: 0, y: 40 },
      fillLinearGradientColorStops: [0, 'rgba(0,0,0,0.55)', 1, 'rgba(0,0,0,0)'],
    }));
    g.add(new Konva.Rect({
      width: 28, height: h,
      fillLinearGradientStartPoint: { x: 0, y: 0 }, fillLinearGradientEndPoint: { x: 28, y: 0 },
      fillLinearGradientColorStops: [0, 'rgba(0,0,0,0.4)', 1, 'rgba(0,0,0,0)'],
    }));
  }

  renderCavities() {
    const g = this.cavityGroup;
    g.destroyChildren();
    this.box.slots.forEach((slot, i) => {
      const sprite = cavitySprite(slot.shape);
      const { w, h } = cavitySize(slot.shape);
      const node = new Konva.Image({
        image: sprite, x: slot.x, y: slot.y, width: w, height: h,
        offsetX: w / 2, offsetY: h / 2, rotation: slot.rot || 0,
      });
      node.on('mouseenter', () => { this.stage.container().style.cursor = 'pointer'; });
      node.on('mouseleave', () => { this.stage.container().style.cursor = ''; });
      node.on('click tap', () => this.store.setUI({ selected: i }));
      g.add(node);
      const plus = new Konva.Text({
        x: slot.x - 20, y: slot.y - 20, width: 40, height: 40, text: '+', align: 'center',
        verticalAlign: 'middle', fontSize: 34, fill: 'rgba(243,210,122,0.28)', listening: false,
        name: 'plus-' + i,
      });
      g.add(plus);
    });
  }

  renderTopper() {
    const g = this.topperGroup;
    g.destroyChildren();
    const box = this.box;
    const d = this.store.design;
    if (!box.topper) return;
    const t = box.topper;
    const preset = TOPPER_BY_ID[d.topper];
    const text = d.topper === 'custom' ? d.topperText.trim() : preset?.text;

    if (!text) {
      // no topper: show the monogram logo on the classic insert, like the real box
      const logo = this.images['/assets/logo.png'];
      if (logo && d.theme === 'classic') {
        const lw = t.w * 0.8;
        const lh = (lw * logo.height) / logo.width;
        g.add(new Konva.Image({ image: logo, x: t.x - lw / 2, y: t.y - lh / 2, width: lw, height: lh, opacity: 0.9 }));
      }
      return;
    }

    // split into at most 2 balanced lines
    const words = text.split(/\s+/);
    let lines = [text];
    if (words.length > 1 && text.length > 9) {
      let best = null;
      for (let k = 1; k < words.length; k++) {
        const a = words.slice(0, k).join(' ');
        const b = words.slice(k).join(' ');
        const score = Math.max(a.length, b.length);
        if (!best || score < best.score) best = { score, lines: [a, b] };
      }
      lines = best.lines;
    }
    const longest = Math.max(...lines.map((l) => l.length));
    const fontSize = Math.min(t.h / (lines.length * 1.05), (t.w * 1.9) / longest);

    // acrylic gold ring for round topper areas
    const ring = new Konva.Ellipse({
      x: t.x, y: t.y, radiusX: t.w / 2 - 6, radiusY: t.h / 2 - 6,
      stroke: '#e3bd4f', strokeWidth: 3.5, opacity: 0.72,
      shadowColor: '#000', shadowBlur: 5, shadowOffset: { x: 1, y: 2 }, shadowOpacity: 0.45,
    });
    g.add(ring);

    const txt = new Konva.Text({
      x: t.x - t.w / 2 - 20, y: t.y - (fontSize * lines.length * 1.0) / 2,
      width: t.w + 40, align: 'center', text: lines.join('\n'), lineHeight: 1.0,
      fontFamily: '"Great Vibes", "Brush Script MT", cursive', fontSize,
      fillLinearGradientStartPoint: { x: 0, y: 0 },
      fillLinearGradientEndPoint: { x: 0, y: fontSize * lines.length },
      fillLinearGradientColorStops: [0, '#fff1b8', 0.35, '#e3bd4f', 0.6, '#b98a22', 1, '#f2d77c'],
      stroke: '#7a5a12', strokeWidth: 0.8,
      shadowColor: '#000', shadowBlur: 6, shadowOffset: { x: 2, y: 3 }, shadowOpacity: 0.55,
    });
    g.add(txt);
  }

  renderPralines(animate) {
    const g = this.pralineGroup;
    g.destroyChildren();
    const d = this.store.design;
    const box = this.box;
    box.slots.forEach((slot, i) => {
      const plus = this.cavityGroup.findOne('.plus-' + i);
      const id = d.slots[i];
      if (plus) plus.visible(!id);
      if (!id) return;
      const flavor = FLAVOR_BY_ID[id];
      const sprite = pralineSprite(flavor);
      const { w, h } = PRALINE_SIZE[flavor.shape];
      const k = slot.shape === 'cup' ? 1.08 : 1;
      const node = new Konva.Image({
        image: sprite, x: slot.x, y: slot.y, width: w * k, height: h * k,
        offsetX: (w * k) / 2, offsetY: (h * k) / 2,
        rotation: slot.shape === 'cup' ? 0 : slot.rot || 0,
        shadowColor: '#000', shadowBlur: 8, shadowOffset: { x: 2, y: 5 }, shadowOpacity: 0.55,
        draggable: true, name: 'praline',
      });
      node.setAttr('slotIndex', i);
      this.bindPraline(node, i, flavor);
      g.add(node);
      if (animate && this.prevSlots[i] !== id) {
        node.scale({ x: 0.4, y: 0.4 });
        node.opacity(0.2);
        node.to({ scaleX: 1, scaleY: 1, opacity: 1, duration: 0.28, easing: Konva.Easings.BackEaseOut });
      }
    });
    this.prevSlots = [...d.slots];
  }

  renderSelection() {
    const i = this.store.ui.selected;
    const slot = this.box.slots[i];
    if (!slot) {
      this.selection.visible(false);
      this.dashAnim.stop();
      this.layer.batchDraw();
      return;
    }
    const { w, h } = cavitySize(slot.shape);
    const path = PATHS[slot.shape];
    this.selection.setAttrs({
      x: slot.x, y: slot.y, rotation: slot.rot || 0, visible: true,
      sceneFunc: (ctx, shape) => {
        path(ctx._context, w + 10, h + 10);
        ctx.strokeShape(shape);
      },
    });
    this.dashAnim.start();
    this.layer.batchDraw();
  }

  /** Glow on every empty-or-any slot that can take `flavorId` (null clears). */
  showHint(flavorId, target = -1) {
    const g = this.hintGroup;
    g.destroyChildren();
    const flavor = FLAVOR_BY_ID[flavorId];
    if (flavor) {
      this.box.slots.forEach((slot, i) => {
        if (!fits(slot.shape, flavor)) return;
        const { w, h } = cavitySize(slot.shape);
        const path = PATHS[slot.shape];
        g.add(new Konva.Shape({
          x: slot.x, y: slot.y, rotation: slot.rot || 0,
          fill: i === target ? 'rgba(243,210,122,0.55)' : 'rgba(243,210,122,0.16)',
          stroke: '#f3d27a', strokeWidth: i === target ? 3 : 1.5,
          sceneFunc: (ctx, shape) => {
            path(ctx._context, w + 6, h + 6);
            ctx.fillStrokeShape(shape);
          },
        }));
      });
    }
    this.layer.batchDraw();
  }

  // ------------------------------------------------------------------ interaction
  nearestSlot(pt, flavor, maxDist = 75) {
    let best = -1;
    let bestD = maxDist;
    this.box.slots.forEach((s, i) => {
      if (flavor && !fits(s.shape, flavor)) return;
      const dd = Math.hypot(s.x - pt.x, s.y - pt.y);
      if (dd < bestD) { bestD = dd; best = i; }
    });
    return best;
  }

  bindPraline(node, i, flavor) {
    node.on('mouseenter', () => { this.stage.container().style.cursor = 'grab'; });
    node.on('mouseleave', () => { this.stage.container().style.cursor = ''; });
    node.on('click tap', () => this.store.setUI({ selected: i }));
    node.on('dblclick dbltap', () => { clearSlot(i); this.store.setUI({ selected: -1 }); });
    node.on('dragstart', () => {
      this.stage.container().style.cursor = 'grabbing';
      node.moveToTop();
      node.to({ scaleX: 1.12, scaleY: 1.12, shadowBlur: 18, shadowOffsetY: 14, duration: 0.12 });
      this.store.setUI({ selected: -1 });
      this.showHint(flavor.id);
    });
    node.on('dragmove', () => {
      const t = this.nearestSlot(node.position(), flavor);
      if (t !== this._dragTarget) {
        this._dragTarget = t;
        this.showHint(flavor.id, t);
      }
    });
    node.on('dragend', () => {
      this.stage.container().style.cursor = '';
      const t = this.nearestSlot(node.position(), flavor);
      this._dragTarget = undefined;
      this.showHint(null);
      const { x, y } = node.position();
      const { w, h } = this.box;
      const outside = x < -FRAME || y < -FRAME || x > w + FRAME || y > h + FRAME;
      if (t >= 0 && t !== i && moveFlavor(i, t)) return;
      if (outside) {
        node.to({ opacity: 0, scaleX: 0.3, scaleY: 0.3, duration: 0.18, onFinish: () => clearSlot(i) });
        return;
      }
      // snap back
      const slot = this.box.slots[i];
      node.to({ x: slot.x, y: slot.y, scaleX: 1, scaleY: 1, shadowBlur: 8, shadowOffsetY: 5, duration: 0.2, easing: Konva.Easings.EaseOut });
    });
  }

  /** HTML5 drag & drop from the flavour palette onto the canvas. */
  bindDrop() {
    const el = this.container;
    const toBox = (e) => {
      this.stage.setPointersPositions(e);
      const p = this.stage.getPointerPosition();
      return this.root.getAbsoluteTransform().copy().invert().point(p);
    };
    el.addEventListener('dragover', (e) => {
      const id = window.__dragFlavor;
      if (!id) return;
      e.preventDefault();
      const t = this.nearestSlot(toBox(e), FLAVOR_BY_ID[id], 90);
      if (t !== this._dropTarget) {
        this._dropTarget = t;
        this.showHint(id, t);
      }
    });
    el.addEventListener('dragleave', () => { this._dropTarget = undefined; this.showHint(window.__dragFlavor || null); });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      const id = window.__dragFlavor;
      this._dropTarget = undefined;
      this.showHint(null);
      if (!id) return;
      const t = this.nearestSlot(toBox(e), FLAVOR_BY_ID[id], 90);
      if (t >= 0) this.onDropFlavor?.(t, id);
    });
  }

  // ------------------------------------------------------------------ export
  /** Render just the box (frame included) to a canvas, without UI overlays. */
  toCanvas(pixelWidth = 1600) {
    const selVisible = this.selection.visible();
    this.selection.visible(false);
    this.hintGroup.visible(false);
    this.cavityGroup.find('Text').forEach((n) => n.setAttr('_v', n.visible()) || n.visible(false));
    const box = this.box;
    const s = this.root.scaleX();
    const pad = 50; // room for the drop shadow
    const rect = {
      x: this.root.x() - (FRAME + pad) * s,
      y: this.root.y() - (FRAME + pad) * s,
      width: (box.w + (FRAME + pad) * 2) * s,
      height: (box.h + (FRAME + pad) * 2) * s,
    };
    const canvas = this.layer.toCanvas({ ...rect, pixelRatio: pixelWidth / rect.width });
    this.cavityGroup.find('Text').forEach((n) => n.visible(n.getAttr('_v')));
    this.hintGroup.visible(true);
    this.selection.visible(selVisible);
    this.layer.batchDraw();
    return { canvas, padRatio: pad / (box.w + (FRAME + pad) * 2) };
  }
}
