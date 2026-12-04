# Uji perangkat nyata (Minggu 4, langkah 19)

Kode tidak bisa menggantikan uji ini. Isi tabel dengan tanggal, hasil, dan catatan bug. Matriks mengikuti rencana.md bagian 12. Uji **URL produksi**, bukan server lokal.

## Matriks

| Perangkat | Browser | Classic | Zen + Undo | Daily | Tutorial | Share | Buta warna | Hasil / catatan |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone kecil (SE atau mini) | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| iPhone besar (Pro Max atau Plus) | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| Android kelas menengah atau rendah | Chrome | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| iPad | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| Desktop | Chrome | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| Desktop | Firefox | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| Desktop | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |
| Desktop | Edge | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | |

## Yang diperiksa di setiap perangkat

1. Halaman terbuka tanpa loncatan tata letak. H1 muncul lebih dulu, papan terisi sesaat kemudian.
2. Ketuk papan: tidak ada tap ganda, scroll jari tidak dihitung sebagai ketukan, tidak ada zoom tak sengaja.
3. Tutorial muncul pada ketukan pertama kunjungan pertama (buka dengan data situs dihapus).
4. Classic dimainkan sampai hasil muncul. Jam, skor, kombo, Hint dan Wild bekerja.
5. Zen: Undo membatalkan ketukan dan skor ikut mundur.
6. Daily: papan yang sama muncul di dua perangkat berbeda pada hari yang sama. **Bandingkan hash atau tiga tile pertama.** Hitung mundur sesuai jam UTC.
7. Pause otomatis: pindah tab atau kunci layar saat ronde berjalan, kembali, jam tidak lanjut berjalan.
8. Share: lembar bagikan terbuka (HP) atau teks tersalin (desktop). Tempel hasilnya, papan emoji terbaca.
9. Simbol buta warna menampilkan bentuk berbeda untuk 6 warna.
10. Mode gelap dan terang. Putar layar di tengah ronde: papan tidak berubah ukuran.
11. Halaman guide: gambar papan terbaca, tabel tidak melebar keluar layar, tautan internal bekerja.

## Tambahan v1.1 dan v1.2 (Slide, Sprint 60, Endless, offline)

12. Slide: level 1 selesai dengan swipe di HP. Halaman tidak ikut scroll saat menggeser di papan. Tombol arah di bawah papan bekerja.
13. Slide: daftar level terbuka, bintang tampil setelah level diselesaikan, tombol sebelumnya dan berikutnya bekerja.
14. Slide: mainkan satu level dengan tile sticky (21 sampai 30) dan satu dengan blocker (4 sampai 8). Cincin sticky dan silang blocker bisa dibedakan tanpa warna.
15. Slide: kalah, lalu "Undo last move" mengembalikan papan.
16. Sprint 60: tidak ada tombol Hint, ketukan salah mengurangi 50 poin tetapi tidak waktu. Endless: waktu naik 1,5 detik setelah ketukan benar.
17. Offline: kunjungi situs sekali, aktifkan mode pesawat, buka lagi situs dan `/?mode=slide&level=2`. Game terbuka dan Slide berjalan.
18. Pasang ke layar utama (Android: Install app, iPhone: Add to Home Screen). Aplikasi terpasang membuka game.
19. Halaman level: buka `/levels/level-1/`, `/levels/level-14/`, `/levels/level-30/`. Diagram terbaca, daftar langkah sesuai, tautan "Play level" membuka level itu.

## Jaringan lambat dan hemat daya

- Chrome DevTools > Network > Slow 3G (atau "Fast 3G"), muat ulang tanpa cache. Catat kapan H1 terlihat dan kapan papan bisa diketuk.
- Android: aktifkan Battery Saver, mainkan satu ronde. Animasi boleh berkurang, permainan tidak boleh macet.
- Safari iOS: aktifkan Low Power Mode, mainkan satu ronde.

## Keputusan terbuka dari Minggu 3

Opsi "tile besar" belum dibuat. Putuskan setelah uji ini: jika tile di iPhone kecil sulit diketuk (di bawah sekitar 40 px) atau sering salah ketuk, tambahkan opsinya sebelum launch atau catat sebagai v1.1.

## Aturan keputusan

Bug yang membuat permainan tidak bisa diselesaikan, menghitung skor salah, atau membuat Daily berbeda antar perangkat adalah **no-go**. Masalah tampilan kecil boleh masuk daftar v1.0.1 selama tercatat di sini.
