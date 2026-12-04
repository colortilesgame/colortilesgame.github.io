# Color Tiles: aturan yang dikunci (Minggu 2, langkah 10; ditambah Minggu 3, dan Fase B: bagian 12 sampai 15)

Dokumen ini adalah satu-satunya sumber aturan. `engine.js` dan tesnya harus sama dengan isi dokumen ini. Jika aturan berubah, ubah dokumen ini lebih dulu. Daily bergantung pada aturan ini: mengubahnya setelah launch membuat hasil harian lama tidak bisa direplay.

Bagian 12 sampai 15 (v1.1 dan v1.2) hanya menambah mode dan parameter baru. Bagian 1 sampai 11, hash papan, dan Daily lama tidak berubah (`tests/golden/board-hashes.json` tetap lulus). Parameter baru di engine bernilai netral secara default.

Angka yang berasal dari rencana.md 10.1 ditandai (R). Keputusan baru untuk menutup P10 dan P11 ditandai (K).

## 1. Ukuran papan (P10)

| Mode | Ukuran | Alasan |
| --- | --- | --- |
| Daily | **8 kolom × 10 baris, di semua perangkat** (K) | Papan harus identik agar skor bisa dibandingkan |
| Classic, Zen layar < 600 px | 8 × 10 (R) | Potret |
| Classic, Zen layar ≥ 600 px | 10 × 8 (R, diubah) | Lihat catatan |

Catatan: rencana menyebut 14×9 untuk desktop. Wadah game dibatasi 34 rem (544 px), jadi 14 kolom membuat tile sekitar 33 px. Engine tetap mendukung ukuran apa pun (diuji pada 14×9), tetapi UI memakai 10×8. Kedua orientasi punya 80 sel, sama dengan skeleton di HTML, sehingga tidak ada CLS.

Ukuran dipilih sekali saat ronde dimulai. Memutar layar di tengah ronde tidak mengubah papan.

## 2. Papan awal dan generator

- 6 warna (token `--t1` sampai `--t6`). Nilai sel: 0 = kosong, 1 sampai 6 = warna.
- Kepadatan acak 55 sampai 65 persen dari jumlah sel (R), bilangan bulat persen. Jumlah tile dibulatkan ke bilangan genap terdekat ke bawah, jadi hasil nyata bisa meleset satu atau dua tile dari batas itu (mis. 54 persen pada 14×9).
- Warna dibagikan **berpasangan** ke warna dengan jumlah terkecil, sehingga setiap warna berjumlah genap dan selisih antar warna paling banyak 2 (R).
- Papan awal wajib punya **minimal 12 ketukan valid** (R). Generator mencoba sampai 64 penempatan dari aliran PRNG yang sama. Jika semuanya gagal, `createBoard` melempar error (tidak pernah terjadi pada uji 10.000 seed).
- PRNG: `mulberry32`. Seed Daily: `hashString("color-tiles:daily:YYYYMMDD")` dengan tanggal UTC (R, garam ditambah). Seed Classic dan Zen acak per ronde.

## 3. Ketukan

1. Ketuk **sel kosong** `(r, c)`. Mengetuk sel berisi tile diabaikan: tanpa penalti, tanpa hitungan (K).
2. Ambil tile terdekat ke atas, bawah, kiri, kanan, melompati sel kosong. Hasil: 0 sampai 4 kandidat.
3. Setiap warna dengan **2 kandidat atau lebih** terhapus. Beberapa warna sekaligus terhapus bersama (R).
4. Tidak ada pasangan = **ketukan salah**: penalti waktu, rantai kombo putus (R).
5. Sel yang terhapus menjadi kosong. Tidak ada gravitasi (R).

## 4. Skor dan kombo (R, dibuat bilangan bulat)

