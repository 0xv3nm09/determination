import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toFunctionSelector } from 'viem';
import { describe, expect, it } from 'vitest';
import { assertAbiMatchesArtifact, ledgerAnchorAbi, loadAnchorDeployment, rootBytes } from '../src/server/anchor.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const artifact = JSON.parse(readFileSync(path.join(here, '../src/server/build/LedgerAnchor.json'), 'utf8')) as {
  contract: string;
  compiler: string;
  evmVersion: string;
  sourceSha256: string;
  abi: { type: string; name?: string }[];
  bytecode: string;
};

describe('the LedgerAnchor artifact', () => {
  it('is compiled from the contract in this repo, for a target X Layer supports', () => {
    expect(artifact.contract).toBe('LedgerAnchor.sol:LedgerAnchor');
    expect(artifact.compiler).toMatch(/^0\.8\./);
    expect(artifact.evmVersion).toBe('cancun');
    expect(artifact.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(artifact.bytecode).toMatch(/^0x[0-9a-f]{2,}$/);
    expect((artifact.bytecode.length - 2) / 2).toBeGreaterThan(200);
  });

  it('exposes exactly anchor, lastSeq and rootAt', () => {
    const fns = artifact.abi.filter((x) => x.type === 'function').map((x) => x.name).sort();
    expect(fns).toEqual(['anchor', 'attest', 'lastSeq', 'rootAt']);
    expect(artifact.abi.filter((x) => x.type === 'event').map((x) => x.name).sort()).toEqual(['Anchored', 'Attested']);
  });

  it('the typed ABI matches the compiled one — the check is live, not decorative', () => {
    expect(() => assertAbiMatchesArtifact()).not.toThrow();
    const compiled = artifact.abi.filter((x) => x.type === 'function').map((x) => toFunctionSelector(x as never)).sort();
    const typed = ledgerAnchorAbi.map((x) => toFunctionSelector(x as never)).sort();
    expect(compiled).toEqual(typed);
    // the source pins the signatures these selectors come from
    expect(typed).toEqual(
      ['anchor(uint256,bytes32)', 'attest(bytes32,bytes32)', 'lastSeq(address)', 'rootAt(address,uint256)']
        .map((sig) => toFunctionSelector(sig))
        .sort(),
    );
  });
});

describe('ledger root as bytes32', () => {
  it('accepts a sha256 digest with or without the prefix', () => {
    expect(rootBytes('ab'.repeat(32))).toBe('0x' + 'ab'.repeat(32));
    expect(rootBytes('0x' + 'AB'.repeat(32))).toBe('0x' + 'ab'.repeat(32));
  });
  it('refuses anything that is not exactly 32 bytes', () => {
    for (const bad of ['', 'ab', '0x' + 'ab'.repeat(31), 'zz'.repeat(32), '0x' + 'ab'.repeat(33)]) {
      expect(() => rootBytes(bad)).toThrow(/not a 32-byte/);
    }
  });
});

describe('anchor deployment on a fresh install', () => {
  it('there is none — and the code says so rather than guessing', () => {
    expect(loadAnchorDeployment()).toBeNull();
  });
});
