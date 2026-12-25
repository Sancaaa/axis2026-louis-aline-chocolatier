# Louis Aline Chocolatier

> AXIS 2026 | Frontend Development Competition | GALAKSI 2026

**Kategori:** A

**Tim:** main lomba lombaan

**Perguruan Tinggi:** Universitas Udayana

**Status proyek:** Siap dinilai

## 1. Ringkasan Proyek

Pencatatan pesanan toko cokelat artisan melalui WhatsApp menyulitkan staf memeriksa ketersediaan bahan baku dan *praline* siap jual secara langsung. Akibatnya, penjual rentan menerima pesanan melebihi stok, keliru menyusun isi kotak karena banyaknya pilihan rasa serta kustomisasi pelanggan, luput memantau bahan maupun produk yang mendekati kedaluwarsa, kesulitan menghitung laba saat harga bahan naik atau terdapat cokelat gagal cetak, serta lambat merilis tema musiman karena bergantung pada perubahan kode.

Louis Aline Chocolatier menyatukan etalase pelanggan dan kendali operasional dapur dalam satu basis data persediaan yang terhubung langsung untuk tiga pengguna utama: pembeli dewasa, staf dapur, dan pemilik usaha. Pembeli dapat menyusun kotak cokelat sesuai stok siap jual sambil menyaring bahan serta alergen, sementara sistem mengunci stok selama 15 menit saat pembayaran. Di sisi operasional, staf dapur memantau masa simpan per *lot* dengan metode FEFO (*First-Expired, First-Out*), membebankan biaya cokelat gagal cetak ke HPP efektif, mengemas pesanan memakai panduan visual bernomor *slot*, serta menyiapkan kemasan musiman lewat *Box Studio*.

## 2. Kategori Studi Kasus

**A. Business & Enterprise Digitalization**, karena aplikasi ini mendigitalkan keseluruhan alur bisnis toko cokelat artisan dari etalase kustomisasi kotak, validasi harga dan penguncian stok transaksi secara atomik, penghitungan HPP efektif termasuk biaya gagal cetak, hingga pengendalian persediaan bahan baku dan produk jadi berbasis kedaluwarsa (FEFO).

## 3. Fitur Utama

| No. | Fitur | Peran pengguna | Keterangan |
| --- | --- | --- | --- |
| 1 | Navigasi ke fitur utama | Pembeli, Staf Dapur, Pemilik | Navigasi langsung ke halaman Beranda (`/`), Shop (`/catalog`), Flavour Guide (`/flavours`), Build a Box (`/customize`), Track & Reorder (`/track`), dan panel operasional (`/admin`). |
| 2 | Pencarian dan penyaringan data | Pembeli, Staf Dapur, Pemilik | Penyaringan enam penanda bahan dan alergen (kacang, buah, alkohol, susu, gluten, dan kopi) di Flavour Guide, filter cepat bebas kacang dan bebas alkohol di *customizer*, serta penyaringan rentang kedaluwarsa 3, 7, dan 14 hari beserta status *covered*, *leftover*, dan *write-off* di panel admin. |
| 3 | Kustomisasi kotak interaktif (Build a Box) | Pembeli | Kanvas interaktif berbasis Konva yang menampilkan ketersediaan stok siap jual secara langsung, dilengkapi *Preview Box* dan pemilihan rasa dengan ketukan langsung di layar ponsel. |
| 4 | *Checkout* dan penguncian stok otomatis | Pembeli | Perhitungan ulang harga dan ongkos kirim GoSend dari Padangsambian di sisi *server*, pemilihan jadwal kirim Bali (09.00-19.00 WITA), serta penguncian stok selama 15 menit pada status *pending* hingga pembayaran lunas atau dilepas otomatis saat batal maupun kedaluwarsa. |
| 5 | Stok bahan baku, resep, dan HPP efektif | Staf Dapur, Pemilik | Pengelolaan 34 profil rasa, 12 bahan baku berbiaya rata-rata tertimbang (*weighted average cost*), dan 47 resep produksi; pencatatan *batch* per jumlah cetakan otomatis memotong bahan dan membagi total biaya ke jumlah cokelat layak jual agar biaya gagal cetak masuk ke HPP efektif, disertai peringatan di Overview bila margin kotor turun di bawah 48%. |
| 6 | Prediksi kedaluwarsa (FEFO) dan *write-off* | Staf Dapur, Pemilik | Proyeksi sisa berisiko dalam 3, 7, atau 14 hari berdasarkan laju pemakaian 14 hari terakhir (7 hari terbaru berbobot ganda), pemotongan stok berurutan FEFO, pemblokiran otomatis *lot* kedaluwarsa dari etalase, dan pencatatan *write-off* ke laporan rugi. |
| 7 | *Packing Blueprint*, Finance, dan *Box Studio* | Staf Dapur, Pemilik | Alur status pesanan (*paid*, *packing*, *ready*, *completed*) lengkap dengan *Packing Blueprint* bernomor *slot*, *Chiller Pick List*, *topper* akrilik, peringatan alergen, laporan laba rugi siap ekspor CSV di Finance, serta pengaturan tema musiman dan kotak baru di *Box Studio* tanpa mengubah kode. |

