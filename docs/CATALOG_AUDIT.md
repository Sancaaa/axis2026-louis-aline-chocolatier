# Catalog & Visual Audit Report — Louis-Aline Chocolatier

**Audited Source:** `catalog/output/` (`CATALOG.md`, `products.json`, `products.csv`, and all 39 image files under `catalog/output/images/`)  
**Baseline Compared Against:** `site/src/data/flavors.js` & `site/src/data/boxes.js`  
**Audited By:** Hydrogen Subagent (`Catalog Record-Image Auditor`)  
**Date:** 2026-12-21

---

## 1. Executive Summary

- **Total Catalog Records:** **39** (**37** sellable items + **2** non-sellable Flavour Chart infographics)
- **File-to-Record Integrity:** **39 / 39** images on disk match `products.json`, `products.csv`, and `CATALOG.md` 1-to-1 (**0 missing**, **0 unreferenced**).
- **Sellable Price Range:** **IDR 180,000 – IDR 390,000** (Info items use placeholder prices `IDR 0` and `IDR 1`).
- **Critical Finding:** The source WhatsApp catalog contains **5 duplicate/redundant SKU pairs**, **1 category misclassification** (`#35`), **2 Art Praline flavours missing** from legacy `flavors.js` (`Matcha`, `Caramel Coffee`), an entire **8-flavour Passion Pralines line** not yet in `flavors.js`, **non-praline product lines** (`Mendiants`, `Nama Chocolate`, `Slabs`, and **Combo Boxes**), and **updated prices** (+IDR 20k–50k higher than legacy `boxes.js`).

| Collection | Record IDs | Count | Price Range (IDR) | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **Art Pralines Collection** | 1–6 | 6 | 190,000 – 390,000 | Customizable painted pralines (10, 14, 15, 24 pcs). Includes duplicate photo pair (`#1`/`#2`). |
| **Passion Pralines Collection** | 7–11 | 5 | 180,000 – 390,000 | European-style dark/milk pralines in paper cups (10, 15, 24 pcs). Price conflict on duplicate (`#7` vs `#8`); redundant pair (`#9` vs `#10`). |
| **Mendiants** | 12–14 | 3 | 190,000 – 390,000 | Two 10-pc coin boxes + 1 combo box (`16 Pralines + 8 Mendiants`). |
| **Nama Chocolate** | 15–16 | 2 | 230,000 – 250,000 | Ganache cubes: single/custom flavour (230k, +50k Cognac) & 5-flavour box (250k). |
| **Slabs** | 17–19 | 3 | 350,000 – 370,000 | 3-slab box (350k) + 2 slab/praline combos (360k, 370k). |
| **Birthdays & Special Events** | 20–29 | 10 | 230,000 – 350,000 | Themed praline boxes (12, 17, 20 pcs). `#21` cross-listed in Valentine's. Exact duplicate photo pair (`#20`/`#24`). |
| **Christmas Collection** | 30–35 | 6 | 190,000 – 390,000 | Seasonal bonbons, tree inserts, Christmas cover sleeves. **`#35` misclassified here** (generic 24-pc Passion box). |
| **Valentine's Day** | 36 *(+21)* | 1 *(+1)* | 350,000 | `"LOVE"` 20 pcs (`#36`); `"LOVE"` 12 pcs (`#21`) shared with Events. |
| **Easter Eggs** | 37 | 1 | 390,000 | Easter bunny die-cut box with 24 mixed pralines. |
| **Info / Flavour Chart** | 38–39 | 2 | 0 – 1 | Not sellable SKUs (`is_info_item: true`). Use as Flavour Guide modal assets. |

---

## 2. Audit Flags: Duplicates, Mismatches & Data Hygiene

