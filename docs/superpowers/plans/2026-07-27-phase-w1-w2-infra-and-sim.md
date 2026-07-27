# Fase W1 + W2 — Infra WhatsApp & Identitas SIM — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyiapkan jalur pesan WhatsApp (WAHA → n8n → balasan) dan mengganti identitas bot di SIM dari Telegram ID menjadi nomor WhatsApp, sehingga fase berikutnya tinggal membangun logika bot.

**Architecture:** WAHA ditambahkan sebagai service di stack Docker `n8n-local` yang sudah ada, satu network dengan n8n, sehingga keduanya saling memanggil lewat nama service. Di SIM, kolom `whatsapp_number` ditambahkan berdampingan dengan `telegram_user_id` (pola *expand-then-contract* — kolom lama baru dihapus di W6 setelah bot terbukti jalan), dan normalisasi nomor dijadikan satu fungsi murni di Go agar bentuk simpan selalu kanonik.

**Tech Stack:** Docker Compose · WAHA (`devlikeapro/waha`) · n8n (REST API + n8n-mcp) · Go 1.22+ (chi, database/sql) · MySQL · Next.js (App Router, komponen `MasterCrud`)

## Global Constraints

- **Dua repo.** Task W1 menyentuh `D:\Projects\n8n-local`. Task W2 menyentuh `D:\Projects\sim-madrasah-alfath`. Plan ini sendiri hidup di `D:\Projects\Al-Fath Automation`. Setiap task menyebut repo-nya secara eksplisit — jangan commit lintas repo.
- **SIM di `http://103.175.219.47` adalah PRODUKSI berisi data santri nyata.** Tidak ada perubahan yang boleh menyentuh produksi tanpa `mysqldump` lebih dulu dan tanpa persetujuan eksplisit pemilik (Task 7).
- **Jangan hapus `users.telegram_user_id`** di fase ini. Penghapusan dijadwalkan di W6.
- **Nomor WhatsApp disimpan kanonik: E.164 tanpa `+`** (mis. `6281231372105`). Berlaku di DB, API, dan n8n.
- **Jangan commit rahasia.** `N8N_API_KEY`, `BOT_SHARED_SECRET`, dan `WHATSAPP_API_KEY` hanya di `.env` (yang sudah ter-`.gitignore`), tidak pernah di file plan, kode, atau workflow JSON.
- **Nomor bot saat ini `081231372105` (kanonik `6281231372105`) bersifat sementara**, dan gateway ini unofficial sehingga nomor bisa diblokir Meta. Bot hanya boleh **membalas**, tidak pernah mengirim massal.
- Bahasa balasan bot dan pesan error: **Bahasa Indonesia**.

---

## Struktur File

**Repo `n8n-local`:**

| File | Tanggung jawab |
|---|---|
| `docker-compose.yml` (ubah) | Menambahkan service `waha` ke stack yang sudah ada |
| `.env` (ubah, tidak di-commit) | `WAHA_API_KEY`, `WAHA_HOOK_URL` |
| `.env.example` (ubah) | Mendokumentasikan dua variabel di atas tanpa nilainya |

**Repo `sim-madrasah-alfath`:**

| File | Tanggung jawab |
|---|---|
| `backend/migrations/012_whatsapp.sql` (baru) | Menambah kolom `users.whatsapp_number` |
| `backend/internal/waid/waid.go` (baru) | Satu-satunya sumber kebenaran normalisasi nomor WhatsApp |
| `backend/internal/waid/waid_test.go` (baru) | Uji `waid.Normalize` |
| `backend/internal/handlers/auth.go` (ubah, baris 87–137) | `bot-login` memakai `whatsapp_number` |
| `backend/internal/handlers/users.go` (ubah) | CRUD user membaca/menulis `whatsapp_number` |
| `frontend/app/(app)/master/users/page.tsx` (ubah) | Kolom & field nomor WhatsApp di form admin |

**Repo `Al-Fath Automation`:**

| File | Tanggung jawab |
|---|---|
| `docs/superpowers/n8n/alfath-wa-echo-workflow.json` (baru) | Salinan workflow echo untuk pemulihan bila n8n hilang lagi |

---

## Catatan untuk pelaksana

`waid.Normalize` adalah fungsi murni tanpa I/O — persis jenis kode yang paling
murah diuji dan paling mahal bila salah. Backend SIM **belum punya satu pun file
`_test.go`**; task 4 memperkenalkannya. Ini disengaja: `go test` bawaan Go tidak
menambah dependensi apa pun.

Untuk task lain di W2, verifikasi memakai `curl` terhadap backend yang berjalan
lokal — mengikuti cara fase A sebelumnya diverifikasi.

---

# W1 — Infrastruktur WhatsApp

### Task 1: WAHA berjalan dan tersambung ke WhatsApp

**Repo:** `D:\Projects\n8n-local`

**Files:**
- Modify: `docker-compose.yml`
- Modify: `.env` (tidak di-commit)
- Modify: `.env.example`

