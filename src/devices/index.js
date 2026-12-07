// -----------------------------------------------------------------------------
// Device registry.
//
// This integration has a single device type, the sports watch account
// (src/devices/watch.js): one device per connected account. The devices are
// built from the accounts at runtime, since their external_id comes from the
// cloud (the account id).
// -----------------------------------------------------------------------------

import { buildWatchDevice, watchIds } from './watch.js';

/** Discovery payload: one device per account whose identity is known. */
export function buildDiscoveredDevices(gladys, accounts) {
  return accounts
    .filter((account) => account.identity)
    .map((account) => buildWatchDevice(gladys, account));
}

/** The account behind a device external_id (onPoll, scene and widget fields). */
export function findAccountByDevice(gladys, accounts, externalId) {
  return accounts.find((account) => watchIds(gladys, account)?.device === externalId);
}
