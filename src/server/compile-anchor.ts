/**
 * Compile contracts/LedgerAnchor.sol to src/server/build/LedgerAnchor.json.
 *
 *   npm run build:contract
 *
 * The artifact is committed so neither the server nor the tests depend on a
 * compiler being present.
 */
import solc from 'solc';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const sourcePath = path.join(repoRoot, 'contracts/LedgerAnchor.sol');
const outPath = path.join(repoRoot, 'src/server/build/LedgerAnchor.json');

const input = {
  language: 'Solidity',
  sources: { 'LedgerAnchor.sol': { content: readFileSync(sourcePath, 'utf8') } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input))) as {
  errors?: { severity: string; formattedMessage: string }[];
  contracts?: Record<string, Record<string, { abi: unknown[]; evm: { bytecode: { object: string }; deployedBytecode: { object: string } } }>>;
};

const errors = output.errors ?? [];
for (const e of errors) console.error(e.formattedMessage);
if (errors.some((e) => e.severity === 'error')) process.exit(1);

const c = output.contracts?.['LedgerAnchor.sol']?.['LedgerAnchor'];
if (!c) {
  console.error('compile produced no contract');
  process.exit(1);
}

mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(
  outPath,
  JSON.stringify(
    {
      contract: 'LedgerAnchor.sol:LedgerAnchor',
      compiler: solc.version(),
      evmVersion: 'cancun',
      sourceSha256: (await import('node:crypto')).createHash('sha256').update(readFileSync(sourcePath)).digest('hex'),
      abi: c.abi,
      bytecode: `0x${c.evm.bytecode.object}`,
      deployedBytecode: `0x${c.evm.deployedBytecode.object}`,
    },
    null,
    2,
  ) + '\n',
);
console.log(`compiled LedgerAnchor with ${solc.version()} → ${path.relative(repoRoot, outPath)} (${c.evm.bytecode.object.length / 2} bytes)`);
