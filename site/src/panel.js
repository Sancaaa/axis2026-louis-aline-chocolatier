// Right-side customizer panel matching the wireframe layout.
import { BOXES, THEMES, TOPPERS, TOPPER_MAX, formatRp, TOPPER_BY_ID } from './data/boxes.js';
import { FLAVORS, FLAVOR_BY_ID, SLOT_LABEL, fits } from './data/flavors.js';
import { thumbnail } from './render/sprites.js';
import {
  allowedFlavors,
  changeBox,
  chefsMix,
  clearAll,
  clearSlot,
  nextEmpty,
  placeFlavor,
  summary,
} from './actions.js';

export class Panel {
  constructor(root, store, callbacks) {
    this.root = root;
    this.store = store;
    this.cb = callbacks;
    this.thumbs = Object.fromEntries(FLAVORS.map((f) => [f.id, thumbnail(f, 96)]));
    this.render();
  }

  render() {
    const d = this.store.design;
    const box = this.store.box;
    const { selected, mirror, noAlcohol, noNuts } = this.store.ui;
    const { items, filled, total } = summary(d);
    const countMap = Object.fromEntries(items.map((x) => [x.flavor.id, x.n]));

    const selSlot = selected >= 0 ? box.slots[selected] : null;
    const selFlavorId = selected >= 0 ? d.slots[selected] : null;
    const selFlavor = selFlavorId ? FLAVOR_BY_ID[selFlavorId] : null;
    const pool = allowedFlavors();

    this.root.innerHTML = `
      <header class="panel-header">
        <div class="panel-title-wrap">
          <div class="panel-title">Custom Box</div>
          <div class="panel-subtitle">Tap a slot or flavour • Drag to rearrange</div>
        </div>
        <button class="menu-trigger" id="btn-menu" title="Menu & Tools" aria-label="Open menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="4" y1="7" x2="20" y2="7"></line>
            <line x1="4" y1="12" x2="20" y2="12"></line>
            <line x1="4" y1="17" x2="20" y2="17"></line>
          </svg>
        </button>
      </header>

      <div class="panel-scroll">
        <!-- 1. Box Size -->
        <section class="section">
          <div class="section-head">
            <span class="section-label">1. Box Size</span>
            <span class="section-meta">${box.name}</span>
          </div>
          <div class="box-grid">
            ${BOXES.map(
              (b) => `
              <button class="box-pill ${b.id === box.id ? 'active' : ''}" data-box="${b.id}">
                <span class="n">${b.short}</span>
                <span class="p">${Math.round(b.price / 1000)}k</span>
              </button>`
            ).join('')}
          </div>
        </section>

        <!-- 2. Insert Theme -->
        <section class="section">
          <div class="section-head">
            <span class="section-label">2. Box Theme</span>
            <span class="section-meta">${box.themable ? '' : 'Classic tray only'}</span>
          </div>
          <div class="theme-row">
            ${THEMES.map(
              (t) => `
              <button class="theme-chip ${d.theme === t.id && box.themable ? 'active' : ''}"
                data-theme="${t.id}" ${box.themable ? '' : 'disabled'}>
                <span class="swatch" style="background-image:url('${t.insert}')"></span>
                <span>${t.name}</span>
              </button>`
            ).join('')}
          </div>
        </section>

        <!-- 3. Praline Selection -->
        <section class="section">
          <div class="section-head">
            <span class="section-label">3. Pralines</span>
            <span class="section-meta">${filled}/${total} filled</span>
          </div>

          ${
            selSlot
              ? `<div class="slot-banner">
                  <div>
                    <strong>Slot #${selected + 1}</strong> (${SLOT_LABEL[selSlot.shape]})
                    ${selFlavor ? `• ${selFlavor.name}` : '• Empty'}
                  </div>
                  <div style="display:flex;gap:6px">
                    ${
                      selFlavor
                        ? `<button class="chip-btn" id="btn-remove-slot">Remove</button>`
                        : ''
                    }
                    <button class="chip-btn" id="btn-deselect">Done</button>
                  </div>
                </div>`
              : ''
          }

          <div class="quick-row">
            <button class="chip-btn primary" id="btn-chefs-mix">Chef's Mix</button>
            <button class="chip-btn" id="btn-fill-rest">Fill Rest</button>
            <button class="chip-btn ${mirror ? 'active' : ''}" id="btn-mirror" title="Automatically mirror left & right">Mirror: ${mirror ? 'ON' : 'OFF'}</button>
            <button class="chip-btn ${noAlcohol ? 'active' : ''}" id="btn-no-alc">No Alcohol</button>
            <button class="chip-btn ${noNuts ? 'active' : ''}" id="btn-no-nuts">No Nuts</button>
          </div>

          <div class="flavor-grid">
            ${FLAVORS.map((f) => {
              const hiddenByDiet = !pool.some((p) => p.id === f.id);
              const fitsSel = selSlot ? fits(selSlot.shape, f) : box.slots.some((s) => fits(s.shape, f));
              const incompatible = hiddenByDiet || !fitsSel;
              const n = countMap[f.id] || 0;
              return `
                <button
                  class="flavor-card ${incompatible ? 'incompatible' : ''} ${selSlot && fitsSel && !hiddenByDiet ? 'fits-selected' : ''} ${n ? 'in-box' : ''}"
                  data-flavor="${f.id}"
                  draggable="${incompatible ? 'false' : 'true'}"
                  title="${f.desc}"
                >
                  <img class="flavor-thumb" src="${this.thumbs[f.id]}" alt="${f.name}" />
                  <div class="flavor-info">
                    <div class="flavor-name">${f.name}</div>
                    <div class="flavor-meta">
                      <span>${f.shape}</span>
                      ${f.alcohol ? '<span class="tag alc">Alc</span>' : ''}
                      ${f.nuts ? '<span class="tag nut">Nuts</span>' : ''}
                    </div>
                  </div>
                  ${n ? `<span class="count-badge">${n}</span>` : ''}
                </button>`;
            }).join('')}
          </div>
        </section>

        <!-- 4. Topper & Card -->
        ${
          box.topper
            ? `<section class="section">
                <div class="section-head">
                  <span class="section-label">4. Acrylic Topper</span>
                  <span class="section-meta">Included</span>
                </div>
                <div class="topper-pills">
                  ${TOPPERS.map(
                    (t) => `
                    <button class="chip-btn ${d.topper === t.id ? 'active' : ''}" data-topper="${t.id}">
                      ${t.label}
                    </button>`
                  ).join('')}
                </div>
                ${
                  d.topper === 'custom'
                    ? `<input class="text-input" id="inp-topper" maxlength="${TOPPER_MAX}" placeholder="e.g. Happy Anniversary" value="${escapeAttr(d.topperText)}" />`
                    : ''
                }
              </section>`
            : ''
        }

        <section class="section">
          <div class="section-head">
            <span class="section-label">${box.topper ? '5.' : '4.'} Gift Note (Optional)</span>
          </div>
          <textarea class="text-area" id="inp-msg" maxlength="250" placeholder="Add a short card message or delivery note…">${escapeHtml(d.message)}</textarea>
        </section>
      </div>

      <footer class="panel-footer">
        <div class="price-row">
          <span class="price-total">${formatRp(box.price)}</span>
          <span class="progress-text ${filled === total ? 'ready' : ''}">
            ${filled === total ? 'Box ready!' : `${total - filled} slot${total - filled > 1 ? 's' : ''} left`}
          </span>
        </div>
        <div class="cta-row">
          <button class="btn btn-secondary" id="btn-mockups">Preview Mockups</button>
          <button class="btn btn-whatsapp" id="btn-whatsapp">Order on WhatsApp</button>
        </div>
      </footer>
    `;

    this.bind();
  }

