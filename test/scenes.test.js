import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { HarviaClient } from '../src/harvia/client.js';
import { createHub } from '../src/devices/index.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { normalizeConfig } from '../src/config.js';
import { createFakeCloud } from './fakeCloud.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

function setup() {
  const cloud = createFakeCloud();
  const gladys = createFakeGladys();
  const hub = createHub(gladys, {
    createClient: (credentials) => new HarviaClient({ ...credentials, fetch: cloud.fetch }),
  });
  hub.configure(normalizeConfig({ username: 'me@example.com', password: 'p4ss' }));
  return { cloud, gladys, hub, device: gladys.externalIds('sauna', 'SAUNA-1').device };
}

test('start_sauna heats the chosen sauna and resolves its declared outputs', async () => {
  const { cloud, gladys, hub, device } = setup();
  const outputs = await SCENE_ACTIONS.start_sauna(gladys, {
    fields: { device, temperature: 90, duration: 60 },
    hub,
  });
  assert.deepEqual(cloud.commands[0].change, { active: 1, targetTemp: 90, onTime: 60 });
  const declared = manifest.scene_actions.find((a) => a.key === 'start_sauna').outputs;
  assert.deepEqual(
    Object.keys(outputs),
    declared.map((o) => o.key),
  );
});

test('stop_sauna switches the chosen sauna off', async () => {
  const { cloud, gladys, hub, device } = setup();
  assert.deepEqual(await SCENE_ACTIONS.stop_sauna(gladys, { fields: { device }, hub }), {
    active: false,
  });
  assert.deepEqual(cloud.commands[0].change, { active: 0 });
});

test('an action without a sauna fails, so the scene logs it', async () => {
  const { gladys, hub } = setup();
  await assert.rejects(
    SCENE_ACTIONS.stop_sauna(gladys, { fields: {}, hub }),
    /Choose a Harvia sauna/,
  );
});

test('the scene actions are reachable through the fake Gladys', async () => {
  const { gladys, hub, device } = setup();
  gladys.onSceneAction('start_sauna', (fields) =>
    SCENE_ACTIONS.start_sauna(gladys, { fields, hub }),
  );
  const ack = await gladys.fake.sceneAction('start_sauna', { device });
  assert.equal(ack.success, true);
});
