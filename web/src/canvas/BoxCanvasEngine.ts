import Konva from 'konva';
import { BoxDesignState, BoxTemplate, EventTheme, SkuItem, TopperPreset } from '../types';
import { fitsSlot, PRALINE_SIZE, cupPralineRotation } from '../lib/format';
import { PATHS } from './shapes';
import { cavitySize, cavitySprite, preloadPralinePhotos, pralineSprite } from './sprites';

const FRAME = 20;
const imgCache = new Map<string, Promise<HTMLImageElement | null>>();

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src)!;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imgCache.set(src, p);
  return p;
}

export interface CanvasCallbacks {
  onSelectSlot: (index: number) => void;
  onClearSlot: (index: number) => void;
  onMoveSlot: (fromIndex: number, toIndex: number) => void;
  onDropFlavor: (slotIndex: number, flavorId: string) => void;
}

export interface CanvasRenderProps {
  box: BoxTemplate;
  theme: EventTheme;
  toppers: TopperPreset[];
  flavorsById: Record<string, SkuItem>;
  design: BoxDesignState;
  selectedSlot: number;
  readOnly?: boolean;
}

export class BoxCanvasEngine {
  container: HTMLDivElement;
  stage: Konva.Stage;
  layer: Konva.Layer;
  root: Konva.Group;
  frameGroup: Konva.Group;
  insertGroup: Konva.Group;
  cavityGroup: Konva.Group;
  hintGroup: Konva.Group;
  topperGroup: Konva.Group;
  pralineGroup: Konva.Group;
  uiGroup: Konva.Group;
  selection: Konva.Shape;
  dashAnim: Konva.Animation;
  resizeObserver: ResizeObserver;
  images: Record<string, HTMLImageElement | null> = {};
  prevSlots: Array<string | null> = [];
  layoutKey = '';
  props: CanvasRenderProps;
  callbacks: CanvasCallbacks;
  private dragTarget?: number;
  private dropTarget?: number;
  private onDragOverBound: (e: DragEvent) => void;
  private onDragLeaveBound: () => void;
  private onDropBound: (e: DragEvent) => void;

  constructor(container: HTMLDivElement, initialProps: CanvasRenderProps, callbacks: CanvasCallbacks) {
    this.container = container;
    this.props = initialProps;
    this.callbacks = callbacks;

    this.stage = new Konva.Stage({
      container,
      width: Math.max(200, container.clientWidth),
      height: Math.max(200, container.clientHeight),
    });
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
    this.root.add(
      this.frameGroup,
      this.insertGroup,
      this.cavityGroup,
      this.hintGroup,
      this.topperGroup,
      this.pralineGroup,
      this.uiGroup
    );

    this.selection = new Konva.Shape({
      stroke: '#e8c468',
      strokeWidth: 2.8,
      dash: [9, 6],
      visible: false,
      shadowColor: '#e8c468',
      shadowBlur: 10,
      shadowOpacity: 0.75,
    });
    this.uiGroup.add(this.selection);
    this.dashAnim = new Konva.Animation((frame) => {
      if (frame) this.selection.dashOffset(-(frame.time / 40) % 30);
    }, this.layer);

    this.stage.on('click tap', (e) => {
      if (this.props.readOnly) return;
      if (e.target === this.stage || e.target.getParent() === this.frameGroup) {
        this.callbacks.onSelectSlot(-1);
      }
    });

    this.resizeObserver = new ResizeObserver(() => this.fit());
    this.resizeObserver.observe(container);

    this.onDragOverBound = (e) => {
      if (this.props.readOnly) return;
      const id = (window as unknown as { __dragFlavor?: string }).__dragFlavor;
      if (!id) return;
      e.preventDefault();
      const pt = this.pointerToBox(e);
      if (!pt) return;
      const t = this.nearestSlot(pt, this.props.flavorsById[id], 110);
      if (t !== this.dropTarget) {
        this.dropTarget = t;
        this.showHint(id, t);
      }
    };
    this.onDragLeaveBound = () => {
      this.dropTarget = undefined;
      this.showHint((window as unknown as { __dragFlavor?: string }).__dragFlavor || null);
    };
    this.onDropBound = (e) => {
      if (this.props.readOnly) return;
      e.preventDefault();
      const id = (window as unknown as { __dragFlavor?: string }).__dragFlavor;
      this.dropTarget = undefined;
      this.showHint(null);
      if (!id) return;
      const pt = this.pointerToBox(e);
      if (!pt) return;
      const t = this.nearestSlot(pt, this.props.flavorsById[id], 110);
      if (t >= 0) this.callbacks.onDropFlavor(t, id);
    };

    container.addEventListener('dragover', this.onDragOverBound);
    container.addEventListener('dragleave', this.onDragLeaveBound);
    container.addEventListener('drop', this.onDropBound);

    void this.ensureImagesAndRender(false);
  }

