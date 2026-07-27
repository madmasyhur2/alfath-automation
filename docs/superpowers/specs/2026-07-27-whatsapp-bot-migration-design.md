# Desain — Migrasi Bot Al-Fath dari Telegram ke WhatsApp (v3)

| | |
|---|---|
| **Tanggal** | 2026-07-27 |
| **Status** | Menunggu review |
| **Dokumen pasangan** | `2026-06-17-sim-integration-prd.md` (kontrak data & API — tetap berlaku) |
| **Menggantikan** | `2026-06-17-sim-backed-telegram-bot-design.md` (versi Telegram) |

> Dokumen ini menjelaskan perubahan kanal bot dari Telegram ke WhatsApp dan
> konsekuensinya terhadap model interaksi, identitas, dan struktur n8n. Kontrak
> data & endpoint SIM **tidak berubah** kecuali kolom identitas dan `bot-login`.

---

## 1. Konteks

Dua perubahan terjadi bersamaan:

1. **n8n dipindah ke lokal** (`http://localhost:5678`). Workflow lama tidak ikut
   pindah. Export 59-node tersimpan di `docs/superpowers/n8n/alfath-bot-v2-workflow.json`
   sehingga tidak hilang, tetapi tidak akan dipakai lagi apa adanya (lihat §5).
2. **Kanal bot berpindah dari Telegram ke WhatsApp.**

Perubahan kedua bukan penggantian node. Desain v2 bertumpu pada dua kemampuan
Telegram yang tidak ada padanannya di WhatsApp:

- **`editMessageText`** — papan absensi v2 diperbarui di tempat setiap kali guru
  menekan tombol. WhatsApp tidak mendukung edit pesan pada jalur yang kita pakai.
- **Inline keyboard** — v2 merender 4 tombol status per santri. WhatsApp Cloud API
  membatasi 3 reply button per pesan; gateway unofficial merender tombol secara
  tidak konsisten dan makin sering diabaikan klien WhatsApp.

Konsekuensinya model interaksi kembali **berbasis teks**, mendekati versi pertama
(era Google Sheets) yang perintahnya satu pesan.

---

## 2. Keputusan (dikonfirmasi 2026-07-27)

| Keputusan | Pilihan | Alasan |
|---|---|---|
| Kanal | **WhatsApp** | Guru sudah memakainya sehari-hari; tidak perlu ajak instal aplikasi lain |
| Jenis akses | **Self-host unofficial** | Tanpa Meta Business Account, tanpa nomor khusus terverifikasi, tanpa approval template |
| Gateway | **WAHA** (Docker, lokal) | REST + webhook, dokumentasi n8n paling matang, Core gratis cukup untuk teks |
| Model interaksi | **Teks satu pesan** | 2 pesan selesai untuk absensi 30 santri; menghidupkan kembali parser yang sudah teruji |
| Identitas | `users.whatsapp_number` menggantikan `users.telegram_user_id`, ditambahkan lebih dulu dan kolom lama dihapus belakangan | Telegram dipensiunkan seluruhnya, tapi SIM adalah produksi — lihat §4.1 |
| Penanda terlambat | `<no> T <menit>` → status `hadir` + keterangan `"Terlambat <n> Menit"` | Konsisten dengan PRD §6.3; "Terlambat" bukan status di SIM |
| State percakapan | n8n static data, key = nomor WhatsApp, TTL 30 menit | Sama seperti keputusan v2; tidak perlu tabel baru |

---

## 3. Arsitektur

```
WhatsApp (nomor bot)
    │  ▲
    │  │  event "message"                POST /api/sendText
    ▼  │
  WAHA  (Docker, service `waha` di stack n8n-local)
    │  ▲
    ▼  │  webhook  →  http://n8n:5678/webhook/alfath-wa
  n8n  (Docker, service `n8n`, terekspos ke host di :5678)
    │      Webhook → Normalize → BotLogin → Guard → Router → State → HTTP Request
    │  ▲
    ▼  │  Authorization: Bearer <jwt>
  SIM Go API  /api/v1  →  MySQL  (VPS 103.175.219.47)
```