## 4. Teknologi yang Digunakan

- **Teknologi *frontend*:** React (`^19.0.0`), Vite (`^6.2.0`), Tailwind CSS (`^4.0.9`), React Router DOM (`^7.2.0`), Konva (`^10.14.0`) untuk kanvas kotak interaktif, Swiper (`^14.5.0`), GSAP (`^3.15.1`), Recharts (`^2.15.1`), Lucide React (`^0.475.0`), Radix UI (`@radix-ui/react-popover` dan `@radix-ui/react-select`), Lenis (`^1.3.32`), `clsx`, `tailwind-merge`, `date-fns`, `react-day-picker`, serta TypeScript (`^5.8.2`).
- **Sumber data dan *backend*:** REST API berbasis Cloudflare Workers dengan Hono (`^4.7.4`), Drizzle ORM (`^0.38.3`), dan validasi tipe internal (tanpa pustaka skema eksternal), terhubung ke basis data relasional Cloudflare D1 (SQLite) dengan pembaruan stok atomik dan pembukuan bilangan bulat rupiah.
- **Hosting:** Cloudflare Pages untuk antarmuka web serta Cloudflare Workers dan Cloudflare D1 untuk layanan API dan basis data.

## 5. Alur Pengguna

### Alur Pelanggan

1. **Eksplorasi Katalog dan Rasa:** Pelanggan membuka beranda (`/`) atau Shop (`/catalog`) untuk memilih kotak siap pesan dan tema musiman, atau membuka Flavour Guide (`/flavours`) serta Flavour Detail (`/flavours/:category/:id`) untuk meninjau deskripsi rasa dan enam penanda bahan serta alergen.
2. **Merakit Kotak (Build a Box):** Pada halaman `/customize`, pelanggan memilih ukuran kotak, memakai filter diet (bebas kacang dan bebas alkohol), lalu mengisi *slot* pada kanvas Konva sesuai stok cokelat yang tersedia. Di layar ponsel, isi kotak dapat dipantau lewat *Preview Box* sebelum dimasukkan ke tas belanja.
3. **Proses *Checkout* dan Pembayaran:** Di `/checkout`, pelanggan mengisi alamat pengiriman area Bali, memilih kurir GoSend serta jendela waktu kirim 09.00-19.00 WITA, lalu menekan *Place Order*. Sistem menghitung ulang harga di *server* dan mengunci stok selama 15 menit pada layar pembayaran QRIS (`/pay/:orderCode`).
4. **Pelacakan Pesanan:** Pembayaran lunas mengubah status pesanan menjadi *paid* dan mengurangi stok siap jual secara atomik, sedangkan pembatalan atau habis waktu melepas kunci stok kembali ke etalase. Pembeli dapat memantau progres pengemasan melalui Track & Reorder (`/track` atau `/orders/:orderCode`).

