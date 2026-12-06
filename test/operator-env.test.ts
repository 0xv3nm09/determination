import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadOperatorEnv } from '../src/env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const withTempEnv = (body: (file: string) => void, contents: string): void => {
  const dir = mkdtempSync(path.join(tmpdir(), 'determination-env-'));
  const file = path.join(dir, '.env');
  try {
    writeFileSync(file, contents);
    body(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe('the operator .env loader', () => {
  it('loads a variable from a .env that exists', () => {
    expect(process.env.DETERMINATION_ENV_TEST_A).toBeUndefined();
    withTempEnv(
      (file) => {
        loadOperatorEnv(file);
        expect(process.env.DETERMINATION_ENV_TEST_A).toBe('from-file');
      },
      'DETERMINATION_ENV_TEST_A=from-file\n',
    );
    delete process.env.DETERMINATION_ENV_TEST_A;
  });

  it('does not throw when .env does not exist — inline environment only', () => {
    expect(() => loadOperatorEnv(path.join(tmpdir(), 'determination', 'no-such', '.env'))).not.toThrow();
  });

  it('never lets the file override a variable already in the environment', () => {
    process.env.DETERMINATION_ENV_TEST_B = 'inline';
    try {
      withTempEnv(
        (file) => {
          loadOperatorEnv(file);
          expect(process.env.DETERMINATION_ENV_TEST_B).toBe('inline');
        },
        'DETERMINATION_ENV_TEST_B=from-file\n',
      );
    } finally {
      delete process.env.DETERMINATION_ENV_TEST_B;
    }
  });

  it('is called before any command dispatches in both operator CLIs', () => {
    for (const cli of ['src/tapeout/cli.ts', 'src/anchor/cli.ts']) {
      const text = readFileSync(path.join(here, '..', cli), 'utf8');
      const call = text.indexOf('loadOperatorEnv();');
      const dispatch = text.indexOf("if (command === 'rehearse')");
      expect(call, `${cli} must call loadOperatorEnv()`).toBeGreaterThan(0);
      expect(dispatch, `${cli} must dispatch on command`).toBeGreaterThan(call);
    }
  });
});
