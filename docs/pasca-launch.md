# Setelah launch (Fase B, langkah 22 sampai 24)

Mengikuti langkah.md bagian 4 dan rencana.md bagian 14. Tiga langkah ini berurutan: perbaiki dulu apa yang ditemukan di lapangan, baru tambah fitur.

## Langkah 22: pantau (rutin, minggu 5 dan seterusnya)

Langkah ini tidak bisa dikerjakan oleh kode. Isi tabel setiap kali dicek.

| Cek | Di mana | Batas masalah | Tindakan |
| --- | --- | --- | --- |
| Cakupan dan halaman tidak terindeks | Search Console > Pages | Ada error, atau halaman penting "Discovered, not indexed" lebih dari 14 hari | Perbaiki penyebab, minta pengindeksan ulang |
| Core Web Vitals lapangan | Search Console > Core Web Vitals, atau PageSpeed Insights | LCP p75 > 2,5 detik, INP p75 > 200 ms, CLS p75 > 0,1 | Jalankan Lighthouse di URL yang buruk, cari penyebab sebelum rilis berikutnya |
| Query dan klik | Search Console > Performance | Tidak ada target keras; catat query yang muncul | Daftar guide atau halaman level yang perlu ditulis |
| Error JavaScript | Cukup uji manual dan laporan pemain (belum ada analytics, lihat Langkah 0) | Ronde tidak bisa diselesaikan, skor salah, Daily berbeda antar perangkat | **No-go** untuk rilis berikutnya; perbaiki dulu |
| Umpan balik | Kotak masuk `contactEmail` | Laporan yang sama dari dua orang | Catat di tabel bug di bawah |
| Metrik produk 90 hari | rencana 1.3 | D1 ≥ 25%, D7 ≥ 10% | Butuh analytics (ditunda): putuskan sebelum mengukur |

### Tabel bug

| Tanggal | Laporan | Perangkat | Tingkat (no-go / v1.0.x / nanti) | Status |
| --- | --- | --- | --- | --- |
| | | | | |

### Aturan keputusan

1. Bug yang membuat ronde tidak bisa diselesaikan, menghitung skor salah, atau membuat Daily berbeda antar perangkat selesai **sebelum** langkah 23.
2. Perbaikan kecil dirilis sebagai v1.0.x lewat PR biasa (semua gate CI harus hijau).
3. Jangan mengubah aturan yang memengaruhi papan atau skor tanpa mengubah `docs/aturan-color-tiles.md` lebih dulu dan menjalankan `npm run golden`. Itu mengubah semua Daily.

## Langkah 23: rilis v1.1 (Slide, solver, halaman level, guide)

Sudah ada di repo: `slide.js`, `slide-game.js`, `data/levels/color-tiles.json`, 30 halaman `/levels/level-N/`, `/levels/`, empat guide baru. Aturannya di `docs/aturan-color-tiles.md` bagian 12.

Sebelum merge, centang sendiri (kode tidak bisa menggantikan ini):

- [ ] `npm run levels:check`, `npm test`, `npm run build`, `npm run check`, `npm run test:e2e`, `npm run lighthouse` hijau.
- [ ] Mainkan **semua 30 level** sampai habis di HP dan desktop dengan solusi dari halaman levelnya: setiap halaman harus menang dengan jumlah geseran yang tertulis.
- [ ] Mainkan beberapa level tanpa melihat solusi. Apakah tingkat kesulitannya terasa naik? Level 1 sengaja pendek (solusi terpendek 2 geseran). Bila ada level yang terasa tidak adil atau membosankan, catat nomornya. Mengganti level berarti membangun ulang data (`npm run levels`) dan mereset progres pemain, jadi jangan dilakukan setelah ada pemain tanpa pengumuman.
- [ ] Swipe di iPhone dan Android: tidak ada scroll halaman saat menggeser di papan, tombol arah bekerja sebagai cadangan.
- [ ] Keyboard: papan bisa difokus, panah dan WASD menggeser, Ctrl+Z membatalkan, halaman tetap bisa di-scroll dengan panah saat fokus di luar game.
- [ ] Baca ulang empat guide baru di game nyata. Editorial Policy berjanji semua saran sudah diuji.
- [ ] Setelah deploy: PageSpeed Insights (mobile) untuk `/`, `/levels/`, satu halaman level, dan satu guide baru. Semua 100.
- [ ] Search Console: kirim ulang `sitemap.xml` (sekarang memuat 31 halaman baru dan 4 guide). IndexNow terkirim otomatis oleh workflow deploy.

## Langkah 24: PWA, lalu v1.2

PWA sudah ada (`static/sw.js`, registrasi di `assets/js/site.js`, manifest standalone). Uji dulu, baru rilis v1.2 (Sprint 60 dan Endless).

- [ ] Chrome desktop: DevTools > Application > Service Workers menunjukkan worker aktif. Offline (centang Offline), muat ulang `/` dan `/?mode=slide&level=2`: game terbuka.
- [ ] Android Chrome: menu "Install app" muncul, aplikasi terpasang membuka game tanpa bilah alamat.
- [ ] iPhone Safari: Share > Add to Home Screen, buka dari ikon, game terbuka. Mode pesawat: terbuka.
- [ ] Setelah deploy baru: buka situs sekali online, lalu offline. Versi baru yang terbuka (bukan versi lama).
- [ ] Skor Lighthouse tetap 100 (registrasi terjadi setelah `load` dan idle).
- [ ] Sprint 60 dan Endless dimainkan di perangkat nyata. Bintang dikalibrasi dari bot (`npm run sim -- 300 sprint`, `... endless`): ukur ulang setelah ada data pemain dan ubah ambangnya di `modes.js` dan `docs/aturan-color-tiles.md`. Mengubah ambang tidak merusak replay.

Slide, 30 halaman level, PWA, dan v1.2 sangat padat untuk 2 minggu (langkah.md). Bila waktu habis, geser v1.2: rilis v1.1 dan PWA lebih dulu. Semua kode v1.2 sudah ada; untuk menundanya cukup hapus tiga tombol mode itu dari `board.html` dan jangan umumkan.

## Rencana mundur

- Bug serius di Slide atau mode baru: hapus tombol mode dari `themes/colortiles/layouts/_partials/games/color-tiles/board.html` dan deploy. Skor tersimpan tetap aman (kunci `tn:color-tiles:v1` tidak berubah).
- Bug di service worker: naikkan `VERSION` di `static/sw.js` (membuang semua cache) dan deploy. Bila worker harus dimatikan total, ganti isi `sw.js` dengan worker yang memanggil `registration.unregister()` dan menghapus semua cache.