  bind() {
    this.root.querySelector('#btn-menu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onToggleMenu();
    });

    this.root.querySelectorAll('[data-box]').forEach((el) => {
      el.addEventListener('click', () => changeBox(el.dataset.box));
    });

    this.root.querySelectorAll('[data-theme]').forEach((el) => {
      el.addEventListener('click', () => {
        this.store.update((d) => { d.theme = el.dataset.theme; });
      });
    });

    this.root.querySelector('#btn-chefs-mix')?.addEventListener('click', () => chefsMix({ onlyEmpty: false }));
    this.root.querySelector('#btn-fill-rest')?.addEventListener('click', () => chefsMix({ onlyEmpty: true }));
    this.root.querySelector('#btn-mirror')?.addEventListener('click', () => {
      this.store.setUI({ mirror: !this.store.ui.mirror });
    });
    this.root.querySelector('#btn-no-alc')?.addEventListener('click', () => {
      this.store.setUI({ noAlcohol: !this.store.ui.noAlcohol });
    });
    this.root.querySelector('#btn-no-nuts')?.addEventListener('click', () => {
      this.store.setUI({ noNuts: !this.store.ui.noNuts });
    });

    this.root.querySelector('#btn-remove-slot')?.addEventListener('click', () => {
      clearSlot(this.store.ui.selected, { mirror: this.store.ui.mirror });
    });
    this.root.querySelector('#btn-deselect')?.addEventListener('click', () => {
      this.store.setUI({ selected: -1 });
    });

