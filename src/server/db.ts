import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR ?? path.resolve(here, '../../data');
if (!existsSync(dataDir)) {
  const { mkdirSync } = await import('node:fs');
  mkdirSync(dataDir, { recursive: true });
}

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
  ledgerHash TEXT NOT NULL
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
  agree INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cex_sweep ON counterexamples(sweepId, agree);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);
