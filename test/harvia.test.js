import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HarviaAuthError, HarviaClient } from '../src/harvia/client.js';
import { cognitoTimestamp, createSrpClient, padHex } from '../src/harvia/srp.js';
import { createFakeCloud } from './fakeCloud.js';

test('padHex keeps the number positive and the length even', () => {
  assert.equal(padHex(0xabn), '00ab');
  assert.equal(padHex(0x7fn), '7f');
  assert.equal(padHex(0x123n), '0123');
});

test('cognitoTimestamp has no padding on the day of the month', () => {
  assert.equal(cognitoTimestamp(new Date('2026-12-01T21:07:22Z')), 'Tue Dec 1 21:07:22 UTC 2026');
});

test('the SRP public value is g^a mod N', () => {
  assert.equal(createSrpClient(1n).A, 2n);
});

test('the SRP login is accepted by a cloud that verifies the proof independently', async () => {
  const cloud = createFakeCloud();
  const client = new HarviaClient({
    username: 'me@example.com',
    password: 'p4ss',
    fetch: cloud.fetch,
  });
  assert.deepEqual(await client.listDevices(), [{ id: 'SAUNA-1' }]);
  assert.equal(cloud.logins, 1);
});

test('a wrong password is a HarviaAuthError', async () => {
  const cloud = createFakeCloud();
  const client = new HarviaClient({
    username: 'me@example.com',
    password: 'nope',
    fetch: cloud.fetch,
  });
  await assert.rejects(client.login(), HarviaAuthError);
});

test('an unknown account is a HarviaAuthError', async () => {
  const cloud = createFakeCloud();
  const client = new HarviaClient({
    username: 'who@example.com',
    password: 'p4ss',
    fetch: cloud.fetch,
  });
  await assert.rejects(client.login(), HarviaAuthError);
});

test('the token is reused, then renewed with the refresh token before it expires', async () => {
  const cloud = createFakeCloud();
  let now = 1_000_000;
  const client = new HarviaClient({
    username: 'me@example.com',
    password: 'p4ss',
    fetch: cloud.fetch,
    now: () => now,
  });
  await client.getState('SAUNA-1');
  await client.getState('SAUNA-1');
  assert.equal(cloud.logins, 1);
  assert.equal(cloud.refreshes, 0);
  now += 3_500_000; // inside the renewal margin of the one hour token
  await client.getState('SAUNA-1');
  assert.equal(cloud.logins, 1, 'no new full login');
  assert.equal(cloud.refreshes, 1);
});

test('state, telemetry and commands go through the GraphQL API', async () => {
  const cloud = createFakeCloud();
  const client = new HarviaClient({
    username: 'me@example.com',
    password: 'p4ss',
    fetch: cloud.fetch,
  });
  assert.equal((await client.getState('SAUNA-1')).targetTemp, 70);
  assert.equal((await client.getTelemetry('SAUNA-1')).temperature, 21);
  await client.setState('SAUNA-1', { active: 1 });
  assert.deepEqual(cloud.commands, [{ deviceId: 'SAUNA-1', change: { active: 1 } }]);
});
