# Fase W3 — Logika Parser Teks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyiapkan seluruh logika murni (`src/`) yang dibutuhkan bot WhatsApp berbasis teks — menghapus modul khusus Telegram, menyatukan bentuk roster ke `{idx, santri_id, nama}`, mengubah parser absensi ke model teks satu-pesan, dan menambah tiga modul baru (nomor WA, perintah, pilihan bernomor) — sehingga W4 tinggal merangkai node n8n di atas fungsi yang sudah teruji.

**Architecture:** Pola yang sudah ada dipertahankan: fungsi murni tanpa I/O di `src/`, diuji `node:test`, nanti disalin ke Code node n8n di W4. Tidak ada perubahan API SIM, tidak ada n8n, tidak ada Docker di fase ini — murni JavaScript + `node --test`.

**Tech Stack:** Node.js ≥18, `node:test` bawaan (tanpa dependensi), CommonJS (`require`/`module.exports`).

## Global Constraints

- Bentuk roster kanonik di seluruh `src/`: `{ idx: number, santri_id: number, nama: string }` — bukan `student_id`/`name` (sisa dari era Sheets/Telegram).
- Status absensi disimpan sebagai kata penuh Bahasa Indonesia: `'hadir' | 'sakit' | 'izin' | 'alpha'` — bukan kode huruf (`H`/`S`/`I`/`A`) — di titik manapun setelah parser. Guru tetap mengetik kode huruf; parser yang menerjemahkan.
- Penanda terlambat: status `hadir` + `keterangan` **persis** `"Terlambat <n> Menit"` (huruf besar di awal kedua kata) — dipakai `absen.js` untuk deteksi via `/^terlambat/i`, jadi kapitalisasi konsisten tapi deteksinya case-insensitive.
- `normalizeWa` (waNumber.js) harus mensyaratkan awalan `"628"` setelah normalisasi (bukan cuma `"62"`), dan memotong suffix JID di karakter `@` **atau** `:`, mana pun yang muncul lebih dulu — ini perbaikan yang sudah ditemukan & diterapkan di versi Go (`waid.Normalize`, repo `sim-madrasah-alfath`) selama W2; menyalin aturan asli dari spec (§4.2) tanpa perbaikan ini mengulang bug yang sama.
- Tidak ada dependensi npm baru. Tidak ada perubahan di luar `src/` dan `tests/`.
- Setiap modul baru: uji lebih dulu (TDD), commit per task.

---

## Struktur File

| File | Perubahan |
|---|---|
| `src/format/keyboard.js`, `tests/keyboard.test.js` | **Hapus** — tidak ada inline keyboard di WhatsApp |
| `src/parsers/callback.js`, `tests/callback.test.js` | **Hapus** — tidak ada `callback_query` |
| `src/parsers/waNumber.js` | **Baru** — `normalizeWa(input)` |
| `src/parsers/command.js` | **Baru** — `parseCommand(text)` |
| `src/parsers/pick.js` | **Baru** — `parsePick(text, options)` |
| `src/format/roster.js` | **Ubah** — `formatRoster(roster, statusMap?)`, field `santri_id`/`nama` |
| `src/parsers/attendance.js` | **Ubah** — `santri_id`/`nama`, status kata penuh, `T` jadi `hadir`+keterangan |
| `src/logic/absen.js` | **Ubah** — `toAbsensiBatch`/`summarize` menerima daftar `exceptions` dari parser, bukan `statusMap` hasil tekan tombol; fungsi mati (`initStatus`, `applyStatus`, `setKeterangan`, `STATUS_BY_CODE`, `VALID`) dihapus |
| `src/format/summary.js`, `src/parsers/scores.js`, `src/logic/nilai.js` | **Tidak berubah** |

---

## Catatan untuk pelaksana

`node --test` (dipanggil lewat `npm test`) memindai seluruh `tests/*.test.js` secara otomatis — tidak ada daftar file yang perlu diperbarui secara manual saat menambah/menghapus test.

`src/format/keyboard.js` dan `src/parsers/callback.js` hanya direferensikan oleh dokumen `docs/` lama (plan/spec versi Telegram) — sudah dicek, tidak ada kode lain yang mengimpornya. Aman dihapus.

---

### Task 1: Hapus modul khusus Telegram

