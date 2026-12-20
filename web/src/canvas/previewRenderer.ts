import { BoxDesignState, BoxTemplate, EventTheme, SkuItem, TopperPreset } from '../types';
import { formatRp, cupPralineRotation } from '../lib/format';
import { BoxCanvasEngine, loadImage } from './BoxCanvasEngine';

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const ar = w / h;
  const iar = img.width / img.height;
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height;
  if (iar > ar) {
    sw = img.height * ar;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / ar;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawGoldQr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color = 'rgba(232, 196, 104, 0.85)'
) {
  const cells = 11;
  const step = size / cells;
  ctx.fillStyle = color;
  const finder = (r: number, c: number) => {
    const inCorner = (tr: number, tc: number) => r >= tr && r < tr + 3 && c >= tc && c < tc + 3;
    return inCorner(0, 0) || inCorner(0, cells - 3) || inCorner(cells - 3, 0);
  };
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const fill = finder(r, c) ? (r === 1 || c === 1 || r === cells - 2 || c === cells - 2 ? true : (r + c) % 2 === 0) : ((r * 7 + c * 13) % 5) < 2;
      if (fill) ctx.fillRect(x + c * step, y + r * step, step - 0.6, step - 0.6);
    }
  }
}

function summarizeSlots(design: BoxDesignState, flavorsById: Record<string, SkuItem>) {
  const counts: Record<string, number> = {};
  design.slots.forEach((id) => {
    if (id) counts[id] = (counts[id] || 0) + 1;
  });
  const items = Object.entries(counts)
    .map(([id, n]) => ({ flavor: flavorsById[id], n }))
    .filter((x) => Boolean(x.flavor))
    .sort((a, b) => b.n - a.n || a.flavor.name.localeCompare(b.flavor.name));
  const filled = design.slots.filter(Boolean).length;
  return { items, filled, total: design.slots.length };
}

export interface TastingCardComposition {
  boxTitle: string;
  subtitle: string;
  priceIdr: number;
  filled: number;
  total: number;
  unitLabel: string;
  items: Array<{ name: string; qtyText: string; flags?: string }>;
  topperLabel?: string;
  giftNote?: string;
}

const CLASSIC_PREVIEW_THEME: EventTheme = {
  id: 'classic',
  name: 'Classic Walnut',
  frameFinish: 'walnut',
  insert: '/assets/inserts/classic.jpg',
  scene: '/assets/scenes/classic.jpg',
  ribbon: ['#2F140D', '#A67C3B'],
};

