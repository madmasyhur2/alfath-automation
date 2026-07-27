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
