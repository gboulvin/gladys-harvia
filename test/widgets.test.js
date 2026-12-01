import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { HarviaClient } from '../src/harvia/client.js';
import { createHub } from '../src/devices/index.js';
import { SAUNA_STATUS_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { normalizeConfig } from '../src/config.js';
import { createFakeCloud } from './fakeCloud.js';

const widget = WIDGETS[SAUNA_STATUS_WIDGET];

async function setup() {
  const cloud = createFakeCloud();
  const gladys = createFakeGladys();
  const hub = createHub(gladys, {
    createClient: (credentials) => new HarviaClient({ ...credentials, fetch: cloud.fetch }),
  });
  hub.configure(normalizeConfig({ username: 'me@example.com', password: 'p4ss' }));
  await hub.refreshAll();
  return { cloud, gladys, hub };
}

const getContent = (gladys, hub) =>
  widget.get(gladys, { settings: {}, language: 'en', units: 'metric', hub });

test('the content is valid, even before the first poll', async () => {
  const gladys = createFakeGladys();
  const hub = createHub(gladys);
  assert.deepEqual(validateWidgetContent(await getContent(gladys, hub)), []);
});

test('the content shows each sauna, with a live temperature tile and a start button', async () => {
  const { gladys, hub } = await setup();
  const content = await getContent(gladys, hub);
  assert.deepEqual(validateWidgetContent(content), []);
  const tile = content.components.find((c) => c.device_feature);
  assert.equal(tile.device_feature, `${gladys.externalIds('sauna', 'SAUNA-1').device}:temperature`);
  const button = content.components.find((c) => c.type === 'button');
  assert.equal(button.action.key, 'start');
});

test('the button actions start and stop the sauna and answer a short toast', async () => {
  const { cloud, gladys, hub } = await setup();
  const params = { device: gladys.externalIds('sauna', 'SAUNA-1').device };
  for (const actionKey of ['start', 'stop']) {
    const message = await widget.action(gladys, { actionKey, params, hub });
    assert.ok(message.en && message.en.length <= 200);
  }
  assert.deepEqual(
    cloud.commands.map((c) => c.change),
    [{ active: 1 }, { active: 0 }],
  );
  const content = await getContent(gladys, hub);
  assert.equal(content.components.find((c) => c.type === 'button').action.key, 'start');
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { gladys, hub } = await setup();
  const params = { device: gladys.externalIds('sauna', 'SAUNA-1').device };
  await assert.rejects(
    widget.action(gladys, { actionKey: 'x', params, hub }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