  destroy() {
    this.dashAnim.stop();
    this.resizeObserver.disconnect();
    this.container.removeEventListener('dragover', this.onDragOverBound);
    this.container.removeEventListener('dragleave', this.onDragLeaveBound);
    this.container.removeEventListener('drop', this.onDropBound);
    this.stage.destroy();
  }

  update(nextProps: CanvasRenderProps, nextCallbacks?: CanvasCallbacks) {
    if (nextCallbacks) this.callbacks = nextCallbacks;
    const prevKey = this.layoutKey;
    this.props = nextProps;
    const nextKey = `${nextProps.box.id}|${nextProps.theme.id}|${nextProps.theme.insert}|${nextProps.theme.frameFinish || 'walnut'}`;
    if (nextKey !== prevKey) {
      this.prevSlots = [];
      void this.ensureImagesAndRender(false);
    } else {
      this.renderTopper();
      this.renderPralines(true);
      this.renderSelection();
      this.layer.batchDraw();
    }
  }

  private async ensureImagesAndRender(animate: boolean) {
    const srcs = ['/assets/logo.png', '/assets/logo-gold.png', '/assets/inserts/classic.jpg', this.props.theme.insert];
    const flavorIds = Object.keys(this.props.flavorsById);
    await Promise.all([
      ...srcs.map(async (s) => {
        if (!s || this.images[s] !== undefined) return;
        this.images[s] = await loadImage(s);
      }),
      preloadPralinePhotos(flavorIds),
    ]);
    if (document.fonts?.load) {
      try {
        await document.fonts.load('60px "Cormorant Garamond"');
      } catch {
        /* ignore */
      }
    }
    this.layoutKey = `${this.props.box.id}|${this.props.theme.id}|${this.props.theme.insert}|${this.props.theme.frameFinish || 'walnut'}`;
    this.renderFrame();
    this.renderInsert();
    this.renderCavities();
    this.renderTopper();
    this.renderPralines(animate);
    this.renderSelection();
    this.fit();
  }

