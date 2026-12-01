// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`): the state of the saunas at a glance,
// with start / stop shortcuts. The content comes from the last readings the
// hub keeps in memory: the widget never calls the cloud itself.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  WIDGET_COLORS,
  createLogger,
} from '@gladysassistant/integration-sdk';
import { buildDevice, saunaIdFromExternalId } from './devices/sauna.js';

const logger = createLogger({ name: 'widgets' });

export const SAUNA_STATUS_WIDGET = 'sauna_status';

// Keys of the `button` actions of the content.
const ACTIONS = { START: 'start', STOP: 'stop' };

// The content budget of the core: a handful of saunas is plenty.
const MAX_SAUNAS = 3;

const STATE_TEXT = {
  heating: { en: 'Heating', fr: 'Chauffe', de: 'Heizt auf', es: 'Calentando' },
  ready: { en: 'Ready', fr: 'Prêt', de: 'Bereit', es: 'Lista' },
  off: { en: 'Off', fr: 'Éteint', de: 'Aus', es: 'Apagada' },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
};

function statusOf(reading) {
  if (reading?.active === undefined) {
    return { value: STATE_TEXT.unknown, color: WIDGET_COLORS.NEUTRAL };
  }
  if (!reading.active) {
    return { value: STATE_TEXT.off, color: WIDGET_COLORS.NEUTRAL };
  }
  return reading.ready
    ? { value: STATE_TEXT.ready, color: WIDGET_COLORS.SUCCESS }
    : { value: STATE_TEXT.heating, color: WIDGET_COLORS.WARNING };
}

export const WIDGETS = {
  [SAUNA_STATUS_WIDGET]: {
    async get(gladys, { hub }) {
      logger.debug(`onWidgetGet <- ${SAUNA_STATUS_WIDGET}`);
      const saunas = [...hub.snapshot()].slice(0, MAX_SAUNAS);
      const components = [];
      for (const [saunaId, reading] of saunas) {
        const device = buildDevice(gladys, saunaId);
        const temperature = device.features.find(
          (f) => f.category === DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
        );
        const params = { device: device.external_id };
        components.push(
          // Device-bound tile: live, follows the published states.
          {
            type: 'value',
            label: { en: 'Cabin', fr: 'Cabine', de: 'Kabine', es: 'Cabina' },
            icon: 'thermometer',
            device_feature: temperature.external_id,
          },
          {
            type: 'status',
            items: [
              {
                label: { en: 'Sauna', fr: 'Sauna', de: 'Sauna', es: 'Sauna' },
                icon: 'flame',
                ...statusOf(reading),
              },
            ],
          },
          {
            type: 'button',
            label: reading.active
              ? { en: 'Stop', fr: 'Arrêter', de: 'Stoppen', es: 'Apagar' }
              : { en: 'Start', fr: 'Démarrer', de: 'Starten', es: 'Encender' },
            icon: 'power',
            style: reading.active ? 'secondary' : 'primary',
            action: { key: reading.active ? ACTIONS.STOP : ACTIONS.START, params },
          },
        );
      }
      if (components.length === 0) {
        components.push({
          type: 'status',
          items: [
            {
              label: { en: 'Sauna', fr: 'Sauna', de: 'Sauna', es: 'Sauna' },
              icon: 'flame',
              ...{ value: STATE_TEXT.unknown, color: WIDGET_COLORS.NEUTRAL },
            },
          ],
        });
      }
      // Computed rows only change with a poll: nudged by index.js, TTL as net.
      return { ttl_seconds: 120, components };
    },

    // Params are declared in the content above, never user input.
    async action(gladys, { actionKey, params, hub }) {
      logger.info(`onWidgetAction <- ${SAUNA_STATUS_WIDGET}.${actionKey}`);
      const saunaId = saunaIdFromExternalId(String(params.device ?? ''));
      if (!saunaId) {
        throw new Error('Unknown sauna');
      }
      if (actionKey === ACTIONS.START) {
        await hub.startSauna(saunaId);
        return {
          en: 'Heating started.',
          fr: 'Chauffe lancée.',
          de: 'Aufheizen gestartet.',
          es: 'Calentamiento iniciado.',
        };
      }
      if (actionKey === ACTIONS.STOP) {
        await hub.stopSauna(saunaId);
        return {
          en: 'Sauna switched off.',
          fr: 'Sauna éteint.',
          de: 'Sauna ausgeschaltet.',
          es: 'Sauna apagada.',
        };
      }
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now instead of waiting
 * for the content TTL (after a poll that changed something, a reconnection...).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