async function composeInsideBoxFromTray(
  tray: HTMLCanvasElement,
  padRatio: number,
  isPortrait: boolean,
  boxName: string,
  priceIdr: number,
  theme: EventTheme
): Promise<string> {
  const [scene, wood, logo] = await Promise.all([
    loadImage(theme.scene || '/assets/scenes/classic.jpg'),
    loadImage('/assets/inserts/classic.jpg'),
    loadImage('/assets/logo-gold.png'),
  ]);

  const W = 1200;
  const H = 1380;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  if (scene) drawCover(ctx, scene, 0, 0, W, H);
  else {
    ctx.fillStyle = '#1e130e';
    ctx.fillRect(0, 0, W, H);
  }

  const vig = ctx.createRadialGradient(W / 2, H * 0.5, W * 0.22, W / 2, H * 0.5, W * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(18,10,6,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const maxTrayW = isPortrait ? W * 0.54 : W * 0.8;
  const maxTrayH = isPortrait ? H * 0.52 : H * 0.44;
  const scale = Math.min(maxTrayW / tray.width, maxTrayH / tray.height);
  const tw = tray.width * scale;
  const th = tray.height * scale;
  const padPx = tw * padRatio;
  const boxBodyW = tw - padPx * 2;
  const boxBodyH = th - padPx * 2;

  const trayX = (W - tw) / 2;
  const trayY = isPortrait ? H * 0.39 : H * 0.47;

  const lidW = boxBodyW;
  const lidH = isPortrait
    ? Math.min(boxBodyH * 0.46, trayY - 56)
    : Math.min(boxBodyH * 0.88, trayY - 58);
  const lidX = (W - lidW) / 2;
  const lidY = trayY + padPx - lidH - 2;

  const isWhiteFrame = theme.frameFinish === 'white';

  ctx.save();
  ctx.shadowColor = isWhiteFrame ? 'rgba(47, 20, 13, 0.24)' : 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = isWhiteFrame ? '#F4F1EC' : '#241610';
  ctx.beginPath();
  ctx.roundRect(lidX, lidY, lidW, lidH, [4, 4, 0, 0]);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lidX, lidY, lidW, lidH, [4, 4, 0, 0]);
  ctx.clip();
  if (isWhiteFrame) {
    const whiteLid = ctx.createLinearGradient(lidX, lidY, lidX, lidY + lidH);
    whiteLid.addColorStop(0, '#FAF8F4');
    whiteLid.addColorStop(0.55, '#F3EFE9');
    whiteLid.addColorStop(1, '#E8E2D8');
    ctx.fillStyle = whiteLid;
    ctx.fillRect(lidX, lidY, lidW, lidH);
    ctx.strokeStyle = 'rgba(214, 206, 195, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(lidX + 1, lidY + 1, lidW - 2, lidH - 2);
  } else {
    if (wood) {
      ctx.globalAlpha = 0.28;
      drawCover(ctx, wood, lidX, lidY, lidW, lidH);
      ctx.globalAlpha = 1;
    }
    const lidGrad = ctx.createLinearGradient(lidX, lidY, lidX, lidY + lidH);
    lidGrad.addColorStop(0, 'rgba(40,26,20,0.75)');
    lidGrad.addColorStop(0.5, 'rgba(30,19,14,0.88)');
    lidGrad.addColorStop(1, 'rgba(15,9,6,0.96)');
    ctx.fillStyle = lidGrad;
    ctx.fillRect(lidX, lidY, lidW, lidH);
  }

  if (theme.id !== 'classic') {
    const [rMain, rGold] = theme.ribbon;
    ctx.save();
    ctx.translate(lidX + lidW - 44, lidY + 44);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = rMain;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(-160, -11, 320, 22);
    ctx.fillStyle = rGold;
    ctx.fillRect(-160, -3.5, 320, 7);
    ctx.restore();
  }

  const midY = lidY + lidH * 0.44;
  ctx.textAlign = 'center';
  const foilPrimary = isWhiteFrame ? '#9B762F' : 'rgba(232, 196, 104, 0.88)';
  const foilSecondary = isWhiteFrame ? '#856426' : 'rgba(232, 196, 104, 0.78)';
  if (logo && lidH > 220) {
    const lw = Math.min(lidW * 0.34, 240);
    const lh = (lw * logo.height) / logo.width;
    ctx.save();
    if (!isWhiteFrame) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.94;
      ctx.drawImage(logo, W / 2 - lw / 2, lidY + lidH * 0.16, lw, lh);
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.95;
      ctx.filter = 'brightness(0.78) contrast(1.15)';
      ctx.drawImage(logo, W / 2 - lw / 2, lidY + lidH * 0.16, lw, lh);
      ctx.filter = 'none';
    }
    ctx.restore();
    ctx.fillStyle = foilPrimary;
    ctx.font = 'italic 500 22px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Keep the chocolate box in the chiller', W / 2, lidY + lidH * 0.56);
    ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = foilSecondary;
    ctx.fillText('WhatsApp  0818-0880-0006', W / 2, lidY + lidH * 0.65);
    drawGoldQr(ctx, W / 2 - 28, lidY + lidH * 0.71, 56, foilPrimary);
  } else {
    ctx.fillStyle = foilPrimary;
    ctx.font = 'italic 500 24px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Keep the chocolate box in the chiller', W / 2, midY);
    ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = foilSecondary;
    ctx.fillText('Louis-Aline Chocolatier, Bali, 0818-0880-0006', W / 2, midY + 30);
  }

  const hingeGrad = ctx.createLinearGradient(0, lidY + lidH - 28, 0, lidY + lidH);
  hingeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hingeGrad.addColorStop(1, isWhiteFrame ? 'rgba(130, 116, 102, 0.34)' : 'rgba(0,0,0,0.8)');
  ctx.fillStyle = hingeGrad;
  ctx.fillRect(lidX, lidY + lidH - 28, lidW, 28);
  ctx.restore();

  ctx.save();
  ctx.shadowColor = isWhiteFrame ? 'rgba(47, 20, 13, 0.28)' : 'rgba(0,0,0,0.58)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 16;
  ctx.drawImage(tray, trayX, trayY, tw, th);
  ctx.restore();

  ctx.fillStyle = isWhiteFrame ? 'rgba(190, 178, 162, 0.5)' : 'rgba(255,235,205,0.12)';
  ctx.fillRect(lidX, trayY + padPx - 3, lidW, 1.5);

  const capH = 74;
  ctx.fillStyle = 'rgba(26, 17, 13, 0.92)';
  ctx.fillRect(0, H - capH, W, capH);
  ctx.fillStyle = 'rgba(184, 140, 62, 0.45)';
  ctx.fillRect(0, H - capH, W, 1);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#faf7f2';
  ctx.font = '500 28px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(`${boxName}  -  ${theme.name}`, 48, H - capH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8c468';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatRp(priceIdr), W - 48, H - capH / 2);

  return c.toDataURL('image/jpeg', 0.92);
}

