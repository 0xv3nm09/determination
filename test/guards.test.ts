import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const text = (...p: string[]) => readFileSync(path.join(src, ...p), 'utf8');

describe('spend guards — nothing signs without meaning to', () => {
  const publicClient = { getChainId: async () => 196 } as never;
  const what = 'a test';
  const confirmEnv = 'DETERMINATION_TEST_CONFIRM';

  it('the rehearsal branch only accepts a node on this machine', async () => {
    const { assertSpendAllowed } = await import('../src/chain/guards.js');
    await expect(
      assertSpendAllowed({ mode: 'rehearsal-fork', rpcUrl: 'https://rpc.xlayer.tech', publicClient, what, confirmEnv }),
    ).rejects.toThrow(/only ever runs against a node on this machine/);
  });

  it('the mainnet branch needs the explicit confirmation, and refuses a local node even with it', async () => {
    const { assertSpendAllowed } = await import('../src/chain/guards.js');
    const run = (rpcUrl: string) => assertSpendAllowed({ mode: 'mainnet', rpcUrl, publicClient, what, confirmEnv });
    delete process.env[confirmEnv];
    await expect(run('https://rpc.xlayer.tech')).rejects.toThrow(new RegExp(`${confirmEnv}=SPEND-OKB-ON-XLAYER-MAINNET`));
    process.env[confirmEnv] = 'yes';
    await expect(run('https://rpc.xlayer.tech')).rejects.toThrow(/SPEND-OKB-ON-XLAYER-MAINNET/);
    process.env[confirmEnv] = 'SPEND-OKB-ON-XLAYER-MAINNET';
    await expect(run('http://127.0.0.1:8546')).rejects.toThrow(/pointed at a local node/);
    await expect(run('https://rpc.xlayer.tech')).resolves.toBeUndefined();
    delete process.env[confirmEnv];
  });

  it('refuses any chain but X Layer, in both modes', async () => {
    const { assertSpendAllowed } = await import('../src/chain/guards.js');
    const otherChain = { getChainId: async () => 1 } as never;
    for (const mode of ['mainnet', 'rehearsal-fork'] as const) {
      await expect(
        assertSpendAllowed({ mode, rpcUrl: 'http://127.0.0.1:8546', publicClient: otherChain, what, confirmEnv }),
      ).rejects.toThrow(/is not X Layer/);
    }
  });

  it('a rehearsal insists that the local node really is anvil', async () => {
    const { assertSpendAllowed } = await import('../src/chain/guards.js');
    const args = { mode: 'rehearsal-fork' as const, rpcUrl: 'http://127.0.0.1:8546', publicClient, what, confirmEnv };
    const realFetch = globalThis.fetch;
    const nodeSaying = (clientVersion: string) =>
      (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: clientVersion }), { status: 200 })) as unknown as typeof fetch;
    try {
      globalThis.fetch = nodeSaying('anvil/v1.5.1-stable');
      await expect(assertSpendAllowed(args)).resolves.toBeUndefined();
      globalThis.fetch = nodeSaying('geth/v1.16.0');
      await expect(assertSpendAllowed(args)).rejects.toThrow(/needs an anvil fork/);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('the HTTP layer never signs anything', () => {
  it('imports no signing code and no write path', () => {
    const http = text('server/app.ts') + text('server/index.ts');
    expect(http).not.toMatch(/writeContract|deployContract|createWalletClient|privateKeyToAccount/);
    // it may quote the unsigned plan and show rehearsal evidence; it may not reach the flow or the CLIs
    expect(http).not.toMatch(/executeTapeout|anchorNow|tapeout\/(flow|cli)|anchor\/cli/);
    expect(http).not.toMatch(/\.\.\/tapeout\/flow/);
    // the server may READ anchor status and census; that is all
    expect(text('server/app.ts')).toMatch(/anchorStatus/);
  });

  it('nothing writes to the chain before the spend guard has passed', () => {
    const walk = (dir: string): string[] =>
      readdirSync(path.join(src, dir), { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : [],
      );
    const writes = /writeContract\(|deployContract\(/;
    const allowed = ['tapeout/flow.ts', 'server/anchor.ts', 'anchor/cli.ts'];
    for (const f of walk('.')) {
      const body = text(f);
      if (!writes.test(body)) continue;
      // only these three may write, and only after the guard
      expect(allowed, `${f} writes to the chain`).toContain(f);
      const guard = body.indexOf('assertSpendAllowed(');
      const firstWrite = body.search(writes);
      expect(guard, `${f} must call assertSpendAllowed`).toBeGreaterThan(-1);
      expect(guard, `${f} writes before the spend guard`).toBeLessThan(firstWrite);
    }
  });

  it('never loads a key on its own', () => {
    for (const f of ['tapeout/cli.ts', 'anchor/cli.ts']) {
      expect(text(f)).not.toMatch(/signing\.key|\/root\/secrets/);
      expect(text(f)).toMatch(/process\.env\.(TAPEOUT|ANCHOR)_PRIVATE_KEY/);
    }
  });
});
