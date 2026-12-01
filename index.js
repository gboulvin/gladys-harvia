// -----------------------------------------------------------------------------
// Entry point of the Harvia external integration.
//
// Role of this file: wire the SDK to the device catalog (src/devices/). It holds
// NO hardware logic: all the control "work" lives in the device modules. This
// file only:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects and publishes the discovered devices.
//
// Environment variables provided by the Gladys supervisor to the container:
//   - GLADYS_HOST_API_URL         (host API URL)
//   - GLADYS_INTEGRATION_TOKEN    (integration-scoped JWT)
//   - GLADYS_INTEGRATION_SELECTOR (integration identifier)
// The SDK reads them automatically: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { createHub } from './src/devices/index.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();
const hub = createHub(gladys);

// Current configuration (hot-reloaded via onConfigUpdated).
let config = normalizeConfig();

// Discovery: Gladys asks for the list of devices (the saunas of the account).
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing discovered saunas');
  await gladys.publishDiscoveredDevices(await hub.discover());
});

// Command: the user acts on a controllable feature.
gladys.onSetValue(async (device, feature, value) => {
  logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
  await hub.setValue(device, feature, value);
});

// Polling: Gladys asks to refresh a device (at most once a minute).
gladys.onPoll(async (device) => {
  if (await hub.poll(device)) {
    refreshWidgets(gladys);
  }
});

// Manifest action: the "Test the connection" button of the Configuration screen.
gladys.onAction('test_connection', async () => {
  try {
    const count = await hub.testConnection();
    return {
      en: `Connected to MyHarvia: ${count} sauna(s) found.`,
      fr: `Connecté à MyHarvia : ${count} sauna(s) trouvé(s).`,
      de: `Mit MyHarvia verbunden: ${count} Sauna(s) gefunden.`,
      es: `Conectado a MyHarvia: ${count} sauna(s) encontrada(s).`,
    };
  } catch (err) {
    logger.warn(`Connection test failed: ${err.message}`);
    return {
      en: 'Connection failed: check your MyHarvia login and password.',
      fr: 'Connexion impossible : vérifiez votre identifiant et votre mot de passe MyHarvia.',
      de: 'Verbindung fehlgeschlagen: Prüfen Sie Ihre MyHarvia-Zugangsdaten.',
      es: 'Conexión fallida: compruebe su usuario y contraseña de MyHarvia.',
    };
  }
});

// Scene actions declared in the manifest `scene_actions`. Scene TRIGGERS need
// no handler: the hub fires them with publishSceneEvent.
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(gladys, { fields, hub }));
}

// Dashboard widgets declared in the manifest `widgets`.
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(gladys, { ...request, hub }));
  gladys.onWidgetAction(widgetKey, async (actionKey, params) => {
    const message = await widget.action(gladys, { actionKey, params, hub });
    return message;
  });
}

// Configuration updated by the user.
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  config = normalizeConfig(newConfig);
  hub.configure(config);
  await reportConnection();
  refreshWidgets(gladys);
});

// Connection lifecycle (the SDK logs the WebSocket itself).
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    hub.configure(config);
    await reportConnection();
    refreshWidgets(gladys);
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
  }
});

// Application-level status shown in the Configuration screen: the integration
// can be RUNNING and still unable to reach MyHarvia (no or wrong login).
async function reportConnection() {
  if (!hub.isConfigured()) {
    await gladys.setConnectionStatus(false, {
      en: 'Fill in your MyHarvia login and password.',
      fr: 'Renseignez votre identifiant et votre mot de passe MyHarvia.',
      de: 'Geben Sie Ihre MyHarvia-Zugangsdaten ein.',
      es: 'Introduzca su usuario y contraseña de MyHarvia.',
    });
    return;
  }
  try {
    await hub.testConnection();
    await gladys.setConnectionStatus(true);
  } catch (err) {
    logger.warn(`MyHarvia connection failed: ${err.message}`);
    await gladys.setConnectionStatus(false, {
      en: 'MyHarvia refused the connection, check your login and password.',
      fr: 'MyHarvia a refusé la connexion, vérifiez identifiant et mot de passe.',
      de: 'MyHarvia hat die Verbindung abgelehnt, prüfen Sie die Zugangsdaten.',
      es: 'MyHarvia rechazó la conexión, compruebe usuario y contraseña.',
    });
  }
}

// Graceful shutdown: the SDK disconnects cleanly and exits with code 0.
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

logger.info('Starting the Harvia integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