- Dasar 10 poin per tile.
- Pengali dalam persepuluh: `[10, 12, 15, 20]`. Poin satu ketukan = jumlah tile × pengali / 10 × 10 = **jumlah tile × pengali** (bilangan bulat, tanpa pembulatan, sama di semua browser).
- Ketukan benar pertama memakai ×1,0. Ketukan benar berikutnya yang jatuh dalam **2.500 ms** setelah ketukan benar sebelumnya naik: ×1,2, ×1,5, ×2,0 (maksimum).
- Ketukan salah, atau jeda lebih dari 2.500 ms, mereset rantai.
- **Bonus warna habis:** +100 untuk setiap warna yang jumlahnya turun menjadi 0 karena ketukan itu (tidak dikali pengali).
- **Bonus papan bersih:** +500 (tidak dikali pengali), ditambah waktu sesuai mode.
- **Bonus akurasi** di akhir ronde: akurasi minimal 95 persen **dan** minimal 10 percobaan → total × 1,1, dibulatkan ke bawah (K: syarat 10 percobaan mencegah akurasi 100 persen dari satu ketukan).
- Akurasi = ketukan benar / (benar + salah). Hint tidak dihitung. Wild Tap dihitung benar.

## 5. Waktu

Waktu ronde adalah milik sesi (`modes.js`), bukan engine. Engine menerima `t` (milidetik waktu bermain aktif, tanpa jeda pause) dan mengembalikan `timeDelta`.

| Mode | Batas | Ketukan salah | Papan bersih |
| --- | --- | --- | --- |
| Classic | 120 detik (R) | −5 detik (R) | +10 detik (R) |
| Zen | tanpa batas | tanpa penalti | tanpa bonus waktu |
| Daily | 90 detik (R) | −5 detik (K, sama seperti Classic) | tanpa bonus waktu (K) |

Jam mulai pada ketukan pertama. Sebelum itu papan bisa dipelajari tanpa batas. Hint dan Wild baru bisa dipakai setelah jam berjalan (K), agar waktu belajar papan tidak memberi langkah gratis.

Ronde berakhir ketika sisa waktu ≤ 0, termasuk akibat penalti atau biaya Hint.

## 6. Papan buntu dan refill (P11)

Setelah setiap aksi engine menghitung ketukan valid.

| Kondisi | Classic | Zen | Daily |
| --- | --- | --- | --- |
| Papan bersih | Bonus, lalu refill penuh | Bonus skor, lalu refill penuh | Bonus skor, **ronde selesai** (K) |
| Tidak ada ketukan valid | Refill sebagian | Refill sebagian | **Ronde selesai** (R) |

**Refill sebagian** (K): kepadatan target diundi lagi (55 sampai 65 persen). Tile baru, dalam jumlah genap, ditempatkan di sel kosong acak. Warna baru dibagikan berpasangan ke warna yang jumlahnya paling sedikit saat itu. Hasil harus punya minimal 12 ketukan valid. Jika 64 percobaan gagal, engine memakai percobaan terbaik. Refill memakai aliran PRNG yang sama, jadi replay tetap deterministik. Toast: "No moves left. Board refilled."

## 7. Power-up (P11)

| Power-up | Classic | Zen | Daily |
| --- | --- | --- | --- |
| **Hint** | 2 per ronde, −3 detik | tak terbatas, gratis (K) | 2 per ronde, −3 detik (K) |
| **Wild Tap** | 1 per ronde | tak terbatas (K) | 1 per ronde (K) |
| **Undo** | tidak ada | tak terbatas, lihat bagian 11 | tidak ada (R) |
| **+10s** | ditunda, butuh iklan | tidak ada | tidak ada |

- **Hint** menyorot 2 detik satu sel kosong yang valid: yang menghapus tile terbanyak, seri dipilih baris-kolom terkecil. Tidak menghabiskan jatah bila tidak ada langkah valid.
- **Wild Tap** (K): tombol mengaktifkan, ketukan berikutnya pada sel kosong menghapus **semua** tile terdekat (maksimal 4) apa pun warnanya, selama ada minimal 2. Jika kurang dari 2, tidak terjadi apa-apa dan jatah tidak terpakai. Pengali tetap yang sedang berlaku. Rantai kombo tidak naik dan tidak putus; jika rantai masih hidup, jendela 2,5 detiknya diperbarui.
- Daily mengizinkan Hint dan Wild karena keduanya dicatat di replay log dan dihitung ulang oleh validator.