**Interfaces:**
- Produces: service `waha` pada network `n8n-local_default`, dapat dihubungi dari container n8n sebagai `http://waha:3000`, dan dari host sebagai `http://localhost:3000`. Sesi bernama `default`.

- [ ] **Step 1: Tambahkan service `waha` ke `docker-compose.yml`**

Sisipkan blok berikut di bawah service `n8n` (sejajar, indentasi 2 spasi):

```yaml
  waha:
    image: devlikeapro/waha:latest
    restart: always
    ports:
      # Diikat ke loopback saja. Tanpa "127.0.0.1:", Docker mengekspos API
      # WAHA ke SEMUA interface mesin — siapa pun di jaringan yang sama bisa
      # mengirim WhatsApp atas nama nomor bot.
      - "127.0.0.1:3000:3000"
    environment:
      WHATSAPP_DEFAULT_ENGINE: WEBJS
      WHATSAPP_API_KEY: ${WAHA_API_KEY}
      # n8n dipanggil lewat nama service — keduanya satu network.
      WHATSAPP_HOOK_URL: ${WAHA_HOOK_URL}
      WHATSAPP_HOOK_EVENTS: message
      WHATSAPP_RESTART_ALL_SESSIONS: "True"
    volumes:
      - waha_data:/app/.sessions
```

Bagian `volumes:` di akhir file menjadi:

```yaml
volumes:
  postgres_data:
  n8n_data:
  waha_data:
```

- [ ] **Step 1b: Beri container n8n akses ke kunci WAHA**

Node HTTP Request di Task 2 perlu mengirim header `X-Api-Key`. Container n8n
tidak otomatis melihat variabel milik service lain, dan n8n versi baru
memblokir akses `$env` dari dalam node secara bawaan. Tambahkan dua baris ke
blok `environment:` milik service **`n8n`** (bukan `waha`):

```yaml
      WAHA_API_KEY: ${WAHA_API_KEY}
      N8N_BLOCK_ENV_ACCESS_IN_NODE: "false"
```

> Mengubah environment service `n8n` membuat containernya dibuat ulang saat
> `docker compose up -d`. Ini aman — seluruh data n8n ada di volume `n8n_data`,
> bukan di dalam container — tetapi ada jeda beberapa detik saat n8n tidak
> melayani webhook.

- [ ] **Step 2: Tambahkan variabel ke `.env`**

Tambahkan dua baris ke `D:\Projects\n8n-local\.env`. Ganti `GANTI_DENGAN_RAHASIA`
dengan hasil `openssl rand -hex 16`:

```
WAHA_API_KEY=GANTI_DENGAN_RAHASIA
WAHA_HOOK_URL=http://n8n:5678/webhook/alfath-wa
```

Lalu dokumentasikan di `.env.example` **tanpa nilai rahasia**:

```
# WAHA (gateway WhatsApp) — lihat docker-compose.yml service `waha`
WAHA_API_KEY=
WAHA_HOOK_URL=http://n8n:5678/webhook/alfath-wa
```

- [ ] **Step 3: Jalankan stack**

```bash
docker compose -f "D:/Projects/n8n-local/docker-compose.yml" up -d
```

Expected: `n8n-local-waha-1` dibuat, `n8n-local-n8n-1` dibuat ulang (karena
Step 1b), `n8n-local-postgres-1` tidak tersentuh.

Perintah ini menyertakan seluruh service, bukan hanya `waha` — kalau hanya
`waha` yang dinaikkan, perubahan environment n8n dari Step 1b tidak ikut
diterapkan dan Task 2 akan gagal di node terakhir tanpa sebab yang jelas.

- [ ] **Step 4: Pastikan WAHA hidup**

```bash
docker ps --filter name=waha --format "{{.Names}}\t{{.Status}}"
```

Expected: satu baris `n8n-local-waha-1` dengan status `Up`.

Jika container langsung keluar, baca sebabnya:

```bash
docker logs n8n-local-waha-1 --tail 50
```

- [ ] **Step 5: Buka dashboard WAHA dan mulai sesi**

Buka `http://localhost:3000` di browser. WAHA Core menyertakan dashboard dan
dokumentasi Swagger di alamat ini — pakai dashboard untuk membuat sesi bernama
**`default`** dan menampilkan QR. Nama endpoint API bisa berbeda antar versi
WAHA; dashboard di instans yang sedang berjalan adalah rujukan yang benar,
bukan ingatan atau contoh dari internet.

> **Langkah manual — harus dikerjakan manusia.** Scan QR memerlukan ponsel
> pemilik nomor. Agen tidak bisa dan tidak boleh melakukan ini sendiri.
> Berhenti di sini dan minta pemilik memindai QR dengan WhatsApp di nomor
> **081231372105**: buka WhatsApp → Perangkat Tertaut → Tautkan Perangkat.

- [ ] **Step 6: Verifikasi sesi berstatus WORKING**

```bash
curl -s -H "X-Api-Key: $WAHA_API_KEY" http://localhost:3000/api/sessions
```

