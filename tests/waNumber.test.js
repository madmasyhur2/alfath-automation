const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeWa } = require('../src/parsers/waNumber');

test('local format with leading 0', () => {
  assert.equal(normalizeWa('081231372105'), '6281231372105');
});

test('international format with +, spaces, dashes', () => {
  assert.equal(normalizeWa('+62 812-3137-2105'), '6281231372105');
});

test('WAHA JID suffix', () => {
  assert.equal(normalizeWa('6281231372105@c.us'), '6281231372105');
});

test('WAHA JID with multi-device suffix', () => {
  assert.equal(normalizeWa('6281231372105:12@c.us'), '6281231372105');
});

test('colon suffix with no @ at all', () => {
  assert.equal(normalizeWa('6281231372105:5'), '6281231372105');
});

test('bare number without leading 0', () => {
  assert.equal(normalizeWa('81231372105'), '6281231372105');
});

test('surrounding whitespace', () => {
  assert.equal(normalizeWa('  081231372105  '), '6281231372105');
});

test('parenthesized area-code style spacing', () => {
  assert.equal(normalizeWa('(0812) 3137 2105'), '6281231372105');
});

test('already-62 prefix left alone', () => {
  assert.equal(normalizeWa('6281231372105'), '6281231372105');
});

test('empty or whitespace-only yields null', () => {
  assert.equal(normalizeWa(''), null);
  assert.equal(normalizeWa('   '), null);
});

test('non-numeric text yields null', () => {
  assert.equal(normalizeWa('abc'), null);
});

test('too short yields null', () => {
  assert.equal(normalizeWa('62812'), null);
});

test('group JID yields null', () => {
  assert.equal(normalizeWa('120363123456789012@g.us'), null);
});

test('too long yields null', () => {
  assert.equal(normalizeWa('12345678901234567890'), null);
});

test('double country-code typo yields null', () => {
  assert.equal(normalizeWa('+62 0812-3137-2105'), null);
});

test('landline-shaped number yields null', () => {
  assert.equal(normalizeWa('021-5551234'), null);
});
