// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`): operations a scene author places in
// a scene. `fields` arrive RESOLVED (scene variables substituted, defaults
// applied, validated by the core); a `"source": "devices"` field is the chosen
// device external_id. Resolve the declared `outputs` (scalars only). Throwing
// fails THIS action only. index.js registers each entry with onSceneAction.
//
// Scene TRIGGERS are the other direction: see src/devices/index.js.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { saunaIdFromExternalId } from './devices/sauna.js';

const logger = createLogger({ name: 'scenes' });

function saunaOf(fields) {
  const saunaId = saunaIdFromExternalId(String(fields.device ?? ''));
  if (!saunaId) {
    throw new Error('Choose a Harvia sauna.');
  }
  return saunaId;
}

export const SCENE_ACTIONS = {
  async start_sauna(gladys, { fields, hub }) {
    logger.info(`Scene action start_sauna <- ${fields.device}`);
    await hub.startSauna(saunaOf(fields), {
      temperature: fields.temperature === undefined ? undefined : Number(fields.temperature),
      duration: fields.duration === undefined ? undefined : Number(fields.duration),
    });
    return { active: true };
  },

  async stop_sauna(gladys, { fields, hub }) {
    logger.info(`Scene action stop_sauna <- ${fields.device}`);
    await hub.stopSauna(saunaOf(fields));
    return { active: false };
  },
};