## 8. Bintang (K, dikalibrasi dengan simulasi)

Ambang dibandingkan dengan skor akhir setelah bonus akurasi. Zen tidak memberi bintang.

| Mode | ★ | ★★ | ★★★ |
| --- | --- | --- | --- |
| Classic | 1.500 | 3.500 | 6.500 |
| Daily | 600 | 1.000 | 1.400 |

Dasar angka: `node scripts/sim.mjs 300` (300 ronde per profil, 8×10). Median skor bot:

| Mode | Santai (1,4 sampai 2,6 d/ketuk, 15% salah) | Rata-rata (0,8 sampai 1,5 d, 8%) | Mahir (0,45 sampai 0,8 d, 3%) |
| --- | --- | --- | --- |
| Classic | 1.959 | 4.136 | 9.405 |
| Daily | 1.012 | 1.136 | 1.218 |

Classic: ★ dalam jangkauan hampir semua orang, ★★ untuk pemain rata-rata, ★★★ untuk pemain cepat. Daily tidak memakai refill, jadi skor dibatasi papan, bukan kecepatan; ambangnya sempit dan ★★★ butuh perencanaan, bukan kecepatan. Bot tidak merencanakan, jadi pemain manusia yang baik bisa melewati ★★★ Daily. Ukur ulang setelah ada data pemain nyata; mengubah ambang tidak merusak replay.

## 9. Replay log

Setiap aksi yang diterima engine ditambahkan sebagai `[t, r, c, jenis]`. Jenis: 0 ketukan, 1 Wild, 2 Hint (untuk Hint, `r, c` adalah sel yang disorot). Ketukan pada tile dan Wild yang ditolak tidak dicatat. `replay(seed, cfg, log)` menjalankan ulang log dan menyatakan tidak valid jika ada aksi setelah waktu habis, aksi yang ditolak, atau Hint yang tidak sama dengan hasil engine. Ini bahan validasi leaderboard nanti.

## 10. Hash papan

`boardHash` adalah FNV-1a 32-bit atas `cols`, `rows`, dan setiap sel, ditulis heksadesimal 8 digit. Hash ini yang dibandingkan lintas browser (Gate 2).

## 11. Zen, Undo, Daily, penyimpanan dan pengaturan (Minggu 3)

Bagian ini tidak mengubah aturan papan, skor, atau waktu di atas, jadi hash papan dan Daily lama tetap sama.

### Undo (Zen)

- Undo membatalkan **satu ketukan yang diterima** per tekan: ketukan benar, ketukan salah, atau Wild. Papan, skor, rantai kombo, hitungan benar/salah, dan posisi PRNG kembali persis, sehingga refill yang dibatalkan akan menghasilkan papan yang sama bila diulang (K).
- Tidak ada batas jumlah Undo. Hint tidak punya Undo sendiri (Hint gratis di Zen).
- Undo hanya aktif saat ronde berjalan (bukan sebelum ketukan pertama, bukan saat jeda). Classic dan Daily tidak punya Undo.
- Skor Zen **tidak disimpan** sebagai skor terbaik (K): dengan Undo tak terbatas, angka itu tidak bisa dibandingkan. Zen tidak memberi bintang dan tidak punya tombol Share.
- Replay log memendek mengikuti Undo (entri yang dibatalkan dibuang). Log Zen bukan bahan leaderboard.

### Daily: percobaan resmi, latihan, streak