Expected: JSON berisi sesi bernama `default` dengan status `WORKING`.

Status `SCAN_QR_CODE` berarti QR belum dipindai. Status `STOPPED` atau
`FAILED` berarti sesi gagal — baca `docker logs n8n-local-waha-1`.

- [ ] **Step 7: Commit**

```bash
cd "D:/Projects/n8n-local"
git add docker-compose.yml .env.example
git commit -m "feat: tambah service WAHA untuk gateway WhatsApp"
```

Pastikan `.env` **tidak** ikut ter-commit: `git status` harus tetap
menampilkannya sebagai untracked/ignored.

---

### Task 2: Workflow echo — bot membalas pesan masuk

**Repo:** `D:\Projects\n8n-local` (workflow di-deploy ke n8n) dan
`D:\Projects\Al-Fath Automation` (salinan JSON)

**Files:**
- Create: `D:\Projects\Al-Fath Automation\docs\superpowers\n8n\alfath-wa-echo-workflow.json`

**Interfaces:**
- Consumes: service `waha` dari Task 1 (`http://waha:3000`, header `X-Api-Key`).
- Produces: workflow n8n bernama `AlFath WA — Echo (W1)` dengan webhook path
  `alfath-wa`, dan node `Normalize` yang menghasilkan
  `{ wa: string, chatId: string, text: string, messageId: string }` —
  bentuk yang dipakai ulang oleh W4.

- [ ] **Step 1: Pastikan MCP n8n menunjuk instans lokal**

MCP hanya membaca env saat proses dispawn. Jika Claude Code belum di-restart
sejak konfigurasi diubah, tool manajemen n8n masih memegang URL lama.

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5678/healthz
```

Expected: `200`.

Lalu jalankan tool `n8n_health_check`. Expected: `N8N_API_URL` bernilai
`http://localhost:5678` dan `connected: true`. Bila masih menunjuk
`my-n8n.oph.st`, **restart Claude Code lebih dulu** — melanjutkan tanpa itu
akan menulis workflow ke instans yang salah.

- [ ] **Step 2: Buat workflow lewat MCP**

Gunakan tool `n8n_create_workflow` dengan nama `AlFath WA — Echo (W1)` dan tiga
node berikut, tersambung berurutan `Webhook → Normalize → Send Echo`.

Node 1 — Webhook (`n8n-nodes-base.webhook`):

```json
{
  "httpMethod": "POST",
  "path": "alfath-wa",
  "responseMode": "onReceived"
}
```

Node 2 — Code (`n8n-nodes-base.code`), mode "Run Once for All Items":

```javascript
// Normalisasi event WAHA → bentuk seragam yang dipakai seluruh bot.
// Membuang event yang bukan pesan guru. Tanpa filter ini bot membalas
// pesannya sendiri dan membentuk loop tak berujung.
const out = [];

for (const item of $input.all()) {
  const body = item.json.body ?? item.json;

  if (body.event !== 'message') continue;

  const p = body.payload || {};
  if (p.fromMe === true) continue;

  const from = String(p.from || '');
  if (from.endsWith('@g.us')) continue;   // pesan grup — bot hanya melayani chat pribadi

  // 6281231372105@c.us → 6281231372105
  const wa = from.split('@')[0].replace(/\D/g, '');
  if (!wa) continue;

  out.push({
    json: {
      wa,
      chatId: from,
      text: String(p.body || '').trim(),
      messageId: String(p.id || ''),
    },
  });
}

return out;
```

Node 3 — HTTP Request (`n8n-nodes-base.httpRequest`):

```json
{
  "method": "POST",
  "url": "http://waha:3000/api/sendText",
  "sendHeaders": true,
  "headerParameters": {
    "parameters": [
      { "name": "X-Api-Key", "value": "={{ $env.WAHA_API_KEY }}" }
    ]
  },
  "sendBody": true,
  "specifyBody": "json",
  "jsonBody": "={{ JSON.stringify({ session: 'default', chatId: $json.chatId, text: 'echo: ' + $json.text }) }}"
}
```

- [ ] **Step 3: Validasi workflow sebelum diaktifkan**

Jalankan tool `n8n_validate_workflow` pada workflow yang baru dibuat.

Expected: tidak ada error. Perbaiki temuan yang muncul sebelum lanjut —
mengaktifkan workflow yang tidak valid membuat webhook diam tanpa pesan
kesalahan yang jelas.

- [ ] **Step 4: Aktifkan workflow**

Aktifkan lewat `n8n_update_partial_workflow` (set `active: true`) atau lewat UI
n8n di `http://localhost:5678`.

