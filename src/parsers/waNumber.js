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