**Catatan jaringan.** n8n berjalan sebagai container (`n8n-local-n8n-1`) dari
compose di `D:\Projects\n8n-local`, network `n8n-local_default`. WAHA ditambahkan
sebagai service di compose yang sama, sehingga keduanya saling memanggil lewat
**nama service** (`http://n8n:5678`, `http://waha:3000`) — bukan `localhost` (yang
di dalam container menunjuk container itu sendiri) dan bukan `host.docker.internal`
(tidak perlu, karena keduanya satu network).

### 3.1 Pemetaan node v2 → v3

| v2 (Telegram) | v3 (WhatsApp) |
|---|---|
| `telegramTrigger` | **Webhook node** (`POST /webhook/alfath-wa`) |
| 20× node `telegram` (send / edit / answerCallbackQuery) | **HTTP Request** ke `POST {WAHA}/api/sendText` |
| `editMessageText` (papan absensi, ringkasan) | dihapus — setiap pembaruan adalah pesan baru |
| Cabang `callback_query`: `AbsenCb`, `NilaiCb`, `SwitchKind_Absen`, `SwitchNilaiKind`, `AnswerCb*` | **dihapus seluruhnya** |
| Force-reply (`SendForceReply_Absen`, `CheckForcereply`, `SwitchFR`) | dihapus — balasan teks biasa, dibedakan lewat state |

Perkiraan hasil: **±30–35 node**, turun dari 59.

Node WAHA dipanggil lewat **HTTP Request generik**, bukan community node, agar
workflow tidak ikut rusak saat node pihak ketiga berubah.

### 3.2 Normalisasi event masuk

WAHA mengirim banyak jenis event ke satu webhook. Node `Normalize` **harus**
membuang yang bukan pesan guru, karena kalau tidak bot akan membalas dirinya
sendiri dan membentuk loop tak berujung:

- `event !== 'message'` → berhenti (abaikan `message.ack`, `state.change`, dll.)
- `payload.fromMe === true` → berhenti (pesan yang dikirim bot itu sendiri)
- `payload.from` berakhiran `@g.us` → berhenti (pesan grup; bot hanya melayani chat pribadi)
- selain itu → keluarkan `{ wa: <nomor ternormalisasi>, chatId, text, messageId }`

---

## 4. Identitas & Autentikasi

### 4.1 Perubahan di SIM

Migrasi SIM sudah sampai `011_santri_kelas.sql` (dengan tabrakan nomor: ada
`009_catatan_tugas.sql` **dan** `009_guru.sql`), jadi nomor berikutnya adalah `012`.

```sql
-- 012_whatsapp.sql
USE sim_madrasah;
ALTER TABLE users ADD COLUMN whatsapp_number VARCHAR(20) NULL UNIQUE AFTER role;
```

**Kolom `telegram_user_id` sengaja belum dihapus di sini.** SIM di
`103.175.219.47` adalah **produksi berisi data santri nyata**, dan migrasi
dijalankan manual (`deploy/redeploy.sh` menyatakan migrasi tidak otomatis).
Menghapus kolom identitas pada W2 — saat bot WhatsApp baru selesai di W4 —
menciptakan jendela waktu tanpa bot yang berfungsi **dan** tanpa jalan pulang
untuk data identitas. Karena itu polanya *expand-then-contract*:

- **W2:** tambah `whatsapp_number` (kolom lama dibiarkan, tidak dipakai).
- **Setelah W5 terbukti jalan:** migrasi terpisah `013_drop_telegram.sql`
  menghapus `telegram_user_id`.

- `POST /api/v1/auth/bot-login` — body berubah menjadi
  `{ "bot_secret": "<rahasia>", "whatsapp_number": "6281234567890" }`.
  Sisanya (validasi `BOT_SHARED_SECRET`, `403 NOT_REGISTERED`, token di body)
  tetap sama seperti PRD §4.1.
- Form user di web SIM: field `telegram_user_id` diganti `whatsapp_number`.

### 4.2 Normalisasi nomor