Verifikasi webhook terdaftar:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:5678/webhook/alfath-wa -H "Content-Type: application/json" -d "{}"
```

Expected: `200`. Kode `404` berarti workflow belum aktif.

- [ ] **Step 5: Uji end-to-end dari WhatsApp sungguhan**

> **Langkah manual.** Kirim pesan `halo` dari ponsel lain ke nomor bot
> **081231372105**.

Expected: bot membalas `echo: halo`.

Bila tidak ada balasan, periksa berurutan:

```bash
docker logs n8n-local-waha-1 --tail 30
```

Lalu lihat daftar eksekusi lewat tool `n8n_executions`. Tidak ada eksekusi sama
sekali → WAHA tidak berhasil memanggil n8n (cek `WAHA_HOOK_URL`). Ada eksekusi
tapi gagal di node terakhir → cek `X-Api-Key` dan alamat `http://waha:3000`.

- [ ] **Step 6: Uji bahwa bot tidak membalas dirinya sendiri**

> **Langkah manual.** Dari ponsel yang tertaut sebagai nomor bot, kirim pesan
> apa pun ke kontak lain.

Expected: **tidak ada** eksekusi baru yang menghasilkan balasan. Ini menguji
filter `fromMe` di Step 2 — kegagalan di sini berarti loop tak berujung yang
akan mempercepat pemblokiran nomor.

- [ ] **Step 7: Simpan salinan workflow ke repo**

Ambil JSON lewat tool `n8n_get_workflow`, lalu simpan ke
`D:\Projects\Al-Fath Automation\docs\superpowers\n8n\alfath-wa-echo-workflow.json`.

Hapus field rahasia bila ada sebelum menyimpan — file ini masuk git.

- [ ] **Step 8: Commit**

```bash
cd "D:/Projects/Al-Fath Automation"
git add docs/superpowers/n8n/alfath-wa-echo-workflow.json
git commit -m "chore: simpan workflow echo WhatsApp (W1)"
```

---

# W2 — Identitas WhatsApp di SIM

Seluruh task berikut di repo `D:\Projects\sim-madrasah-alfath`. Buat branch
kerja lebih dulu:

```bash
cd "D:/Projects/sim-madrasah-alfath"
git checkout -b feat/whatsapp-identity
```

### Task 3: Migrasi kolom `whatsapp_number`

**Files:**
- Create: `backend/migrations/012_whatsapp.sql`

**Interfaces:**
- Produces: kolom `users.whatsapp_number VARCHAR(20) NULL UNIQUE`.

- [ ] **Step 1: Tulis file migrasi**

Nomor `012` dipilih karena `011_santri_kelas.sql` adalah yang tertinggi — perhatikan
bahwa `009` terpakai dua kali (`009_catatan_tugas.sql` dan `009_guru.sql`), jadi
jangan menghitung dari jumlah file.

```sql
-- 012_whatsapp.sql — pemetaan akun guru ke nomor WhatsApp (untuk bot-login)
-- Kolom telegram_user_id sengaja dibiarkan; dihapus di migrasi terpisah
-- setelah bot WhatsApp terbukti jalan (lihat spec W6).
USE sim_madrasah;
ALTER TABLE users ADD COLUMN whatsapp_number VARCHAR(20) NULL UNIQUE AFTER role;
```

- [ ] **Step 2: Jalankan migrasi di database lokal**

```bash
mysql -u root -p sim_madrasah < backend/migrations/012_whatsapp.sql
```

Expected: selesai tanpa error.

- [ ] **Step 3: Verifikasi kolom ada**

```bash
mysql -u root -p sim_madrasah -e "SHOW COLUMNS FROM users LIKE 'whatsapp_number';"
```

Expected: satu baris, `Type` = `varchar(20)`, `Null` = `YES`, `Key` = `UNI`.

- [ ] **Step 4: Commit**

```bash
git add backend/migrations/012_whatsapp.sql
git commit -m "feat: migrasi kolom users.whatsapp_number"
```

---

### Task 4: Fungsi normalisasi nomor WhatsApp

**Files:**
- Create: `backend/internal/waid/waid.go`
- Test: `backend/internal/waid/waid_test.go`

**Interfaces:**
- Produces: `waid.Normalize(input string) (string, error)` dan `waid.ErrInvalid`.
  Dipakai oleh Task 5 dan Task 6. Import path:
  `sim-madrasah/backend/internal/waid` (module = `sim-madrasah/backend`).

- [ ] **Step 1: Tulis test yang gagal**

Buat `backend/internal/waid/waid_test.go`:

