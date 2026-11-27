/**
 * Which circuit records the server is willing to treat as live.
 *
 * A local-fork rehearsal writes the same record shape as a real tape-out.
 * If the server ever loaded one, it would claim a circuit exists on X Layer
 * mainnet when it only exists on this machine.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const PUBLISHED_SHA = '35f8dc5234954d485c3ee19a523a85518f8128a9be5edaaad2e35097fd168380';

const record = (over: Record<string, unknown>) => ({
  mode: 'mainnet', chainId: 196, ruleId: 'BISP-KAFAALAT-V2', processor: '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355',
  circuitId: 25, netlistSha256: PUBLISHED_SHA, mintTx: null, tapeoutTx: '0x' + '11'.repeat(32),
  blockHash: '0x' + '22'.repeat(32), blockNumber: '1', account: '0x' + '33'.repeat(20), tapedAt: 1, ...over,
});

const load = async (records: unknown[]) => {
  const dir = mkdtempSync(path.join(process.env.DATA_DIR!, 'live-'));
  const file = path.join(dir, 'circuit-live.json');
  writeFileSync(file, JSON.stringify(records));
  process.env.LIVE_CIRCUITS_FILE = file;
  vi.resetModules();
  return import('../src/registry/rules.js');
};

afterEach(() => {
  delete process.env.ALLOW_REHEARSAL_LIVE;
});

describe('live circuit records', () => {
  it('a mainnet record for these exact bytes makes the rule live', async () => {
    const rules = await load([record({})]);
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit).toMatchObject({ status: 'live', circuitId: 25, problem: null });
  });

  it('never loads a rehearsal record on its own', async () => {
    const rules = await load([record({ mode: 'rehearsal-fork' })]);
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('compiled');
  });

  it('loads a rehearsal record only when a rehearsal says so', async () => {
    const rules = await load([record({ mode: 'rehearsal-fork' })]);
    process.env.ALLOW_REHEARSAL_LIVE = '1';
    vi.resetModules();
    const rules2 = await import('../src/registry/rules.js');
    expect(rules2.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('live');
  });

  it('refuses a record for a different netlist than the one it compiled', async () => {
    const rules = await load([record({ netlistSha256: 'f'.repeat(64) })]);
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit).toMatchObject({
      status: 'compiled',
      circuitId: null,
      problem: 'live record is for different netlist bytes',
    });
  });

  it('refuses a record from another chain', async () => {
    const rules = await load([record({ chainId: 31337 })]);
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('compiled');
  });

  it('survives a malformed or missing file', async () => {
    const rules = await load([record({})]);
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('live');
    writeFileSync(process.env.LIVE_CIRCUITS_FILE!, '{not json');
    await new Promise((r) => setTimeout(r, 10));
    // the loader caches briefly; a fresh module instance sees the broken file
    vi.resetModules();
    const rules2 = await import('../src/registry/rules.js');
    expect(rules2.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('compiled');
    process.env.LIVE_CIRCUITS_FILE = path.join(process.env.DATA_DIR!, 'does-not-exist.json');
    vi.resetModules();
    const rules3 = await import('../src/registry/rules.js');
    expect(rules3.listRules().every((r) => r.circuit.status === 'compiled')).toBe(true);
  });

  it('picks up a tape-out that lands while the server is running', async () => {
    const dir = mkdtempSync(path.join(process.env.DATA_DIR!, 'live-'));
    const file = path.join(dir, 'circuit-live.json');
    process.env.LIVE_CIRCUITS_FILE = file;
    vi.resetModules();
    const rules = await import('../src/registry/rules.js');
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('compiled');
    writeFileSync(file, JSON.stringify([record({})]));
    // mtime granularity: make sure the file is seen as changed
    await new Promise((r) => setTimeout(r, 20));
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('live');
  });

  it('stops calling a rule live when its record is withdrawn', async () => {
    // The compiled rule is cached and listRules() mutates it in place, so a
    // rule that went live must go back to compiled when its record goes
    // away — within the same module instance, with the cache still warm.
    const dir = mkdtempSync(path.join(process.env.DATA_DIR!, 'live-'));
    const file = path.join(dir, 'circuit-live.json');
    writeFileSync(file, JSON.stringify([record({})]));
    process.env.LIVE_CIRCUITS_FILE = file;
    vi.resetModules();
    const rules = await import('../src/registry/rules.js');
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit.status).toBe('live');
    writeFileSync(file, JSON.stringify([]));
    // mtime granularity: make sure the file is seen as changed
    await new Promise((r) => setTimeout(r, 20));
    expect(rules.getRule('BISP-KAFAALAT-V2').circuit).toMatchObject({
      status: 'compiled',
      processor: null,
      circuitId: null,
      record: null,
      problem: null,
    });
    expect(rules.listRules().every((r) => r.circuit.status === 'compiled')).toBe(true);
  });
});

describe('anchor deployment records', () => {
  const loadAnchor = async (deployment: unknown) => {
    const dir = mkdtempSync(path.join(process.env.DATA_DIR!, 'anchor-'));
    const file = path.join(dir, 'anchor-live.json');
    writeFileSync(file, JSON.stringify(deployment));
    process.env.ANCHOR_DEPLOYMENT_FILE = file;
    vi.resetModules();
    return import('../src/server/anchor.js');
  };
  const deployment = (over: Record<string, unknown>) => ({
    mode: 'mainnet', chainId: 196, contract: '0x' + 'aa'.repeat(20), anchorer: '0x' + 'bb'.repeat(20),
    deployTx: '0x' + 'cc'.repeat(32), blockHash: '0x' + 'dd'.repeat(32), blockNumber: '1', deployedAt: 1, ...over,
  });

  it('loads a mainnet deployment and nothing else', async () => {
    expect((await loadAnchor(deployment({}))).loadAnchorDeployment()?.contract).toBe('0x' + 'aa'.repeat(20));
    expect((await loadAnchor(deployment({ mode: 'rehearsal-fork' }))).loadAnchorDeployment()).toBeNull();
    expect((await loadAnchor(deployment({ chainId: 1 }))).loadAnchorDeployment()).toBeNull();
    expect((await loadAnchor(deployment({ contract: 'not an address' }))).loadAnchorDeployment()).toBeNull();
  });

  it('reports no anchor rather than inventing one', async () => {
    const anchor = await import('../src/server/anchor.js');
    const status = await anchor.anchorStatus();
    expect(status.configured).toBe(false);
    expect(status.matches).toBeNull();
    expect(status.error).toMatch(/no anchor deployment/);
  });
});
