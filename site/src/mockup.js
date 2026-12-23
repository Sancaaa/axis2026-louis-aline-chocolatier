// Generates studio/lifestyle mockups + a printable packing sheet from the live Konva box.
import { THEME_BY_ID, TOPPER_BY_ID, BOX_BY_ID, formatRp } from './data/boxes.js';
import { FLAVOR_BY_ID } from './data/flavors.js';
import { loadImage } from './BoxCanvas.js';
import { summary } from './actions.js';

function drawCover(ctx, img, x, y, w, h) {
  const ar = w / h;
  const iar = img.width / img.height;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (iar > ar) {
    sw = img.height * ar;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / ar;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/** 1. Flat-lay lifestyle mockup on the matching scene photo. */
export async function renderLifestyleMockup(boxCanvas, design) {
  const box = BOX_BY_ID[design.boxId];
  const theme = THEME_BY_ID[box.themable ? design.theme : 'classic'];
  const scene = await loadImage(theme.scene);
  const { canvas: tray } = boxCanvas.toCanvas(1400);

  const W = 1200, H = 1200;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  if (scene) drawCover(ctx, scene, 0, 0, W, H);
  else {
    ctx.fillStyle = '#251711';
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle vignette so the box pops in the center
  const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Place custom tray right in the open center
  const maxW = W * 0.76, maxH = H * 0.68;
  const scale = Math.min(maxW / tray.width, maxH / tray.height);
  const dw = tray.width * scale;
  const dh = tray.height * scale;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 20;
  ctx.drawImage(tray, (W - dw) / 2, (H - dh) / 2, dw, dh);
  ctx.restore();

  // Brand caption pill at the bottom
  ctx.fillStyle = 'rgba(30, 18, 12, 0.78)';
  const pw = 470, ph = 48, px = (W - pw) / 2, py = H - 72;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 24);
  ctx.fill();
  ctx.fillStyle = '#f5dfb0';
  ctx.font = '600 20px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Louis-Aline Chocolatier  •  ${box.name}  •  ${formatRp(box.price)}`, W / 2, py + ph / 2);

  return c.toDataURL('image/jpeg', 0.92);
}

/** 2. Open Gift Box presentation (lid open behind with gold logo + ribbon + tray below). */
export async function renderOpenBoxMockup(boxCanvas, design) {
  const box = BOX_BY_ID[design.boxId];
  const theme = THEME_BY_ID[box.themable ? design.theme : 'classic'];
  const [scene, wood, logo] = await Promise.all([
    loadImage(theme.scene),
    loadImage('/assets/inserts/classic.jpg'),
    loadImage('/assets/logo-gold.png'),
  ]);
  const { canvas: tray, padRatio } = boxCanvas.toCanvas(1300);

  const W = 1200, H = 1380;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  if (scene) drawCover(ctx, scene, 0, 0, W, H);
  else {
    ctx.fillStyle = '#241610';
    ctx.fillRect(0, 0, W, H);
  }

  // Size tray and matching lid
  const maxTrayW = W * 0.78;
  const maxTrayH = H * 0.46;
  const scale = Math.min(maxTrayW / tray.width, maxTrayH / tray.height);
  const tw = tray.width * scale;
  const th = tray.height * scale;
  const padPx = tw * padRatio;
  const boxBodyW = tw - padPx * 2;
  const boxBodyH = th - padPx * 2;

  const trayX = (W - tw) / 2;
  const trayY = H * 0.48;
  const lidW = boxBodyW;
  const lidH = Math.min(boxBodyH * 0.92, trayY - 64);
  const lidX = (W - lidW) / 2;
  const lidY = trayY + padPx - lidH - 8;

  // Draw open lid above the tray
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#2c1911';
  ctx.beginPath();
  ctx.roundRect(lidX, lidY, lidW, lidH, 8);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lidX, lidY, lidW, lidH, 8);
  ctx.clip();
  if (wood) drawCover(ctx, wood, lidX, lidY, lidW, lidH);
  // Subtle dark sheen
  const sheen = ctx.createLinearGradient(lidX, lidY, lidX, lidY + lidH);
  sheen.addColorStop(0, 'rgba(255,220,180,0.12)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = sheen;
  ctx.fillRect(lidX, lidY, lidW, lidH);

  // Diagonal ribbon accent bottom-right + top-left
  const [rMain, rGold] = theme.ribbon;
  ctx.save();
  ctx.translate(lidX + lidW - 60, lidY + lidH - 60);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = rMain;
  ctx.fillRect(-200, -14, 400, 28);
  ctx.fillStyle = rGold;
  ctx.fillRect(-200, -5, 400, 10);
  ctx.restore();

  ctx.save();
  ctx.translate(lidX + 85, lidY + 85);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = rMain;
  ctx.fillRect(-220, -14, 440, 28);
  ctx.fillStyle = rGold;
  ctx.fillRect(-220, -5, 440, 10);
  ctx.restore();

  // Logo centered on lid
  if (logo) {
    const lw = Math.min(lidW * 0.52, 420);
    const lh = (lw * logo.height) / logo.width;
    ctx.drawImage(logo, lidX + (lidW - lw) / 2, lidY + (lidH - lh) / 2 - 10, lw, lh);
  }
  ctx.fillStyle = 'rgba(245, 223, 176, 0.85)';
  ctx.font = '500 18px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Keep the chocolate box in the chiller  •  WA 081808800006', W / 2, lidY + lidH - 22);
  ctx.restore();

  // Draw the custom tray below
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 18;
  ctx.drawImage(tray, trayX, trayY, tw, th);
  ctx.restore();

  // Bottom price & theme tag
  ctx.fillStyle = 'rgba(30, 18, 12, 0.82)';
  ctx.beginPath();
  ctx.roundRect((W - 430) / 2, H - 64, 430, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#f5dfb0';
  ctx.font = '600 19px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${box.name} (${theme.name})  —  ${formatRp(box.price)}`, W / 2, H - 43);

  return c.toDataURL('image/jpeg', 0.92);
}

/** 3. Clean Shareable Summary Card with flavour breakdown & counts. */
export async function renderSummaryCardMockup(boxCanvas, design) {
  const box = BOX_BY_ID[design.boxId];
  const theme = THEME_BY_ID[box.themable ? design.theme : 'classic'];
  const { items, filled, total } = summary(design);
  const { canvas: tray } = boxCanvas.toCanvas(1200);

  const W = 1200, H = 1360;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#faf5ee';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d8c8b6';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // Header
  ctx.fillStyle = '#2a1810';
  ctx.font = '700 44px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Louis-Aline Chocolatier', W / 2, 86);
  ctx.fillStyle = '#78665c';
  ctx.font = '500 20px Inter, sans-serif';
  ctx.fillText(`Custom ${box.name}  •  ${theme.name} Theme  •  ${formatRp(box.price)}`, W / 2, 122);

  // Box preview
  const maxW = W - 160, maxH = 620;
  const scale = Math.min(maxW / tray.width, maxH / tray.height);
  const dw = tray.width * scale, dh = tray.height * scale;
  ctx.drawImage(tray, (W - dw) / 2, 155, dw, dh);

  // Flavour breakdown columns
  const listY = 175 + dh + 28;
  ctx.fillStyle = '#2a1810';
  ctx.font = '600 20px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Selection (${filled}/${total} pcs):`, 72, listY);

  ctx.font = '500 18px Inter, sans-serif';
  const colW = (W - 144) / 2;
  items.slice(0, 14).forEach(({ flavor, n }, idx) => {
    const col = idx < 7 ? 0 : 1;
    const row = idx % 7;
    const x = 72 + col * colW;
    const y = listY + 38 + row * 34;
    ctx.fillStyle = '#2a1810';
    ctx.fillText(`${n}×  ${flavor.name}`, x, y);
    const flags = [flavor.alcohol ? 'alcohol' : '', flavor.nuts ? 'nuts' : ''].filter(Boolean).join(', ');
    if (flags) {
      ctx.fillStyle = '#9b5a3c';
      ctx.fillText(` (${flags})`, x + ctx.measureText(`${n}×  ${flavor.name}`).width + 4, y);
    }
  });

  // Topper / gift card footer
  const preset = TOPPER_BY_ID[design.topper];
  const topperLabel = design.topper === 'custom' ? design.topperText.trim() : preset?.text;
  let fy = H - 118;
  ctx.fillStyle = '#5c493e';
  ctx.font = '500 18px Inter, sans-serif';
  if (topperLabel) {
    ctx.fillText(`Acrylic Topper: "${topperLabel}"`, 72, fy);
    fy += 30;
  }
  if (design.message?.trim()) {
    ctx.fillText(`Card Message: "${design.message.trim().slice(0, 82)}"`, 72, fy);
  }

  ctx.fillStyle = '#8b5a2b';
  ctx.textAlign = 'center';
  ctx.font = '600 17px Inter, sans-serif';
  ctx.fillText('Order via WhatsApp: 081808800006  •  Bali Artisan Chocolate', W / 2, H - 46);

  return c.toDataURL('image/jpeg', 0.92);
}

/** 4. Numbered Packing Sheet for the chocolatier so every slot matches 1:1. */
export function renderPackingSheet(boxCanvas, design) {
  const box = BOX_BY_ID[design.boxId];
  const { canvas: tray } = boxCanvas.toCanvas(1200);
  const W = 1200, H = 1320;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#111';
  ctx.font = '700 28px Inter, sans-serif';
  ctx.fillText(`PACKING SHEET — ${box.name} (${design.theme})`, 48, 56);

  const scale = Math.min((W - 96) / tray.width, 620 / tray.height);
  const dw = tray.width * scale, dh = tray.height * scale;
  const tx = (W - dw) / 2, ty = 84;
  ctx.globalAlpha = 0.35;
  ctx.drawImage(tray, tx, ty, dw, dh);
  ctx.globalAlpha = 1;

  // Map box coordinates onto drawn tray (BoxCanvas frame=38, export pad=50)
  const fullW = box.w + (38 + 50) * 2;
  const fullH = box.h + (38 + 50) * 2;
  const kx = dw / fullW;
  const ky = dh / fullH;
  const bx0 = tx + (38 + 50) * kx;
  const by0 = ty + (38 + 50) * ky;

  box.slots.forEach((slot, i) => {
    const x = bx0 + slot.x * kx;
    const y = by0 + slot.y * ky;
    ctx.fillStyle = '#241711';
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 15px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x, y);
  });

  // Numbered slot table below
  const startY = ty + dh + 36;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const cols = 3;
  const colW = (W - 96) / cols;
  box.slots.forEach((_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 48 + col * colW;
    const y = startY + row * 32;
    const id = design.slots[i];
    const label = id ? FLAVOR_BY_ID[id]?.name || id : '(empty)';
    ctx.fillStyle = id ? '#111' : '#999';
    ctx.font = '600 16px Inter, sans-serif';
    ctx.fillText(`#${i + 1}  ${label}`, x, y);
  });

  return c.toDataURL('image/png');
}
