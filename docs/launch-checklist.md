# Checklist launch (Minggu 4, langkah 18 sampai 21)

Mengikuti rencana.md bagian 2A.4 dan 16. Centang hanya setelah dicek sendiri.

## A. Sebelum merge

- [ ] `hugo.toml`: isi `params.contactEmail` dengan email asli yang dibaca seseorang.
- [ ] Nama "Color Tiles" dan status mereknya sudah diputuskan (Langkah 0). Jika diganti, ubah `brand`, `title`, header, `og-default.png`, dan teks di `content/`.
- [ ] Halaman Privacy, Terms, dan Cookie sudah ditinjau. Semuanya masih draf. Privacy harus menyebut `localStorage` untuk skor, streak, dan pengaturan.
- [ ] Baca ulang tiga guide dan homepage di game nyata. Editorial Policy berjanji semua saran sudah diuji di versi terbaru. Mainkan setiap tip sekali.

## B. Gate 2A.4, dicek otomatis

Jalankan lokal, lalu pastikan CI hijau di pull request.

```bash
npm run lint
npm test                 # termasuk tests/content.test.mjs
npm run build
npm run check:launch     # check-site dengan --launch, lalu anggaran ukuran
npm run test:e2e
npm run lighthouse
```

| Gate | Dicek oleh |
| --- | --- |
| Lighthouse mobile 100/100/100/100 (home, /guides/, 3 guide, About, Press, Privacy, 404 tanpa SEO) | `npm run lighthouse`, lalu PageSpeed Insights di URL produksi |
| Classic, Zen, Daily di Chrome, Safari iOS, Firefox, Edge | e2e Chromium, WebKit, Firefox. Safari iOS dan Edge manual di `docs/uji-perangkat.md` |
| 10.000 seed dan Daily identik lintas browser | `npm test`, `determinism.e2e.mjs` |
| Homepage 1.000 kata atau lebih, FAQ 6 sampai 8, 3 guide, halaman wajib | `tests/content.test.mjs` dan `check-site.mjs` |
| Tidak ada halaman yatim, canonical, sitemap, robots, link rusak, `rel="noopener"` | `check-site.mjs` |
| `ads.enabled = false`: nol elemen dan request iklan | `check-site.mjs` |
| Anggaran ukuran | `check-budget.mjs` |

## C. Setelah deploy ke produksi

- [ ] `curl -I https://colortilesgame.github.io/` dan catat HTTPS, kompresi, dan cache header.
- [ ] PageSpeed Insights (mobile) untuk `/`, `/guides/`, satu guide, dan `/press/`. Semua 100.
- [ ] Rich Results Test pada `/` (FAQ dan WebApplication) dan satu guide (Article). Tidak ada error.
- [ ] Buka `https://colortilesgame.github.io/sitemap.xml` dan `robots.txt`. Keduanya berisi alamat produksi, bukan localhost.
- [ ] Langkah di `docs/uji-perangkat.md` selesai di URL produksi.

## D. Daftarkan ke mesin pencari

- [ ] **Google Search Console:** tambah properti URL-prefix `https://colortilesgame.github.io/`, verifikasi (tag meta HTML atau berkas verifikasi di `static/`), kirim `sitemap.xml`. Minta pengindeksan untuk `/` dan tiga guide.
- [ ] **Bing Webmaster Tools:** tambah situs (boleh impor dari Search Console), kirim `sitemap.xml`.
- [ ] **IndexNow:** workflow deploy mengirim daftar URL otomatis setelah setiap deploy (`scripts/indexnow.mjs`, kunci di `static/<kunci>.txt`). Cek log langkah "Notify IndexNow". Status 200 atau 202 berarti diterima. Jika gagal, langkah ini tidak menggagalkan deploy.
- [ ] Verifikasi berkas kunci terbuka: `https://colortilesgame.github.io/<kunci>.txt`.

Jangan membangun backlink besar sebelum keputusan domain kustom (rencana.md 7.6b).

## E. Press kit

- [ ] Halaman `/press/` sudah ada dan tertaut di footer.
- [ ] **Belum ada:** tangkapan layar. Ambil dari produksi: Classic di tengah ronde, hasil dengan bintang, Daily, mode gelap. Simpan di `static/img/press/` (WebP atau PNG, di bawah 300 KB) dan tautkan dari `/press/` sebagai unduhan. Jangan tampilkan sebagai `<img>` di halaman jika memengaruhi anggaran halaman.
- [ ] Siapkan daftar tujuan outreach: direktori game HTML5, komunitas puzzle (ikuti aturan tiap komunitas), kreator. Rencana 7.7.

## F. Dua minggu pertama

- [ ] Search Console: pantau cakupan dan error. Perbaiki sebelum menambah fitur (Fase B langkah 22).
- [ ] Catat pertanyaan dan bug dari email kontak. Perbarui guide bila ada kesalahan, dan perbarui `lastmod`.