async function composeGiftPresentationFromTray(
  tray: HTMLCanvasElement,
  boxName: string,
  priceIdr: number,
  theme: EventTheme
): Promise<string> {
  const scene = await loadImage(theme.scene || '/assets/scenes/classic.jpg');

  const W = 1200;
  const H = 1200;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  if (scene) drawCover(ctx, scene, 0, 0, W, H);
  else {
    ctx.fillStyle = '#21150f';
    ctx.fillRect(0, 0, W, H);
  }

  const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.24, W / 2, H / 2, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(18,10,6,0.36)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const maxW = W * 0.82;
  const maxH = H * 0.7;
  const scale = Math.min(maxW / tray.width, maxH / tray.height);
  const dw = tray.width * scale;
  const dh = tray.height * scale;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 22;
  ctx.drawImage(tray, (W - dw) / 2, (H - dh - 40) / 2, dw, dh);
  ctx.restore();

  const capH = 72;
  ctx.fillStyle = 'rgba(26, 17, 13, 0.92)';
  ctx.fillRect(0, H - capH, W, capH);
  ctx.fillStyle = 'rgba(184, 140, 62, 0.45)';
  ctx.fillRect(0, H - capH, W, 1);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#faf7f2';
  ctx.font = '500 26px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(`Louis-Aline Chocolatier  -  ${boxName}`, 48, H - capH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8c468';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatRp(priceIdr), W - 48, H - capH / 2);

  return c.toDataURL('image/jpeg', 0.92);
}

function composeTastingCardFromTray(
  tray: HTMLCanvasElement,
  comp: TastingCardComposition
): string {
  const W = 1200;
  const H = 1360;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#faf7f2';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#e4dacd';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  ctx.fillStyle = '#6b5a50';
  ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DENPASAR, BALI - ATELIER TASTING CARD', W / 2, 74);

  ctx.fillStyle = '#1a110d';
  ctx.font = '500 46px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Louis-Aline Chocolatier', W / 2, 122);

  ctx.fillStyle = '#6b5a50';
  ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${comp.boxTitle}, ${comp.subtitle} - ${formatRp(comp.priceIdr)}`, W / 2, 156);

  const maxW = W - 150;
  const maxH = 600;
  const scale = Math.min(maxW / tray.width, maxH / tray.height);
  const dw = tray.width * scale;
  const dh = tray.height * scale;
  ctx.save();
  ctx.shadowColor = 'rgba(26, 17, 13, 0.16)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.drawImage(tray, (W - dw) / 2, 186, dw, dh);
  ctx.restore();

  const listY = 206 + dh + 28;
  ctx.strokeStyle = '#e4dacd';
  ctx.beginPath();
  ctx.moveTo(76, listY - 22);
  ctx.lineTo(W - 76, listY - 22);
  ctx.stroke();

  ctx.fillStyle = '#6b5a50';
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `COMPOSITION (${comp.filled}/${comp.total} ${comp.unitLabel.toUpperCase()})`,
    76,
    listY + 6
  );

  const colW = (W - 152) / 2;
  comp.items.slice(0, 14).forEach((item, idx) => {
    const col = idx < 7 ? 0 : 1;
    const row = idx % 7;
    const x = 76 + col * colW;
    const y = listY + 52 + row * 40;
    const label = `${item.qtyText}  ${item.name}`;
    ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#1a110d';
    ctx.fillText(label, x, y);
    const labelW = ctx.measureText(label).width;
    if (item.flags) {
      ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#8c6725';
      ctx.fillText(` - ${item.flags}`, x + labelW + 8, y);
    }
  });

  let fy = H - 120;
  ctx.fillStyle = '#5a4a40';
  ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
  if (comp.topperLabel) {
    ctx.fillText(`Acrylic Topper: "${comp.topperLabel}"`, 76, fy);
    fy += 28;
  }
  if (comp.giftNote?.trim()) {
    ctx.font = 'italic 400 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Note: "${comp.giftNote.trim().slice(0, 86)}"`, 76, fy);
  }

  ctx.fillStyle = '#6b5a50';
  ctx.textAlign = 'center';
  ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('LOUIS-ALINE CHOCOLATIER BALI, WA 0818-0880-0006, 09:00 to 19:00 WITA', W / 2, H - 52);

  return c.toDataURL('image/jpeg', 0.92);
}