### Alur Operasional Dapur dan Pemilik

1. **Pembelian Bahan dan Produksi *Batch*:** Staf mencatat pembelian bahan baku di Inventory (`/admin/inventory`) dan mengelola profil rasa serta resep di Ingredients (`/admin/ingredients`). Saat staf mencatat *Record Batch*, bahan baku dipotong otomatis dengan urutan FEFO dan biaya gagal cetak dibebankan ke HPP efektif barang jadi.
2. **Pemantauan Kedaluwarsa:** Di Expiry (`/admin/expiry`), staf meninjau proyeksi risiko 3, 7, dan 14 hari pada tab *covered*, *leftover*, dan *write-off*, serta memproses *write-off* untuk *lot* yang sudah melewati batas simpan tanpa mengganggu pesanan aktif.
3. **Pengemasan, Keuangan, dan Katalog:** Di Orders (`/admin/orders`), staf memproses pesanan lunas menggunakan *Packing Blueprint* dan *Chiller Pick List*. Pemilik memantau ringkasan omzet serta peringatan margin di bawah 48% di Overview (`/admin`), mengekspor laporan laba rugi CSV di Finance (`/admin/finance`), dan memperbarui kotak atau tema musiman di *Box Studio* (`/admin/studio`).

## 6. Menjalankan Karya

### Prasyarat Runtime

- Node.js versi 22 atau lebih baru (konfigurasi CI menggunakan Node.js 22; teruji lokal pada Node.js `v26.13.1`)
- npm (bawaan Node.js)

### Langkah Instalasi dan Menjalankan Proyek Secara Lokal

1. **Pasang dependensi *frontend* dan *backend*:**

```bash
npm ci --prefix web
npm ci --prefix api
```

2. **Terapkan migrasi basis data Cloudflare D1 lokal (`la-chocolate-db` sesuai `api/wrangler.toml`):**

```bash
npm --prefix api run db:migrate:local
```

Data awal (*seed* berupa 34 profil rasa, 12 bahan baku, 47 resep produksi dan SKU, serta templat kotak) akan terisi otomatis pada panggilan pertama ke titik akhir `/api/storefront/bootstrap`.

3. **Jalankan server pengembangan *backend* dan *frontend* pada dua terminal terpisah:**

Terminal 1 (*backend* Hono + Wrangler di `http://127.0.0.1:8787`):

```bash
npm --prefix api run dev
```

Terminal 2 (*frontend* Vite di `http://localhost:5173`, dengan *proxy* `/api` mengarah ke `http://127.0.0.1:8787`):

```bash
npm --prefix web run dev
```

4. **Akses aplikasi:** Buka `http://localhost:5173` pada peramban.

5. **Pemeriksaan tipe TypeScript (`web` dan `api`):**

```bash
npm run check
```

## 7. Pengujian Fungsional

Pengujian terpadu dilakukan pada aplikasi lokal melalui peramban *desktop* (`1440 x 900 px`), ponsel (`390 x 844 px`), dan verifikasi langsung titik akhir API:

