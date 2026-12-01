import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { HarviaClient } from '../src/harvia/client.js';
import { TRIGGER, createHub } from '../src/devices/index.js';
import { buildDevice, readingFrom, saunaIdFromExternalId } from '../src/devices/sauna.js';
import { normalizeConfig } from '../src/config.js';
import { createFakeCloud } from './fakeCloud.js';

const LOGIN = { username: 'me@example.com', password: 'p4ss' };

function setup(overrides = {}) {
  const cloud = createFakeCloud();
  const gladys = createFakeGladys();
  const hub = createHub(gladys, {
    createClient: (credentials) => new HarviaClient({ ...credentials, fetch: cloud.fetch }),
  });
  hub.configure(normalizeConfig({ ...LOGIN, poll_frequency: 60, ...overrides }));
  return { cloud, gladys, hub };
}

test('the external id keeps the cloud id, and it can be read back', () => {
  const gladys = createFakeGladys();
  const device = buildDevice(gladys, 'ABC-123');
  assert.equal(saunaIdFromExternalId(device.external_id), 'ABC-123');
  assert.equal(saunaIdFromExternalId('ext:other:plug:1'), null);
});

test('every feature carries the columns Gladys needs to create it', () => {
  const device = buildDevice(createFakeGladys(), 'ABC-123');
  for (const feature of device.features) {
    for (const column of ['name', 'min', 'max', 'read_only', 'has_feedback']) {
      assert.notEqual(feature[column], undefined, `${feature.external_id}: ${column}`);
    }
    assert.ok(feature.min <= feature.max, `${feature.external_id}: min <= max`);
  }
});

test('Gladys accepts the discovery payload built from the cloud', async () => {
  const { gladys, hub } = setup();
  await gladys.publishDiscoveredDevices(await hub.discover());
  assert.equal(gladys.fake.discoveredDevices.length, 1);
});

test('discovery without a login explains what to do', async () => {
  const { hub } = setup({ username: '', password: '' });
  assert.equal(hub.isConfigured(), false);
  await assert.rejects(hub.discover(), /login and password/);
});

test('readingFrom decodes the status bits and ignores what the cloud did not send', () => {
  const reading = readingFrom(
    { active: 1, light: { on: 1 }, targetTemp: 80, statusCodes: String((1 << 5) | (1 << 1)) },
    { temperature: 63.5 },
  );
  assert.deepEqual(reading, {
    active: true,
    light: true,
    temperature: 63.5,
    target: 80,
    ready: true,
    door: true,
  });
  const empty = readingFrom({}, {});
  assert.ok(Object.values(empty).every((value) => value === undefined));
});

test('a poll publishes the states of the sauna', async () => {
  const { cloud, gladys, hub } = setup();
  const [device] = await hub.discover();
  cloud.reported['SAUNA-1'].active = 1;
  assert.equal(await hub.poll(device), true);
  const id = (key) => `${device.external_id}:${key}`;
  assert.equal(gladys.fake.lastState(id('power')), 1);
  assert.equal(gladys.fake.lastState(id('temperature')), 21);
  assert.equal(gladys.fake.lastState(id('target-temperature')), 70);
  assert.equal(gladys.fake.lastState(id('door')), 0);
});

test('a poll before the configured interval is skipped', async () => {
  const { gladys, hub } = setup({ poll_frequency: 600 });
  const [device] = await hub.discover();
  assert.equal(await hub.poll(device), true);
  assert.equal(await hub.poll(device), false);
  assert.equal(gladys.fake.states.length > 0, true);
});

test('transitions fire one scene event each, none on the first reading', async () => {
  const { cloud, gladys, hub } = setup();
  const [device] = await hub.discover();
  const poll = async (change) => {
    Object.assign(cloud.reported['SAUNA-1'], change);
    // refreshAll reads now, whatever the polling interval.
    await hub.refreshAll();
  };
  await poll({ active: 1 });
  assert.equal(gladys.fake.sceneEvents.length, 0, 'first reading: nothing to compare with');
  await poll({ active: 1, statusCodes: '0' });
  await poll({ statusCodes: String(1 << 5) });
  await poll({ statusCodes: String(1 << 5) });
  await poll({ active: 0, statusCodes: '0' });
  await poll({ active: 1 });
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.key),
    [TRIGGER.READY, TRIGGER.STOPPED, TRIGGER.STARTED],
  );
  const [ready] = gladys.fake.sceneEvents;
  assert.equal(ready.data.device, device.external_id);
  assert.equal(ready.data.temperature, 21);
  assert.equal(ready.data.target_temperature, 70);
});

test('commands reach the cloud and the state is published back', async () => {
  const { cloud, gladys, hub } = setup();
  const [device] = await hub.discover();
  const feature = (key) => device.features.find((f) => f.external_id.endsWith(`:${key}`));
  await hub.setValue(device, feature('power'), 1);
  await hub.setValue(device, feature('light'), 1);
  await hub.setValue(device, feature('target-temperature'), 200);
  assert.deepEqual(
    cloud.commands.map((command) => command.change),
    [{ active: 1 }, { light: 1 }, { targetTemp: 110 }],
  );
  assert.equal(gladys.fake.lastState(`${device.external_id}:target-temperature`), 110);
  await assert.rejects(hub.setValue(device, feature('door'), 1), /read-only/);
});

test('startSauna sends the target and the duration, stopSauna switches off', async () => {
  const { cloud, hub } = setup();
  await hub.startSauna('SAUNA-1', { temperature: 85, duration: 90 });
  await hub.stopSauna('SAUNA-1');
  assert.deepEqual(
    cloud.commands.map((command) => command.change),
    [{ active: 1, targetTemp: 85, onTime: 90 }, { active: 0 }],
  );
});

test('the poll and command handlers work through the fake Gladys', async () => {
  const { gladys, hub } = setup();
  const [device] = await hub.discover();
  gladys.onPoll(async (d) => {
    await hub.poll(d);
  });
  gladys.onSetValue((d, f, v) => hub.setValue(d, f, v));
  const ack = await gladys.fake.setValue(device, device.features[0], 1);
  assert.equal(ack.success, true);
  assert.equal((await gladys.fake.poll(device)).success, true);
});