```go
package waid

import "testing"

func TestNormalizeValid(t *testing.T) {
	cases := []struct{ in, want string }{
		{"081231372105", "6281231372105"},
		{"+62 812-3137-2105", "6281231372105"},
		{"6281231372105@c.us", "6281231372105"},
		{"6281231372105@s.whatsapp.net", "6281231372105"},
		{"81231372105", "6281231372105"},
		{"  081231372105  ", "6281231372105"},
		{"(0812) 3137 2105", "6281231372105"},
	}
	for _, c := range cases {
		got, err := Normalize(c.in)
		if err != nil {
			t.Errorf("Normalize(%q) error tak terduga: %v", c.in, err)
			continue
		}
		if got != c.want {
			t.Errorf("Normalize(%q) = %q, mau %q", c.in, got, c.want)
		}
	}
}

func TestNormalizeInvalid(t *testing.T) {
	cases := []string{
		"",
		"   ",
		"abc",
		"62812",                     // terlalu pendek
		"120363123456789012@g.us",   // JID grup, bukan nomor
		"12345678901234567890",      // terlalu panjang
	}
	for _, in := range cases {
		got, err := Normalize(in)
		if err == nil {
			t.Errorf("Normalize(%q) = %q, mau error", in, got)
		}
	}
}
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

```bash
cd "D:/Projects/sim-madrasah-alfath/backend" && go test ./internal/waid/...
```

Expected: FAIL — `undefined: Normalize`.

- [ ] **Step 3: Tulis implementasi minimal**

Buat `backend/internal/waid/waid.go`:

```go
// Package waid menormalkan nomor WhatsApp ke satu bentuk kanonik.
//
// Bentuk kanonik = E.164 tanpa "+", mis. "6281231372105".
// Ini satu-satunya sumber kebenaran: WAHA mengirim JID "628...@c.us",
// sedangkan admin mengetik "0812...". Tanpa normalisasi di kedua sisi,
// guru yang sudah terdaftar akan ditolak sebagai "belum terdaftar".
package waid

import (
	"errors"
	"regexp"
	"strings"
)

// ErrInvalid dikembalikan bila input tidak bisa ditafsirkan sebagai nomor
// WhatsApp Indonesia yang wajar.
var ErrInvalid = errors.New("nomor WhatsApp tidak valid")

var nonDigit = regexp.MustCompile(`\D`)

// Normalize menerima "0812...", "+62 812-...", "812...", atau JID WAHA
// "628...@c.us" dan mengembalikan bentuk kanonik "628...".
func Normalize(input string) (string, error) {
	s := strings.TrimSpace(input)
	if s == "" {
		return "", ErrInvalid
	}

	// Buang suffix JID: "@c.us", "@s.whatsapp.net", "@g.us".
	if i := strings.IndexByte(s, '@'); i >= 0 {
		s = s[:i]
	}

	s = nonDigit.ReplaceAllString(s, "")

	switch {
	case strings.HasPrefix(s, "62"):
		// sudah memakai kode negara
	case strings.HasPrefix(s, "0"):
		s = "62" + s[1:]
	case strings.HasPrefix(s, "8"):
		// admin kadang menulis tanpa 0 di depan
		s = "62" + s
	default:
		return "", ErrInvalid
	}

	if len(s) < 10 || len(s) > 15 {
		return "", ErrInvalid
	}
	return s, nil
}
```

- [ ] **Step 4: Jalankan test untuk memastikan lulus**

```bash
cd "D:/Projects/sim-madrasah-alfath/backend" && go test ./internal/waid/...
```

Expected: `ok  sim-madrasah/backend/internal/waid`.

- [ ] **Step 5: Pastikan tidak merusak build**

```bash
cd "D:/Projects/sim-madrasah-alfath/backend" && go build ./... && go vet ./...
```

Expected: keduanya selesai tanpa output error.

- [ ] **Step 6: Commit**

```bash
git add backend/internal/waid/
git commit -m "feat: tambah waid.Normalize dengan uji"
```

---

### Task 5: `bot-login` memakai nomor WhatsApp

**Files:**
- Modify: `backend/internal/handlers/auth.go:87-137`

**Interfaces:**
- Consumes: `waid.Normalize` dari Task 4.
- Produces: `POST /api/v1/auth/bot-login` menerima body
  `{"bot_secret": string, "whatsapp_number": string}` dan membalas
  `{"token": string, "user": {...}}`. Dipakai node BotLogin di W4.

- [ ] **Step 1: Ganti struct request**

Di `backend/internal/handlers/auth.go`, ganti blok baris 87–90:

```go
type botLoginReq struct {
	BotSecret      string `json:"bot_secret"`
	WhatsappNumber string `json:"whatsapp_number"`
}
```

- [ ] **Step 2: Ganti isi handler `BotLogin`**

Ganti komentar dan badan fungsi (baris 92–98 dan 111–118) sehingga bagian awal
handler menjadi:

```go
// POST /auth/bot-login — dipakai n8n: tukar secret+nomor WhatsApp → JWT guru (di body).
func (h *Handler) BotLogin(w http.ResponseWriter, r *http.Request) {
	var req botLoginReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.WhatsappNumber == "" {
		httpx.Error(w, http.StatusBadRequest, "BAD_REQUEST", "bot_secret dan whatsapp_number wajib")
		return
	}
	secret := h.Cfg.BotSharedSecret
	if secret == "" || subtle.ConstantTimeCompare([]byte(req.BotSecret), []byte(secret)) != 1 {
		httpx.Error(w, http.StatusUnauthorized, "BOT_UNAUTHORIZED", "Secret bot tidak valid")
		return
	}

	wa, err := waid.Normalize(req.WhatsappNumber)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "BAD_REQUEST", "Format nomor WhatsApp tidak valid")
		return
	}
