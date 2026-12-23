# PrelovedGo promo video

Folder produksi untuk iklan vertikal PrelovedGo. Source aplikasi tidak diubah.

## Status

`PrelovedGo-Draft.mp4` adalah draft motion-graphics berdurasi sekitar 107 detik.
Bagian demo aplikasi sengaja berupa placeholder berlabel; belum ada tampilan UI
fitur yang direka sebagai screenshot. Rekaman aplikasi asli akan diperlukan
sebelum ekspor final `PrelovedGo.mp4`.

## Isi

- `storyboard.md` — alur visual dan timing.
- `naskah-narasi.md` — naskah voice-over.
- `subtitle-id.srt` — subtitle Bahasa Indonesia yang dibuat dari timing audio.
- `render.py` — source project untuk membuat ulang video dan musik original.
- `assets/source/logo-prelovedgo.png` — logo resmi dari project aplikasi.
- `assets/source/app-demo.mp4` — tempat meletakkan rekaman layar asli (belum tersedia).
- `assets/audio/` — voice-over dan musik original untuk draft.

## Render

Dependensi Python: `Pillow`, `numpy`, `imageio-ffmpeg`, dan `edge-tts`.

```powershell
python render.py
```

Setelah rekaman layar aplikasi asli tersedia, simpan sebagai
`assets/source/app-demo.mp4`, lalu jalankan:

```powershell
python render.py --app-demo assets/source/app-demo.mp4
```

Mode dengan rekaman asli menghasilkan `PrelovedGo.mp4`. Rekaman akan dipakai
sebagai footage aplikasi, bukan digambar ulang; audio rekaman dimatikan agar
voice-over tetap jelas. Pastikan rekaman tidak menampilkan informasi pribadi.

Video dirender 1080 x 1920, 30 FPS, H.264/AAC, dengan musik instrumental yang
dibuat khusus untuk draft ini. Voice-over menggunakan suara neural Bahasa
Indonesia `id-ID-GadisNeural`; periksa syarat penggunaan penyedia suara sebelum
distribusi iklan berbayar.
