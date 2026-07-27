const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../src/parsers/command');

test('with leading slash and one arg', () => {
  assert.deepEqual(parseCommand('/absen 7A'), { cmd: 'absen', args: '7A' });
});

test('without leading slash', () => {
  assert.deepEqual(parseCommand('absen 7A'), { cmd: 'absen', args: '7A' });
});

test('uppercase command normalized to lowercase', () => {
  assert.deepEqual(parseCommand('/ABSEN 7A'), { cmd: 'absen', args: '7A' });
});

test('extra internal whitespace collapsed in args', () => {
  assert.deepEqual(parseCommand('/nilai   tugas   7A'), { cmd: 'nilai', args: 'tugas 7A' });
});

test('multi-word args preserved as one string', () => {
  assert.deepEqual(parseCommand('/nilai tugas 7A matematika'),
    { cmd: 'nilai', args: 'tugas 7A matematika' });
});

test('command with no args', () => {
  assert.deepEqual(parseCommand('/menu'), { cmd: 'menu', args: '' });
});

test('command with no args and no slash', () => {
  assert.deepEqual(parseCommand('batal'), { cmd: 'batal', args: '' });
});

test('empty string yields empty cmd', () => {
  assert.deepEqual(parseCommand(''), { cmd: '', args: '' });
});

test('whitespace-only yields empty cmd', () => {
  assert.deepEqual(parseCommand('   '), { cmd: '', args: '' });
});

test('leading/trailing whitespace trimmed', () => {
  assert.deepEqual(parseCommand('  /absen 7A  '), { cmd: 'absen', args: '7A' });
});