**Files:**
- Delete: `src/format/keyboard.js`
- Delete: `tests/keyboard.test.js`
- Delete: `src/parsers/callback.js`
- Delete: `tests/callback.test.js`

**Interfaces:**
- Produces: tidak ada — ini penghapusan murni, tidak ada task lain yang bergantung pada modul ini.

- [ ] **Step 1: Hitung jumlah test sebelum hapus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 34`, `pass 34`, `fail 0` (baseline sebelum penghapusan).

- [ ] **Step 2: Hapus keempat file**

```bash
git rm src/format/keyboard.js tests/keyboard.test.js src/parsers/callback.js tests/callback.test.js
```

- [ ] **Step 3: Jalankan test, pastikan berkurang 5 dan tetap hijau**

`keyboard.test.js` punya 2 test, `callback.test.js` punya 3 test — total 5 berkurang.

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 29`, `pass 29`, `fail 0`.

- [ ] **Step 4: Commit**

```bash
git commit -m "chore: hapus modul keyboard & callback (khusus Telegram)"
```

---

### Task 2: `waNumber.js` — normalisasi nomor WhatsApp

**Files:**
- Create: `src/parsers/waNumber.js`
- Test: `tests/waNumber.test.js`

**Interfaces:**
- Produces: `normalizeWa(input: string) => string | null`. Dipakai n8n Code node di W4 (bukan task lain di plan ini).

- [ ] **Step 1: Tulis test yang gagal**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeWa } = require('../src/parsers/waNumber');

test('local format with leading 0', () => {
  assert.equal(normalizeWa('081231372105'), '6281231372105');
});

test('international format with +, spaces, dashes', () => {
  assert.equal(normalizeWa('+62 812-3137-2105'), '6281231372105');
});

test('WAHA JID suffix', () => {
  assert.equal(normalizeWa('6281231372105@c.us'), '6281231372105');
});

test('WAHA JID with multi-device suffix', () => {
  assert.equal(normalizeWa('6281231372105:12@c.us'), '6281231372105');
});

test('bare number without leading 0', () => {
  assert.equal(normalizeWa('81231372105'), '6281231372105');
});

test('surrounding whitespace', () => {
  assert.equal(normalizeWa('  081231372105  '), '6281231372105');
});

test('parenthesized area-code style spacing', () => {
  assert.equal(normalizeWa('(0812) 3137 2105'), '6281231372105');
});

test('already-62 prefix left alone', () => {
  assert.equal(normalizeWa('6281231372105'), '6281231372105');
});

test('empty or whitespace-only yields null', () => {
  assert.equal(normalizeWa(''), null);
  assert.equal(normalizeWa('   '), null);
});

test('non-numeric text yields null', () => {
  assert.equal(normalizeWa('abc'), null);
});

test('too short yields null', () => {
  assert.equal(normalizeWa('62812'), null);
});

test('group JID yields null', () => {
  assert.equal(normalizeWa('120363123456789012@g.us'), null);
});

test('too long yields null', () => {
  assert.equal(normalizeWa('12345678901234567890'), null);
});

test('double country-code typo yields null', () => {
  assert.equal(normalizeWa('+62 0812-3137-2105'), null);
});

