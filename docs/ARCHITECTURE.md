# System Architecture — Louis-Aline Chocolatier Platform

Technical architecture for the **Vite + React + Tailwind + Konva** frontend and **Cloudflare Workers + Hono + D1 (SQLite) + Drizzle ORM** backend.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (Cloudflare Pages — web/)"]
    SF["Customer Storefront<br/>Landing / Catalog / Cart / Pay Sim"]
    KB["Interactive Box Customizer<br/>React Wrapper + Konva Engine"]
    AD["Admin Operations ERP<br/>Analytics / 2-Layer Inv / Orders / Finance / Studio"]
  end

  subgraph Edge["Backend API (Cloudflare Workers — api/)"]
    HN["Hono Router & Middleware<br/>CORS, Zod Validation, Admin Auth"]
    INV["Inventory & Reservation Service<br/>Atomic Reserve / Commit / Release"]
    PROD["Production Batch & WAC Engine<br/>Mold Yield + Dynamic Effective COGS"]
    FIN["Finance & Analytics Aggregator<br/>P&L, Margins, Defect & Sales KPIs"]
  end

  subgraph Data["Persistence"]
    D1[("Cloudflare D1 (SQLite)<br/>Managed via Drizzle ORM")]
  end

  SF & KB & AD -->|"HTTPS JSON (REST)"| HN
  HN --> INV & PROD & FIN
  INV & PROD & FIN --> D1
```

---

## 2. Monorepo Directory Structure

```text
LA-custom-chocolate/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   └── CATALOG_AUDIT.md
├── api/                              # Cloudflare Workers + Hono + Drizzle + D1
│   ├── wrangler.toml
│   ├── drizzle.config.ts
│   ├── package.json
│   └── src/
│       ├── index.ts                  # Hono app entry, CORS, error handler
│       ├── db/
│       │   ├── schema.ts             # Drizzle SQLite schema
│       │   ├── client.ts             # D1 Drizzle wrapper
│       │   └── seed.ts               # Deterministic realistic 21-day demo seed
│       ├── lib/
│       │   ├── auth.ts               # HMAC-SHA256 stateless Admin JWT helper
│       │   ├── costing.ts            # Weighted Average Cost & Effective COGS math
│       │   ├── inventory.ts          # Atomic D1 batch reserve/commit/release helpers
│       │   └── shipping.ts           # Biteship-ready Bali GoSend estimator + scheduled buffer
│       └── routes/
│           ├── storefront.ts         # Public catalog, boxes, themes, flavours, live stock
│           ├── orders.ts             # Checkout (reserve), payment simulator, order lookup
│           └── admin/
│               ├── auth.ts           # Login & /me
│               ├── analytics.ts      # KPIs, trends, flavor/mold/margin analytics
│               ├── inventory.ts      # Raw materials, purchases, batches, finished goods, ledger
│               ├── orders.ts         # Order queue, status updates, cancel & restock
│               ├── finance.ts        # P&L summary, expenses, ledger, CSV export
│               ├── studio.ts         # Dynamic Box Templates, Event Themes, Toppers, Catalog
│               └── demo.ts           # Reset demo data endpoint
├── web/                              # Vite + React + Tailwind + Konva + Recharts
│   ├── package.json
│   ├── public/assets/                # Ported inserts, scenes, logos, curated catalog photos
│   └── src/
│       ├── main.tsx
│       ├── App.tsx                   # React Router routes (Storefront + Admin)
│       ├── lib/api.ts                # Typed API client
│       ├── context/                  # CartContext, AuthContext, StorefrontDataContext
│       ├── canvas/                   # Ported Konva engine (BoxCanvas, mockup, shapes, sprites)
│       ├── components/               # Shared UI, Navbar, FlavourGuideModal, PackingBlueprint
│       ├── pages/storefront/         # Home, Catalog, Customizer, Checkout, PaymentSim, OrderTrack
│       └── pages/admin/              # Login, Dashboard, Inventory, Orders, Finance, Studio
├── site/                             # Legacy Vanilla JS prototype (kept read-only as reference)
└── catalog/                          # Source scraped catalog (read-only; auth/profile gitignored)
```

---

## 3. Core State Flows

### A. Checkout, Payment Simulator & Atomic Stock Reservation

```mermaid
stateDiagram-v2
  [*] --> PENDING: POST /api/orders (Atomic Reserve: reserved += qty)
  PENDING --> PAID: POST /api/orders/:code/pay {action: "paid"}<br/>(Commit: on_hand -= qty, reserved -= qty, Log COMMIT_OUT + Sales Finance)
  PENDING --> FAILED: POST /api/orders/:code/pay {action: "failed"}<br/>(Auto-Release: reserved -= qty, Log RELEASE_FAILED)
  PENDING --> EXPIRED: POST /api/orders/:code/pay {action: "expired"} or Timer<br/>(Auto-Release: reserved -= qty, Log RELEASE_EXPIRED)
  PAID --> PACKING: Admin starts kitchen fulfillment (uses Packing Blueprint)
  PACKING --> READY: Packed & ready for courier/pickup
  READY --> COMPLETED: Delivered / Picked up
  PAID --> CANCELLED: Admin cancels before shipping<br/>(Restock: on_hand += qty, Log CANCEL_RESTOCK + Refund Ledger)