    this.root.querySelectorAll('[data-flavor]').forEach((el) => {
      const id = el.dataset.flavor;
      const flavor = FLAVOR_BY_ID[id];

      el.addEventListener('click', () => {
        if (el.classList.contains('incompatible')) return;
        const sel = this.store.ui.selected;
        if (sel >= 0 && fits(this.store.box.slots[sel].shape, flavor)) {
          placeFlavor(sel, id);
          const next = nextEmpty(sel, flavor);
          if (next >= 0) this.store.setUI({ selected: next });
          return;
        }
        const emptyIdx = nextEmpty(-1, flavor);
        if (emptyIdx >= 0) {
          placeFlavor(emptyIdx, id);
        } else {
          this.cb.onToast(`No empty ${flavor.shape} slots left — drag onto a slot to swap.`);
        }
      });

      el.addEventListener('dragstart', (e) => {
        if (el.classList.contains('incompatible')) {
          e.preventDefault();
          return;
        }
        window.__dragFlavor = id;
        e.dataTransfer?.setData('text/plain', id);
        this.cb.onDragFlavor(id);
      });
      el.addEventListener('dragend', () => {
        window.__dragFlavor = null;
        this.cb.onDragFlavor(null);
      });
    });

    this.root.querySelectorAll('[data-topper]').forEach((el) => {
      el.addEventListener('click', () => {
        this.store.update((d) => { d.topper = el.dataset.topper; });
      });
    });

    const inpTopper = this.root.querySelector('#inp-topper');
    inpTopper?.addEventListener('input', () => {
      const pos = inpTopper.selectionStart;
      this.store.update((d) => { d.topperText = inpTopper.value; }, { record: false });
      const fresh = this.root.querySelector('#inp-topper');
      if (fresh) {
        fresh.focus();
        fresh.setSelectionRange(pos, pos);
      }
    });

    const inpMsg = this.root.querySelector('#inp-msg');
    inpMsg?.addEventListener('input', () => {
      const pos = inpMsg.selectionStart;
      this.store.update((d) => { d.message = inpMsg.value; }, { record: false });
      const fresh = this.root.querySelector('#inp-msg');
      if (fresh) {
        fresh.focus();
        fresh.setSelectionRange(pos, pos);
      }
    });

    this.root.querySelector('#btn-mockups')?.addEventListener('click', () => this.cb.onOpenMockups());
    this.root.querySelector('#btn-whatsapp')?.addEventListener('click', () => this.cb.onWhatsApp());
  }
}

function escapeHtml(s = '') {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s = '') {
  return escapeHtml(s);
}
