import { chromium } from 'playwright'
import readline from 'node:readline/promises'
import fs from 'node:fs'
import path from 'node:path'

// ====== GANTI DI SINI ======
const PHONE = '6281808800006' // dari link wa.me/c/6281808800006
// ===========================

const OUT = path.resolve('output')
const IMG_DIR = path.join(OUT, 'images')
fs.mkdirSync(IMG_DIR, { recursive: true })

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const normText = (s) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
const slug = (s) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'item'

// Buka browser. Pakai Chrome yang sudah terpasang; kalau tidak ada, pakai Chromium bawaan Playwright.
async function launch() {
  const opts = { headless: false, viewport: { width: 1400, height: 900 } }
  try {
    return await chromium.launchPersistentContext('profile', { ...opts, channel: 'chrome' })
  } catch {
    console.log('Chrome tidak ditemukan, pakai Chromium bawaan Playwright...')
    return await chromium.launchPersistentContext('profile', opts)
  }
}

// Jalan di dalam halaman: cari kartu satu-produk secara akurat (tepat 1 harga per kartu),
// tidak naik ke container seluruh katalog, dan abaikan GIF placeholder 1x1.
function scanPage() {
  const PRICE_RE = /^(?:IDR|Rp\.?|USD|SGD|\$)\s*[\d.,]+$/i
  const SEE_ALL_RE = /^(?:see all|lihat semua)$/i
  const norm = (s) => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()

  const isVisible = (el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }

  const isScrollable = (el) => {
    if (!el || el === document.body || el === document.documentElement) return false
    const st = getComputedStyle(el)
    return /(auto|scroll|overlay)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 20
  }

  const hasSeeAllButton = (el) => {
    const nodes = el.querySelectorAll('span, div, button, a')
    for (const n of nodes) {
      if (n.children.length === 0 && SEE_ALL_RE.test(norm(n.textContent))) return true
    }
    return false
  }

  const seeAllCount = [...document.querySelectorAll('span, div, button, a')].filter(
    (el) => el.children.length === 0 && isVisible(el) && SEE_ALL_RE.test(norm(el.textContent))
  ).length

  // Kumpulkan semua elemen harga yang terlihat, lalu ambil yang paling dalam
  const allPriceCandidates = [...document.querySelectorAll('span, div')].filter((el) => {
    if (!isVisible(el)) return false
    const t = norm(el.textContent)
    return t.length <= 28 && PRICE_RE.test(t)
  })
  const priceLeaves = allPriceCandidates.filter(
    (el) => !allPriceCandidates.some((other) => other !== el && el.contains(other))
  )

  const countPricesIn = (container) => {
    let c = 0
    for (const p of priceLeaves) {
      if (container.contains(p)) c++
      if (c > 1) return c
    }
    return c
  }

  const isRealImageUrl = (u) => {
    if (!u) return false
    const low = u.toLowerCase()
    if (low.startsWith('data:image/gif') || low.startsWith('data:image/svg+xml')) return false
    return true
  }

  const extractImage = (card) => {
    // 1) Cari <img> asli (bukan GIF placeholder 1x1 / SVG icon)
    const imgs = [...card.querySelectorAll('img')]
    let bestImg = null
    for (const img of imgs) {
      const src = img.currentSrc || img.getAttribute('src') || img.src || ''
      if (!isRealImageUrl(src)) continue
      const r = img.getBoundingClientRect()
      if (r.width < 36 || r.height < 36) continue
      const loaded = img.complete && img.naturalWidth >= 36 && img.naturalHeight >= 36
      const area = r.width * r.height
      if (!bestImg || (loaded && !bestImg.loaded) || (loaded === bestImg.loaded && area > bestImg.area)) {
        bestImg = { src, loaded, area, kind: 'img' }
      }
    }
    if (bestImg) return bestImg

    // 2) Fallback: CSS background-image pada elemen >= 36x36
    const els = [card, ...card.querySelectorAll('*')]
    for (const el of els) {
      const bg = getComputedStyle(el).backgroundImage
      if (!bg || bg === 'none') continue
      const m = bg.match(/url\(["']?([^"')]+)["']?\)/)
      if (!m) continue
      const url = m[1]
      if (!isRealImageUrl(url)) continue
      const r = el.getBoundingClientRect()
      if (r.width < 36 || r.height < 36) continue
      return { src: url, loaded: true, area: r.width * r.height, kind: 'bg' }
    }
    return { src: '', loaded: false, area: 0, kind: '' }
  }

  const rows = []
  const seenCards = new Set()
  let pendingImages = 0

  for (const leaf of priceLeaves) {
    // Naik dari leaf harga selama ancestor masih milik 1 produk:
    // - tepat 1 leaf harga di dalamnya (kunci agar tidak menelan seluruh katalog!)
    // - bukan container scrollable
    // - tidak mengandung tombol "See all" / "Lihat semua"
    // - tinggi kartu masuk akal (<= 340px)
    let card = leaf
    let hasImg = Boolean(extractImage(card).src)
    let el = leaf.parentElement
    while (el && el !== document.body && el !== document.documentElement) {
      if (countPricesIn(el) > 1) break
      if (isScrollable(el)) break
      if (hasSeeAllButton(el)) break
      if (el.getBoundingClientRect().height > 340) break

      card = el
      if (!hasImg && extractImage(el).src) hasImg = true
      const role = el.getAttribute && el.getAttribute('role')
      if ((role === 'listitem' || role === 'button') && hasImg) break
      el = el.parentElement
    }

    if (seenCards.has(card)) continue
    seenCards.add(card)

    const lines = (card.innerText || '').split('\n').map(norm).filter(Boolean)
    const imgInfo = extractImage(card)
    if (imgInfo.src && !imgInfo.loaded) pendingImages++
    const rect = card.getBoundingClientRect()

    rows.push({
      lines,
      imgSrc: imgInfo.src,
      imgLoaded: imgInfo.loaded,
      top: rect.top,
    })
  }

  rows.sort((a, b) => a.top - b.top)
  return { rows, seeAllCount, pendingImages, priceCount: priceLeaves.length }
}