/** 1. "Inside the Box" - Authentic hinged open-box presentation matching real Louis-Aline photography. */
export async function renderInsideBoxView(
  engine: BoxCanvasEngine,
  box: BoxTemplate,
  theme: EventTheme
): Promise<string> {
  const { canvas: tray, padRatio } = engine.toCanvas(1300);
  return composeInsideBoxFromTray(tray, padRatio, box.h > box.w, box.name, box.price, theme);
}

/** 2. "Gift Presentation" - Clean overhead studio presentation with understated editorial caption. */
export async function renderGiftPresentationView(
  engine: BoxCanvasEngine,
  box: BoxTemplate,
  theme: EventTheme
): Promise<string> {
  const { canvas: tray } = engine.toCanvas(1350);
  return composeGiftPresentationFromTray(tray, box.name, box.price, theme);
}

/** 3. "Tasting Card" - Gallery ivory editorial composition card. */
export async function renderTastingCardView(
  engine: BoxCanvasEngine,
  box: BoxTemplate,
  theme: EventTheme,
  toppers: TopperPreset[],
  flavorsById: Record<string, SkuItem>,
  design: BoxDesignState
): Promise<string> {
  const { items, filled, total } = summarizeSlots(design, flavorsById);
  const { canvas: tray } = engine.toCanvas(1280);
  const preset = toppers.find((tp) => tp.id === design.topper);
  const topperLabel = design.topper === 'custom' ? design.topperText.trim() : preset?.text;

  return composeTastingCardFromTray(tray, {
    boxTitle: box.name,
    subtitle: theme.name,
    priceIdr: box.price,
    filled,
    total,
    unitLabel: 'pieces',
    items: items.map(({ flavor, n }) => ({
      name: flavor.name,
      qtyText: `${n}×`,
      flags: [flavor.alcohol ? 'alcohol' : '', flavor.nuts ? 'nuts' : '']
        .filter(Boolean)
        .join(', '),
    })),
    topperLabel: topperLabel || undefined,
    giftNote: design.message,
  });
}