### A. Duplicate Photos & Redundant SKUs (Recommend Deduplicating in DB)
1. **`#1` vs `#2` (`001` & `002`):** `001` is a 1:1 square crop of the exact same photo as `002` (same 10 pralines, Christmas tree tag, ribbon, tinsel). Both priced IDR 190,000.
2. **`#7` vs `#8` (`007` & `008`):** Two camera angles of the exact same brown box with identical 10 Passion pralines, yet priced differently (**IDR 180,000** vs **IDR 190,000**). Needs single canonical price (likely IDR 190,000 to match 10-pc tier).
3. **`#9` vs `#10` (`009` & `010`):** Same white 15-pc Passion box, same IDR 270,000 price (photographed on red cloth vs white marble).
4. **`#20` vs `#24` (`020` & `024`):** Exact same photo (`024` slightly cropped) of the 12-pc black-insert Happy Birthday box at IDR 230,000.
5. **`#11` vs `#35` (`011` & `035`):** Both are 24-pc Passion Pralines in 6×4 paper cups at IDR 390,000.
6. **Insert Variants (Not true duplicates, can be theme/variant options):** `#23` vs `#20` (Botanical vs Black insert for 12-pc Birthday, both 230k) and `#29` vs `#27` (Botanical vs Black insert for 20-pc Birthday, both 350k).

### B. Misclassification & Visual Notes
- **Category Mismatch (`#35`):** *Passion Chocolate Collection* (IDR 390,000) is listed under `Christmas Collection`, but the photo has zero Christmas elements — it is a standard 24-pc Passion Pralines box.
- **Seasonal Props on Year-Round SKUs:** `#1/#2`, `#4`, `#6`, `#12`, `#13`, and `#14` were photographed with Christmas ribbons/tags/tinsel/icing despite being core catalog items.
- **Empty Descriptions & Minor Typos:** `#3` and `#33` have blank descriptions; `#35` contains `"almod"` (typo for `"almond"`); `#3`, `#17`, `#18`, `#19` have lowercase titles.

---

## 3. Complete Product-by-Product Verification (All 39 Records)

