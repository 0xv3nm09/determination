/**
 * Writes evidence/tests.json from a real vitest run.
 *
 * The UI and the posters render this file rather than a number typed by hand,
 * so it has to be regenerable: `npm run test:evidence`.
 *
 * Where the report comes from: vitest's JSON reporter writes to stdout only
 * when no `outputFile` is configured. This project configures one, so the run
 * prints "JSON report written to <path>" and stdout carries no JSON at all —
 * an earlier version of this script looked only at stdout and exited without
 * writing anything. Both shapes are handled below, file first.
 *
 * vitest counts a *suite* per `describe` block as well as per file, so
 * `numTotalTestSuites` is not the number of test files. The file count is
 * `testResults.length` — one entry per file. Both are recorded, under names
 * that say which is which.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT = resolve(process.cwd(), 'evidence/tests.json');

const run = spawnSync('npx', ['vitest', 'run', '--reporter=json'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});

const stdout = run.stdout ?? '';
const stderr = run.stderr ?? '';

/** The JSON report, wherever vitest decided to put it. */
function readReport(): string | null {
  // 1. an outputFile is configured: vitest says where it wrote it
  const named = `${stdout}\n${stderr}`.match(/JSON report written to\s+(.+?)\s*$/m);
  if (named?.[1] && existsSync(named[1])) return readFileSync(named[1], 'utf8');

  // 2. the usual default location, in case the message format changes
  const fallback = resolve(process.cwd(), '.vitest/json/output.json');
  if (existsSync(fallback)) return readFileSync(fallback, 'utf8');

  // 3. no outputFile: the report is on stdout
  const brace = stdout.indexOf('{');
  return brace >= 0 ? stdout.slice(brace) : null;
}

const raw = readReport();
if (raw === null) {
  console.error('could not find vitest’s JSON report on stdout or on disk.');
  console.error(stderr || stdout || '(the run produced no output)');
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
  report = JSON.parse(raw);
} catch (err) {
  console.error('could not parse the vitest JSON report:', (err as Error).message);
  process.exit(1);
}

const files = Array.isArray(report.testResults) ? report.testResults.length : 0;
const tests = report.numTotalTests ?? 0;
const passed = report.numPassedTests ?? 0;
const failed = report.numFailedTests ?? 0;
const ranAt = report.startTime ?? Date.now();

if (tests === 0) {
  console.error('the report says zero tests ran — refusing to overwrite the artifact with that.');
  process.exit(1);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  `${JSON.stringify(
    {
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
    },
    null,
    2,
  )}\n`,
);

console.log(`evidence/tests.json  ${passed}/${tests} passed across ${files} files (${report.numTotalTestSuites ?? files} suites)`);
if (failed > 0) {
  console.error(`${failed} test(s) failed — the artifact records that, it does not hide it`);
  process.exit(1);
}