```

**Concurrency Safety in D1:**
When creating a `PENDING` order, all SKU deductions are aggregated into a map `{ skuId -> totalQtyNeeded }` and executed via `env.DB.batch(...)` using guarded conditional updates:
```sql
UPDATE skus
SET reserved = reserved + ?
WHERE id = ? AND (on_hand - reserved) >= ?
```
If any row returns `changes === 0`, the batch is rejected/rolled back and HTTP `409 Conflict` is returned detailing the exact out-of-stock SKU.

---

### B. 2-Layer Kitchen Inventory & Dynamic Effective COGS Flow

```mermaid
flowchart TD
  P["Raw Material Purchase<br/>(Fluctuating Supplier Price)"] -->|"Update WAC = (oldVal + newVal) / totalQty"| RM["Layer 1: Raw Materials<br/>(Couverture, Pistachio, Cream, etc.)"]
  RM -->|"Log PROCUREMENT expense"| FIN["Finance Ledger & P&L"]
  RM -->|"BOM Recipe × Current WAC"| PB["Production Batch Logger<br/>(molds_used × shape_capacity)"]
  PB -->|"Input Actual: good_qty + defect_qty"| CALC["Effective Unit COGS =<br/>total_batch_cost / good_qty"]
  CALC -->|"Add good_qty & recalc SKU WAC"| FG["Layer 2: Finished Goods<br/>(On Hand / Reserved / Available)"]
  CALC -->|"Record Defect Loss & Shape Yield %"| AN["Kitchen Yield & Margin Analytics"]
  FG -->|"Checkout snapshots unit_cost_at_sale"| ORD["Paid Order → Exact COGS in P&L"]
```

---

## 4. REST API Contract (Hono on Cloudflare Workers)

### Public Storefront Endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/storefront/bootstrap` | Returns active `box_templates`, `event_themes`, `topper_presets`, `catalog_packages`, `skus` (with live `available` qty), and `info_charts` in one fast initial payload. |
| `GET` | `/api/storefront/stock` | Lightweight live `available` stock poll/refresh for Customizer & Cart. |
| `POST` | `/api/storefront/shipping/quote` | Computes automated GoSend Instant/Same-Day rates from Padangsambian (`-8.6656, 115.1932`) with scheduled-order buffer (`+10–15%` / `+Rp 3k–5k`), plus Rp 0 options (`arrange_own_gosend`, `self_pickup`). |
| `POST` | `/api/orders` | Validates items against live stock, atomically reserves SKUs, creates `PENDING` order + snapshots `unit_cost_at_sale`, returns `orderCode` & payment instructions. |
| `GET` | `/api/orders/:code` | Public order status, invoice details, and box slot summary (for Payment screen & Order Tracker). |
| `POST` | `/api/orders/:code/pay` | Payment Simulator action (`{ outcome: "paid" \| "failed" \| "expired" }`) executing atomic commit or stock auto-release. |

