/**
 * Start the API (and the built web app) — `npm start`.
 *
 * Fails closed: if the registry does not check out against the published
 * description, the server refuses to start rather than serve determinations
 * from a rule that cannot be trusted.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, refreshHealth, warmPlanQuote } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(here, '../../web/dist');

const PORT = Number(process.env.PORT ?? 19600); // README and code agree
const HOST = process.env.HOST ?? '127.0.0.1'; // HOST=0.0.0.0 only behind a reverse proxy

try {
  const app = await buildApp();
  await app.listen({ port: PORT, host: HOST });
  const shown = HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
  console.log(`determination api on http://${shown}:${PORT}${existsSync(webDist) ? ' (serving web/dist)' : ''}`);
  if (HOST === '127.0.0.1') {
    console.log('listening on 127.0.0.1 only — set HOST=0.0.0.0 to accept external connections');
  }
  warmPlanQuote();
  // keep the chain status warm so no visitor's request waits on the RPC
  void refreshHealth();
  setInterval(() => void refreshHealth(), 12_000).unref();
} catch (e) {
  console.error(`determination api refused to start: ${(e as Error).message}`);
  process.exit(1);
}