| ID | Record Name | Collection | Price (IDR) | Image (`catalog/output/...`) | Status | Visual Verification Notes |
|---:|---|---|---:|---|---|---|
| 1 | 10 pcs Pralines box | Art Pralines | 190,000 | `images/art-pralines/001-10-pcs-pralines-box.jpg` | **PARTIAL** | 2×5 paper cups (10 pcs). 9 Art/Xmas + 1 Passion. Cropped duplicate of `#2`; Xmas tag/tinsel. |
| 2 | 10 pcs Pralines classic box | Art Pralines | 190,000 | `images/art-pralines/002-10-pcs-pralines-classic-box.jpg` | **PARTIAL** | Uncropped 3:4 photo of `#1`. Redundant SKU with `#1`. |
| 3 | box of 14 assorted pralines. | Art Pralines | 240,000 | `images/art-pralines/003-box-of-14-assorted-pralines.jpg` | **MATCH** | Staggered 14-cavity brown mold tray (`1-2-3-2-3-2-1`). Mix of Art (incl. Matcha) + 3 Passion. Blank desc. |
| 4 | Art Pralines Box 15pcs | Art Pralines | 270,000 | `images/art-pralines/004-art-pralines-box-15pcs.jpg` | **MATCH** | White LA box; 3×5 molded tray matching `box15`. Xmas card in background. |
| 5 | 24 pralines box | Art Pralines | 390,000 | `images/art-pralines/005-24-pralines-box.jpg` | **MATCH** | Custom 24-cavity **"LA" Flower molded tray** (8 leaves, 2 hearts, 4 squares, 1 pyramid, 9 rounds). |
| 6 | 24pcs Art chocolate pralines | Art Pralines | 390,000 | `images/art-pralines/006-24pcs-art-chocolate-pralines.jpg` | **PARTIAL** | Dark box, 6×4 paper cups (24 pcs). Mix of Art, Passion & Xmas bonbons; Xmas props. |
| 7 | A box of 10pcs Passion Chocolates | Passion Pralines | 180,000 | `images/passion-pralines/007-a-box-of-10pcs-passion-chocolates.jpg` | **PARTIAL** | Brown LA Bali box, 2×5 cups = 10 Passion pralines. Same box as `#8` (angled) but 10k cheaper. |
| 8 | 10 passion Chocolates pralines box | Passion Pralines | 190,000 | `images/passion-pralines/008-10-passion-chocolates-pralines-box.jpg` | **PARTIAL** | Overhead shot of the exact same box & 10 Passion pralines as `#7`. |
| 9 | 15 passion Chocolates pralines box | Passion Pralines | 270,000 | `images/passion-pralines/009-15-passion-chocolates-pralines-box.jpg` | **MATCH** | White LA box on red cloth; 3×5 paper cups = 15 Passion pralines. Redundant with `#10`. |
| 10 | Passion Chocolate 15pcs | Passion Pralines | 270,000 | `images/passion-pralines/010-passion-chocolate-15pcs.jpg` | **MATCH** | White LA box on marble; 3×5 paper cups = 15 Passion pralines. Redundant with `#9`. |
| 11 | 24 passion Chocolates pralines box | Passion Pralines | 390,000 | `images/passion-pralines/011-24-passion-chocolates-pralines-box.jpg` | **MATCH** | Dark box, 6×4 paper cups = 24 Passion pralines. Same SKU concept as `#35`. |
| 12 | Mendiant (box of 10 pcs) | Mendiants | 190,000 | `images/mendiants/012-mendiant-box-of-10-pcs.jpg` | **MATCH** | Dark box, 10 staggered coins (dark, milk, white, pink, green) w/ nuts & dried fruits. Xmas tag. |
| 13 | Mendiants (Dark and Milk coins) | Mendiants | 190,000 | `images/mendiants/013-mendiants-dark-and-milk-coins.jpg` | **MATCH** | Dark box, 10 Dark & Milk coins w/ nuts, figs, orange & Xmas piped icing. |
| 14 | A box of mixed Pralines Mendiants | Mendiants | 390,000 | `images/mendiants/014-a-box-of-mixed-pralines-mendiants.jpg` | **MATCH** | Combo box: 8 pralines left + 8 Mendiants center + 8 pralines right (`16 + 8`). Xmas props. |
| 15 | Nama Chocolate | Nama | 230,000 | `images/nama/015-nama-chocolate.jpg` | **MATCH** | Dark box w/ parchment & picks showing Dark & Matcha ganache blocks (+50k Cognac option in text). |
| 16 | Nama box 5 flavours | Nama | 250,000 | `images/nama/016-nama-box-5-flavours.jpg` | **MATCH** | Dark LA box divided into 5 vertical flavour columns (50 cubes total: Raw dark, caramel, matcha, hazelnut, coffee). |
| 17 | box of 3 slabs | Slabs | 350,000 | `images/slabs/017-box-of-3-slabs.jpg` | **MATCH** | 3-slot tray: 1 Dark slab + 1 Milk slab + 1 White slab with nuts, dried fruits & flowers. |
| 18 | box of 2 slabs and 8 passion pralines | Slabs | 360,000 | `images/slabs/018-box-of-2-slabs-and-8-passion-pralines.jpg` | **MATCH** | Combo: 2 Dark slabs flanking 8 Passion Pralines in center paper cups. |
| 19 | box of 1 slab and 16 art pralines. | Slabs | 370,000 | `images/slabs/019-box-of-1-slab-and-16-art-pralines.jpg` | **MATCH** | Combo: 1 Milk slab in center flanked by 8 + 8 = 16 Art Pralines in paper cups. |
| 20 | "Happy Birthday" Box of 12 pcs | Birthdays & Events | 230,000 | `images/birthdays-and-special-events/020-happy-birthday-box-of-12-pcs.jpg` | **PARTIAL** | White box, black `box12` insert, gold "Happy Birthday" acrylic topper. Exact duplicate photo of `#24`. |
| 21 | "LOVE" Box of 12 pcs | Birthdays & Events / Valentine's | 230,000 | `images/birthdays-and-special-events/021-love-box-of-12-pcs.jpg` | **MATCH** | Dark box (`box12` insert) w/ "I LOVE YOU" heart center & 12 pralines. Lid shows WA `081808800006`. |
| 22 | "Thank You" Box of 12 pcs | Birthdays & Events | 230,000 | `images/birthdays-and-special-events/022-thank-you-box-of-12-pcs.jpg` | **MATCH** | Dark box w/ daisy/wood "Thank You" insert & 12 assorted pralines. |
| 23 | Happy Birthday 12pcs pralines box | Birthdays & Events | 230,000 | `images/birthdays-and-special-events/023-happy-birthday-12pcs-pralines-box.jpg` | **MATCH** | White box w/ green botanical `box12` insert + gold "Happy Birthday" topper. Distinct style from `#20`. |
| 24 | Happy Birthday Box of 12pcs chocolate pralines | Birthdays & Events | 230,000 | `images/birthdays-and-special-events/024-happy-birthday-box-of-12pcs-chocolate-pralines.jpg` | **PARTIAL** | Exact cropped duplicate photo of `#20`. |
| 25 | "Happy Birthday" Box of 17 pcs | Birthdays & Events | 300,000 | `images/birthdays-and-special-events/025-happy-birthday-box-of-17-pcs.jpg` | **MATCH** | Dark box w/ floral/butterfly black insert & 17 pralines (new layout not in legacy `boxes.js`). |
| 26 | "Happy Anniversary" Box | Birthdays & Events | 350,000 | `images/birthdays-and-special-events/026-happy-anniversary-box.jpg` | **MATCH** | Dark box, black `box20` insert + gold heart "Happy Anniversary" topper (20 pcs). |
| 27 | "Happy Birthday" Box of 20 pcs | Birthdays & Events | 350,000 | `images/birthdays-and-special-events/027-happy-birthday-box-of-20-pcs.jpg` | **MATCH** | Dark box, black `box20` insert + round gold "Happy Birthday" topper (20 pcs). |
| 28 | "Thank You" Box 20pcs pralines | Birthdays & Events | 350,000 | `images/birthdays-and-special-events/028-thank-you-box-20pcs-pralines.jpg` | **MATCH** | Dark box w/ daisy/wood "Thank You" printed insert & 20 pralines. |
| 29 | 20pcs pralines Birthday Box | Birthdays & Events | 350,000 | `images/birthdays-and-special-events/029-20pcs-pralines-birthday-box.jpg` | **MATCH** | Dark botanical 20-pc insert + round gold "Happy Birthday" topper. Distinct insert from `#27`. |
| 30 | Christmas chocolate bonbons | Christmas | 190,000 | `images/christmas-collection/030-christmas-chocolate-bonbons.jpg` | **MATCH** | 2×5 staggered cups = 10 seasonal Christmas bonbons in 5 flavour pairs. |
| 31 | Christmas Tree 12pcs Passion Pralines | Christmas | 240,000 | `images/christmas-collection/031-christmas-tree-12pcs-passion-pralines.jpg` | **MATCH** | Green die-cut Christmas tree cover sleeve over 12 Passion pralines. |
| 32 | Christmas Tree 12pcs Pralines | Christmas | 240,000 | `images/christmas-collection/032-christmas-tree-12pcs-pralines.jpg` | **MATCH** | White box w/ 12-cavity Christmas tree ornament insert & bonbons. |
| 33 | 20 pralines Christmas box | Christmas | 350,000 | `images/christmas-collection/033-20-pralines-christmas-box.jpg` | **MATCH** | Black Christmas tree silhouette 20-pc insert. Blank description in source data. |
| 34 | Christmas Flower 24pcs pralines (Christmas Cover) | Christmas | 390,000 | `images/christmas-collection/034-christmas-flower-24pcs-pralines-christmas-cover.jpg` | **MATCH** | Red die-cut Christmas tree sleeve over the 24-pc LA Flower molded insert (same tray as `#5`). |
| 35 | Passion Chocolate Collection | Christmas *(Misclassified)* | 390,000 | `images/christmas-collection/035-passion-chocolate-collection.jpg` | **MISMATCH** | Misclassified in Christmas; actually a standard 24-pc Passion box in 6×4 cups. Duplicates `#11`. |
| 36 | "LOVE" Box of 20 pcs | Valentine's Day | 350,000 | `images/valentines-day/036-love-box-of-20-pcs.jpg` | **MATCH** | Dark box w/ rainbow-heart "LOVE" insert & 20 Art pralines. |
| 37 | Easter 24pcs chocolate pralines | Easter Eggs | 390,000 | `images/easter-eggs/037-easter-24pcs-chocolate-pralines.jpg` | **MATCH** | Green Easter bunny/egg die-cut overlay over 6×4 paper cups (24 mixed pralines). |
| 38 | Pralines flavours | Info / Flavour Chart | 0 | `images/info-flavour-charts/038-pralines-flavours.jpg` | **INFO_ONLY** | Infographic chart showing all **15 Art Praline flavours** (whole + cross-section). |
| 39 | Passion pralines flavours | Info / Flavour Chart | 1 | `images/info-flavour-charts/039-passion-pralines-flavours.jpg` | **INFO_ONLY** | Infographic chart showing all **8 Passion Praline flavours**. |

