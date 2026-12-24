import * as B from '@whiskeysockets/baileys'
import qrcode from 'qrcode-terminal'
import pino from 'pino'
import fs from 'node:fs'
import path from 'node:path'

// Kompatibel dengan Baileys v6 (CommonJS) maupun v7 (ESM)
const M = B.default && B.default.useMultiFileAuthState ? B.default : B
const makeWASocket = typeof M.default === 'function' ? M.default : M.makeWASocket
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = M

// ====== GANTI DI SINI ======
const PHONE = '6281808800006' // dari link wa.me/c/6281808800006
// ===========================

const JID = `${PHONE}@s.whatsapp.net`
const OUT = path.resolve('output')
const IMG_DIR = path.join(OUT, 'images')
fs.mkdirSync(IMG_DIR, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth')
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
    if (qr) {
      console.log('Scan QR ini: WhatsApp > Perangkat tertaut > Tautkan perangkat')
      qrcode.generate(qr, { small: true })
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        console.log('Logout. Hapus folder "auth" lalu jalankan ulang.')
        process.exit(1)
      }
      console.log('Koneksi putus, menyambung ulang...')
      return start()
    }

    if (connection === 'open') {
      console.log('Terhubung. Mengambil katalog...')
      try {
        await scrape(sock)
      } catch (e) {
        console.error('Gagal scrape:', e)
      }
      process.exit(0)
    }
  })
}

async function scrape(sock) {
  const products = new Map() // id -> produk
  const productCollections = new Map() // id -> [nama koleksi]

  // 1) Per koleksi (Art Pralines Collection, Mendiants, dst.)
  try {
    const { collections } = await sock.getCollections(JID, 50)
    for (const c of collections || []) {
      console.log(`Koleksi: ${c.name} (${c.products?.length ?? 0} produk)`)
      for (const p of c.products || []) {
        products.set(p.id, p)
        const list = productCollections.get(p.id) || []
        list.push(c.name)
        productCollections.set(p.id, list)
      }
    }
  } catch (e) {
    console.log('getCollections gagal, lanjut pakai getCatalog:', e.message)
  }

  // 2) Semua produk (menangkap yang tidak masuk koleksi), dengan pagination
  let cursor
  do {
    const res = await sock.getCatalog({ jid: JID, limit: 50, cursor })
    for (const p of res.products || []) products.set(p.id, p)
    cursor = res.nextPageCursor
    await sleep(1500)
  } while (cursor)

  console.log(`Total produk unik: ${products.size}`)

  // 3) Rapikan data + download gambar
  const rows = []
  for (const p of products.values()) {
    const imgUrl = p.imageUrls?.original || p.imageUrls?.requested || ''
    let imgFile = ''

    if (imgUrl) {
      try {
        const r = await fetch(imgUrl)
        if (r.ok) {
          imgFile = `images/${p.id}.jpg`
          fs.writeFileSync(path.join(OUT, imgFile), Buffer.from(await r.arrayBuffer()))
        }
      } catch (e) {
        console.log(`Gambar ${p.id} gagal:`, e.message)
      }
      await sleep(500)
    }

    rows.push({
      id: p.id,
      name: p.name,
      description: p.description || '',
      // WhatsApp menyimpan harga x1000 (190000000 = IDR 190,000)
      price_raw: p.price,
      price: p.price != null ? Number(p.price) / 1000 : '',
      currency: p.currency,
      collections: (productCollections.get(p.id) || []).join(' | '),
      image_url: imgUrl,
      image_file: imgFile,
    })
  }

  fs.writeFileSync(path.join(OUT, 'products.json'), JSON.stringify(rows, null, 2))

  const headers = Object.keys(rows[0] || { id: '' })
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(',')),
  ].join('\n')
  fs.writeFileSync(path.join(OUT, 'products.csv'), '\ufeff' + csv) // BOM agar Excel baca UTF-8

  console.log(`Selesai. Cek folder: ${OUT}`)
}

start()