// Cari scrollable container yang menampung paling banyak elemen harga (daftar katalog).
function scrollList(modeOrFactor) {
  const PRICE_RE = /^(?:IDR|Rp\.?|USD|SGD|\$)\s*[\d.,]+$/i
  const norm = (s) => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()

  const leaves = [...document.querySelectorAll('span, div')].filter((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && el.children.length === 0 && PRICE_RE.test(norm(el.textContent))
  })

  const counts = new Map()
  for (const leaf of leaves) {
    let el = leaf.parentElement
    while (el && el !== document.body && el !== document.documentElement) {
      const st = getComputedStyle(el)
      if (/(auto|scroll|overlay)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 20) {
        counts.set(el, (counts.get(el) || 0) + 1)
        break
      }
      el = el.parentElement
    }
  }

  let scroller = null
  let bestCount = 0
  for (const [el, c] of counts) {
    if (c > bestCount) {
      bestCount = c
      scroller = el
    }
  }
  if (!scroller) {
    return { found: false, moved: false, atBottom: true, scrollHeight: 0, heightChanged: false }
  }

  const beforeTop = scroller.scrollTop
  const beforeHeight = scroller.scrollHeight
  if (modeOrFactor === 'top') {
    scroller.scrollTop = 0
  } else {
    scroller.scrollTop += scroller.clientHeight * modeOrFactor
  }
  const afterTop = scroller.scrollTop
  const afterHeight = scroller.scrollHeight
  return {
    found: true,
    moved: afterTop !== beforeTop,
    atBottom: afterTop + scroller.clientHeight >= afterHeight - 8,
    scrollHeight: afterHeight,
    heightChanged: afterHeight !== beforeHeight,
  }
}

function parseItem(lines) {
  const priceRe = /^(?:IDR|Rp\.?|USD|SGD|\$)\s*[\d.,]+$/i
  const uiNoiseRe = /^(?:\+|-|−|see all|lihat semua|add to cart|tambah ke keranjang)$/i
  const cleaned = lines.map(normText).filter(Boolean)
  const priceLine = cleaned.find((l) => priceRe.test(l)) || ''
  const rest = cleaned.filter((l) => l !== priceLine && !uiNoiseRe.test(l))
  // Buang desimal .00 / ,00 di akhir sebelum menghapus karakter non-angka
  const noCents = priceLine.replace(/[.,]00\s*$/, '')
  const digits = noCents.replace(/[^\d]/g, '')
  return {
    name: rest[0] || '',
    description: rest.slice(1).join(' '),
    price_text: priceLine,
    price: digits ? Number(digits) : '',
  }
}

function detectExt(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png'
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  if (buf.length >= 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'gif'
  return 'jpg'
}

async function fetchBufferInPage(page, url) {
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u)
    if (!r.ok) return null
    const buf = new Uint8Array(await r.arrayBuffer())
    let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return btoa(s)
  }, url)
  return b64 ? Buffer.from(b64, 'base64') : null
}

async function getImageBuffer(page, context, src) {
  if (!src) return null
  try {
    let buf = null
    if (src.startsWith('blob:') || src.startsWith('data:')) {
      buf = await fetchBufferInPage(page, src)
    } else {
      const res = await context.request.get(src)
      if (res.ok()) buf = await res.body()
      if (!buf || buf.length < 200) {
        buf = await fetchBufferInPage(page, src)
      }
    }
    if (!buf || buf.length < 200) return null
    // Tolak GIF kecil (biasanya placeholder 1x1 transparan 42 byte)
    if (detectExt(buf) === 'gif' && buf.length < 1024) return null
    return buf
  } catch (e) {
    console.log('  gagal ambil gambar:', e.message)
    return null
  }
}

async function saveProductImage(page, context, imgSrc, n, name) {
  const buf = await getImageBuffer(page, context, imgSrc)
  if (!buf) return ''
  const ext = detectExt(buf)
  const imageFile = `images/${String(n).padStart(3, '0')}-${slug(name)}.${ext}`
  fs.writeFileSync(path.join(OUT, imageFile), buf)
  return imageFile
}