- Hari Daily memakai tanggal **UTC**. Papan hari itu sama untuk semua perangkat. Reset pukul 00:00 UTC; hitung mundur tampil di baris info (K).
- **Percobaan resmi** dipakai pada ketukan pertama yang diterima (K). Setelah itu hasilnya tersimpan di `dailyHistory[YYYYMMDD] = {score, stars, done}`. Menutup atau memuat ulang halaman di tengah ronde tidak mengembalikan percobaan: skor sementara disimpan saat halaman disembunyikan (`done: false`).
- Setiap main berikutnya di hari yang sama adalah **latihan**: papan yang sama, tidak menyimpan skor, tidak mengubah streak. Tab Daily diberi tanda ✓.
- **Streak** naik 1 pada percobaan resmi pertama tiap hari bila hari sebelumnya juga dimainkan, jika tidak mulai lagi dari 1. Streak yang ditampilkan tetap hidup sampai akhir hari setelah hari terakhir dimainkan; setelah satu hari terlewat tampil 0. Streak terbaik tetap tersimpan. Jam perangkat yang dimundurkan tidak mengubah streak (K).
- Papan Daily yang belum disentuh diganti otomatis saat lewat 00:00 UTC. Ronde yang sudah berjalan tetap memakai papan harinya.
- Riwayat Daily disimpan 120 hari terakhir.

### Berbagi hasil

Teks: judul (`Color Tiles Classic` atau `Color Tiles Daily YYYY-MM-DD`, `(practice)` untuk latihan), baris bintang dan skor, akurasi dan rantai terbaik, lalu **papan akhir** sebagai emoji (⬜ kosong, 🟥 🟦 🟩 🟨 🟪 🟫 untuk warna 1 sampai 6), lalu tautan dengan `?utm_source=share&utm_medium=<mode>`. Web Share dipakai bila ada, selain itu teks disalin.

### Tutorial dan pengaturan

- Tutorial 3 langkah (papan mini 5×5 yang memakai engine asli) muncul pada **ketukan pertama di papan** pada kunjungan pertama, bukan saat halaman dimuat (K). Alasannya: dialog yang muncul sendiri setelah load bisa menjadi elemen LCP dan merusak skor performa. Tutorial bisa dilewati dan dibuka lagi dari Settings.
- Pengaturan tersimpan di `settings`: `sound` (default mati), `haptic` (default aktif), `colorblind` (default mati; simbol juga tampil bila `prefers-contrast: more`), `tutorialDone`, `mode` (mode terakhir).
- Membuka dialog apa pun saat ronde berjalan menjeda ronde.
- Getar: 10 ms untuk benar, 30 ms untuk salah. Suara: WebAudio dibuat saat suara pertama diputar.

## 12. Mode Slide (v1.1, langkah 23)

Slide tidak memakai jam dan tidak memakai engine tap. Kodenya `slide.js` (murni, tanpa DOM) dan `slide-game.js` (UI). Levelnya data: `data/levels/color-tiles.json`, dibuat oleh `scripts/gen-levels.mjs`.

### Papan dan sel

- Papan persegi `n × n` (3×3 sampai 8×8). Sel: kosong, **blocker** (`#`), tile warna 1 sampai 6, atau tile **sticky** (huruf `a` sampai `f` untuk warna 1 sampai 6).
- Blocker tidak bergerak dan tidak pernah terhapus. Blocker tidak dihitung untuk menang.

### Satu geseran (R, dipertegas)

1. Pemain memilih arah: atas, bawah, kiri, kanan (swipe, panah, WASD, atau tombol arah).
2. Semua tile bebas bergeser **bersamaan** sejauh mungkin ke arah itu. Tepi papan, blocker, tile lain, dan tile sticky yang belum bebas menghentikan tile. Tile tidak pernah bertukar tempat atau menyatu.
3. Geseran yang tidak menggerakkan satu tile pun **ditolak**: tidak memakai langkah dan tidak dicatat (K).
4. Setiap geseran yang diterima memakai **1 langkah**.
5. Setelah bergeser, semua kelompok tile **sewarna yang bersentuhan lewat sisi (atas, bawah, kiri, kanan) berjumlah 4 atau lebih** terhapus sekaligus (R). Sentuhan di sudut tidak dihitung (K). Tidak ada gravitasi dan tidak ada reaksi berantai: yang terhapus menjadi kosong dan tidak ada yang jatuh.
6. Setiap kelompok yang terhapus memberi **+2 langkah** (R). Dua kelompok dalam satu geseran memberi +4.

