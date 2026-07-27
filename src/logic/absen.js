// src/logic/absen.js
// Menggabungkan daftar pengecualian dari parseAttendanceMessage (src/parsers/
// attendance.js) dengan roster lengkap, untuk ringkasan dan body POST
// /absensi/batch. Santri yang tidak muncul di exceptions = hadir.

function summarize(roster, exceptions) {
  const byId = new Map(exceptions.map((e) => [String(e.santri_id), e]));
  const sum = { hadir: 0, sakit: 0, izin: 0, alpha: 0, terlambat: 0 };
  for (const r of roster) {
    const exc = byId.get(String(r.santri_id));
    const status = exc ? exc.status : 'hadir';
    sum[status]++;
    if (status === 'hadir' && exc && /^terlambat/i.test(exc.keterangan || '')) {
      sum.terlambat++;
    }
  }
  return sum;
}

// Safety invariant (see design spec): callers must only invoke this once the
// parser's `errors` array is empty (i.e. after checking `errors.length === 0`
// on the parseAttendanceMessage result). Building a batch from `exceptions`
// while errors are still present risks silently marking a student as the
// wrong status (or defaulting them to hadir) instead of surfacing the typo'd
// roster number to the operator.
function toAbsensiBatch({ kelas_id, tanggal, roster, exceptions }) {
  const byId = new Map(exceptions.map((e) => [String(e.santri_id), e]));
  const items = roster.map((r) => {
    const exc = byId.get(String(r.santri_id));
    const item = { santri_id: r.santri_id, status: exc ? exc.status : 'hadir' };
    const ket = (exc && exc.keterangan || '').trim();
    if (ket) item.keterangan = ket;
    return item;
  });
  return { kelas_id, tanggal, items };
}

module.exports = { summarize, toAbsensiBatch };
