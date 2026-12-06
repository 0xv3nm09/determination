/**
 * Load `.env`, if present, for the two operator CLIs.
 *
 * Nothing else in this project reads `.env`: the server takes its
 * configuration from its real environment (systemd's EnvironmentFile in
 * production, plain defaults locally), and `.env.example` documents every
 * variable by name. But the tape-out and anchor CLIs are the two commands
 * whose documented flow is "put the key in `.env` and run the command" —
 * and until this existed, nothing actually loaded the file, so that flow
 * failed with "TAPEOUT_PRIVATE_KEY is not set" on a machine where the key
 * sat in `.env` and nowhere else.
 *
 * Node's own precedence holds: a variable already in the environment is
 * never overwritten by the file, so an inline
 * `TAPEOUT_PRIVATE_KEY=0x… npm run tapeout:execute` always beats a stale
 * line in `.env`.
 */
export function loadOperatorEnv(file = '.env'): void {
  try {
    process.loadEnvFile(file);
  } catch {
    // no .env, or unreadable: the real environment is all there is
  }
}