### Sticky

- Tile sticky tidak bergeser dan menghentikan tile lain seperti dinding.
- Tile sticky menjadi tile biasa begitu **satu tile di sebelahnya (4 arah) terhapus** pada geseran mana pun (R). Ia mulai bergerak pada geseran **berikutnya**, bukan pada geseran yang membebaskannya (K).
- Tile sticky tetap tile warnanya: ia bisa menjadi bagian kelompok dan **harus dihapus** untuk menang (K).

### Menang, kalah, bintang

- **Menang:** tidak ada tile tersisa, dinilai segera setelah geseran, bahkan bila langkah terakhir baru saja terpakai (K).
- **Kalah, "moves":** langkah tersisa 0 atau kurang (setelah bonus) dan masih ada tile.
- **Kalah, "stuck":** tidak ada arah yang menggerakkan tile (misalnya hanya tersisa tile sticky) (K).
- **Undo:** tak terbatas, membatalkan satu geseran yang diterima, juga setelah kalah. Tidak setelah menang (K). Bintang dihitung dari panjang solusi akhir, bukan jumlah percobaan, jadi Undo tidak merusak peringkat.
- **Bintang** menurut jumlah geseran yang dipakai: menang = 1★. 3★ bila geseran ≤ `par`. 2★ bila ≤ `par + max(2, bulatkan(par × 0,3))` (K). `par` adalah panjang solusi referensi pada data level.
- Progres disimpan di `levelProgress[id] = { stars, bestMoves }`: bintang terbaik dan geseran paling sedikit disimpan terpisah (K). Semua 30 level terbuka sejak awal (K): halaman level di `/levels/` menautkan langsung ke level tertentu.

### Level (R, tabel 10.1 E)

| Level | Papan | Warna | Blocker | Sticky | Langkah awal |
| --- | --- | --- | --- | --- | --- |
| 1 | 3×3 | 2 | 0 | 0 | 8 |
| 2 sampai 3 | 4×4 | 3 | 0 | 0 | 12 |
| 4 sampai 8 | 5×5 | 4 | 2 | 0 | 16 |
| 9 sampai 14 | 6×6 | 5 | 3 | 0 | 20 |
| 15 sampai 20 | 7×7 | 6 | 4 | 0 | 24 |
| 21 sampai 25 | 7×7 | 6 | 6 | 1 | 22 |
| 26 sampai 30 | 8×8 | 6 | 8 | 2 | 26 |

Jumlah tile tiap level (K): 8, 12, 16, 20, 24, 24, 24. Setiap warna punya minimal 4 tile. Papan awal tidak boleh sudah memuat kelompok 4.

### Pembuatan dan bukti (K, menyimpang dari rencana)

Rencana menyebut generator berbasis solusi mundur. Geseran dan penghapusan tidak bisa dibalik secara unik, jadi generator memakai **papan acak berbiji lalu dibuktikan solver**: papan hanya dipakai bila solver menang. Hasilnya sama kuatnya (setiap level terbukti dapat diselesaikan dengan satu urutan geseran yang diputar ulang oleh tes), dan lebih sederhana.

- Level 1 sampai 14 dicari penuh dengan BFS atas papan yang berbeda: `par` adalah solusi **terpendek yang mungkin** (`exact: true`).
- Level 15 sampai 30 memakai beam search (lebar 1.500): urutan yang ditemukan membuktikan level dapat diselesaikan, tetapi `par` adalah solusi terbaik yang ditemukan (`exact: false`). Pemain bisa menang lebih pendek. Halaman level menyebutkannya.
- Setiap tier membuat 5 kali lipat kandidat, mengurutkannya menurut `par`, lalu menyebar level di antaranya agar tingkat kesulitan naik di dalam tier.
- `npm run levels` membangun ulang data dan halaman. `npm run levels:check` memutar ulang semua solusi tersimpan dan memeriksa tabel di atas. Membangun ulang mengubah level, jadi progres pemain yang tersimpan tidak lagi cocok dengan papan: lakukan hanya bersama rilis yang mengumumkannya.