### Admin Endpoints (`/api/admin/*` — Bearer JWT protected)
| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/admin/auth/login` | Verifies admin credentials (supports Demo Admin button) and issues signed JWT. |
| `GET` | `/api/admin/analytics?range=30d` | Returns KPIs, daily Revenue/Profit series, Top Flavours, Order Source mix, Defect Rate by Mold Shape, Payment Conversion, and Margin Pressure Alerts. |
| `GET` | `/api/admin/inventory/overview` | Returns Layer 1 Raw Materials, Mold Profiles, Layer 2 Finished Goods, and recent Production Batches. |
| `POST` | `/api/admin/inventory/raw-materials/purchase` | Logs fluctuating raw material purchase, recalculates WAC, writes Finance `PROCUREMENT` entry. |
| `POST` | `/api/admin/inventory/batches` | Logs mold-based praline batch (`good_qty`, `defect_qty`, BOM deduction, dynamic effective COGS) OR yield-stable batch (Nama/Mendiants/Slabs/Packaging). |
| `POST` | `/api/admin/inventory/adjustments` | Logs spoilage/wastage or stock count adjustment + Finance `SPOILAGE_LOSS` entry. |
| `PATCH` | `/api/admin/inventory/molds/:shape` | Updates mold cavity capacity for a praline shape. |
| `GET` | `/api/admin/inventory/movements` | Paginated/filterable immutable `stock_movements` audit ledger. |
| `GET` | `/api/admin/orders` | Filterable admin order queue with full item/slot breakdown & snapshotted margin. |
| `PATCH` | `/api/admin/orders/:code/status` | Updates fulfillment status (`PACKING`, `READY`, `COMPLETED`, `CANCELLED` with auto-restock). |
| `GET` | `/api/admin/finance/summary?range=30d` | P&L breakdown + filterable financial ledger rows. |
| `POST` | `/api/admin/finance/expenses` | Records manual operating expense (chiller, ribbons, utilities, etc.). |
| `GET` | `/api/admin/finance/export.csv` | Streams downloadable CSV financial ledger. |
| `GET/POST/PATCH` | `/api/admin/studio/boxes` | CRUD dynamic `box_templates` (auto-creates corresponding Box Packaging SKU in `skus`). |
| `GET/POST/PATCH` | `/api/admin/studio/themes` | CRUD dynamic `event_themes` & `topper_presets`. |
| `GET/POST/PATCH` | `/api/admin/studio/catalog` | CRUD `catalog_packages` with live dynamic margin & component availability computation. |
| `POST` | `/api/admin/demo/reset` | Resets D1 tables back to clean 21-day seeded demo state (useful during AXIS 2026 judging). |

---

## 5. Konva-in-React Integration Strategy

Rather than rewriting the finely tuned Konva rendering code in `site/src/BoxCanvas.js` from scratch:
1. Extract pure renderers (`shapes.js`, `sprites.js`, `mockup.js`, `BoxCanvas.js`) into `web/src/canvas/` and parameterize them so they accept **dynamic `boxes`, `themes`, `toppers`, and `flavors` arrays fetched from D1** instead of static imports.
2. Add procedural sprite definitions for newly audited Art Pralines (`Matcha` bright-green glossy round, `Caramel Coffee` bronze-copper gradient heart) and the 8 Passion Praline flavours (`cup` / European forms) so every catalog box renders cleanly.
3. Wrap `BoxCanvas` in a `<BoxCanvasStage />` React component using `useRef` + `useEffect`, keeping Konva imperative for smooth 60fps drag-and-drop & animations while syncing selection/slot state cleanly with React state & live inventory guards.
4. Reuse `renderPackingSheet()` inside Admin's `<PackingBlueprintModal />` so kitchen staff can inspect & print exact slot maps for every paid order.

---

## 6. Deployment & Environment Configuration

- **Backend:** Deployed to **Cloudflare Workers** (`wrangler deploy`) bound to a remote **Cloudflare D1** database (`la-chocolate-db`).
- **Frontend:** Built with `vite build` and deployed to **Cloudflare Pages** with `VITE_API_URL` pointing to the live Worker URL (and SPA fallback `_redirects` for client-side routes).
- **Security:** Secrets (`JWT_SECRET`, `ADMIN_PASSWORD_HASH`) stored via `wrangler secret put` (never committed). `.gitignore` strictly excludes `.dev.vars`, `catalog/auth/`, and `catalog/profile/`.
