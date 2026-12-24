# ARTIVIGIL — Enterprise AI Anomaly Detection & Risk Monitoring

Prototipe dasbor interaktif **ARTIVIGIL** untuk monitoring dan deteksi dini anomali kinerja keuangan serta operasional **Badan Usaha Milik Negara (BUMN)** berbasis *deep learning ensemble* (**Autoencoder + LSTM + Transformer**).

- **Repository:** `https://github.com/yarlahub/Dashboard-Artivigil`
- **Deployment:** Terhubung otomatis ke **Vercel** (setiap *push* ke branch `main` akan langsung *re-deploy* ke produksi).

---

## 1. Struktur File Proyek

| File | Fungsi |
| :--- | :--- |
| `index.html` | File utama aplikasi (*single-file* HTML + Tailwind CSS CDN + Chart.js + JavaScript). |
| `manifest.json` | Konfigurasi PWA Android (*Add to Home Screen*, `theme_color`, tampilan *standalone*). |
| `vercel.json` | Konfigurasi *routing* statis Vercel (`cleanUrls: true`). |
| `.gitignore` | Mengecualikan file proposal `.docx`, file duplikat, dan file sistem OS agar repo tetap bersih. |

> **Catatan:** Jangan ubah nama `index.html` atau menambahkan karakter `&` pada nama file HTML utama karena dapat menyebabkan error URL di Live Server Windows maupun deployment statis.

---

## 2. Panduan Desain (Design System Guardrails)

Agar tampilan antarmuka tetap konsisten, modern, dan tidak berubah gaya saat diedit oleh anggota tim lain, patuhi aturan berikut:

### Palet Warna Resmi
- **Primary Brand (Ungu-Violet):** `#6C5CE7` (`violetBrand-600`) & gradien hero `linear-gradient(120deg, #7B61FF 0%, #6C5CE7 55%, #5B47DB 100%)`
- **Latar Kanvas:** `#F5F6FB` (`canvas`)
- **Permukaan Kartu & Sidebar:** `#FFFFFF` dengan border halus `#ECEEF6`
- **Teks Utama (Heading):** `#1E1B4B` (`ink`)
- **Status Severity:**
  - `Low / Normal`: `#6C5CE7` / `#059669`
  - `Medium / Waspada`: `#F59E0B`
  - `Critical / Kritis`: `#EF4444` / `#F43F5E`

### Tipografi & Bentuk
- **Heading / Display:** `Plus Jakarta Sans` (`font-display`)
- **Body / UI:** `Inter` (`font-sans`)
- **Sudut Kartu:** `rounded-2xl` / `rounded-3xl`, tombol utama `rounded-full` atau `rounded-xl`.

### Aturan Visual Penting (Jangan Diubah Sembarangan)
1. **Halaman Login & Sign Up (`#auth-screen`):**
   - Pertahankan tampilan *split-screen* bersih (form putih di kiri, pratinjau gradien ungu di kanan).
   - **Jangan** menambahkan *floating badge/sticker* bertumpuk, pill berkedip, atau tombol akun demo 1-klik di halaman login.
   - **Jangan** mencantumkan nama PT spesifik pada pratinjau panel kanan Login (gunakan teks umum *"Monitoring Anomali Keuangan BUMN"*).
2. **Logo Placeholder:**
   - Saat ini area logo memakai *placeholder* `Belum ada logo`. Jika logo resmi sudah siap, ganti ketiga elemen dengan atribut `title="Belum menambahkan logo"` di `#auth-screen`, `#access-modal`, dan `#sidebar` dengan `<img src="..." alt="ARTIVIGIL" />`.
3. **Android & Mobile Friendly:**
   - Pertahankan `#mobile-bottom-nav` (navigasi bawah khusus layar `< lg`), `<meta name="viewport" ... viewport-fit=cover>`, ukuran input `text-base sm:text-sm` (mencegah *auto-zoom* di Chrome Android), dan target sentuh minimal `44px` pada `@media (pointer: coarse)`.