```

dan bagian pencarian user (yang tadinya baris 111–118) menjadi:

```go
	err = h.DB.QueryRow(
		`SELECT id, username, nama, role, is_active FROM users WHERE whatsapp_number = ?`,
		wa,
	).Scan(&id, &username, &nama, &role, &isActive)
	if err == sql.ErrNoRows {
		httpx.Error(w, http.StatusForbidden, "NOT_REGISTERED", "Nomor WhatsApp belum terdaftar")
		return
	}
```

Perhatikan: `err` sudah dideklarasikan oleh `waid.Normalize` di atas, jadi
pemanggilan `QueryRow` memakai `=` bukan `:=`.

- [ ] **Step 3: Tambahkan import**

Di blok import `auth.go`, tambahkan baris berikut ke grup import internal
(sejajar dengan `sim-madrasah/backend/internal/httpx`):

```go
	"sim-madrasah/backend/internal/waid"
```

- [ ] **Step 4: Pastikan kompilasi bersih**

```bash
cd "D:/Projects/sim-madrasah-alfath/backend" && go build ./... && go vet ./...
```

Expected: tanpa error. Error `id declared and not used` atau `no new variables
on left side of :=` berarti Step 2 belum diterapkan utuh.

- [ ] **Step 5: Siapkan data uji**

```bash
mysql -u root -p sim_madrasah -e "UPDATE users SET whatsapp_number='6281231372105' WHERE username='admin';"
```

- [ ] **Step 6: Jalankan backend dan uji dengan curl**

Jalankan backend di satu terminal:

```bash
cd "D:/Projects/sim-madrasah-alfath/backend" && go run ./cmd/server
```

Di terminal lain — ganti `RAHASIA` dengan nilai `BOT_SHARED_SECRET` dari `.env`:

```bash
curl -s -X POST http://localhost:8080/api/v1/auth/bot-login -H "Content-Type: application/json" -d '{"bot_secret":"RAHASIA","whatsapp_number":"081231372105"}'
```

Expected: JSON berisi `token` dan `user`. Perhatikan bahwa input dikirim dalam
format `0812...` sementara DB menyimpan `6281...` — inilah yang membuktikan
normalisasi bekerja.

- [ ] **Step 7: Uji nomor yang tidak terdaftar**

```bash
curl -s -X POST http://localhost:8080/api/v1/auth/bot-login -H "Content-Type: application/json" -d '{"bot_secret":"RAHASIA","whatsapp_number":"6289999999999"}'
```

Expected: HTTP 403, body `{"error":{"code":"NOT_REGISTERED","message":"Nomor WhatsApp belum terdaftar"}}`.

- [ ] **Step 8: Uji secret salah**

```bash
curl -s -X POST http://localhost:8080/api/v1/auth/bot-login -H "Content-Type: application/json" -d '{"bot_secret":"salah","whatsapp_number":"081231372105"}'
```

Expected: HTTP 401, `code` = `BOT_UNAUTHORIZED`.

- [ ] **Step 9: Commit**

```bash
git add backend/internal/handlers/auth.go
git commit -m "feat: bot-login memakai whatsapp_number"
```

---

### Task 6: Admin dapat mengisi nomor WhatsApp guru

**Files:**
- Modify: `backend/internal/handlers/users.go`
- Modify: `frontend/app/(app)/master/users/page.tsx`

**Interfaces:**
- Consumes: `waid.Normalize` dari Task 4.
- Produces: `GET/POST/PUT /api/v1/users` membawa field `whatsapp_number` (string
  atau `null`), tersimpan dalam bentuk kanonik.

- [ ] **Step 1: Tambahkan field pada `ListUsers`**

Di `backend/internal/handlers/users.go`, ubah query baris 13 dan struct
baris 19–26 sehingga menjadi:

```go
	rows, err := h.DB.Query(`SELECT id, username, nama, role, is_active, whatsapp_number FROM users ORDER BY username`)
```

```go
	type u struct {
		ID             int64   `json:"id"`
		Username       string  `json:"username"`
		Nama           string  `json:"nama"`
		Role           string  `json:"role"`
		IsActive       bool    `json:"is_active"`
		WhatsappNumber *string `json:"whatsapp_number"`
	}
```

dan pemindaian baris 30:

```go
		_ = rows.Scan(&x.ID, &x.Username, &x.Nama, &x.Role, &x.IsActive, &x.WhatsappNumber)
```

- [ ] **Step 2: Tambahkan field pada `userReq` dan helper normalisasi**

Ganti baris 36–43 menjadi:

```go
type userReq struct {
	Username       string  `json:"username"`
	Nama           string  `json:"nama"`
	Role           string  `json:"role"`
	Password       string  `json:"password"`
	IsActive       *bool   `json:"is_active"`
	WhatsappNumber *string `json:"whatsapp_number"`
}

