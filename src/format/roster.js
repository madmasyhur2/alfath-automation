// src/format/roster.js
const STATUS_LABEL = { sakit: 'Sakit', izin: 'Izin', alpha: 'Alpha' };

// `statusMap` is prefill data (e.g. from `GET /absensi`): a plain object
// keyed by numeric `santri_id` mapping to a status string. It is NOT the
// same shape as src/logic/absen.js's `exceptions` array (a list of
// {santri_id, nama, status, keterangan} objects produced by the attendance
// parser) — the two must not be confused or passed to each other's
// functions.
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
