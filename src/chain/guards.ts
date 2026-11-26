/**
 * Spend guards — the only code that stands between this project and a
 * signature. Every write path (tape-out, anchor) goes through here.
 *
 *   'rehearsal-fork'  an anvil node on this machine. Free, touches nothing.
 *   'mainnet'         spends OKB. The environment must say so explicitly.
 */

import type { PublicClient } from 'viem';
import { isLocalRpc } from './client.js';

export const MAINNET_CONFIRMATION = 'SPEND-OKB-ON-XLAYER-MAINNET';

async function rawRpc(rpcUrl: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message ?? 'rpc error'}`);
  return body.result;
}

export async function assertSpendAllowed(opts: {
  mode: 'mainnet' | 'rehearsal-fork';
  rpcUrl: string;
  publicClient: PublicClient;
  /** which environment variable must carry the confirmation, e.g. TAPEOUT_SPEND_CONFIRM */
  confirmEnv: string;
  /** what is being spent on, for error messages */
  what: string;
}): Promise<void> {
  const chainId = Number(await opts.publicClient.getChainId());
  if (chainId !== 196) throw new Error(`refusing: chain id ${chainId} is not X Layer (196)`);
  const local = isLocalRpc(opts.rpcUrl);

  if (opts.mode === 'rehearsal-fork') {
    if (!local) throw new Error(`refusing: a rehearsal of ${opts.what} only ever runs against a node on this machine`);
    const version = String(await rawRpc(opts.rpcUrl, 'web3_clientVersion', []));
    if (!/anvil/i.test(version)) {
      throw new Error(`refusing: a rehearsal needs an anvil fork; the node reports "${version}"`);
    }
    return;
  }

  if (local) throw new Error(`refusing: ${opts.what} on mainnet is pointed at a local node`);
  if (process.env[opts.confirmEnv] !== MAINNET_CONFIRMATION) {
    throw new Error(
      `refusing: ${opts.what} spends OKB on X Layer mainnet. Re-run with ${opts.confirmEnv}=${MAINNET_CONFIRMATION} once you have read what it will do.`,
    );
  }
}