// normWA mengubah input admin ke bentuk kanonik. Kosong → NULL (guru tanpa bot).
func normWA(in *string) (*string, error) {
	if in == nil || strings.TrimSpace(*in) == "" {
		return nil, nil
	}
	v, err := waid.Normalize(*in)
	if err != nil {
		return nil, err
	}
	return &v, nil
}
```

- [ ] **Step 3: Tambahkan import**

Di blok import `users.go`, tambahkan `"strings"` ke grup pustaka standar dan
`"sim-madrasah/backend/internal/waid"` ke grup internal.

- [ ] **Step 4: Pakai di `CreateUser`**

Sisipkan blok berikut tepat sebelum baris `hash, err := auth.HashPassword(req.Password)`
(baris 58):

```go
	wa, waErr := normWA(req.WhatsappNumber)
	if waErr != nil {
		httpx.Error(w, http.StatusBadRequest, "BAD_REQUEST", "Format nomor WhatsApp tidak valid")
		return
	}
```

Lalu ganti `INSERT` (baris 63–65) menjadi:

```go
	res, err := h.DB.Exec(
		`INSERT INTO users (username, password_hash, nama, role, whatsapp_number) VALUES (?, ?, ?, ?, ?)`,
		req.Username, hash, req.Nama, req.Role, wa)
```

Baris `hash, err := auth.HashPassword(req.Password)` dan penanganan errornya
**tidak diubah**. Nama `waErr` dipakai agar tidak bertabrakan dengan `err`.

- [ ] **Step 5: Pakai di `UpdateUser`**

Sisipkan sebelum `if _, err := h.DB.Exec(...)` (baris 89):

```go
	wa, waErr := normWA(req.WhatsappNumber)
	if waErr != nil {
		httpx.Error(w, http.StatusBadRequest, "BAD_REQUEST", "Format nomor WhatsApp tidak valid")
		return
	}