Ini titik kegagalan yang paling mungkin terjadi dan paling membingungkan di
lapangan: guru yang **sudah** terdaftar ditolak dengan pesan "belum terdaftar".
Penyebabnya format nomor tidak seragam.

WAHA mengirim `from` berbentuk `6281231372105@c.us`. Admin kemungkinan besar
mengetik `081231372105` di form SIM. Karena itu:

- **Simpan dalam satu bentuk kanonik: E.164 tanpa `+`** (mis. `6281231372105`).
- Fungsi `normalizeWa(input)` dipakai di **dua sisi** — di n8n untuk nomor masuk,
  dan divalidasi di SIM saat admin menyimpan user.
- Aturan: buang spasi, `-`, `(`, `)`, `+`, dan akhiran `@c.us`; awalan `0` →
  `62`; awalan `62` dibiarkan; hasil yang bukan 10–15 digit ditolak.

### 4.3 Otorisasi

Tidak berubah. Peran tetap ditegakkan SIM lewat `RequireRole`. Bot hanya
menyembunyikan menu yang tidak relevan.

---

## 5. Model Interaksi

Semua perintah berupa teks. Garis miring diterima tapi tidak wajib
(`/absen 7A` dan `absen 7A` sama-sama valid) — mengetik `/` di papan ketik ponsel
menambah friksi tanpa manfaat.

### 5.1 `/menu`

Daftar perintah sesuai peran. Teks polos.

### 5.2 `/daftar [kelas]`

Roster bernomor lewat `formatRoster`. Kelas tidak disebut atau ambigu → daftar
kelas bernomor, guru balas angka.

### 5.3 `/absen [kelas]` — dua pesan selesai

```
Guru : /absen 7A

Bot  : Absensi 7A — Senin, 27 Juli 2026
       1. Ahmad Fauzi
       2. Budi Santoso
       ...
       30. Zaki Rahman

       Balas nomor yang TIDAK hadir, satu baris satu santri:
       2 S demam
       5 I acara keluarga
       11 A
       7 T 10        (hadir tapi terlambat 10 menit)

       Ketik "nihil" kalau semua hadir.

Guru : 2 S demam
       11 A
       7 T 10

Bot  : ✅ Tersimpan. 27 Hadir, 1 Sakit, 0 Izin, 1 Alpha. (1 terlambat)
```

Rincian:

1. **Resolusi kelas.** Ada argumen → cocokkan. Kosong → tawarkan kelas wali guru
   lebih dulu, lalu daftar kelas bernomor. Ambigu → daftar bernomor, jangan menebak.
2. **Muat roster & prefill.** `GET /santri?kelas_id=` dan
   `GET /absensi?kelas_id=&tanggal=hari_ini`. Status yang sudah tersimpan
   ditandai di roster (mis. `2. Budi Santoso — Sakit`) agar guru tahu absensi hari
   itu sudah pernah diisi. Santri berstatus `hadir` tidak diberi penanda, supaya
   daftar tetap ringkas.
3. **Simpan state** `{ cmd: 'absen', step: 'menunggu_pengecualian', kelas_id,
   tanggal, roster: [{idx, santri_id, nama}] }`.
4. **Terima balasan.** `parseAttendanceMessage` → daftar pengecualian; santri yang
   tidak disebut = `hadir`.
5. **Ada error?** Balas baris mana yang salah, **jangan simpan sebagian**,
   pertahankan state agar guru cukup mengirim ulang balasannya.
6. **Simpan.** `POST /absensi/batch` seluruh kelas → ringkasan → bersihkan state.

### 5.4 `/nilai [komponen] [kelas] [mapel]`

Argumen lengkap → langsung jalan. Argumen kurang → bot menanyakan yang kurang
lewat daftar bernomor. Daftar kelas dan mapel pendek, jadi paling banyak tiga kali
bolak-balik — berbeda jauh dari absensi yang berisi 30 santri.

1. Komponen: `Tugas` | `UTS` | `UAS`.
2. Kelas → `GET /kelas?aktif=1`.
3. Mapel → `GET /kelas/{id}/mapel`.
4. Periode aktif otomatis → `GET /periode`. Tidak ada periode aktif → pesan jelas,
   berhenti.
