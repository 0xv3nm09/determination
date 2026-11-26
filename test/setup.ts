/**
 * Runs before every test file.
 *
 * Each test file gets its own empty data directory. A test must never read
 * or write the real `data/` store, and must never pick up a real live-circuit
 * or anchor deployment record — tests that need one point these elsewhere.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'determination-test-'));
process.env.DATA_DIR = dir;
process.env.LIVE_CIRCUITS_FILE = path.join(dir, 'no-live-circuits.json');
process.env.ANCHOR_DEPLOYMENT_FILE = path.join(dir, 'no-anchor.json');
delete process.env.ALLOW_REHEARSAL_LIVE;

afterAll(() => rmSync(dir, { recursive: true, force: true }));
