import './styles.css';
import { store, shareUrl } from './state.js';
import { BOX_BY_ID, THEME_BY_ID, TOPPER_BY_ID, formatRp } from './data/boxes.js';
import { BoxCanvas } from './BoxCanvas.js';
import { Panel } from './panel.js';
import { chefsMix, clearAll, clearSlot, placeFlavor, summary } from './actions.js';
import {
  renderLifestyleMockup,
  renderOpenBoxMockup,
  renderPackingSheet,
  renderSummaryCardMockup,
} from './mockup.js';

const WHATSAPP_NUMBER = '6281808800006';

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="shell">
    <main class="canvas-pane">
      <div class="canvas-topbar">
        <div class="brand-pill">
          <div class="brand-logo-wrap">
            <img src="/assets/logo.png" alt="Louis-Aline Chocolatier" />
          </div>
          <span class="brand-sub">Custom Praline Box</span>
        </div>
        <div class="canvas-tools">
          <button class="icon-btn" id="btn-undo" title="Undo">Undo</button>
          <button class="icon-btn" id="btn-redo" title="Redo">Redo</button>
          <button class="icon-btn" id="btn-share" title="Copy shareable design link">Share</button>
        </div>
      </div>
      <div id="konva-mount"></div>
      <div class="canvas-hintbar" id="hintbar">
        Tap a cavity or drag a praline in • Double-click a praline to remove
      </div>
    </main>

    <aside class="panel-pane" id="panel-mount"></aside>
  </div>

  <!-- Top-right ≡ menu -->
  <div class="menu-popover hidden" id="menu-popover">
    <button class="menu-item" id="m-mockups"><span>Generate Mockups (3 shots)</span><span>↗</span></button>
    <button class="menu-item" id="m-packing"><span>Owner Packing Sheet</span><span>#</span></button>
    <button class="menu-item" id="m-share"><span>Copy Design Link</span><span>🔗</span></button>
    <div class="menu-sep"></div>
    <button class="menu-item" id="m-mix"><span>Chef's Mix (Symmetric)</span><span>✦</span></button>
    <button class="menu-item" id="m-clear"><span>Clear All Slots</span><span>✕</span></button>
    <div class="menu-sep"></div>
    <button class="menu-item" id="m-catalog"><span>WhatsApp Catalogue</span><span>↗</span></button>
  </div>

  <!-- Mockup / Packing Modal -->
  <div class="modal-backdrop hidden" id="mockup-modal">
    <div class="modal-card">
      <div class="modal-head">
        <h2 id="modal-title">Box Mockups</h2>
        <button class="icon-btn" id="btn-close-modal">Close</button>
      </div>
      <div class="modal-body">
        <div class="mockup-tabs" id="mockup-tabs">
          <button class="chip-btn active" data-tab="open">Open Gift Box</button>
          <button class="chip-btn" data-tab="lifestyle">Flat-Lay Scene</button>
          <button class="chip-btn" data-tab="summary">Summary Card</button>
          <button class="chip-btn" data-tab="packing">Packing Map (Owner)</button>
        </div>
        <div class="mockup-preview-wrap" id="mockup-preview">
          <span>Rendering preview…</span>
        </div>
        <div class="modal-actions">
          <button class="btn btn-secondary" id="btn-copy-link-modal">Copy Design Link</button>
          <button class="btn btn-secondary" id="btn-download-mockup">Download Image</button>
          <button class="btn btn-whatsapp" id="btn-wa-modal">Send Order via WhatsApp</button>
        </div>
      </div>
    </div>
  </div>

  <div class="toast hidden" id="toast"></div>