5. Khusus Tugas: `GET /nilai/tugas?...` → `next_ke`, tampilkan "Tugas ke-N".
6. UTS/UAS: prefill nilai saat ini lewat `GET /nilai?...`.
7. Guru balas pasangan `no nilai` multi-baris (`1 85`) → `parseScores`.
8. Simpan: Tugas → `POST /nilai/tugas/batch`; UTS/UAS → `POST /nilai/batch`.

### 5.5 `/batal`

Bersihkan state, konfirmasi. Diperlukan karena tanpa tombol, guru yang salah
masuk alur tidak punya jalan keluar lain.

---

## 6. State Percakapan

Satu sesi aktif per nomor WhatsApp:

```js
{
  wa: '6281231372105',
  jwt, user,
  cmd: 'absen' | 'nilai' | null,
  step: string,
  ctx: { kelas_id, mata_pelajaran_id, periode_id, komponen, ke },
  roster: [{ idx, santri_id, nama }],
  pick: [{ idx, id, label }],   // opsi bernomor yang sedang ditunggu
  updatedAt
}
```

- Simpanan: **n8n static data**, key = nomor WhatsApp.
- **TTL 30 menit.** Sesi kedaluwarsa → bot minta mulai ulang, tidak menebak.
- `roster` wajib ada di state: parser teks hanya menghasilkan nomor urut, dan
  pemetaan `idx → santri_id` tidak boleh dihitung ulang dari roster yang mungkin
  sudah berubah.

---

## 7. Inventaris Kode (`src/` + `node:test`)

Pola tetap: fungsi murni di `src/`, diuji `node:test`, disalin ke Code node n8n.

### 7.1 Dipensiunkan

| Modul | Alasan |
|---|---|
| `src/format/keyboard.js` + `tests/keyboard.test.js` | tidak ada inline keyboard |
| `src/parsers/callback.js` + `tests/callback.test.js` | tidak ada `callback_query` |

Dihapus, bukan disimpan sebagai kode mati. Riwayat git sudah menyimpannya.

### 7.2 Dipakai tanpa perubahan

`src/format/summary.js`, `src/parsers/scores.js`, `src/logic/nilai.js`.

### 7.3 Diubah

| Modul | Perubahan |
|---|---|
| `src/parsers/attendance.js` | `student_id` → `santri_id` (SIM tidak mengenal `student_id`); `T` bukan lagi status — `<no> T <menit>` menghasilkan `{status:'hadir', keterangan:'Terlambat <n> Menit'}`; `T` tanpa angka menit ditolak dengan pesan jelas |
| `src/logic/absen.js` | `toAbsensiBatch` menerima daftar pengecualian hasil parser, bukan `statusMap` hasil tekan tombol; santri di luar daftar diisi `hadir` |
| `src/format/roster.js` | `formatRoster(roster, statusMap)` — argumen kedua opsional; status selain `hadir` ditampilkan sebagai sufiks `— Sakit`. Tanpa argumen kedua, keluaran identik dengan versi sekarang sehingga `/daftar` tidak berubah |

### 7.4 Baru

| Modul | Fungsi | Cakupan uji |
|---|---|---|
| `src/parsers/waNumber.js` | `normalizeWa(input)` | `@c.us`, awalan `0`/`62`/`+62`, spasi & tanda hubung, input tak valid |
| `src/parsers/command.js` | `parseCommand(text)` → `{cmd, args}` | dengan/tanpa `/`, huruf besar-kecil, spasi berlebih, teks bukan perintah |
| `src/parsers/pick.js` | `parsePick(text, options)` | angka valid, di luar rentang, bukan angka, opsi kosong |

---

## 8. Penanganan Error

- **Error API SIM** → pesan jelas, state dipertahankan agar guru bisa coba simpan
  ulang. Batch SIM transaksional, jadi tidak ada penulisan separuh.
