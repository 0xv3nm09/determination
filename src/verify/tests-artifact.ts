/**
 * Writes evidence/tests.json from a real vitest run.
 *
 * The UI and the posters render this file rather than a number typed by hand,
 * so it has to be regenerable: `npm run test:evidence`.
 *
 * vitest's JSON reporter counts a *suite* per `describe` block as well as per
 * file, so `numTotalTestSuites` is not the number of test files. The number of
 * files is `testResults.length` — one entry per file. Both are recorded here
 * under names that say which is which, because an earlier hand-written copy of
 * this artifact reported the suite count as `files`.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT = resolve(process.cwd(), 'evidence/tests.json');

const run = spawnSync(
  'npx',
  ['vitest', 'run', '--reporter=json'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);

// vitest prints the JSON report on stdout; anything before the first `{` is
// noise from the runner's own startup.
const raw = run.stdout ?? '';
const start = raw.indexOf('{');
if (start < 0) {
  console.error(run.stderr || raw || 'vitest produced no output');
  process.exit(1);
}

let report: {
  numTotalTestSuites?: number;
  numTotalTests?: number;
  numPassedTests?: number;
  numFailedTests?: number;
  startTime?: number;
  testResults?: unknown[];
};
try {
  report = JSON.parse(raw.slice(start));
} catch (err) {
  console.error('could not parse the vitest JSON report:', (err as Error).message);
  process.exit(1);
}

const files = Array.isArray(report.testResults) ? report.testResults.length : 0;
const tests = report.numTotalTests ?? 0;
const passed = report.numPassedTests ?? 0;
const failed = report.numFailedTests ?? 0;
const ranAt = report.startTime ?? Date.now();

const artifact = {
  ranAt,
  files,
  suites: report.numTotalTestSuites ?? files,
  tests,
  passed,
  failed,
  durationMs: Math.max(0, Date.now() - ranAt),
  note:
    'written by `npm run test:evidence`; the UI and the posters render these, never a number ' +
    'typed by hand. `files` is the number of test files on disk; `suites` is vitest’s ' +
    'numTotalTestSuites, which counts each describe block as well as each file.',
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(artifact, null, 2)}\n`);

console.log(`evidence/tests.json  ${passed}/${tests} passed across ${files} files (${artifact.suites} suites)`);
if (failed > 0) {
  console.error(`${failed} test(s) failed — the artifact records that, it does not hide it`);
  process.exit(1);
}
