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
