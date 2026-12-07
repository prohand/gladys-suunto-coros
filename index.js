// -----------------------------------------------------------------------------
// Entry point of the Suunto / COROS integration for Gladys.
//
// Role of this file: wire the SDK to the service (src/service.js). It holds no
// cloud logic. It only:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects, then publishes the devices and starts the first sync.
//
// Environment variables provided by the Gladys supervisor to the container:
//   - GLADYS_HOST_API_URL         (host API URL)
//   - GLADYS_INTEGRATION_TOKEN    (integration-scoped JWT)
//   - GLADYS_INTEGRATION_SELECTOR (integration identifier)
// The SDK reads them automatically: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './src/actions.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { createService } from './src/service.js';
import { createFileStorage } from './src/storage.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();
const service = createService({ gladys, storage: createFileStorage() });
const ready = service.init();

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing the account devices');
  await service.publishDevices();
});

// --- Polling: Gladys polls each device once a minute -------------------------
// The service reads the cloud only when the account is due (user interval,
// Suunto quota): the other polls return at once.
gladys.onPoll(async (device) => {
  if (!(await service.poll(device))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- Suunto OAuth2 ("Connect" button of the `suunto_account` field) ---------
gladys.onOAuthAuthorizeUrl((key, redirectUri) => service.oauthAuthorizeUrl(key, redirectUri));
gladys.onOAuthCallback((key, params) => service.oauthCallback(key, params));

// --- Manifest actions: buttons in the Configuration screen -------------------
for (const [actionKey, handler] of Object.entries(ACTIONS)) {
  gladys.onAction(actionKey, (fields) => handler(service, { fields }));
}

// --- Scene actions -----------------------------------------------------------
// The scene TRIGGERS need no handler: the service fires them with
// publishSceneEvent when it syncs.
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(service, { fields }));
}

// --- Dashboard widgets -------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(service, request));
  gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
    widget.action(service, { actionKey, params, settings }),
  );
}

// --- Configuration updated by the user ---------------------------------------
// Also received after the integration stores the Suunto tokens itself
// (setConfig): the service keeps the running clients when their credentials
// did not change, so this echo costs nothing.
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  await ready;
  service.configure(newConfig);
  await service.publishDevices();
  await service.updateConnectionStatus();
  refreshWidgets(gladys);
  // Read the new or changed accounts now (an unchanged one is not due).
  service.syncAll().catch((err) => logger.error('Sync after configuration failed', err));
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    await ready;
    service.configure(await gladys.getConfig());
    // Devices known from a previous run are published at once, even if the
    // cloud is down right now.
    await service.publishDevices();
    await service.updateConnectionStatus();
    refreshWidgets(gladys);
    // The first sync runs in the background: the cloud can take a while.
    service.syncAll().catch((err) => logger.error('Initial sync failed', err));
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Initialisierung fehlgeschlagen, prüfen Sie die Logs der Integration.',
        es: 'La inicialización falló, revise los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Suunto / COROS integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