## 13. Sprint 60 (v1.2)

| Aspek | Aturan |
| --- | --- |
| Batas | 60 detik, jam mulai pada ketukan pertama (R) |
| Ketukan salah | **tidak memotong waktu**; memotong **50 poin**, skor tidak turun di bawah 0; rantai kombo putus (R, K) |
| Papan bersih | +500 poin dan refill penuh, **tanpa tambahan waktu** (K) |
| Papan buntu | refill sebagian seperti Classic |
| Hint | tidak ada (K). Wild Tap 1 per ronde |
| Undo | tidak ada |
| Bintang | 800, 2.000, 4.000 (K, `node scripts/sim.mjs 300 sprint`) |

Median bot: santai 1.093, rata-rata 2.500, mahir 5.307.

## 14. Endless (v1.2)

Rencana menyebut "papan terisi ulang setiap papan bersih, kecepatan naik". Versi pertama yang diuji (papan buntu mengakhiri ronde) menghasilkan skor yang sama dengan Daily, jadi mode ini didefinisikan ulang (K):

| Aspek | Aturan |
| --- | --- |
| Jam awal | 60 detik, mulai pada ketukan pertama |
| Ketukan benar | **mengembalikan waktu**: +1,5 detik, dikurangi 0,1 detik untuk setiap 30 tile yang sudah dibersihkan, minimal 0. Setelah 450 tile tidak ada pengembalian |
| Ketukan salah | −5 detik, rantai putus (seperti Classic) |
| Papan bersih | +500 poin, refill penuh, tanpa waktu tambahan |
| Papan buntu | refill sebagian seperti Classic |
| Hint | 2 per ronde, −3 detik. Wild Tap 1 per ronde |
| Bintang | 1.500, 6.000, 14.000 (K, `node scripts/sim.mjs 300 endless`) |

"Kecepatan naik" berarti pengembalian waktu menyusut, sehingga tempo yang dibutuhkan naik. Median lama ronde bot: santai 90 detik, rata-rata 159 detik, mahir 192 detik. Median skor: 1.834, 6.642, 17.336. Semua angka bilangan bulat dan dihitung engine, jadi replay tetap deterministik.

Parameter engine baru (nilai default netral, sehingga Classic, Zen, dan Daily tidak berubah): `wrongPoints` (0), `tapBonusMs` (0), `tapBonusStepMs` (0), `tapBonusTiles` (30). Hasil ronde memuat `boards` (papan yang dibersihkan penuh).

## 15. Main tanpa jaringan (PWA, langkah 24)

- `static/sw.js` adalah file biasa tanpa templating Hugo. Didaftarkan oleh `assets/js/site.js` **setelah `load` dan waktu idle**, sehingga tidak memengaruhi LCP atau INP.
- File ber-hash nama (bundel game, daftar level) di-cache selamanya (nama sama berarti isi sama). Hanya dua versi terbaru tiap file yang disimpan.
- Halaman memakai **jaringan lebih dulu** (tunggu 3 detik), lalu salinan terakhir bila gagal. Rencana 6.6 menyebut stale-while-revalidate untuk HTML; itu ditinggalkan karena dapat memasangkan HTML baru dengan JS yang belum ter-cache sehingga game gagal dibuka offline. File kecil lain (ikon, manifest) memakai cache dan diperbarui di latar belakang.
- Setelah dimuat, halaman mengirim daftar file yang dipakainya (`script[src]` dan `[data-precache]`, termasuk daftar level) ke service worker agar game dan Slide bisa dibuka offline setelah satu kunjungan.
- Manifest: `display: standalone`, `scope: /`, pintasan "Slide levels" (`/?mode=slide`).
- Naikkan `VERSION` di `sw.js` untuk membuang semua cache bila rilis buruk. Leaderboard (nanti) tidak berlaku offline.