`;

// Restore shared link or local draft; if fresh visit, populate with a pretty Chef's Mix
const loadedFromUrl = store.restore();
if (!loadedFromUrl && store.design.slots.every((s) => !s)) {
  chefsMix({ onlyEmpty: false });
  store.past = [];
}

const canvas = new BoxCanvas(document.querySelector('#konva-mount'), store);
canvas.onDropFlavor = (slotIndex, flavorId) => {
  placeFlavor(slotIndex, flavorId);
};

let toastTimer;
function showToast(msg) {
  const el = document.querySelector('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

const menuEl = document.querySelector('#menu-popover');
const modalEl = document.querySelector('#mockup-modal');
let activeTab = 'open';
let currentDataUrl = '';
const mockupCache = {};

async function showTab(tab) {
  activeTab = tab;
  modalEl.querySelectorAll('[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const wrap = document.querySelector('#mockup-preview');
  wrap.innerHTML = '<span>Generating mockup…</span>';

  const d = store.design;
  let url = mockupCache[tab];
  if (!url) {
    if (tab === 'open') url = await renderOpenBoxMockup(canvas, d);
    else if (tab === 'lifestyle') url = await renderLifestyleMockup(canvas, d);
    else if (tab === 'summary') url = await renderSummaryCardMockup(canvas, d);
    else if (tab === 'packing') url = renderPackingSheet(canvas, d);
    mockupCache[tab] = url;
  }
  currentDataUrl = url;
  wrap.innerHTML = `<img src="${url}" alt="Louis-Aline custom chocolate box mockup" />`;
}

function openMockups(tab = 'open') {
  Object.keys(mockupCache).forEach((k) => delete mockupCache[k]);
  modalEl.classList.remove('hidden');
  showTab(tab);
}

async function copyShareLink() {
  const url = shareUrl(store.design);
  history.replaceState(null, '', '#d=' + url.split('#d=')[1]);
  try {
    await navigator.clipboard.writeText(url);
    showToast('Design link copied! Share it or paste into WhatsApp.');
  } catch {
    showToast('Link updated in address bar — copy it from your browser.');
  }
}

function orderOnWhatsApp() {
  const d = store.design;
  const box = BOX_BY_ID[d.boxId];
  const theme = THEME_BY_ID[box.themable ? d.theme : 'classic'];
  const { items, filled, total } = summary(d);

  if (filled < total) {
    const ok = confirm(`Your box has ${total - filled} empty slot(s). Continue to WhatsApp anyway, or click Cancel to fill the rest?`);
    if (!ok) return;
  }

  const preset = TOPPER_BY_ID[d.topper];
  const topperText = d.topper === 'custom' ? d.topperText.trim() : preset?.text;
  const url = shareUrl(d);

  const lines = [
    `Hello Louis-Aline Chocolatier! I'd like to order a custom gift box:`,
    ``,
    `• Box: ${box.name} (${formatRp(box.price)})`,
    `• Theme: ${theme.name}`,
    topperText ? `• Acrylic Topper: "${topperText}"` : null,
    d.message?.trim() ? `• Card Note: "${d.message.trim()}"` : null,
    ``,
    `Pralines (${filled}/${total}):`,
    ...items.map(({ flavor, n }) => `- ${n}x ${flavor.name}`),
    ``,
    `View exact layout & packing map:`,
    url,
    ``,
    `Please let me know delivery/pickup availability and e-transfer details. Thank you!`,
  ].filter((l) => l !== null);

  window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
}

const panel = new Panel(document.querySelector('#panel-mount'), store, {
  onToggleMenu: () => menuEl.classList.toggle('hidden'),
  onDragFlavor: (id) => canvas.showHint(id),
  onOpenMockups: () => openMockups('open'),
  onWhatsApp: () => orderOnWhatsApp(),
  onToast: showToast,
});

function syncTopbar() {
  document.querySelector('#btn-undo').disabled = !store.past.length;
  document.querySelector('#btn-redo').disabled = !store.future.length;
  const sel = store.ui.selected;
  const hint = document.querySelector('#hintbar');
  if (sel >= 0) {
    const s = store.box.slots[sel];
    hint.textContent = `Slot #${sel + 1} (${s.shape}) selected — tap any matching flavour on the right`;
  } else {
    hint.textContent = 'Tap a cavity or drag a praline in • Double-click a praline to remove';
  }
}

store.subscribe((kind) => {
  canvas.onChange(kind);
  // Avoid clobbering active text input focus when only typing topper/note text
  const activeId = document.activeElement?.id;
  if (activeId !== 'inp-topper' && activeId !== 'inp-msg') {
    panel.render();
  } else {
    // Still update footer count if needed
    const { filled, total } = summary(store.design);
    const prog = document.querySelector('.progress-text');
    if (prog) prog.textContent = filled === total ? 'Box ready!' : `${total - filled} left`;
  }
  syncTopbar();
});

syncTopbar();

// Topbar & menu events
document.querySelector('#btn-undo').addEventListener('click', () => store.undo());
document.querySelector('#btn-redo').addEventListener('click', () => store.redo());
document.querySelector('#btn-share').addEventListener('click', copyShareLink);

document.addEventListener('click', (e) => {
  if (!menuEl.contains(e.target) && !e.target.closest('#btn-menu')) {
    menuEl.classList.add('hidden');
  }
});

document.querySelector('#m-mockups').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  openMockups('open');
});
document.querySelector('#m-packing').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  openMockups('packing');
});
document.querySelector('#m-share').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  copyShareLink();
});
document.querySelector('#m-mix').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  chefsMix({ onlyEmpty: false });
});
document.querySelector('#m-clear').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  clearAll();
});
document.querySelector('#m-catalog').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  window.open(`https://wa.me/c/${WHATSAPP_NUMBER}`, '_blank');
});

modalEl.querySelectorAll('[data-tab]').forEach((b) => {
  b.addEventListener('click', () => showTab(b.dataset.tab));
});
document.querySelector('#btn-close-modal').addEventListener('click', () => modalEl.classList.add('hidden'));
modalEl.addEventListener('click', (e) => {
  if (e.target === modalEl) modalEl.classList.add('hidden');
});
document.querySelector('#btn-copy-link-modal').addEventListener('click', copyShareLink);
document.querySelector('#btn-wa-modal').addEventListener('click', orderOnWhatsApp);
document.querySelector('#btn-download-mockup').addEventListener('click', () => {
  if (!currentDataUrl) return;
  const a = document.createElement('a');
  a.href = currentDataUrl;
  a.download = `louis-aline-${store.design.boxId}-${activeTab}.jpg`;
  a.click();
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    e.shiftKey ? store.redo() : store.undo();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (store.ui.selected >= 0) {
      e.preventDefault();
      clearSlot(store.ui.selected);
    }
  } else if (e.key === 'Escape') {
    modalEl.classList.add('hidden');
    menuEl.classList.add('hidden');
    store.setUI({ selected: -1 });
  }
});
