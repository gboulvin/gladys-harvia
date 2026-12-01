// -----------------------------------------------------------------------------
// Device type: HARVIA SAUNA (a Xenio WiFi controller of the MyHarvia cloud).
//
// One Gladys device per sauna of the account. The platform id is the id the
// MyHarvia cloud gives the controller, never its label: it is part of the
// external id for ever.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'sauna';

export const FEATURE = {
  POWER: 'power',
  LIGHT: 'light',
  TEMPERATURE: 'temperature',
  TARGET: 'target-temperature',
  READY: 'ready',
  DOOR: 'door',
};

// Range the MyHarvia app offers for the cabin target temperature (°C).
export const TARGET_MIN = 40;
export const TARGET_MAX = 110;

// Bits of the Xenio `statusCodes` field (measured by the community).
const STATUS_DOOR_OPEN = 1 << 1;
const STATUS_TARGET_REACHED = 1 << 5;

/** Device id of the cloud, from a Gladys external id (`ext:<integration>:sauna:<id>`). */
export function saunaIdFromExternalId(externalId) {
  const marker = `:${DEVICE_TYPE}:`;
  const index = externalId.indexOf(marker);
  return index === -1 ? null : externalId.slice(index + marker.length).split(':')[0];
}

const toBool = (value) => {
  if (value && typeof value === 'object') {
    return toBool(value.on);
  }
  return value === true || value === 1 || ['1', 'true', 'on'].includes(String(value).toLowerCase());
};

/**
 * Merge what the cloud reported (state + telemetry) into one flat reading.
 * A value the cloud did not send stays `undefined`: nothing is published.
 */
export function readingFrom(state = {}, telemetry = {}) {
  const status = Number(state.statusCodes ?? telemetry.statusCodes);
  const hasStatus = Number.isFinite(status);
  const temperature = Number(telemetry.temperature ?? state.temperature);
  const target = Number(state.targetTemp);
  return {
    active: 'active' in state ? toBool(state.active) : undefined,
    light: 'light' in state ? toBool(state.light) : undefined,
    temperature: Number.isFinite(temperature) ? temperature : undefined,
    target: Number.isFinite(target) ? target : undefined,
    ready: hasStatus ? (status & STATUS_TARGET_REACHED) !== 0 : undefined,
    door: hasStatus ? (status & STATUS_DOOR_OPEN) !== 0 : undefined,
  };
}

/** The states to publish for a reading (only the known values). */
export function statesFrom(gladys, saunaId, reading) {
  const ids = gladys.externalIds(DEVICE_TYPE, saunaId);
  const wanted = [
    [FEATURE.POWER, reading.active],
    [FEATURE.LIGHT, reading.light],
    [FEATURE.TEMPERATURE, reading.temperature],
    [FEATURE.TARGET, reading.target],
    [FEATURE.READY, reading.ready],
    [FEATURE.DOOR, reading.door],
  ];
  return wanted
    .filter(([, value]) => value !== undefined)
    .map(([feature, value]) => ({
      device_feature_external_id: ids.feature(feature),
      state: typeof value === 'boolean' ? Number(value) : value,
    }));
}

/** The discovery payload of one sauna. */
export function buildDevice(gladys, saunaId, label) {
  const ids = gladys.externalIds(DEVICE_TYPE, saunaId);
  const binary = (key, name, category, type, readOnly) => ({
    name,
    external_id: ids.feature(key),
    category,
    type,
    min: 0,
    max: 1,
    read_only: readOnly,
    has_feedback: !readOnly,
    keep_history: true,
  });
  return {
    name: label ?? `Harvia sauna ${saunaId}`,
    external_id: ids.device,
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features: [
      binary(
        FEATURE.POWER,
        'Sauna on/off',
        DEVICE_FEATURE_CATEGORIES.SWITCH,
        DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        false,
      ),
      binary(
        FEATURE.LIGHT,
        'Sauna light',
        DEVICE_FEATURE_CATEGORIES.LIGHT,
        DEVICE_FEATURE_TYPES.LIGHT.BINARY,
        false,
      ),
      {
        name: 'Cabin temperature',
        external_id: ids.feature(FEATURE.TEMPERATURE),
        category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.CELSIUS,
        min: 0,
        max: 150,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Target temperature',
        external_id: ids.feature(FEATURE.TARGET),
        category: DEVICE_FEATURE_CATEGORIES.THERMOSTAT,
        type: DEVICE_FEATURE_TYPES.THERMOSTAT.TARGET_TEMPERATURE,
        unit: DEVICE_FEATURE_UNITS.CELSIUS,
        min: TARGET_MIN,
        max: TARGET_MAX,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
      binary(
        FEATURE.READY,
        'Target temperature reached',
        DEVICE_FEATURE_CATEGORIES.SWITCH,
        DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        true,
      ),
      binary(
        FEATURE.DOOR,
        'Door open',
        DEVICE_FEATURE_CATEGORIES.OPENING_SENSOR,
        DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        true,
      ),
    ],
  };
}
