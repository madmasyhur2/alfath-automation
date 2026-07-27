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
