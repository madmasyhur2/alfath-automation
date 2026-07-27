const EXCEPTION_CODES = { S: 'sakit', I: 'izin', A: 'alpha' };
const ALL_PRESENT_WORDS = ['nihil', 'semua hadir', 'hadir semua'];

// Grammar: one line per exception, `<no> <kode> [teks bebas]`, where <no> is
// the roster index (`idx`) and <kode> is one of T/S/I/A (case-insensitive).
// S/I/A produce {status: 'sakit'|'izin'|'alpha', keterangan: <teks bebas>}.
// T is special: it requires a positive integer minute count as the next
// token (`<no> T <menit>`) and always produces {status: 'hadir', keterangan:
// 'Terlambat <menit> Menit'} — T is not its own status, it's hadir with a
// formatted note. Any tokens typed after a valid `<menit>` are silently
// discarded; this is intentional, the keterangan format for late arrivals is
// fixed and not free-form (unlike S/I/A, where the remaining tokens become
// the keterangan verbatim).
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
