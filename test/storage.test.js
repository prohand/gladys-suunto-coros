import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFileStorage } from '../src/storage.js';

test('the state round-trips through a private JSON file', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'suunto-coros-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const storage = createFileStorage(dir);
  assert.deepEqual(await storage.load(), {}, 'a missing file starts empty');
  await storage.save({ accounts: { coros: { seen: ['a'] } } });
  assert.deepEqual(await storage.load(), { accounts: { coros: { seen: ['a'] } } });
  const { mode } = await stat(path.join(dir, 'state.json'));
  assert.equal(mode & 0o077, 0, 'readable by the integration only');
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8')), {
    accounts: { coros: { seen: ['a'] } },
  });
});

test('a corrupt file starts empty, an unwritable directory is not fatal', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'suunto-coros-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, 'state.json'), '{not json');
  assert.deepEqual(await createFileStorage(dir).load(), {});

  // A file where the directory should be: every write fails.
  const blocked = path.join(dir, 'state.json', 'nested');
  await createFileStorage(blocked).save({ a: 1 });
});