---

## 3. Peta Bagian Penting di `index.html`

Sebelum mengedit `index.html`, gunakan peta ID elemen berikut agar tidak memutus fungsi JavaScript:

- `#auth-screen` — Halaman Login & Sign Up (tersimpan di `localStorage` dengan kunci `artivigil_users_v1`).
- `#access-modal` — Dialog native `<dialog>` untuk pindah peran RBAC (*Direktur Risiko*, *Analis SOC*, *Komisaris*).
- `#sidebar` & `#mobile-bottom-nav` — Navigasi desktop (kiri) dan navigasi Android (bawah).
- **6 Tampilan Tab Utama:**
  1. `#view-overview` — Ringkasan Eksekutif (Hero, 4 KPI, Sinyal Lintas Sumber, Grafik Lini Masa, Insiden Prioritas, Kalender, Distribusi Severity, Linimasa SPI).
  2. `#view-triage` — Tabel Peringatan & Investigasi + `#detail-drawer` (*slide-over* detail insiden).
  3. `#view-modellab` — Benchmark 5 Model & Simulator Kalibrasi *What-If* (Threshold + bobot AE/LSTM/TF).
  4. `#view-csv` — Unggah & Skoring CSV langsung di browser + Unduh Template CSV.
  5. `#view-audit` — Ekspor CSV/JSON/Cetak PDF & Tabel Jejak Audit.
  6. `#view-plans` — Skema Adopsi BUMN (Pilot PoC Rp75 Jt, Setup Rp125 Jt, Annual License Rp300 Jt) & TAM/SAM/SOM.
- **Data & Logika JS:**
  - `BUILTIN_DATASETS` — 3 dataset terkalibrasi Google Colab (`PLN_SIMULASI`, `PERTAMINA_SIMULASI`, `AI4I_2020_PUBLIC`). **Jangan mengubah angka metrik evaluasi** kecuali ada hasil training Colab terbaru.

---

## 4. Alur Kerja Tim Git yang Aman (Wajib Diikuti)

Agar perubahan antar anggota tim tidak saling menimpa dan situs Vercel tidak error:

### A. Pertama Kali Setup di Komputer Baru
```bash
git clone https://github.com/yarlahub/Dashboard-Artivigil.git
cd Dashboard-Artivigil
```

### B. Sebelum Mulai Mengedit (Wajib!)
Selalu tarik versi terbaru dulu sebelum ubah kode:
```bash
git pull origin main
```

### C. Gunakan Branch Baru untuk Perubahan Fitur/UI
Hindari *push* langsung ke `main` untuk perubahan besar. Buat *branch* sendiri:
```bash
git checkout -b fitur/nama-perubahan
```
Setelah selesai mengedit, uji dulu di browser (desktop & mode HP Android di DevTools `F12`), lalu *commit* dan *push*:
```bash
git add index.html
git commit -m "feat: deskripsi singkat perubahan"
git push -u origin fitur/nama-perubahan
```
Kemudian buka GitHub → buat **Pull Request** ke `main`. Vercel akan otomatis membuat **Preview URL** untuk dicek bersama sebelum klik **Merge**.

### D. Cek Cepat Sebelum Push (Anti Error JavaScript)
Jalankan perintah ini di terminal sebelum `git push` untuk memastikan tidak ada *syntax error* pada script di `index.html`:
```bash
node -e "const fs=require('fs'); const html=fs.readFileSync('index.html','utf8'); html.match(/<script>([\s\S]*?)<\/script>/g).forEach((s,i)=>{ new Function(s.replace(/<\/?script>/g,'')); console.log('Script',i,'OK'); });"
```

---

## 5. Tim Pengembang

**Bandung Techno Park — Telkom University**
- Raynaldi Raton Racitra (`104062400013`)
- Rio Muhamad Susilo (`104062400043`)
- Syahdan Dwi Zakaria (`104062400032`)
