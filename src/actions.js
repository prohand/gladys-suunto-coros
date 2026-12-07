// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (manifest
// `actions`), registered by index.js with `gladys.onAction(key, ...)`. The
// resolved message is shown under the button.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'actions' });

export const ACTIONS = {
  // Sync every account now and describe it: name, workouts read, last one,
  // or the reason it fails (and, for Suunto, the redirect URI to register).
  async test_connection(service) {
    logger.info('Action test_connection');
    return service.testConnection();
  },
};
