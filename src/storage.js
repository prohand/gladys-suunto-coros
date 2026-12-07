// -----------------------------------------------------------------------------
// Persistent state, in one JSON file under /data (the only writable volume of
// the container: the rootfs is read-only).
//
// What lives there: the identity of each account (so its device is published
// with the same external_id even while the cloud is down), the workouts already
// seen (so a restart does not fire `new_workout` again), and the COROS session
// token (COROS keeps a single session per account: logging in at every restart
// would sign the user out of the Training Hub website each time).
//
// A missing or unreadable file starts empty; a failed write is logged, never
// fatal: the integration keeps working from memory.
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'storage' });

export const DEFAULT_DATA_DIR = '/data';

/** File-backed store. `dir` defaults to GLADYS_DATA_DIR, then /data. */
export function createFileStorage(dir = process.env.GLADYS_DATA_DIR || DEFAULT_DATA_DIR) {
  const file = path.join(dir, 'state.json');
  return {
    async load() {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch (err) {
        if (err.code !== 'ENOENT') {
          logger.warn(`Cannot read ${file}, starting from an empty state: ${err.message}`);
        }
        return {};
      }
    },
    async save(state) {
      try {
        await mkdir(dir, { recursive: true });
        // Write then rename: a crash mid-write never leaves a truncated file.
        const tmp = `${file}.tmp`;
        await writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
        await rename(tmp, file);
      } catch (err) {
        logger.warn(`Cannot write ${file}: ${err.message}`);
      }
    },
  };
}

/** In-memory store, for the tests. */
export function createMemoryStorage(initial = {}) {
  let state = structuredClone(initial);
  return {
    async load() {
      return structuredClone(state);
    },
    async save(next) {
      state = structuredClone(next);
    },
    get state() {
      return state;
    },
  };
}