function mergeCollection(existing, label) {
  if (!label) return existing || ''
  const parts = existing ? existing.split(' | ').map((s) => s.trim()).filter(Boolean) : []
  if (!parts.includes(label)) parts.push(label)
  return parts.join(' | ')
}

// Scroll otomatis dari atas sampai bawah daftar, kumpulkan semua produk.
async function scrapeCurrentView(page, context, label, store) {
  await page.evaluate(scrollList, 'top')
  await sleep(600)

  let idle = 0
  let added = 0
  let warnedOverview = false
  let lastScrollHeight = 0

  for (let step = 0; step < 300; step++) {
    let scan = await page.evaluate(scanPage)
    if (scan.pendingImages > 0) {
      await sleep(800)
      scan = await page.evaluate(scanPage)
    }

    if (!warnedOverview && scan.seeAllCount >= 2) {
      warnedOverview = true
      console.log(
        `\nPERINGATAN: Terdeteksi ${scan.seeAllCount} tombol "See all". ` +
          'Sepertinya masih di halaman overview katalog (hanya preview yang tampil).\n' +
          'Sebaiknya klik "See all" pada "All items" (atau per koleksi) supaya semua produk terbaca.\n'
      )
    }

    let newThisStep = 0
    for (const it of scan.rows) {
      const parsed = parseItem(it.lines)
      if (!parsed.name) continue

      const key = `${parsed.name.toLowerCase()}|${parsed.price}`
      if (store.has(key)) {
        const existing = store.get(key)
        existing.collection = mergeCollection(existing.collection, label)
        if (parsed.description.length > existing.description.length) {
          existing.description = parsed.description
        }
        // Upgrade gambar kalau sebelumnya kosong/gagal dan sekarang sudah muncul
        if (!existing.image_file && it.imgSrc) {
          const imageFile = await saveProductImage(page, context, it.imgSrc, existing.no, existing.name)
          if (imageFile) {
            existing.image_file = imageFile
            console.log(`  ~ gambar dilengkapi: ${existing.name} -> ${imageFile}`)
          }
        }
        continue
      }

      const n = store.size + 1
      const imageFile = await saveProductImage(page, context, it.imgSrc, n, parsed.name)
      store.set(key, { no: n, collection: label, ...parsed, image_file: imageFile })
      console.log(`  + ${parsed.name} | ${parsed.price_text}${imageFile ? '' : ' [tanpa gambar]'}`)
      newThisStep++
      added++
    }

    const s = await page.evaluate(scrollList, 0.65)
    const grew = s.scrollHeight > lastScrollHeight
    lastScrollHeight = s.scrollHeight

    if (newThisStep > 0 || grew || s.heightChanged) {
      idle = 0
    } else {
      idle++
    }

    // Tunggu lebih lama kalau sudah di bawah (siapa tahu WA Web sedang lazy-load batch berikutnya)
    await sleep(s.atBottom ? 1500 : 1200)

    if (s.atBottom && idle >= 6) break
    if (!s.found && idle >= 2) break
  }

  await page.evaluate(scrollList, 'top')
  return added
}

function save(store) {
  const rows = [...store.values()]
  fs.writeFileSync(path.join(OUT, 'products.json'), JSON.stringify(rows, null, 2))
  const headers = ['no', 'collection', 'name', 'description', 'price_text', 'price', 'image_file']
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(',')),
  ].join('\n')
  fs.writeFileSync(path.join(OUT, 'products.csv'), '\ufeff' + csv)
  console.log(`\nTersimpan ${rows.length} produk di ${OUT}`)
}

async function main() {
  const context = await launch()
  const page = context.pages()[0] || (await context.newPage())
  await page.goto(`https://web.whatsapp.com/send?phone=${PHONE}`)

  console.log(`
Langkah manual di browser yang terbuka:
  1. Login dengan scan QR (hanya sekali, sesi tersimpan di folder "profile").
  2. Tunggu chat dengan bisnis terbuka. Kalau muncul pop-up, lanjutkan/OK.
  3. Klik nama bisnis di bagian atas chat, lalu pilih "Catalog" / "Katalog".
  4. Klik "See all" pada "All items" (atau buka tiap koleksi satu per satu).
`)

  const store = new Map()
  let first = true
  for (;;) {
    if (first) await rl.question('Kalau daftar produk sudah tampil di layar, tekan Enter... ')
    first = false
    const label = (await rl.question('Nama koleksi untuk daftar ini (boleh kosong): ')).trim()

    const added = await scrapeCurrentView(page, context, label, store)
    console.log(`Selesai view ini: ${added} produk baru (total ${store.size}).`)

    if (added === 0) {
      const shot = path.join(OUT, 'debug.png')
      await page.screenshot({ path: shot })
      console.log(`Tidak ada produk baru terbaca. Screenshot disimpan: ${shot}`)
    }
    save(store)

    const again = (await rl.question('Koleksi lain? Buka dulu daftarnya di browser, lalu tekan Enter untuk scrape. Ketik q untuk selesai: ')).trim()
    if (again.toLowerCase() === 'q') break
  }

  rl.close()
  await context.close()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
