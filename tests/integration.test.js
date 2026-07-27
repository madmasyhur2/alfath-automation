// Integration test: pins the handoff between src/parsers/attendance.js
// (parseAttendanceMessage) and src/logic/absen.js (summarize /
// toAbsensiBatch). Uses REAL parser output as input to the downstream
// functions instead of hand-written fixtures, so a regression like renaming
// the "Terlambat" keterangan prefix in one file without updating the other
// (summarize's /^terlambat/i detector) would show up here as a wrong
// terlambat count, not just as a diff inside a single file's own tests.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAttendanceMessage } = require('../src/parsers/attendance');
const { summarize, toAbsensiBatch } = require('../src/logic/absen');

const roster = [
  { idx: 1, santri_id: 101, nama: 'Adi Nugroho' },
  { idx: 2, santri_id: 102, nama: 'Budi Santoso' },
  { idx: 3, santri_id: 103, nama: 'Citra Dewi' },
  { idx: 4, santri_id: 104, nama: 'Dedi Wijaya' },
];

test('integration: "nihil" -> everyone hadir end-to-end', () => {
  const parsed = parseAttendanceMessage('nihil', roster);
  assert.equal(parsed.allPresent, true);
  assert.deepEqual(parsed.exceptions, []);
  assert.deepEqual(parsed.errors, []);

  const sum = summarize(roster, parsed.exceptions);
  assert.deepEqual(sum, { hadir: 4, sakit: 0, izin: 0, alpha: 0, terlambat: 0 });

  const batch = toAbsensiBatch({
    kelas_id: 7,
    tanggal: '2026-07-27',
    roster,
    exceptions: parsed.exceptions,
  });
  assert.deepEqual(batch.items, [
    { santri_id: 101, status: 'hadir' },
    { santri_id: 102, status: 'hadir' },
    { santri_id: 103, status: 'hadir' },
    { santri_id: 104, status: 'hadir' },
  ]);
  for (const item of batch.items) {
    assert.equal('keterangan' in item, false);
  }
});

test('integration: T-only message end-to-end (late arrival)', () => {
  const parsed = parseAttendanceMessage('2 T 15', roster);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.exceptions.length, 1);

  const sum = summarize(roster, parsed.exceptions);
  // The terlambat count comes from summarize's own /^terlambat/i check
  // applied to the parser's real keterangan output, not a re-implementation
  // of the parser's string formatting.
  assert.equal(sum.terlambat, 1);
  assert.deepEqual(sum, { hadir: 4, sakit: 0, izin: 0, alpha: 0, terlambat: 1 });

  const batch = toAbsensiBatch({
    kelas_id: 7,
    tanggal: '2026-07-27',
    roster,
    exceptions: parsed.exceptions,
  });
  const item = batch.items.find((i) => i.santri_id === 102);
  assert.deepEqual(item, { santri_id: 102, status: 'hadir', keterangan: 'Terlambat 15 Menit' });
});

test('integration: mixed T/S/A message plus one untouched student end-to-end', () => {
  const text = '1 T 10\n2 S demam\n4 A';
  const parsed = parseAttendanceMessage(text, roster);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.exceptions.length, 3);

  const sum = summarize(roster, parsed.exceptions);
  assert.deepEqual(sum, { hadir: 2, sakit: 1, izin: 0, alpha: 1, terlambat: 1 });

  const batch = toAbsensiBatch({
    kelas_id: 7,
    tanggal: '2026-07-27',
    roster,
    exceptions: parsed.exceptions,
  });
  assert.deepEqual(batch.items, [
    { santri_id: 101, status: 'hadir', keterangan: 'Terlambat 10 Menit' },
    { santri_id: 102, status: 'sakit', keterangan: 'demam' },
    { santri_id: 103, status: 'hadir' },
    { santri_id: 104, status: 'alpha' },
  ]);
  assert.equal('keterangan' in batch.items[2], false);
});