---

## 4. Flavour Chart Reconciliation vs Legacy `site/src/data/flavors.js`

### A. Art Pralines Chart (`038-pralines-flavours.jpg` — 15 Flavours)

| # | Flavour Name | Shape | Allergens | Legacy `flavors.js` Status |
|---:|---|---|---|---|
| 1 | Pistachio | `leaf` | Nuts | Present (`pistachio`) |
| 2 | Salted Caramel | `round` | — | Present (`salted-caramel`) |
| 3 | Mango | `leaf` | — | Present (`mango`) |
| 4 | **Matcha** | `round` | — | **MISSING — Add to DB & sprites (`code: 'n'`)** |
| 5 | Coconut | `round` | — | Present (`coconut`) — *Fix desc: white & milk marbled fluted dome* |
| 6 | Dark Primo | `square` | — | Present (`dark-primo`) |
| 7 | Heart Feuilletine | `heart` | Nuts | Present (`heart-feuilletine`) |
| 8 | Dark Valrhona | `square` | Alcohol | Present (`dark-valrhona`) |
| 9 | Mochachino | `pyramid` | — | Present (`mochachino`) |
| 10 | Milky Crunchy | `round` | Nuts/Wafer | Present (`milky-crunchy`) |
| 11 | Hazelnut | `round` | Nuts | Present (`hazelnut`) |
| 12 | **Caramel Coffee** | `heart` | — | **MISSING — Add to DB & sprites (`code: 'o'`)** |
| 13 | Baileys | `round` | Alcohol | Present (`baileys`) |
| 14 | Orange Cointreau | `leaf` | Alcohol | Present (`orange-cointreau`) |
| 15 | Raspberry | `leaf` | — | Present (`raspberry`) |

