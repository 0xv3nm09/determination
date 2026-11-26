import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const dataDir = process.env.DATA_DIR ?? path.resolve(here, '../../data');
if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'determination.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS ledger (
  seq INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  prevHash TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS determinations (
  seq INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  pmt INTEGER NOT NULL,
  disabledMember INTEGER NOT NULL,
  govtEmployee INTEGER NOT NULL,
  govtEmployeeSpouse INTEGER NOT NULL,
  largeLandholder INTEGER NOT NULL,
  decision TEXT NOT NULL,
  localOut INTEGER NOT NULL,
  corroboratedBy TEXT,
  corroboratingCircuit INTEGER,
  blockHash TEXT,
  blockNumber INTEGER,
  netlistSha256 TEXT NOT NULL,
  ledgerHash TEXT NOT NULL,
  ruleId TEXT NOT NULL DEFAULT 'BISP-KAFAALAT-V2',
  withholdReason TEXT
);
CREATE TABLE IF NOT EXISTS circuits (
  processor TEXT NOT NULL,
  circuitId INTEGER NOT NULL,
  nIn INTEGER NOT NULL,
  nOut INTEGER NOT NULL,
  nState INTEGER NOT NULL,
  gateCount INTEGER NOT NULL,
  netlistHex TEXT NOT NULL,
  netlistSha256 TEXT NOT NULL,
  blockHash TEXT NOT NULL,
  verifiedAt INTEGER NOT NULL,
  PRIMARY KEY (processor, circuitId)
);
CREATE TABLE IF NOT EXISTS sweeps (
  sweepId INTEGER PRIMARY KEY,
  ruleId TEXT NOT NULL,
  ts INTEGER NOT NULL,
  legs INTEGER NOT NULL,
  chain TEXT NOT NULL,
  blockHash TEXT,
  blockNumber TEXT,
  total INTEGER NOT NULL,
  netlistAgrees INTEGER NOT NULL,
  chainAnswered INTEGER NOT NULL,
  chainAgrees INTEGER NOT NULL,
  threeWayAgrees INTEGER NOT NULL,
  netlistSha256 TEXT NOT NULL,
  gateCount INTEGER NOT NULL,
  byteLength INTEGER NOT NULL,
  checkedAgainst TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS counterexamples (
  id INTEGER PRIMARY KEY,
  sweepId INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  pmt INTEGER NOT NULL,
  disabledMember INTEGER NOT NULL,
  govtEmployee INTEGER NOT NULL,
  govtEmployeeSpouse INTEGER NOT NULL,
  largeLandholder INTEGER NOT NULL,
  vecHex TEXT NOT NULL,
  circuitOut INTEGER NOT NULL,
  publishedOut INTEGER NOT NULL,
  chainOut INTEGER,
  status TEXT NOT NULL DEFAULT 'agree',
  ruleId TEXT NOT NULL DEFAULT 'BISP-KAFAALAT-V2'
);
CREATE INDEX IF NOT EXISTS idx_cex_sweep ON counterexamples(sweepId, status);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// ---- migrations for databases created before a column existed -------------
// Additive only: evidence tables (ledger, determinations) are never rewritten.
function addColumnIfMissing(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumnIfMissing('determinations', 'ruleId', "TEXT NOT NULL DEFAULT 'BISP-KAFAALAT-V2'");
addColumnIfMissing('determinations', 'withholdReason', 'TEXT');
addColumnIfMissing('counterexamples', 'chainOut', 'INTEGER');
addColumnIfMissing('counterexamples', 'status', "TEXT NOT NULL DEFAULT 'agree'");
addColumnIfMissing('counterexamples', 'ruleId', "TEXT NOT NULL DEFAULT 'BISP-KAFAALAT-V2'");

// Databases from before per-row statuses have a NOT NULL `agree` column with
// no default, which the current insert does not fill. Drop it (and the index
// that used it); `status` carries the same information and more.
const columns = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
if (columns('counterexamples').includes('agree')) {
  db.exec(`
    DROP INDEX IF EXISTS idx_cex_sweep;
    ALTER TABLE counterexamples DROP COLUMN agree;
    CREATE INDEX IF NOT EXISTS idx_cex_sweep ON counterexamples(sweepId, status);
  `);
}

// Sweep rows from before per-sweep summaries existed cannot be attributed to
// a rule version or a pinned block. They are a derived cache (regenerable in
// milliseconds; the ledger keeps the sweep entries), so they are dropped.
db.exec('DELETE FROM counterexamples WHERE sweepId NOT IN (SELECT sweepId FROM sweeps)');