/** 4. Admin Kitchen Packing Blueprint - pure offscreen canvas renderer (no live Konva stage required!) */
export function renderAdminPackingBlueprint(
  orderCode: string,
  box: BoxTemplate,
  flavorsById: Record<string, SkuItem>,
  design: BoxDesignState
): string {
  const W = 1200;
  const H = 1280;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#e7e1d8';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  ctx.fillStyle = '#1a110d';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`KITCHEN PACKING BLUEPRINT - ${orderCode}`, 52, 68);
  ctx.fillStyle = '#61554d';
  ctx.font = '400 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${box.name}, Theme: ${design.theme}, Topper: ${design.topper === 'custom' ? design.topperText : design.topper}`,
    52,
    98
  );

  const mapMaxW = W - 120;
  const mapMaxH = 540;
  const scale = Math.min(mapMaxW / box.w, mapMaxH / box.h);
  const dw = box.w * scale;
  const dh = box.h * scale;
  const ox = (W - dw) / 2;
  const oy = 132;

  ctx.fillStyle = '#faf7f2';
  ctx.strokeStyle = '#1a110d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(ox - 12, oy - 12, dw + 24, dh + 24, 6);
  ctx.fill();
  ctx.stroke();

  if (box.topper) {
    const t = box.topper;
    ctx.strokeStyle = '#b88c3e';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(ox + (t.x - t.w / 2) * scale, oy + (t.y - t.h / 2) * scale, t.w * scale, t.h * scale);
    ctx.setLineDash([]);
    ctx.fillStyle = '#8c6725';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      design.topper === 'none' ? 'LOGO / NO TOPPER' : `TOPPER: ${design.topperText || design.topper}`,
      ox + t.x * scale,
      oy + t.y * scale
    );
  }

  box.slots.forEach((slot, i) => {
    const x = ox + slot.x * scale;
    const y = oy + slot.y * scale;
    const flavorId = design.slots[i];
    const flavor = flavorId ? flavorsById[flavorId] : null;

    ctx.fillStyle = flavor ? '#1a110d' : '#d6ccc2';
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b88c3e';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x, y);

    if (flavor) {
      ctx.fillStyle = '#1a110d';
      ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(flavor.name.slice(0, 14), x, y + 30);
    }
  });

  const startY = oy + dh + 58;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1a110d';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Slot-by-Slot Placement Checklist:', 52, startY);

  const cols = 3;
  const colW = (W - 104) / cols;
  box.slots.forEach((slot, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 52 + col * colW;
    const y = startY + 34 + row * 30;
    const id = design.slots[i];
    const label = id ? flavorsById[id]?.name || id : '(empty)';
    ctx.fillStyle = '#1a110d';
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`#${String(i + 1).padStart(2, '0')} [${slot.shape}]  ${label}`, x, y);
  });

  const tally = summarizeSlots(design, flavorsById);
  const tallyY = H - 150;
  ctx.strokeStyle = '#e7e1d8';
  ctx.beginPath();
  ctx.moveTo(52, tallyY - 22);
  ctx.lineTo(W - 52, tallyY - 22);
  ctx.stroke();
  ctx.fillStyle = '#1a110d';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Chiller Pick Summary:', 52, tallyY);
  ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
  const summaryText = tally.items.map((x) => `${x.n}× ${x.flavor.name}`).join(', ');
  ctx.fillStyle = '#61554d';
  ctx.fillText(summaryText.slice(0, 115), 52, tallyY + 30);
  if (summaryText.length > 115) {
    ctx.fillText(summaryText.slice(115, 230), 52, tallyY + 54);
  }
  if (design.message) {
    ctx.fillStyle = '#8c6725';
    ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Gift Card Note: "${design.message}"`, 52, H - 46);
  }

  return c.toDataURL('image/png');
}

const THUMB_SIZE = 240;

function encodeCompactThumbnail(canvas: HTMLCanvasElement): string {
  const webp = canvas.toDataURL('image/webp', 0.86);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', 0.86);
}

function trayToSquareThumb(tray: HTMLCanvasElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F3EFE9';
  ctx.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE);
  const pad = 12;
  const maxDim = THUMB_SIZE - pad * 2;
  const scale = Math.min(maxDim / tray.width, maxDim / tray.height);
  const w = tray.width * scale;
  const h = tray.height * scale;
  ctx.drawImage(tray, (THUMB_SIZE - w) / 2, (THUMB_SIZE - h) / 2, w, h);
  return encodeCompactThumbnail(canvas);
}

function drawWalnutBoxBase(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  framePad: number,
  wood: HTMLImageElement | null
): { ix: number; iy: number; iw: number; ih: number } {
  if (wood) {
    drawCover(ctx, wood, x, y, w, h);
    ctx.fillStyle = 'rgba(32, 18, 12, 0.28)';
    ctx.fillRect(x, y, w, h);
  } else {
    ctx.fillStyle = '#3A2319';
    ctx.fillRect(x, y, w, h);
  }

  const spec = ctx.createLinearGradient(x, y, x + w, y + h);
  spec.addColorStop(0, 'rgba(255,232,205,0.16)');
  spec.addColorStop(0.15, 'rgba(255,232,205,0.03)');
  spec.addColorStop(0.85, 'rgba(0,0,0,0.18)');
  spec.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = spec;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = 'rgba(12,7,5,0.7)';
  ctx.lineWidth = Math.max(1.2, framePad * 0.08);
  ctx.strokeRect(x, y, w, h);

  const ix = x + framePad;
  const iy = y + framePad;
  const iw = w - framePad * 2;
  const ih = h - framePad * 2;

  ctx.fillStyle = '#120b08';
  ctx.fillRect(ix - 2, iy - 2, iw + 4, ih + 4);

  const bedGrad = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
  bedGrad.addColorStop(0, '#251a15');
  bedGrad.addColorStop(0.5, '#1d1410');
  bedGrad.addColorStop(1, '#150e0b');
  ctx.fillStyle = bedGrad;
  ctx.fillRect(ix, iy, iw, ih);

  const wallTop = ctx.createLinearGradient(ix, iy, ix, iy + ih * 0.14);
  wallTop.addColorStop(0, 'rgba(0,0,0,0.48)');
  wallTop.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wallTop;
  ctx.fillRect(ix, iy, iw, ih * 0.14);

  const wallLeft = ctx.createLinearGradient(ix, iy, ix + iw * 0.09, iy);
  wallLeft.addColorStop(0, 'rgba(0,0,0,0.34)');
  wallLeft.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wallLeft;
  ctx.fillRect(ix, iy, iw * 0.09, ih);

  return { ix, iy, iw, ih };
}

function drawSculptedRoundWell(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  const g = ctx.createRadialGradient(
    cx - radius * 0.18,
    cy - radius * 0.18,
    radius * 0.12,
    cx,
    cy,
    radius
  );
  g.addColorStop(0, '#261a14');
  g.addColorStop(0.76, '#140d09');
  g.addColorStop(1, '#0c0705');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,232,205,0.1)';
  ctx.lineWidth = Math.max(0.9, radius * 0.03);
  ctx.stroke();
  ctx.restore();
}

function drawFlutedPaperCup(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  const lobes = 26;
  ctx.beginPath();
  for (let i = 0; i <= 140; i++) {
    const t = (i / 140) * Math.PI * 2;
    const k = 0.96 + 0.04 * Math.cos(t * lobes);
    const px = Math.cos(t) * radius * k;
    const py = Math.sin(t) * radius * k;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius);
  g.addColorStop(0, '#0e0907');
  g.addColorStop(0.78, '#17100c');
  g.addColorStop(1, '#2a201b');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,235,215,0.14)';
  ctx.lineWidth = Math.max(0.8, radius * 0.025);
  ctx.stroke();
  ctx.restore();
}

async function renderNamaTrayCanvas(
  sections: Array<string | null>,
  targetWidth = 1100
): Promise<{ canvas: HTMLCanvasElement; padRatio: number }> {
  const uniqueIds = Array.from(new Set(sections.filter((s): s is string => Boolean(s))));
  const [wood, ...imgs] = await Promise.all([
    loadImage('/assets/inserts/classic.jpg'),
    ...uniqueIds.map((id) => loadImage(`/assets/Nama/top/${id}.png`)),
  ]);
  const imgById = Object.fromEntries(uniqueIds.map((id, i) => [id, imgs[i]]));

  const W = targetWidth;
  const H = Math.round(W * 0.56);
  const framePad = Math.round(W * 0.024);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { ix, iy, iw, ih } = drawWalnutBoxBase(ctx, 0, 0, W, H, framePad, wood);

  const parchH = Math.round(ih * 0.085);
  const drawParchment = (py: number, flip = false) => {
    const grad = ctx.createLinearGradient(ix, py, ix, py + parchH);
    if (!flip) {
      grad.addColorStop(0, '#FAF8F4');
      grad.addColorStop(0.65, '#EFEAE2');
      grad.addColorStop(1, '#CFC6BA');
    } else {
      grad.addColorStop(0, '#CFC6BA');
      grad.addColorStop(0.35, '#EFEAE2');
      grad.addColorStop(1, '#FAF8F4');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(ix, py, iw, parchH);
  };
  drawParchment(iy, false);
  drawParchment(iy + ih - parchH, true);

  const split = Math.max(1, sections.length);
  const colsPerSec = 10 / split;
  const gridX = ix + 4;
  const gridW = iw - 8;
  const gridY = iy + parchH + 3;
  const gridH = ih - parchH * 2 - 6;
  const cellW = gridW / 10;
  const cellH = gridH / 5;
  const cubeW = cellW - 1.5;
  const cubeH = cellH - 1.5;

  for (let secIdx = 0; secIdx < split; secIdx++) {
    const flId = sections[secIdx];
    const sprite = flId ? imgById[flId] : null;
    const startCol = secIdx * colsPerSec;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < colsPerSec; c++) {
        const cx = gridX + (startCol + c + 0.5) * cellW;
        const cy = gridY + (r + 0.5) * cellH;
        if (sprite) {
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.42)';
          ctx.shadowBlur = Math.max(2, W * 0.004);
          ctx.shadowOffsetY = Math.max(1, W * 0.002);
          ctx.drawImage(sprite, cx - cubeW / 2, cy - cubeH / 2, cubeW, cubeH);
          ctx.restore();
        }
      }
    }
    if (secIdx > 0) {
      const divX = gridX + startCol * cellW;
      const divGrad = ctx.createLinearGradient(divX - 2, gridY, divX + 2, gridY);
      divGrad.addColorStop(0, '#A59B90');
      divGrad.addColorStop(0.5, '#F5F2EC');
      divGrad.addColorStop(1, '#8D847A');
      ctx.fillStyle = divGrad;
      ctx.fillRect(divX - 1.5, gridY - 2, 3, gridH + 4);
    }
  }

  return { canvas, padRatio: framePad / W };
}

async function renderMendiantTrayCanvas(
  slots: Array<string | null>,
  topImageById: Record<string, string>,
  targetWidth = 1100
): Promise<{ canvas: HTMLCanvasElement; padRatio: number }> {
  const uniqueIds = Array.from(new Set(slots.filter((x): x is string => Boolean(x))));
  const [wood, ...imgs] = await Promise.all([
    loadImage('/assets/inserts/classic.jpg'),
    ...uniqueIds.map((id) =>
      loadImage(topImageById[id] || '/assets/Mendiant/34-cut/mendiant-dark-orange.png')
    ),
  ]);
  const imgById = Object.fromEntries(uniqueIds.map((id, i) => [id, imgs[i]]));

  const W = targetWidth;
  const H = Math.round(W * 0.48);
  const framePad = Math.round(W * 0.025);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { ix, iy, iw, ih } = drawWalnutBoxBase(ctx, 0, 0, W, H, framePad, wood);

  const padX = iw * 0.04;
  const padY = ih * 0.06;
  const cellW = (iw - padX * 2) / 5;
  const cellH = (ih - padY * 2) / 2;
  const wellR = Math.min(cellW, cellH) * 0.43;
  const coinSize = wellR * 2.08;

  for (let i = 0; i < 10; i++) {
    const r = Math.floor(i / 5);
    const c = i % 5;
    const cx = ix + padX + (c + 0.5) * cellW;
    const cy = iy + padY + (r + 0.5) * cellH;
    drawSculptedRoundWell(ctx, cx, cy, wellR);
    const id = slots[i];
    const sprite = id ? imgById[id] : null;
    if (sprite) {
      const s = Math.min(coinSize / sprite.width, coinSize / sprite.height);
      const dw = sprite.width * s;
      const dh = sprite.height * s;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.ellipse(wellR * 0.08, wellR * 0.14, dw * 0.44, dh * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = 'rgba(0,0,0,0.74)';
      ctx.shadowBlur = Math.max(5, W * 0.012);
      ctx.shadowOffsetX = Math.max(2, W * 0.004);
      ctx.shadowOffsetY = Math.max(3, W * 0.006);
      ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
  }

  return { canvas, padRatio: framePad / W };
}

async function renderMixTrayCanvas(
  pralineSlots: Array<string | null>,
  mendiantSlots: Array<string | null>,
  topImageById: Record<string, string>,
  targetWidth = 1100,
  skusById?: Record<string, SkuItem>
): Promise<{ canvas: HTMLCanvasElement; padRatio: number }> {
  const uniquePralines = Array.from(new Set(pralineSlots.filter((x): x is string => Boolean(x))));
  const uniqueCoins = Array.from(new Set(mendiantSlots.filter((x): x is string => Boolean(x))));
  const [wood, pralineImgs, coinImgs] = await Promise.all([
    loadImage('/assets/inserts/classic.jpg'),
    Promise.all(uniquePralines.map((id) => loadImage(`/assets/Praline/top/${id}.png`))),
    Promise.all(
      uniqueCoins.map((id) =>
        loadImage(topImageById[id] || '/assets/Mendiant/34-cut/mendiant-dark-orange.png')
      )
    ),
  ]);
  const pralineById = Object.fromEntries(uniquePralines.map((id, i) => [id, pralineImgs[i]]));
  const coinById = Object.fromEntries(uniqueCoins.map((id, i) => [id, coinImgs[i]]));

  const W = targetWidth;
  const H = Math.round(W * 0.66);
  const framePad = Math.round(W * 0.025);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { ix, iy, iw, ih } = drawWalnutBoxBase(ctx, 0, 0, W, H, framePad, wood);

  const padX = iw * 0.035;
  const padY = ih * 0.045;
  const colW = (iw - padX * 2) / 6;
  const rowH = (ih - padY * 2) / 4;
  const wellR = Math.min(colW, rowH) * 0.43;
  const itemSize = wellR * 1.98;

  const drawCell = (
    sprite: HTMLImageElement | null,
    col: number,
    row: number,
    isCoin: boolean,
    rotDeg = 0
  ) => {
    const cx = ix + padX + (col + 0.5) * colW;
    const cy = iy + padY + (row + 0.5) * rowH;
    drawFlutedPaperCup(ctx, cx, cy, isCoin ? wellR * 1.04 : wellR);

    if (!sprite) return;
    const s = Math.min(
      (isCoin ? itemSize * 1.08 : itemSize * 0.92) / sprite.width,
      (isCoin ? itemSize * 1.08 : itemSize * 0.92) / sprite.height
    );
    const dw = sprite.width * s;
    const dh = sprite.height * s;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.ellipse(
      2,
      isCoin ? wellR * 0.14 : wellR * 0.1,
      (dw / 2) * (isCoin ? 0.9 : 0.8),
      (dh / 2) * (isCoin ? 0.76 : 0.8),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    if (!isCoin && rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
    ctx.shadowColor = 'rgba(0,0,0,0.74)';
    ctx.shadowBlur = Math.max(4, W * 0.01);
    ctx.shadowOffsetX = Math.max(2, W * 0.003);
    ctx.shadowOffsetY = Math.max(3, W * 0.006);
    ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  };

  for (let i = 0; i < 8; i++) {
    const pid = pralineSlots[i];
    const rot = pid ? cupPralineRotation(pid, skusById?.[pid]?.shape, i) : 0;
    drawCell(pid ? pralineById[pid] : null, i % 2, Math.floor(i / 2), false, rot);
  }
  for (let i = 0; i < 8; i++) {
    drawCell(
      mendiantSlots[i] ? coinById[mendiantSlots[i]!] : null,
      2 + (i % 2),
      Math.floor(i / 2),
      true
    );
  }
  for (let i = 0; i < 8; i++) {
    const pid = pralineSlots[8 + i];
    const rot = pid ? cupPralineRotation(pid, skusById?.[pid]?.shape, 8 + i) : 0;
    drawCell(pid ? pralineById[pid] : null, 4 + (i % 2), Math.floor(i / 2), false, rot);
  }

  return { canvas, padRatio: framePad / W };
}

/**
 * Renders Inside / Presentation / Tasting views for Nama, Mendiants, and Mix boxes.
 */
export async function renderCustomTrayPreview(opts: {
  kind: 'nama' | 'mendiants' | 'mix';
  tab: 'inside' | 'presentation' | 'tasting';
  boxTitle: string;
  priceIdr: number;
  composition: TastingCardComposition;
  namaSections?: Array<string | null>;
  mendiantSlots?: Array<string | null>;
  mixPralineSlots?: Array<string | null>;
  mixMendiantSlots?: Array<string | null>;
  topImageById?: Record<string, string>;
  skusById?: Record<string, SkuItem>;
}): Promise<string> {
  const topMap = opts.topImageById || {};
  const { canvas: tray, padRatio } =
    opts.kind === 'nama'
      ? await renderNamaTrayCanvas(opts.namaSections || [], 1250)
      : opts.kind === 'mendiants'
        ? await renderMendiantTrayCanvas(opts.mendiantSlots || [], topMap, 1250)
        : await renderMixTrayCanvas(
            opts.mixPralineSlots || [],
            opts.mixMendiantSlots || [],
            topMap,
            1250,
            opts.skusById
          );

  if (opts.tab === 'inside') {
    return composeInsideBoxFromTray(
      tray,
      padRatio,
      false,
      opts.boxTitle,
      opts.priceIdr,
      CLASSIC_PREVIEW_THEME
    );
  }
  if (opts.tab === 'presentation') {
    return composeGiftPresentationFromTray(tray, opts.boxTitle, opts.priceIdr, CLASSIC_PREVIEW_THEME);
  }
  return composeTastingCardFromTray(tray, opts.composition);
}

/**
 * Captures a compact 240x240 studio thumbnail directly from the live Konva box canvas.
 */
export function capturePralineBoxThumbnail(engine: BoxCanvasEngine): string | undefined {
  try {
    const { canvas: tray } = engine.toCanvas(360);
    return trayToSquareThumb(tray);
  } catch {
    return undefined;
  }
}

/**
 * Renders a 240x240 thumbnail of a custom 50-cube (5x10) Nama box.
 */
export async function renderNamaBoxThumbnail(sections: string[]): Promise<string | undefined> {
  try {
    const { canvas: tray } = await renderNamaTrayCanvas(sections, 360);
    return trayToSquareThumb(tray);
  } catch {
    return undefined;
  }
}

/**
 * Renders a 240x240 thumbnail of a custom 10-coin Mendiants box.
 */
export async function renderMendiantBoxThumbnail(
  slots: Array<string | null>,
  topImageById: Record<string, string>
): Promise<string | undefined> {
  try {
    const { canvas: tray } = await renderMendiantTrayCanvas(slots, topImageById, 360);
    return trayToSquareThumb(tray);
  } catch {
    return undefined;
  }
}

/**
 * Renders a 240x240 thumbnail of a custom 24-piece Mixed Pralines & Mendiants hamper.
 */
export async function renderMixBoxThumbnail(
  pralineSlots: Array<string | null>,
  mendiantSlots: Array<string | null>,
  topImageById: Record<string, string>,
  skusById?: Record<string, SkuItem>
): Promise<string | undefined> {
  try {
    const { canvas: tray } = await renderMixTrayCanvas(
      pralineSlots,
      mendiantSlots,
      topImageById,
      360,
      skusById
    );
    return trayToSquareThumb(tray);
  } catch {
    return undefined;
  }
}