  fit() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.stage.size({ width: w, height: h });
    const { box } = this.props;
    const tw = box.w + FRAME * 2;
    const th = box.h + FRAME * 2;
    const pad = Math.max(12, Math.min(w, h) * 0.045);
    const s = Math.min((w - pad * 2) / tw, (h - pad * 2) / th);
    this.root.scale({ x: s, y: s });
    this.root.position({
      x: (w - tw * s) / 2 + FRAME * s,
      y: (h - th * s) / 2 + FRAME * s,
    });
    this.layer.batchDraw();
  }

  /** Crisp, thin rigid box wall matching real Louis-Aline Walnut & Pure White boxes. */
  private renderFrame() {
    const g = this.frameGroup;
    g.destroyChildren();
    const { w, h } = this.props.box;
    const isWhite = this.props.theme.frameFinish === 'white';

    if (isWhite) {
      g.add(
        new Konva.Rect({
          x: -FRAME,
          y: -FRAME,
          width: w + FRAME * 2,
          height: h + FRAME * 2,
          cornerRadius: 3,
          fill: '#F7F5F1',
          shadowColor: 'rgba(47, 20, 13, 0.24)',
          shadowBlur: 30,
          shadowOffsetX: 5,
          shadowOffsetY: 14,
          shadowOpacity: 1,
        })
      );

      g.add(
        new Konva.Rect({
          x: -FRAME,
          y: -FRAME,
          width: w + FRAME * 2,
          height: h + FRAME * 2,
          cornerRadius: 3,
          fillLinearGradientStartPoint: { x: -FRAME, y: -FRAME },
          fillLinearGradientEndPoint: { x: w + FRAME, y: h + FRAME },
          fillLinearGradientColorStops: [
            0,
            'rgba(255,255,255,0.85)',
            0.18,
            'rgba(250,248,244,0.2)',
            0.85,
            'rgba(214,205,193,0.45)',
            1,
            'rgba(190,180,168,0.65)',
          ],
          stroke: '#DDD6CC',
          strokeWidth: 1.5,
        })
      );

      // Subtle paperboard inner recess lip
      g.add(
        new Konva.Rect({
          x: -3,
          y: -3,
          width: w + 6,
          height: h + 6,
          cornerRadius: 1,
          fill: '#DCD5CB',
        })
      );
      return;
    }

    const wood = this.images['/assets/inserts/classic.jpg'];

    // Soft cast shadow beneath rigid box
    g.add(
      new Konva.Rect({
        x: -FRAME,
        y: -FRAME,
        width: w + FRAME * 2,
        height: h + FRAME * 2,
        cornerRadius: 3,
        fill: '#20140f',
        shadowColor: '#000',
        shadowBlur: 34,
        shadowOffsetX: 6,
        shadowOffsetY: 16,
        shadowOpacity: 0.48,
      })
    );

    if (wood) {
      g.add(
        new Konva.Rect({
          x: -FRAME,
          y: -FRAME,
          width: w + FRAME * 2,
          height: h + FRAME * 2,
          cornerRadius: 3,
          fillPatternImage: wood,
          fillPatternScale: { x: 0.75, y: 0.75 },
          opacity: 0.9,
        })
      );
    }

    // Top-left rim highlight & bottom-right shadow bevel
    g.add(
      new Konva.Rect({
        x: -FRAME,
        y: -FRAME,
        width: w + FRAME * 2,
        height: h + FRAME * 2,
        cornerRadius: 3,
        fillLinearGradientStartPoint: { x: -FRAME, y: -FRAME },
        fillLinearGradientEndPoint: { x: w + FRAME, y: h + FRAME },
        fillLinearGradientColorStops: [
          0,
          'rgba(255,232,205,0.16)',
          0.12,
          'rgba(255,232,205,0.03)',
          0.85,
          'rgba(0,0,0,0.18)',
          1,
          'rgba(0,0,0,0.42)',
        ],
        stroke: 'rgba(12,7,5,0.65)',
        strokeWidth: 1.5,
      })
    );

    // Hairline inner recess lip (replaces thick 12px black border)
    g.add(
      new Konva.Rect({
        x: -3,
        y: -3,
        width: w + 6,
        height: h + 6,
        cornerRadius: 1,
        fill: '#120b08',
      })
    );
  }

  private renderInsert() {
    const g = this.insertGroup;
    g.destroyChildren();
    const { box, theme } = this.props;
    const { w, h } = box;
    const insertSrc = theme.insert || '/assets/inserts/classic.jpg';
    const img = this.images[insertSrc] || this.images['/assets/inserts/classic.jpg'];

    if (box.cupGrid) {
      // Matte dark interior for paper-cup boxes - cups sit tightly side-by-side with NO wooden grid dividers!
      g.add(
        new Konva.Rect({
          width: w,
          height: h,
          fillLinearGradientStartPoint: { x: 0, y: 0 },
          fillLinearGradientEndPoint: { x: w, y: h },
          fillLinearGradientColorStops: [0, '#251a15', 0.5, '#1d1410', 1, '#150e0b'],
        })
      );
    } else {
      g.add(new Konva.Rect({ width: w, height: h, fill: '#2c1e18' }));
      if (img) {
        const ar = w / h;
        const iar = img.width / img.height;
        const crop =
          iar > ar
            ? { x: (img.width - img.height * ar) / 2, y: 0, width: img.height * ar, height: img.height }
            : { x: 0, y: (img.height - img.width / ar) / 2, width: img.width, height: img.width / ar };
        g.add(new Konva.Image({ image: img, width: w, height: h, crop }));
      }
      // Subtle warm matte paperboard wash on wood/classic inserts
      if (theme.id === 'classic') {
        g.add(new Konva.Rect({ width: w, height: h, fill: 'rgba(42,28,22,0.12)' }));
      }
    }

    // Subtle seasonal gold hairline border on themed inserts
    if (box.themable && theme.badge) {
      g.add(
        new Konva.Rect({
          x: 6,
          y: 6,
          width: w - 12,
          height: h - 12,
          stroke: theme.ribbon[1],
          strokeWidth: 2,
          opacity: 0.4,
        })
      );
    }

    // Signature gold LA monogram centered on p24 LA Flower tray (matches WhatsApp 9.29.20 PM (1).jpeg!)
    if (box.id === 'p24') {
      g.add(
        new Konva.Text({
          x: w / 2 - 60,
          y: h / 2 - 36,
          width: 120,
          align: 'center',
          text: 'LA',
          fontFamily: '"Cormorant Garamond", Georgia, serif',
          fontStyle: 'italic',
          fontSize: 64,
          fillLinearGradientStartPoint: { x: 0, y: 0 },
          fillLinearGradientEndPoint: { x: 0, y: 64 },
          fillLinearGradientColorStops: [0, '#f3d98c', 0.5, '#c89b3c', 1, '#9d7424'],
          shadowColor: '#000',
          shadowBlur: 5,
          shadowOffsetY: 2,
          shadowOpacity: 0.45,
          letterSpacing: -4,
        })
      );
    }

    // Soft realistic wall-cast inner shadows along top & left rim
    g.add(
      new Konva.Rect({
        width: w,
        height: 24,
        fillLinearGradientStartPoint: { x: 0, y: 0 },
        fillLinearGradientEndPoint: { x: 0, y: 24 },
        fillLinearGradientColorStops: [0, 'rgba(0,0,0,0.46)', 1, 'rgba(0,0,0,0)'],
      })
    );
    g.add(
      new Konva.Rect({
        width: 18,
        height: h,
        fillLinearGradientStartPoint: { x: 0, y: 0 },
        fillLinearGradientEndPoint: { x: 18, y: 0 },
        fillLinearGradientColorStops: [0, 'rgba(0,0,0,0.34)', 1, 'rgba(0,0,0,0)'],
      })
    );
  }

  private renderCavities() {
    const g = this.cavityGroup;
    g.destroyChildren();
    this.props.box.slots.forEach((slot, i) => {
      const sprite = cavitySprite(slot.shape);
      const { w, h } = cavitySize(slot.shape);
      const node = new Konva.Image({
        image: sprite,
        x: slot.x,
        y: slot.y,
        width: w,
        height: h,
        offsetX: w / 2,
        offsetY: h / 2,
        rotation: slot.rot || 0,
      });
      if (!this.props.readOnly) {
        node.on('mouseenter', () => {
          this.stage.container().style.cursor = 'pointer';
        });
        node.on('mouseleave', () => {
          this.stage.container().style.cursor = '';
        });
        node.on('click tap', () => this.callbacks.onSelectSlot(i));
      }
      g.add(node);
      g.add(
        new Konva.Text({
          x: slot.x - 24,
          y: slot.y - 24,
          width: 48,
          height: 48,
          text: '+',
          align: 'center',
          verticalAlign: 'middle',
          fontSize: 38,
          fill: 'rgba(232,196,104,0.28)',
          listening: false,
          name: 'plus-' + i,
        })
      );
    });
  }

  /** Refined laser-cut mirror-gold acrylic topper (double ring + crisp script) matching real Birthday/Anniversary toppers. */
  private renderTopper() {
    const g = this.topperGroup;
    g.destroyChildren();
    const { box, design, toppers } = this.props;
    if (!box.topper) return;
    const t = box.topper;
    const preset = toppers.find((tp) => tp.id === design.topper);
    const text = design.topper === 'custom' ? design.topperText.trim() : preset?.text;

    if (!text) {
      const logo = this.images['/assets/logo.png'];
      if (logo && design.theme === 'classic') {
        const lw = t.w * 0.78;
        const lh = (lw * logo.height) / logo.width;
        g.add(new Konva.Image({ image: logo, x: t.x - lw / 2, y: t.y - lh / 2, width: lw, height: lh, opacity: 0.88 }));
      }
      return;
    }

    const words = text.split(/\s+/);
    let lines = [text];
    if (words.length > 1 && text.length > 8) {
      let best: { score: number; lines: string[] } | null = null;
      for (let k = 1; k < words.length; k++) {
        const a = words.slice(0, k).join(' ');
        const b = words.slice(k).join(' ');
        const score = Math.max(a.length, b.length);
        if (!best || score < best.score) best = { score, lines: [a, b] };
      }
      if (best) lines = best.lines;
    }
    const longest = Math.max(...lines.map((l) => l.length));
    const fontSize = Math.min(t.h / (lines.length * 1.15), (t.w * 1.55) / Math.max(1, longest));

    // Subtle mirror-gold laser-cut outer & inner double ring
    g.add(
      new Konva.Ellipse({
        x: t.x,
        y: t.y,
        radiusX: t.w / 2 - 4,
        radiusY: t.h / 2 - 4,
        strokeLinearGradientStartPoint: { x: -t.w / 2, y: -t.h / 2 },
        strokeLinearGradientEndPoint: { x: t.w / 2, y: t.h / 2 },
        strokeLinearGradientColorStops: [0, '#fff2b6', 0.35, '#d4af37', 0.65, '#9d7420', 1, '#f4d97d'],
        strokeWidth: 3.5,
        opacity: 0.9,
        shadowColor: '#000',
        shadowBlur: 7,
        shadowOffset: { x: 2, y: 4 },
        shadowOpacity: 0.55,
      })
    );
    g.add(
      new Konva.Ellipse({
        x: t.x,
        y: t.y,
        radiusX: t.w / 2 - 11,
        radiusY: t.h / 2 - 11,
        stroke: '#e3bd4f',
        strokeWidth: 1.4,
        opacity: 0.72,
      })
    );

    g.add(
      new Konva.Text({
        x: t.x - t.w / 2 - 16,
        y: t.y - (fontSize * lines.length) / 2,
        width: t.w + 32,
        align: 'center',
        text: lines.join('\n'),
        lineHeight: 1.0,
        fontFamily: '"Cormorant Garamond", Georgia, serif',
        fontStyle: 'italic',
        fontSize: fontSize * 1.08,
        fontVariant: 'normal',
        fillLinearGradientStartPoint: { x: 0, y: 0 },
        fillLinearGradientEndPoint: { x: 0, y: fontSize * lines.length },
        fillLinearGradientColorStops: [0, '#fff4c4', 0.38, '#e3be52', 0.68, '#a67b1f', 1, '#f3d980'],
        stroke: '#6c4d10',
        strokeWidth: 0.6,
        shadowColor: '#000',
        shadowBlur: 6,
        shadowOffset: { x: 2, y: 3 },
        shadowOpacity: 0.55,
      })
    );
  }

  private renderPralines(animate: boolean) {
    const g = this.pralineGroup;
    g.destroyChildren();
    const { box, design, flavorsById, readOnly } = this.props;
    box.slots.forEach((slot, i) => {
      const plus = this.cavityGroup.findOne('.plus-' + i);
      const id = design.slots[i];
      if (plus) plus.visible(!id);
      if (!id) return;
      const flavor = flavorsById[id];
      if (!flavor) return;
      const sprite = pralineSprite(flavor);
      const size = PRALINE_SIZE[flavor.shape || 'round'] || PRALINE_SIZE.round;

      // Paper cups: scale each praline cleanly inside the pleated 146px cup with natural tilt!
      let dw = size.w;
      let dh = size.h;
      if (slot.shape === 'cup') {
        const targetMax = 116;
        const k = targetMax / Math.max(size.w, size.h);
        dw = size.w * k;
        dh = size.h * k;
      }

      const node = new Konva.Image({
        image: sprite,
        x: slot.x,
        y: slot.y,
        width: dw,
        height: dh,
        offsetX: dw / 2,
        offsetY: dh / 2,
        rotation: slot.shape === 'cup' ? cupPralineRotation(id, flavor.shape, i) : slot.rot || 0,
        shadowColor: 'rgba(6, 3, 2, 0.96)',
        shadowBlur: 11,
        shadowOffset: { x: 4, y: 7 },
        shadowOpacity: 0.68,
        draggable: !readOnly,
        name: 'praline',
      });
      if (!readOnly) this.bindPraline(node, i, flavor);
      g.add(node);
      if (animate && this.prevSlots[i] !== id) {
        node.scale({ x: 0.52, y: 0.52 });
        node.opacity(0.3);
        node.to({ scaleX: 1, scaleY: 1, opacity: 1, duration: 0.24, easing: Konva.Easings.BackEaseOut });
      }
    });
    this.prevSlots = [...design.slots];
  }

  private renderSelection() {
    const slot = this.props.box.slots[this.props.selectedSlot];
    if (!slot || this.props.readOnly) {
      this.selection.visible(false);
      this.dashAnim.stop();
      this.layer.batchDraw();
      return;
    }
    const { w, h } = cavitySize(slot.shape);
    const path = PATHS[slot.shape] || PATHS.round;
    this.selection.setAttrs({
      x: slot.x,
      y: slot.y,
      rotation: slot.rot || 0,
      visible: true,
      sceneFunc: (ctx, shape) => {
        path(ctx._context, w + 8, h + 8);
        ctx.strokeShape(shape);
      },
    });
    this.dashAnim.start();
    this.layer.batchDraw();
  }

  showHint(flavorId: string | null, target = -1) {
    const g = this.hintGroup;
    g.destroyChildren();
    const flavor = flavorId ? this.props.flavorsById[flavorId] : null;
    if (flavor) {
      this.props.box.slots.forEach((slot, i) => {
        if (!fitsSlot(slot.shape, flavor)) return;
        const { w, h } = cavitySize(slot.shape);
        const path = PATHS[slot.shape] || PATHS.round;
        g.add(
          new Konva.Shape({
            x: slot.x,
            y: slot.y,
            rotation: slot.rot || 0,
            fill: i === target ? 'rgba(232,196,104,0.48)' : 'rgba(232,196,104,0.14)',
            stroke: '#e8c468',
            strokeWidth: i === target ? 2.8 : 1.4,
            sceneFunc: (ctx, shape) => {
              path(ctx._context, w + 4, h + 4);
              ctx.fillStrokeShape(shape);
            },
          })
        );
      });
    }
    this.layer.batchDraw();
  }

  private nearestSlot(pt: { x: number; y: number }, flavor?: SkuItem, maxDist = 92): number {
    let best = -1;
    let bestD = maxDist;
    this.props.box.slots.forEach((s, i) => {
      if (flavor && !fitsSlot(s.shape, flavor)) return;
      const dd = Math.hypot(s.x - pt.x, s.y - pt.y);
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    });
    return best;
  }

  private pointerToBox(e: DragEvent): { x: number; y: number } | null {
    this.stage.setPointersPositions(e);
    const p = this.stage.getPointerPosition();
    if (!p) return null;
    return this.root.getAbsoluteTransform().copy().invert().point(p);
  }

  private bindPraline(node: Konva.Image, i: number, flavor: SkuItem) {
    node.on('mouseenter', () => {
      this.stage.container().style.cursor = 'grab';
    });
    node.on('mouseleave', () => {
      this.stage.container().style.cursor = '';
    });
    node.on('click tap', () => this.callbacks.onSelectSlot(i));
    node.on('dblclick dbltap', () => {
      this.callbacks.onClearSlot(i);
      this.callbacks.onSelectSlot(-1);
    });
    node.on('dragstart', () => {
      this.stage.container().style.cursor = 'grabbing';
      node.moveToTop();
      node.to({ scaleX: 1.1, scaleY: 1.1, shadowBlur: 18, shadowOffsetY: 12, duration: 0.12 });
      this.callbacks.onSelectSlot(-1);
      this.showHint(flavor.id);
    });
    node.on('dragmove', () => {
      const t = this.nearestSlot(node.position(), flavor);
      if (t !== this.dragTarget) {
        this.dragTarget = t;
        this.showHint(flavor.id, t);
      }
    });
    node.on('dragend', () => {
      this.stage.container().style.cursor = '';
      const t = this.nearestSlot(node.position(), flavor);
      this.dragTarget = undefined;
      this.showHint(null);
      const { x, y } = node.position();
      const { w, h } = this.props.box;
      const outside = x < -FRAME || y < -FRAME || x > w + FRAME || y > h + FRAME;
      if (t >= 0 && t !== i) {
        this.callbacks.onMoveSlot(i, t);
        return;
      }
      if (outside) {
        this.callbacks.onClearSlot(i);
        return;
      }
      const slot = this.props.box.slots[i];
      node.to({
        x: slot.x,
        y: slot.y,
        scaleX: 1,
        scaleY: 1,
        shadowBlur: 9,
        shadowOffsetY: 5,
        duration: 0.2,
        easing: Konva.Easings.EaseOut,
      });
    });
  }

  toCanvas(pixelWidth = 1400): { canvas: HTMLCanvasElement; padRatio: number } {
    const selVisible = this.selection.visible();
    this.selection.visible(false);
    this.hintGroup.visible(false);
    const plusNodes = this.cavityGroup.find('Text');
    plusNodes.forEach((n) => {
      n.setAttr('_v', n.visible());
      n.visible(false);
    });
    const { box } = this.props;
    const s = this.root.scaleX();
    const pad = 34;
    const rect = {
      x: this.root.x() - (FRAME + pad) * s,
      y: this.root.y() - (FRAME + pad) * s,
      width: (box.w + (FRAME + pad) * 2) * s,
      height: (box.h + (FRAME + pad) * 2) * s,
    };
    const canvas = this.layer.toCanvas({ ...rect, pixelRatio: pixelWidth / rect.width });
    plusNodes.forEach((n) => n.visible(Boolean(n.getAttr('_v'))));
    this.hintGroup.visible(true);
    this.selection.visible(selVisible);
    this.layer.batchDraw();
    return { canvas, padRatio: pad / (box.w + (FRAME + pad) * 2) };
  }
}