| Skenario | Hasil yang diharapkan | Hasil aktual | Status |
| --- | --- | --- | --- |
| Buka menu utama | Halaman tujuan tampil lengkap sesuai rute navigasi | Seluruh 10 rute utama terbuka utuh tanpa galat konsol (`0` galat) | Lulus |
| Etalase, kanvas Konva, dan filter alergen | Kanvas kotak terisi sesuai stok dan filter bahan atau alergen menyaring pilihan | Kanvas Konva 12 *slot* terisi, 6 filter bahan dan alergen aktif di Flavour Guide, serta filter bebas kacang dan bebas alkohol aktif di *customizer* | Lulus |
| Coba fitur utama (reservasi stok, *checkout*, dan bayar) | *Checkout* mengunci stok sementara, gagal bayar melepas stok, dan bayar lunas mengurangi stok | *Checkout* mengunci stok dari 49 ke 47; pembatalan melepas stok kembali ke 49; konfirmasi lunas terverifikasi | Lulus |
| Bahan, resep, dan prediksi kedaluwarsa (`/admin`) | Data bahan, resep, dan prediksi FEFO tampil sesuai status *lot* | 34 profil rasa, 12 bahan baku, 47 SKU jadi, seluruh resep produksi, serta rentang 3/7/14 hari dan tab *covered*, *leftover*, serta *write-off* aktif tanpa galat | Lulus |
| Navigasi papan ketik | Fokus dapat diikuti dengan jelas antar elemen interaktif | Fokus papan ketik aktif dan terbaca jelas di seluruh rute utama | Lulus |
| Tampilan *mobile* | Antarmuka responsif dan nyaman digunakan di layar ponsel | 10 rute utama pada ukuran `1440 x 900 px` dan `390 x 844 px` tampil tanpa geser samping (*horizontal overflow*), dengan *Preview Box* dan pemilihan rasa ketuk langsung di ponsel | Lulus |

## 8. Tautan Karya

- **Website yang sudah di-deploy:** https://chocolatier.tecfest.site
- **Repository source code:** https://github.com/Sancaaa/axis2026-louis-aline-chocolatier/
- **Video demo (maksimal 3 menit):** [[Tautan Video Demo](https://bit.ly/videoLouisAlineChocolatier)]
- **Dokumen ringkasan PDF (3 sampai 5 halaman):** [[report-draft.pdf](https://drive.google.com/file/d/1f5oLtp5CMllbP4ZXfotCJ2Hbaj8V8MYw/view?usp=sharing)]

Pastikan seluruh tautan dapat diakses oleh dewan juri selama penjurian.

## 9. Akun Demonstrasi untuk Juri

Pratinjau langsung pada `https://chocolatier.tecfest.site` memungkinkan dewan juri menguji langsung alur etalase pelanggan maupun seluruh alur kerja panel operasional `/admin`. Panel `/admin` menyediakan pengalih peran bawaan (*role switcher*) pada menu profil untuk berpindah antara peran `owner` dan `kitchen` menggunakan sesi token JWT bertanda tangan HMAC-SHA256. Kata sandi maupun kredensial rahasia tidak dipublikasikan di README publik ini dan diserahkan melalui kanal pengumpulan resmi panitia apabila diperlukan.

## 10. Tim Pengembang

**Tim:** main lomba lombaan  
**Program Studi:** Sarjana Teknologi Informasi, Universitas Udayana

1. I Nyoman Kesava Mas Dhananjaya Rangkan (Ketua Tim)
2. Anak Agung Narendera Sancaya
3. Najwa Tahir
4. I Made Nanda Prasetya Dwipayana

## 11. Lisensi dan Atribusi

Karya ini dikembangkan untuk kompetisi AXIS 2026 (GALAKSI 2026). Seluruh pustaka pihak ketiga yang digunakan berada di bawah lisensi sumber terbuka masing-masing:

- **Antarmuka (*Frontend*):** React, Vite, Tailwind CSS, React Router DOM, Konva, Swiper, GSAP, Recharts, Lucide React, Radix UI (`@radix-ui/react-popover`, `@radix-ui/react-select`), Lenis, `clsx`, `tailwind-merge`, `date-fns`, `react-day-picker`, dan TypeScript.
- **Layanan API dan Basis Data (*Backend*):** Hono, Drizzle ORM, Drizzle Kit, dan Wrangler untuk runtime Cloudflare Workers serta Cloudflare D1.
- **Aset Visual:** Fotografi produk cokelat dan ilustrasi SVG kustom merupakan aset milik Louis-Aline Chocolatier.

---

**AXIS 2026**  
*Where Innovation Meets Web Technology.*