- **Token kedaluwarsa di tengah sesi** → `bot-login` ulang transparan, ulangi panggilan.
- **Format balasan salah** → sebutkan baris yang bermasalah, jangan simpan sebagian.
- **Kelas/mapel ambigu** → tampilkan daftar bernomor, jangan menebak.
- **Sesi kedaluwarsa / `/batal`** → bersihkan state, minta mulai ulang.
- **Pengirim tak terdaftar** → tolak sopan sebelum aksi apa pun.
- **Sesi WAHA mati** → pengiriman gagal. Ini perlu terlihat oleh admin, bukan
  gagal diam-diam (lihat §9).

---

## 9. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| **Nomor diblokir Meta.** Gateway unofficial melanggar ToS WhatsApp. | Bot mati total, guru kehilangan akses | Pakai nomor khusus bot, bukan nomor pribadi. Bot hanya **reaktif** — tidak pernah mengirim massal. Jeda kirim 1–2 detik. Siapkan prosedur ganti nomor: ubah `whatsapp_number` per guru + scan QR ulang |
| **Sesi WAHA putus** (HP mati, logout, reboot) | Bot diam saat jam absensi — kegagalan terburuk di sini | Cek terjadwal `GET {WAHA}/api/sessions`; status bukan `WORKING` → notifikasi admin |
| **SIM API tanpa TLS** (`http://103.175.219.47`) | `BOT_SHARED_SECRET` dan JWT guru melintas internet dalam bentuk terbaca | **Belum termitigasi.** Lihat §11 |
| **Nomor bot saat ini bersifat sementara** (`081231372105`) | Perlu migrasi nomor kemudian | Pastikan prosedur ganti nomor diuji sejak awal, bukan saat darurat |
| **Guru salah format** | Absensi tidak tersimpan | Parser mengembalikan `errors[]` per baris; bot menyebut baris yang salah |
| **WAHA Core hanya 1 sesi** | — | Cukup; hanya satu nomor bot |

---

## 10. Fase

| Fase | Isi | Verifikasi |
|---|---|---|
| **W1 — Infra** | WAHA sebagai service di compose `n8n-local`, sesi via QR, workflow echo | Kirim "halo" ke nomor bot → bot membalas |
| **W2 — SIM** | Migrasi `012_whatsapp.sql`, `normalizeWa` di Go, `bot-login` menerima `whatsapp_number`, field di form user web | `curl` `bot-login` dengan nomor guru → dapat JWT |
| **W3 — Logika** | Modul baru + perubahan parser, hapus modul Telegram | `npm test` hijau |
| **W4 — Bot inti** | Webhook, guard identitas, router, `/menu`, `/daftar`, `/absen`, `/batal` | Absensi satu kelas nyata tersimpan & tampil benar di web SIM |
| **W5 — Nilai** | `/nilai` Tugas/UTS/UAS | Nilai tersimpan, rata-rata Tugas benar di web SIM |
| **W6 — Bersih-bersih** | `013_drop_telegram.sql`, buang sisa field Telegram di API & web | `npm test` + web SIM masih normal |

W1 dan W2 tidak saling bergantung dan bisa dikerjakan paralel. W4 bergantung pada
W1, W2, dan W3.

---

## 11. Hal yang Masih Terbuka

1. **TLS untuk SIM API.** PRD §7 menyatakan "HTTPS wajib", tetapi SIM berjalan di
   `http://103.175.219.47` tanpa TLS. Selama ini berlaku, `BOT_SHARED_SECRET` dan
   JWT guru dapat disadap di jaringan. Perlu keputusan terpisah: pasang sertifikat
   (domain + Let's Encrypt), atau taruh SIM di belakang reverse proxy ber-TLS.
   **Tidak diselesaikan oleh pekerjaan ini.**
2. **Nomor bot permanen.** `081231372105` disebut sementara.
3. **Fase B & C** (`/catatan`, `/tugas`, `/spp`, reminder) mengikuti desain lama;
   reminder justru menjadi lebih sederhana karena gateway unofficial tidak
   mengenal jendela 24 jam maupun approval template Meta.

---

*Desain ini turunan dari `2026-06-17-sim-integration-prd.md`. Perbarui bersama PRD
bila keputusan berubah.*