test('landline-shaped number yields null', () => {
  assert.equal(normalizeWa('021-5551234'), null);
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
npm test 2>&1 | grep -A3 "waNumber"
```

Expected: gagal dengan `Cannot find module '../src/parsers/waNumber'`.

- [ ] **Step 3: Tulis implementasi**

```js
// src/parsers/waNumber.js
// Menormalkan nomor WhatsApp ke bentuk kanonik: E.164 tanpa "+" (mis. "6281231372105").
//
// Ini padanan JavaScript dari waid.Normalize (Go, repo sim-madrasah-alfath).
// Kedua sisi HARUS sepakat: WAHA mengirim "628...@c.us", admin mengetik "0812...".
// Mensyaratkan awalan "628" (bukan cuma "62") dan memotong suffix JID di "@"
// ATAU ":" — dua perbaikan yang ditemukan lewat bug nyata selama W2 (lihat
// docs/superpowers/specs/2026-07-27-whatsapp-bot-migration-design.md §4.2 vs
// perbaikan aktual di waid.go). Jangan salin aturan spec yang lama tanpa ini.

function normalizeWa(input) {
  let s = String(input == null ? '' : input).trim();
  if (s === '') return null;

  const at = s.indexOf('@');
  const colon = s.indexOf(':');
  let cut = -1;
  if (at >= 0 && colon >= 0) cut = Math.min(at, colon);
  else if (at >= 0) cut = at;
  else if (colon >= 0) cut = colon;
  if (cut >= 0) s = s.slice(0, cut);

  s = s.replace(/\D/g, '');

  if (s.startsWith('62')) {
    // sudah memakai kode negara
  } else if (s.startsWith('0')) {
    s = '62' + s.slice(1);
  } else if (s.startsWith('8')) {
    s = '62' + s;
  } else {
    return null;
  }

  if (!s.startsWith('628')) return null;
  if (s.length < 10 || s.length > 15) return null;
  return s;
}

module.exports = { normalizeWa };
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 44`, `pass 44`, `fail 0` (29 + 15 kasus `waNumber`).

- [ ] **Step 5: Commit**

```bash
git add src/parsers/waNumber.js tests/waNumber.test.js
git commit -m "feat: tambah normalizeWa dengan uji"
```

---

### Task 3: `command.js` — parser perintah

**Files:**
- Create: `src/parsers/command.js`
- Test: `tests/command.test.js`

**Interfaces:**
- Produces: `parseCommand(text: string) => { cmd: string, args: string }`. `cmd` selalu huruf kecil. Dipakai router n8n di W4.

- [ ] **Step 1: Tulis test yang gagal**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../src/parsers/command');

test('with leading slash and one arg', () => {
  assert.deepEqual(parseCommand('/absen 7A'), { cmd: 'absen', args: '7A' });
});

test('without leading slash', () => {
  assert.deepEqual(parseCommand('absen 7A'), { cmd: 'absen', args: '7A' });
});

test('uppercase command normalized to lowercase', () => {
  assert.deepEqual(parseCommand('/ABSEN 7A'), { cmd: 'absen', args: '7A' });
});

test('extra internal whitespace collapsed in args', () => {
  assert.deepEqual(parseCommand('/nilai   tugas   7A'), { cmd: 'nilai', args: 'tugas 7A' });
});

test('multi-word args preserved as one string', () => {
  assert.deepEqual(parseCommand('/nilai tugas 7A matematika'),
    { cmd: 'nilai', args: 'tugas 7A matematika' });
});

test('command with no args', () => {
  assert.deepEqual(parseCommand('/menu'), { cmd: 'menu', args: '' });
});

test('command with no args and no slash', () => {
  assert.deepEqual(parseCommand('batal'), { cmd: 'batal', args: '' });
});

test('empty string yields empty cmd', () => {
  assert.deepEqual(parseCommand(''), { cmd: '', args: '' });
});

test('whitespace-only yields empty cmd', () => {
  assert.deepEqual(parseCommand('   '), { cmd: '', args: '' });
});

test('leading/trailing whitespace trimmed', () => {
  assert.deepEqual(parseCommand('  /absen 7A  '), { cmd: 'absen', args: '7A' });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
npm test 2>&1 | grep -A3 "command.test"
```

Expected: gagal dengan `Cannot find module '../src/parsers/command'`.

- [ ] **Step 3: Tulis implementasi**

```js
// src/parsers/command.js
// Mem-parse baris perintah teks. Garis miring opsional — "/absen 7A" dan
// "absen 7A" sama-sama valid (mengetik "/" di keyboard ponsel menambah friksi
// tanpa manfaat, lihat spec §5).

function parseCommand(text) {
  const trimmed = String(text == null ? '' : text).trim();
  if (trimmed === '') return { cmd: '', args: '' };

  const withoutSlash = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  const spaceIdx = withoutSlash.search(/\s/);

  if (spaceIdx === -1) {
    return { cmd: withoutSlash.toLowerCase(), args: '' };
  }
  return {
    cmd: withoutSlash.slice(0, spaceIdx).toLowerCase(),
    args: withoutSlash.slice(spaceIdx).trim().replace(/\s+/g, ' '),
  };
}

module.exports = { parseCommand };
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 54`, `pass 54`, `fail 0` (44 + 10 kasus `command`).

- [ ] **Step 5: Commit**

```bash
git add src/parsers/command.js tests/command.test.js
git commit -m "feat: tambah parseCommand dengan uji"
```

---

### Task 4: `pick.js` — parser pilihan bernomor

**Files:**
- Create: `src/parsers/pick.js`
- Test: `tests/pick.test.js`

**Interfaces:**
- Produces: `parsePick(text: string, options: Array<any>) => { value: any } | { error: string }`. Dipakai untuk alur `/nilai` (pilih kelas/mapel/komponen) di W4/W5.

- [ ] **Step 1: Tulis test yang gagal**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parsePick } = require('../src/parsers/pick');

const options = [{ id: 3, nama: '7A' }, { id: 4, nama: '7B' }, { id: 5, nama: '8A' }];

test('valid pick returns the matching option', () => {
  assert.deepEqual(parsePick('2', options), { value: { id: 4, nama: '7B' } });
});

test('first option by index 1', () => {
  assert.deepEqual(parsePick('1', options), { value: { id: 3, nama: '7A' } });
});

test('last option by exact index', () => {
  assert.deepEqual(parsePick('3', options), { value: { id: 5, nama: '8A' } });
});

test('whitespace around the number is trimmed', () => {
  assert.deepEqual(parsePick('  2  ', options), { value: { id: 4, nama: '7B' } });
});

test('zero is out of range', () => {
  const r = parsePick('0', options);
  assert.match(r.error, /di luar rentang/);
});

test('negative number is out of range', () => {
  const r = parsePick('-1', options);
  assert.match(r.error, /di luar rentang/);
});

test('number beyond list length is out of range', () => {
  const r = parsePick('4', options);
  assert.match(r.error, /di luar rentang/);
});

test('non-numeric text is rejected', () => {
  const r = parsePick('tujuh a', options);
  assert.match(r.error, /Balas dengan angka/);
});

test('empty text is rejected', () => {
  const r = parsePick('', options);
  assert.match(r.error, /Balas dengan angka/);
});

test('empty options list is rejected before parsing the number', () => {
  const r = parsePick('1', []);
  assert.match(r.error, /Tidak ada pilihan/);
});

test('single-option list accepts 1', () => {
  assert.deepEqual(parsePick('1', [{ id: 9, nama: 'Solo' }]), { value: { id: 9, nama: 'Solo' } });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
npm test 2>&1 | grep -A3 "pick.test"
```

Expected: gagal dengan `Cannot find module '../src/parsers/pick'`.

- [ ] **Step 3: Tulis implementasi**

```js
// src/parsers/pick.js
// Mem-parse balasan angka guru saat memilih dari daftar bernomor (kelas, mapel,
// komponen). Tanpa tombol, ini satu-satunya cara guru memilih opsi lewat WhatsApp.

function parsePick(text, options) {
  if (!options || options.length === 0) {
    return { error: 'Tidak ada pilihan tersedia.' };
  }
  const trimmed = String(text == null ? '' : text).trim();
  const num = Number(trimmed);
  if (trimmed === '' || !Number.isInteger(num)) {
    return { error: `Balas dengan angka (1-${options.length}).` };
  }
  if (num < 1 || num > options.length) {
    return { error: `Angka di luar rentang (1-${options.length}).` };
  }
  return { value: options[num - 1] };
}

module.exports = { parsePick };
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 65`, `pass 65`, `fail 0` (54 + 11 kasus `pick`).

- [ ] **Step 5: Commit**

```bash
git add src/parsers/pick.js tests/pick.test.js
git commit -m "feat: tambah parsePick dengan uji"
```

---

### Task 5: `roster.js` — bentuk kanonik + penanda status

**Files:**
- Modify: `src/format/roster.js`
- Modify: `tests/roster.test.js`

**Interfaces:**
- Consumes: tidak ada dari task lain di plan ini.
- Produces: `formatRoster(roster: Array<{idx, santri_id, nama}>, statusMap?: Record<santri_id, string>) => string`. Dipakai `/daftar` dan `/absen` di W4 — statusMap datang dari `GET /absensi?...` (prefill hari ini), bukan dari `exceptions` parser.

- [ ] **Step 1: Ubah test ke bentuk roster kanonik, tambah kasus statusMap**

Ganti isi `tests/roster.test.js` seluruhnya:

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatRoster } = require('../src/format/roster');

const roster = [
  { idx: 1, santri_id: 101, nama: 'Adi Nugroho' },
  { idx: 2, santri_id: 102, nama: 'Budi Santoso' },
];

test('numbers each student name on its own line', () => {
  assert.equal(formatRoster(roster), '1. Adi Nugroho\n2. Budi Santoso');
});

test('empty roster yields empty string', () => {
  assert.equal(formatRoster([]), '');
});

test('non-hadir status shown as suffix', () => {
  const statusMap = { 102: 'sakit' };
  assert.equal(formatRoster(roster, statusMap), '1. Adi Nugroho\n2. Budi Santoso — Sakit');
});

test('hadir status shows no suffix', () => {
  const statusMap = { 101: 'hadir', 102: 'sakit' };
  assert.equal(formatRoster(roster, statusMap), '1. Adi Nugroho\n2. Budi Santoso — Sakit');
});

test('missing entry in statusMap treated as hadir (no suffix)', () => {
  const statusMap = { 102: 'izin' };
  assert.equal(formatRoster(roster, statusMap), '1. Adi Nugroho\n2. Budi Santoso — Izin');
});

test('alpha status label', () => {
  const statusMap = { 101: 'alpha' };
  assert.equal(formatRoster(roster, statusMap), '1. Adi Nugroho — Alpha\n2. Budi Santoso');
});

test('undefined statusMap behaves identically to no second argument', () => {
  assert.equal(formatRoster(roster, undefined), formatRoster(roster));
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
npm test 2>&1 | grep -B2 -A6 "roster"
```

Expected: kasus lama (`numbers each student...`, `empty roster...`) tetap lulus (belum berubah perilakunya untuk 1 argumen), kasus baru (`non-hadir status shown as suffix`, dst.) gagal karena `formatRoster` belum menerima argumen kedua.

- [ ] **Step 3: Tulis implementasi**

```js
// src/format/roster.js
const STATUS_LABEL = { sakit: 'Sakit', izin: 'Izin', alpha: 'Alpha' };

function formatRoster(roster, statusMap) {
  return roster
    .map((r) => {
      const status = statusMap ? statusMap[r.santri_id] : undefined;
      const label = status && STATUS_LABEL[status];
      return label ? `${r.idx}. ${r.nama} — ${label}` : `${r.idx}. ${r.nama}`;
    })
    .join('\n');
}

module.exports = { formatRoster };
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 70`, `pass 70`, `fail 0` (65 + 5 tambahan bersih; 2 kasus lama dipertahankan, 5 kasus baru ditambah).

- [ ] **Step 5: Commit**

```bash
git add src/format/roster.js tests/roster.test.js
git commit -m "feat: formatRoster menerima statusMap opsional, pakai bentuk roster kanonik"
```

---

### Task 6: `attendance.js` — parser absensi model teks

**Files:**
- Modify: `src/parsers/attendance.js`
- Modify: `tests/attendance.test.js`

**Interfaces:**
- Consumes: tidak ada dari task lain di plan ini (roster kanonik sudah didefinisikan Global Constraints, bukan diimpor dari `roster.js`).
- Produces: `parseAttendanceMessage(text: string, roster: Array<{idx, santri_id, nama}>) => { allPresent: boolean, exceptions: Array<{santri_id, nama, status, keterangan}>, errors: string[] }`. `status` salah satu dari `'hadir'|'sakit'|'izin'|'alpha'`. `keterangan` selalu string (boleh kosong). Dipakai `src/logic/absen.js` (Task 7) sebagai `exceptions`.

- [ ] **Step 1: Tulis test yang gagal (ganti seluruh isi file)**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAttendanceMessage } = require('../src/parsers/attendance');

const roster = [
  { idx: 1, santri_id: 101, nama: 'Adi Nugroho' },
  { idx: 2, santri_id: 102, nama: 'Budi Santoso' },
  { idx: 3, santri_id: 103, nama: 'Citra Dewi' },
];

test('nihil means everyone present', () => {
  const r = parseAttendanceMessage('nihil', roster);
  assert.equal(r.allPresent, true);
  assert.deepEqual(r.exceptions, []);
  assert.deepEqual(r.errors, []);
});

test('"semua hadir" and "hadir semua" also mean everyone present', () => {
  assert.equal(parseAttendanceMessage('semua hadir', roster).allPresent, true);
  assert.equal(parseAttendanceMessage('hadir semua', roster).allPresent, true);
});

test('parses one student with status and reason', () => {
  const r = parseAttendanceMessage('2 S demam', roster);
  assert.equal(r.allPresent, false);
  assert.deepEqual(r.exceptions, [
    { santri_id: 102, nama: 'Budi Santoso', status: 'sakit', keterangan: 'demam' },
  ]);
  assert.deepEqual(r.errors, []);
});

test('status without reason yields empty keterangan', () => {
  const r = parseAttendanceMessage('3 I', roster);
  assert.deepEqual(r.exceptions, [
    { santri_id: 103, nama: 'Citra Dewi', status: 'izin', keterangan: '' },
  ]);
});

test('T with minutes becomes hadir + keterangan Terlambat N Menit', () => {
  const r = parseAttendanceMessage('1 T 10', roster);
  assert.deepEqual(r.exceptions, [
    { santri_id: 101, nama: 'Adi Nugroho', status: 'hadir', keterangan: 'Terlambat 10 Menit' },
  ]);
  assert.deepEqual(r.errors, []);
});

test('T without a minute number is rejected with a clear message', () => {
  const r = parseAttendanceMessage('1 T', roster);
  assert.equal(r.exceptions.length, 0);
  assert.match(r.errors[0], /menit wajib/);
});

test('T with a non-numeric minute is rejected', () => {
  const r = parseAttendanceMessage('1 T sepuluh', roster);
  assert.equal(r.exceptions.length, 0);
  assert.match(r.errors[0], /menit wajib/);
});

test('parses multiple lines including a late arrival', () => {
  const r = parseAttendanceMessage('1 T 15\n3 A', roster);
  assert.deepEqual(r.exceptions, [
    { santri_id: 101, nama: 'Adi Nugroho', status: 'hadir', keterangan: 'Terlambat 15 Menit' },
    { santri_id: 103, nama: 'Citra Dewi', status: 'alpha', keterangan: '' },
  ]);
  assert.deepEqual(r.errors, []);
});

test('flags unknown roster number', () => {
  const r = parseAttendanceMessage('9 S sakit', roster);
  assert.equal(r.exceptions.length, 0);
  assert.match(r.errors[0], /Nomor tidak dikenal/);
});

test('flags invalid status code', () => {
  const r = parseAttendanceMessage('1 X', roster);
  assert.equal(r.exceptions.length, 0);
  assert.match(r.errors[0], /Status tidak valid/);
});

test('flags duplicate number but keeps the first', () => {
  const r = parseAttendanceMessage('1 S\n1 A', roster);
  assert.equal(r.exceptions.length, 1);
  assert.equal(r.exceptions[0].status, 'sakit');
  assert.match(r.errors[0], /dua kali/);
});

test('empty message is an error', () => {
  const r = parseAttendanceMessage('   ', roster);
  assert.equal(r.allPresent, false);
  assert.match(r.errors[0], /kosong/);
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
npm test 2>&1 | grep -B2 -A6 "attendance"
```

Expected: kasus lama gagal (field `student_id`/`name` tidak ada lagi di roster, assertion `deepEqual` akan mismatch), kasus baru (`T with minutes...`, dst.) gagal karena logika belum ada.

- [ ] **Step 3: Tulis implementasi**

```js
const EXCEPTION_CODES = { S: 'sakit', I: 'izin', A: 'alpha' };
const ALL_PRESENT_WORDS = ['nihil', 'semua hadir', 'hadir semua'];

function parseAttendanceMessage(text, roster) {
  const result = { allPresent: false, exceptions: [], errors: [] };
  const trimmed = (text || '').trim();

  if (trimmed === '') {
    result.errors.push('Pesan kosong. Ketik "nihil" jika semua hadir.');
    return result;
  }
  if (ALL_PRESENT_WORDS.includes(trimmed.toLowerCase())) {
    result.allPresent = true;
    return result;
  }

  const seen = new Set();
  const lines = trimmed.split('\n').map((l) => l.trim()).filter((l) => l !== '');

  for (const line of lines) {
    const tokens = line.split(/\s+/);
    const num = Number(tokens[0]);
    const entry = roster.find((r) => r.idx === num);

    if (!Number.isInteger(num) || !entry) {
      result.errors.push(`Nomor tidak dikenal: "${line}"`);
      continue;
    }
    if (seen.has(num)) {
      result.errors.push(`Nomor ${num} ditulis dua kali.`);
      continue;
    }
    const code = (tokens[1] || '').toUpperCase();

    if (code === 'T') {
      const menit = Number(tokens[2]);
      if (!Number.isInteger(menit) || menit <= 0) {
        result.errors.push(
          `Keterangan menit wajib untuk status T (mis. "${num} T 10").`,
        );
        continue;
      }
      seen.add(num);
      result.exceptions.push({
        santri_id: entry.santri_id,
        nama: entry.nama,
        status: 'hadir',
        keterangan: `Terlambat ${menit} Menit`,
      });
      continue;
    }

    const status = EXCEPTION_CODES[code];
    if (!status) {
      result.errors.push(`Status tidak valid pada "${line}" (pakai T/S/I/A).`);
      continue;
    }
    seen.add(num);
    result.exceptions.push({
      santri_id: entry.santri_id,
      nama: entry.nama,
      status,
      keterangan: tokens.slice(2).join(' '),
    });
  }
  return result;
}

module.exports = { parseAttendanceMessage, EXCEPTION_CODES, ALL_PRESENT_WORDS };
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 75`, `pass 75`, `fail 0` (70 − 7 kasus lama yang terganti + 12 kasus baru = net +5).

- [ ] **Step 5: Commit**

```bash
git add src/parsers/attendance.js tests/attendance.test.js
git commit -m "feat: parseAttendanceMessage pakai roster kanonik, T jadi hadir+keterangan"
```

---

### Task 7: `absen.js` — konsumsi daftar pengecualian dari parser

**Files:**
- Modify: `src/logic/absen.js`
- Modify: `tests/absen.test.js`

**Interfaces:**
- Consumes: bentuk `exceptions` dari Task 6 — `Array<{santri_id, status, keterangan}>` (field `nama` boleh ada, diabaikan).
- Produces: `summarize(roster, exceptions) => {hadir, sakit, izin, alpha, terlambat}`; `toAbsensiBatch({kelas_id, tanggal, roster, exceptions}) => {kelas_id, tanggal, items: Array<{santri_id, status, keterangan?}>}`. Dipakai bot inti (W4) sebelum `POST /absensi/batch` dan sebelum `formatAbsenSummary`.

- [ ] **Step 1: Tulis test yang gagal (ganti seluruh isi file)**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize, toAbsensiBatch } = require('../src/logic/absen');

const roster = [
  { idx: 1, santri_id: 10, nama: 'Adi' },
  { idx: 2, santri_id: 11, nama: 'Budi' },
  { idx: 3, santri_id: 12, nama: 'Citra' },
];

test('summarize: no exceptions means everyone hadir', () => {
  assert.deepEqual(summarize(roster, []),
    { hadir: 3, sakit: 0, izin: 0, alpha: 0, terlambat: 0 });
});

test('summarize: counts each exception status', () => {
  const exceptions = [
    { santri_id: 11, status: 'sakit', keterangan: 'demam' },
  ];
  assert.deepEqual(summarize(roster, exceptions),
    { hadir: 2, sakit: 1, izin: 0, alpha: 0, terlambat: 0 });
});

test('summarize: detects "Terlambat" keterangan on a hadir exception', () => {
  const exceptions = [
    { santri_id: 10, status: 'hadir', keterangan: 'Terlambat 10 Menit' },
  ];
  assert.deepEqual(summarize(roster, exceptions),
    { hadir: 3, sakit: 0, izin: 0, alpha: 0, terlambat: 1 });
});

test('summarize: mixed statuses', () => {
  const exceptions = [
    { santri_id: 10, status: 'hadir', keterangan: 'Terlambat 10 Menit' },
    { santri_id: 11, status: 'sakit', keterangan: '' },
    { santri_id: 12, status: 'alpha', keterangan: '' },
  ];
  assert.deepEqual(summarize(roster, exceptions),
    { hadir: 1, sakit: 1, izin: 0, alpha: 1, terlambat: 1 });
});

test('toAbsensiBatch: students not in exceptions default to hadir, no keterangan field', () => {
  const batch = toAbsensiBatch({ kelas_id: 3, tanggal: '2026-06-17', roster, exceptions: [] });
  assert.equal(batch.kelas_id, 3);
  assert.equal(batch.tanggal, '2026-06-17');
  assert.deepEqual(batch.items, [
    { santri_id: 10, status: 'hadir' },
    { santri_id: 11, status: 'hadir' },
    { santri_id: 12, status: 'hadir' },
  ]);
});

test('toAbsensiBatch: exceptions override default, keterangan only when non-empty', () => {
  const exceptions = [
    { santri_id: 10, status: 'hadir', keterangan: 'Terlambat 10 Menit' },
    { santri_id: 11, status: 'sakit', keterangan: '' },
  ];
  const batch = toAbsensiBatch({ kelas_id: 3, tanggal: '2026-06-17', roster, exceptions });
  assert.deepEqual(batch.items, [
    { santri_id: 10, status: 'hadir', keterangan: 'Terlambat 10 Menit' },
    { santri_id: 11, status: 'sakit' },
    { santri_id: 12, status: 'hadir' },
  ]);
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

```bash
npm test 2>&1 | grep -B2 -A6 "absen"
```

Expected: gagal — `initStatus`/`applyStatus`/`setKeterangan` yang lama sudah tidak diimpor, `summarize`/`toAbsensiBatch` masih memakai signature lama (`statusMap`/`ketMap`), assertion mismatch.

- [ ] **Step 3: Tulis implementasi (ganti seluruh isi file)**

```js
// src/logic/absen.js
// Menggabungkan daftar pengecualian dari parseAttendanceMessage (src/parsers/
// attendance.js) dengan roster lengkap, untuk ringkasan dan body POST
// /absensi/batch. Santri yang tidak muncul di exceptions = hadir.

function summarize(roster, exceptions) {
  const byId = new Map(exceptions.map((e) => [e.santri_id, e]));
  const sum = { hadir: 0, sakit: 0, izin: 0, alpha: 0, terlambat: 0 };
  for (const r of roster) {
    const exc = byId.get(r.santri_id);
    const status = exc ? exc.status : 'hadir';
    sum[status]++;
    if (status === 'hadir' && exc && /^terlambat/i.test(exc.keterangan || '')) {
      sum.terlambat++;
    }
  }
  return sum;
}

function toAbsensiBatch({ kelas_id, tanggal, roster, exceptions }) {
  const byId = new Map(exceptions.map((e) => [e.santri_id, e]));
  const items = roster.map((r) => {
    const exc = byId.get(r.santri_id);
    const item = { santri_id: r.santri_id, status: exc ? exc.status : 'hadir' };
    const ket = (exc && exc.keterangan || '').trim();
    if (ket) item.keterangan = ket;
    return item;
  });
  return { kelas_id, tanggal, items };
}

module.exports = { summarize, toAbsensiBatch };
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

```bash
npm test 2>&1 | tail -8
```

Expected: `tests 77`, `pass 77`, `fail 0` (75 − 4 kasus lama yang terganti + 6 kasus baru = net +2).

- [ ] **Step 5: Jalankan seluruh suite sekali lagi untuk memastikan tidak ada regresi lintas modul**

```bash
npm test 2>&1 | tail -10
```

Expected: `tests 77`, `pass 77`, `fail 0`, tanpa warning apa pun di output.

- [ ] **Step 6: Commit**

```bash
git add src/logic/absen.js tests/absen.test.js
git commit -m "feat: absen.js konsumsi exceptions dari parser, buang mesin statusMap tombol"
```

---

## Definition of Done

- [ ] `src/format/keyboard.js`, `src/parsers/callback.js`, dan test-nya sudah dihapus.
- [ ] `src/parsers/waNumber.js`, `src/parsers/command.js`, `src/parsers/pick.js` ada dan teruji.
- [ ] `formatRoster` menerima `statusMap` opsional; keluaran tanpa argumen kedua identik dengan sebelumnya.
- [ ] `parseAttendanceMessage` mengembalikan `santri_id`/`nama`, status kata penuh, dan `T` menghasilkan `hadir` + `"Terlambat <n> Menit"`.
- [ ] `absen.js` tidak lagi punya `initStatus`/`applyStatus`/`setKeterangan`/`STATUS_BY_CODE`/`VALID` — hanya `summarize`/`toAbsensiBatch`, keduanya menerima `exceptions`.
- [ ] `npm test` hijau, 77/77.
- [ ] Tidak ada file di luar `src/`/`tests/` yang berubah.
