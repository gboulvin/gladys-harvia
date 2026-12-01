// -----------------------------------------------------------------------------
// The sauna hub: everything the entry point needs to drive the MyHarvia cloud.
//
//   - discover()          the saunas of the account, as discovery payloads;
//   - poll() / setValue() read and command ONE sauna (src/devices/sauna.js);
//   - startSauna() / stopSauna() shared by the scene actions and the widget;
//   - snapshot()          the last readings, for the dashboard widget.
//
// Scene triggers are fired here, on the TRANSITIONS seen between two polls
// (never one per poll: the core admits 300 events a minute).
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES, createLogger } from '@gladysassistant/integration-sdk';
import { HarviaClient } from '../harvia/client.js';
import {
  FEATURE,
  TARGET_MAX,
  TARGET_MIN,
  buildDevice,
  readingFrom,
  saunaIdFromExternalId,
  statesFrom,
} from './sauna.js';

const logger = createLogger({ name: 'devices' });

// Scene trigger keys, as declared in the manifest `scene_triggers`.
export const TRIGGER = {
  STARTED: 'sauna_started',
  READY: 'sauna_ready',
  STOPPED: 'sauna_stopped',
};
export const SCENE_TRIGGER_KEYS = Object.values(TRIGGER);

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 300 s interval does not slip to 360 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;
const POWER_HEARTBEAT_MS = 30 * 60 * 1000;

export const clampTarget = (value) => Math.min(TARGET_MAX, Math.max(TARGET_MIN, Math.round(value)));

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {{ createClient?: (credentials: { username: string, password: string }) => object }} [options]
 */
export function createHub(
  gladys,
  { createClient = (credentials) => new HarviaClient(credentials) } = {},
) {
  let client = null;
  let credentials = '';
  let pollFrequency = 120;
  const readings = new Map(); // sauna id -> last reading
  const lastReads = new Map(); // sauna id -> time of the last cloud read

  const requireClient = () => {
    if (!client) {
      throw new Error('Fill in your MyHarvia login and password in the configuration first.');
    }
    return client;
  };

  async function publish(saunaId, reading, heartbeat = true) {
    await gladys.publishChangedStates(
      statesFrom(gladys, saunaId, reading),
      heartbeat ? { heartbeat: POWER_HEARTBEAT_MS } : undefined,
    );
  }

  // One event per TRANSITION, flat `data`: `device` is the filter of the
  // trigger fields, the rest are the scene variables.
  async function fireTransitions(saunaId, before, after) {
    if (!before) {
      return; // first reading: nothing to compare with
    }
    const data = {
      device: gladys.externalIds('sauna', saunaId).device,
      temperature: after.temperature ?? null,
      target_temperature: after.target ?? null,
    };
    const events = [];
    if (before.active === false && after.active === true) events.push(TRIGGER.STARTED);
    if (before.active === true && after.active === false) events.push(TRIGGER.STOPPED);
    if (after.active !== false && before.ready === false && after.ready === true) {
      events.push(TRIGGER.READY);
    }
    for (const key of events) {
      await gladys.publishSceneEvent(key, data);
    }
  }

  async function read(saunaId) {
    const api = requireClient();
    const [state, telemetry] = await Promise.all([
      api.getState(saunaId),
      api.getTelemetry(saunaId).catch((err) => {
        // Telemetry is best effort: the state alone still tells on/off.
        logger.warn(`No telemetry for ${saunaId}: ${err.message}`);
        return {};
      }),
    ]);
    return readingFrom(state, telemetry);
  }

  const remember = (saunaId, patch) => {
    const merged = { ...readings.get(saunaId), ...patch };
    readings.set(saunaId, merged);
    return merged;
  };

  const hub = {
    /** (Re)build the cloud client when the login changed. */
    configure(config) {
      pollFrequency = config.poll_frequency;
      const username = String(config.username ?? '').trim();
      const password = String(config.password ?? '');
      const next = `${username}\u0000${password}`;
      if (next === credentials) {
        return;
      }
      credentials = next;
      readings.clear();
      lastReads.clear();
      client = username && password ? createClient({ username, password }) : null;
    },

    isConfigured: () => client !== null,

    /** The discovery payloads of the saunas of the account. */
    async discover() {
      const saunas = await requireClient().listDevices();
      return saunas.map(({ id, name }) => buildDevice(gladys, id, name));
    },

    /** Log in and count the saunas: the "Test the connection" action. */
    async testConnection() {
      const api = requireClient();
      await api.login();
      return (await api.listDevices()).length;
    },

    /**
     * Read one sauna and publish it, at the interval the user chose. Gladys
     * polls at most once a minute: slower intervals skip polls. Resolves
     * `false` when the poll was skipped.
     */
    async poll(device) {
      const saunaId = saunaIdFromExternalId(device.external_id);
      if (!saunaId) {
        return false;
      }
      const now = Date.now();
      const lastRead = lastReads.get(saunaId);
      if (lastRead !== undefined && now - lastRead < pollFrequency * 1000 - POLL_TOLERANCE_MS) {
        return false;
      }
      const reading = await read(saunaId);
      lastReads.set(saunaId, now);
      const before = readings.get(saunaId);
      readings.set(saunaId, reading);
      await publish(saunaId, reading);
      await fireTransitions(saunaId, before, reading);
      return true;
    },

    /** The user acted on a feature of the device. */
    async setValue(device, feature, value) {
      const saunaId = saunaIdFromExternalId(device.external_id);
      const key = feature.external_id.split(':').pop();
      if (key === FEATURE.POWER) {
        await hub.setActive(saunaId, value === 1);
      } else if (key === FEATURE.LIGHT) {
        await requireClient().setState(saunaId, { light: value === 1 ? 1 : 0 });
        await publish(saunaId, remember(saunaId, { light: value === 1 }), false);
      } else if (key === FEATURE.TARGET) {
        const target = clampTarget(value);
        await requireClient().setState(saunaId, { targetTemp: target });
        await publish(saunaId, remember(saunaId, { target }), false);
      } else {
        throw new Error(`The feature ${key} is read-only`);
      }
    },

    async setActive(saunaId, active) {
      await requireClient().setState(saunaId, { active: active ? 1 : 0 });
      await publish(saunaId, remember(saunaId, { active }), false);
    },

    /** Heat the sauna, optionally to a target (°C) for a duration (minutes). */
    async startSauna(saunaId, { temperature, duration } = {}) {
      const payload = { active: 1 };
      if (Number.isFinite(temperature)) payload.targetTemp = clampTarget(temperature);
      if (Number.isFinite(duration) && duration > 0) payload.onTime = Math.round(duration);
      await requireClient().setState(saunaId, payload);
      return publish(
        saunaId,
        remember(saunaId, {
          active: true,
          ...(payload.targetTemp !== undefined && { target: payload.targetTemp }),
        }),
        false,
      );
    },

    stopSauna: (saunaId) => hub.setActive(saunaId, false),

    /** Last readings by sauna id (an empty map until the first poll). */
    snapshot: () => new Map(readings),

    /** Refresh every sauna of the account now (widget and scene refreshes). */
    async refreshAll() {
      for (const { id } of await requireClient().listDevices()) {
        const reading = await read(id);
        const before = readings.get(id);
        readings.set(id, reading);
        lastReads.set(id, Date.now());
        await publish(id, reading);
        await fireTransitions(id, before, reading);
      }
    },
  };
  return hub;
}