```

Lalu ganti `UPDATE` baris 89–90 menjadi:

```go
	if _, err := h.DB.Exec(`UPDATE users SET nama = ?, role = ?, is_active = ?, whatsapp_number = ? WHERE id = ?`,
		req.Nama, req.Role, active, wa, id); err != nil {
```

- [ ] **Step 6: Pastikan kompilasi bersih**

```bash
cd "D:/Projects/sim-madrasah-alfath/backend" && go build ./... && go vet ./...
```

Expected: tanpa error.

- [ ] **Step 7: Ubah form admin di frontend**

Di `frontend/app/(app)/master/users/page.tsx`, ganti baris 14:

```tsx
        { key: "whatsapp_number", label: "WhatsApp", render: (r) => r.whatsapp_number ?? "-" },
```

dan baris 29:

```tsx
        { key: "whatsapp_number", label: "Nomor WhatsApp", placeholder: "mis. 081231372105 (kosongkan jika tidak pakai bot)" },
```

Field ini **tanpa** `type: "number"`. `MasterCrud.tsx:91` mengubah field
bertipe `number` menjadi `Number(v)`, yang akan membuang angka `0` di depan dan
merusak nomor telepon. Default `"text"` yang benar di sini.

- [ ] **Step 8: Verifikasi lewat curl**

Jalankan backend, lalu — ganti `TOKEN` dengan JWT admin dari Task 5 Step 6:

```bash
curl -s -X POST http://localhost:8080/api/v1/users -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" -d '{"username":"uji_wa","nama":"Uji WA","role":"guru","password":"rahasia123","whatsapp_number":"0812-3137-2199"}'
```

Expected: HTTP 201 dengan `id`.

```bash
mysql -u root -p sim_madrasah -e "SELECT username, whatsapp_number FROM users WHERE username='uji_wa';"
```

Expected: `6281231372199` — bertanda hubung di input, kanonik di DB.

- [ ] **Step 9: Uji nomor tidak valid ditolak**

```bash
curl -s -X POST http://localhost:8080/api/v1/users -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" -d '{"username":"uji_wa2","nama":"Uji WA 2","role":"guru","password":"rahasia123","whatsapp_number":"abc"}'
```

Expected: HTTP 400, `code` = `BAD_REQUEST`.

- [ ] **Step 10: Bersihkan data uji**

```bash
mysql -u root -p sim_madrasah -e "DELETE FROM users WHERE username='uji_wa';"
```

- [ ] **Step 11: Commit**

```bash
git add backend/internal/handlers/users.go "frontend/app/(app)/master/users/page.tsx"
git commit -m "feat: kelola nomor WhatsApp guru di CRUD user"
```

---

### Task 7: Rilis ke produksi

> **Task ini menyentuh produksi berisi data santri nyata.** Jangan mulai tanpa
> persetujuan eksplisit pemilik untuk setiap langkah yang menulis. Bila ragu,
> berhenti dan tanya.

**Files:** tidak ada perubahan kode — hanya rilis dan verifikasi.

**Interfaces:**
- Consumes: seluruh Task 3–6.
- Produces: SIM produksi menerima `bot-login` berbasis nomor WhatsApp.

- [ ] **Step 1: Minta persetujuan**

Tunjukkan ke pemilik: migrasi yang akan dijalankan (`012_whatsapp.sql`, hanya
`ADD COLUMN`, tidak menghapus apa pun), dan daftar guru yang nomornya akan
diisi. Tunggu persetujuan eksplisit.

- [ ] **Step 2: Backup database produksi**

```bash
ssh deploy@103.175.219.47 "mysqldump -u sim_user -p sim_madrasah > ~/backup-sebelum-whatsapp-\$(date +%F).sql && ls -lh ~/backup-sebelum-whatsapp-*.sql"
```

Expected: file backup muncul dengan ukuran wajar (bukan 0 byte). **Jangan lanjut
bila langkah ini gagal.**

- [ ] **Step 3: Merge branch (tanpa deploy dulu)**

```bash
cd "D:/Projects/sim-madrasah-alfath"
git checkout main && git merge feat/whatsapp-identity && git push
```

Sengaja **belum** menjalankan `redeploy.sh` di sini — lihat Step 4.
`redeploy.sh` build **dari checkout lokal** dan restart service produksi;
kalau dijalankan sebelum migrasi, backend baru langsung query kolom
`whatsapp_number` yang belum ada di DB produksi → setiap request ke
`/users` dan `/auth/bot-login` gagal `Unknown column` sejak detik restart.
Migrasi harus lebih dulu.

- [ ] **Step 4: Jalankan migrasi di produksi**

```bash
ssh deploy@103.175.219.47 "mysql -u sim_user -p sim_madrasah < /home/deploy/sim-madrasah/backend/migrations/012_whatsapp.sql"
```

- [ ] **Step 5: Verifikasi kolom ada di produksi**

```bash
ssh deploy@103.175.219.47 "mysql -u sim_user -p sim_madrasah -e \"SHOW COLUMNS FROM users LIKE 'whatsapp_number';\""
```

Expected: satu baris, `Key` = `UNI`.

- [ ] **Step 6: Baru sekarang build + restart**

```bash
cd "D:/Projects/sim-madrasah-alfath"
bash deploy/redeploy.sh
```

Kolom sudah ada sejak Step 4-5, jadi binary baru tidak akan crash saat
restart.

- [ ] **Step 7: Isi nomor WhatsApp guru lewat web SIM**

> **Langkah manual.** Buka `http://103.175.219.47` → Master → User. Isi nomor
> WhatsApp tiap guru yang akan memakai bot. Pakai form web, bukan SQL langsung,
> supaya normalisasi dari Task 6 ikut berjalan.

- [ ] **Step 8: Verifikasi bot-login produksi**

```bash
curl -s -X POST http://103.175.219.47/api/v1/auth/bot-login -H "Content-Type: application/json" -d '{"bot_secret":"RAHASIA_PRODUKSI","whatsapp_number":"NOMOR_GURU_UJI"}'
```

Expected: JSON berisi `token` dan `user` dengan nama guru yang benar.

- [ ] **Step 9: Verifikasi tidak ada regresi**

> **Langkah manual.** Buka web SIM, masuk sebagai admin, buka halaman Master →
> User (kolom WhatsApp tampil), lalu buka satu halaman absensi dan satu halaman
> nilai. Pastikan semuanya masih memuat normal.

Perubahan di fase ini tidak menyentuh absensi maupun nilai, jadi ini sekadar
jaring pengaman terhadap kegagalan build frontend.

- [ ] **Step 10: Catat bahwa bot Telegram produksi sekarang berhenti berfungsi**

Keputusan pemilik (2026-07-27): deploy sekarang, terima downtime bot Telegram
sampai W4-W5 (bot WhatsApp) selesai — `bot-login` di branch ini tidak lagi
menerima `telegram_user_id`. Ini bukan bug untuk diperbaiki di sini; catat
saja di ledger/README bahwa guru tidak bisa pakai bot Telegram terhitung dari
rilis ini, supaya tidak ada yang bingung melapor "bot rusak" saat W3-W5
sedang dikerjakan.

---

## Definition of Done

W1 dan W2 selesai bila seluruh pernyataan berikut benar:

- [ ] `docker ps` menampilkan `n8n-local-waha-1` berstatus `Up`.
- [ ] `GET http://localhost:3000/api/sessions` menampilkan sesi `default` berstatus `WORKING`.
- [ ] Mengirim `halo` ke nomor bot menghasilkan balasan `echo: halo`.
- [ ] Pesan yang dikirim oleh nomor bot sendiri **tidak** memicu balasan.
- [ ] `go test ./...` di `sim-madrasah-alfath/backend` lulus.
- [ ] `POST /api/v1/auth/bot-login` di produksi dengan `whatsapp_number` seorang guru mengembalikan JWT.
- [ ] Admin dapat mengisi nomor WhatsApp lewat web SIM, dan nilai tersimpan dalam bentuk kanonik `628…`.
- [ ] `users.telegram_user_id` **masih ada** di produksi (belum dihapus — itu W6).
- [ ] Tidak ada rahasia yang ter-commit di ketiga repo.
