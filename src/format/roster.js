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
