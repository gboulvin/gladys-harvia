import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps the login and trims the e-mail', () => {
  const config = normalizeConfig({ username: ' me@example.com ', password: 's3cret' });
  assert.equal(config.username, 'me@example.com');
  assert.equal(config.password, 's3cret');
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({ poll_frequency: '600' });
  assert.equal(config.poll_frequency, 600);
});

test('normalizeConfig falls back to the default for an unusable interval', () => {
  assert.equal(normalizeConfig({ poll_frequency: 'abc' }).poll_frequency, 120);
});
