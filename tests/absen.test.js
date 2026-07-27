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

test('summarize: matches when exception santri_id is a numeric string', () => {
  const exceptions = [
    { santri_id: '11', status: 'sakit', keterangan: 'demam' },
  ];
  assert.deepEqual(summarize(roster, exceptions),
    { hadir: 2, sakit: 1, izin: 0, alpha: 0, terlambat: 0 });
});

test('toAbsensiBatch: matches when exception santri_id is a numeric string', () => {
  const exceptions = [
    { santri_id: '11', status: 'sakit', keterangan: '' },
  ];
  const batch = toAbsensiBatch({ kelas_id: 3, tanggal: '2026-06-17', roster, exceptions });
  assert.deepEqual(batch.items, [
    { santri_id: 10, status: 'hadir' },
    { santri_id: 11, status: 'sakit' },
    { santri_id: 12, status: 'hadir' },
  ]);
});