### B. Passion Pralines Chart (`039-passion-pralines-flavours.jpg` — 8 Flavours)
*None present in legacy `flavors.js`; all sold in paper-cup layouts (`cup` cavities):*

1. **Dark Nutty Hazelnut Praline** (`round`, Nuts)
2. **Coffee Aromatic Chocolate** (`round`)
3. **Bitter-Sweet Cinnamon Note** (`round`)
4. **Milk Chocolate with a Hint of Almond** (`round`, Nuts)
5. **Smooth Milky Caramel** (`round`)
6. **Fruity Dark Chocolate Truffe** (`square`)
7. **Rhum-Raisin Dark Chocolate** (`round`, Alcohol)
8. **Rich Creamy Milk Chocolate** (`heart`)

---

## 5. Price Reconciliation (Legacy `boxes.js` vs Current `catalog/output`)

| Box Tier | Legacy `boxes.js` | Latest Catalog | Delta |
|---|---:|---:|---:|
| 10 Pralines | IDR 170,000 | **IDR 190,000** | +20,000 |
| 12 Pralines (Event / Standard) | IDR 200,000 | **IDR 230,000** *(Christmas Tree: 240k)* | +30,000 |
| 14 Pralines (Assorted Mold) | *(new)* | **IDR 240,000** | — |
| 15 Pralines | IDR 230,000 | **IDR 270,000** | +40,000 |
| 17 Pralines (Event Floral) | *(new)* | **IDR 300,000** | — |
| 20 Pralines (Event) | IDR 300,000 | **IDR 350,000** | +50,000 |
| 24 Pralines (Paper Cups / Flower) | IDR 350,000 | **IDR 390,000** | +40,000 |
