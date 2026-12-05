/**
 * Build the standalone verifier — one self-contained HTML file.
 *
 * The product is a server. This page is the opposite: it has no server, no
 * build step, no dependency and no account. It carries the netlist bytes of
 * every rule version, evaluates them in the browser gate by gate, checks the
 * answer against the rule written out independently inside the page, and —
 * when a circuit is live — calls X Layer's own eval() directly from the
 * visitor's browser and compares. It will also re-walk a ledger export's
 * hash chain with Web Crypto.
 *
 * Why it exists: every claim this project makes is "you do not have to trust
 * the operator". A server that says so is still a server. This page removes
 * the operator from the path entirely, and because it makes no request to any
 * host but the RPC it can be served from anywhere static — GitHub Pages, a
 * plain bucket, or TapeOut's own DeWEB, where a circuit's container IS the
 * site.
 *
 * The netlist bytes are generated from the compiler, never hand-copied, so
 * this page cannot drift from the registry it describes.
 *
 *   npm run build:verifier   →  verifier/index.html
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRules, PUBLISHED_RULE_ID, CUT_ONLY_RULE_ID } from '../registry/rules.js';
import { PUBLISHED_CITATION, SOURCING_CAVEAT } from '../description/bisp.js';
import { PRIMARY_RPC } from '../chain/client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '../../verifier');

interface Baked {
  ruleId: string;
  title: string;
  kind: 'main' | 'comparison' | 'what-if';
  ruleText: string;
  thresholds: { standard: number; pwd: number };
  exclusions: { govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean };
  gateCount: number;
  byteLength: number;
  netlistHex: string;
  netlistSha256: string;
  eligibleProfiles: number;
  processor: string | null;
  circuitId: number | null;
}

function bake(): Baked[] {
  return listRules().map((r) => ({
    ruleId: r.ruleId,
    title: r.version.title,
    kind: r.ruleId === PUBLISHED_RULE_ID ? 'main' : r.ruleId === CUT_ONLY_RULE_ID ? 'comparison' : 'what-if',
    ruleText: r.ruleText,
    thresholds: { ...r.version.thresholds },
    exclusions: { ...r.version.exclusions },
    gateCount: r.gateCount,
    byteLength: r.byteLength,
    netlistHex: r.netlist,
    netlistSha256: r.netlistSha256,
    eligibleProfiles: r.eligibleProfiles,
    processor: r.circuit.processor,
    circuitId: r.circuit.circuitId,
  }));
}

const page = (rules: Baked[]) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Determination — verify it yourself, with no server</title>
<meta name="description" content="Recompute a BISP Kafaalat eligibility decision from the published netlist bytes, in your own browser, against X Layer. No server, no account, no dependency." />
<meta name="theme-color" content="#0a0f14" />
<style>
:root{color-scheme:dark;--bg:#0a0f14;--surface:#0f1720;--raised:#131d28;--edge:#223140;--ink:#e8f1f8;--muted:#8ba3b7;--accent:#22d3ee;--bright:#67e8f9;--ok:#34d399;--danger:#f87171;--amber:#fbbf24;--lime:#a3e635}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;font-feature-settings:'tnum' 1}
.wrap{max-width:980px;margin:0 auto;padding:28px 18px 64px}
h1{font-size:28px;line-height:1.15;margin:0 0 10px;letter-spacing:-.02em}
h2{font-size:15px;margin:26px 0 10px;text-transform:uppercase;letter-spacing:.18em;color:var(--accent);font-weight:600}
p{color:var(--muted);margin:8px 0}
code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.card{background:var(--surface);border:1px solid var(--edge);border-radius:14px;padding:18px;margin:12px 0}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.grid{display:grid;gap:12px;grid-template-columns:1fr}
@media(min-width:760px){.grid2{grid-template-columns:1fr 1fr}}
label{font-size:13px;color:var(--muted);display:block;margin-bottom:4px}
select,input[type=text]{width:100%;background:var(--raised);border:1px solid var(--edge);border-radius:8px;color:var(--ink);padding:8px 10px;font-size:14px}
input[type=range]{width:100%;accent-color:var(--accent)}
button{background:var(--raised);border:1px solid var(--edge);border-radius:8px;color:var(--ink);padding:8px 14px;font-size:14px;cursor:pointer}
button:hover{border-color:var(--accent)}
button.primary{background:linear-gradient(135deg,#22d3ee,#3b82f6);border:0;color:#0a0f14;font-weight:700}
.pill{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;border:1px solid}
.ok{color:var(--ok);border-color:#34d39955;background:#34d3991a}
.bad{color:var(--danger);border-color:#f8717155;background:#f871711a}
.warn{color:var(--amber);border-color:#fbbf2455;background:#fbbf241a}
.dim{color:var(--muted);border-color:var(--edge);background:var(--raised)}
.kv{display:flex;justify-content:space-between;gap:14px;padding:3px 0;font-size:13px}
.kv span:first-child{color:var(--muted)}
.hex{word-break:break-all;background:#0a0f14aa;border:1px solid var(--edge);border-radius:8px;padding:10px;font-size:11px;color:var(--bright);max-height:140px;overflow:auto}
.trace{background:#0a0f14aa;border:1px solid var(--edge);border-radius:8px;padding:10px;font-size:11.5px;max-height:300px;overflow:auto;white-space:pre}
.flag{display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--raised);border:1px solid var(--edge);border-radius:8px;padding:8px 10px;margin:6px 0;cursor:pointer;font-size:13.5px}
.note{border-left:3px solid var(--amber);background:#fbbf2411;padding:10px 12px;font-size:13px;color:var(--amber);border-radius:0 8px 8px 0}
.big{font-size:30px;font-weight:800;letter-spacing:-.02em}
footer{margin-top:34px;border-top:1px solid var(--edge);padding-top:14px;font-size:12px;color:var(--muted)}
a{color:var(--accent)}
</style>
</head>
<body>
<div class="wrap">

<h1>Verify it yourself — with no server</h1>
<p>
  This page carries the netlist bytes of every rule version in the registry, evaluates them in your browser one NAND gate at a time, checks
  the answer against the rule written out independently <em>inside this page</em>, and — once a circuit is taped out — calls X Layer's own
  <code>eval()</code> straight from your browser and compares. It makes no request to anything but the RPC you choose. There is no server
  here, no account and no dependency: <b>view source and read all of it</b>.
</p>
<div class="note">
  <b>Where the rule stands against its publication.</b> ${SOURCING_CAVEAT}
</div>

<h2>1 · The rule, and its bytes</h2>
<div class="card">
  <label for="rule">Rule version</label>
  <select id="rule"></select>
  <div id="ruleMeta" style="margin-top:12px"></div>
  <div style="margin-top:10px"><label>netlist bytes — this is the rule</label><div class="hex mono" id="netlist"></div></div>
  <div class="row" style="margin-top:8px">
    <button id="copyNetlist">copy the bytes</button>
    <button id="hashNetlist">recompute SHA-256 in this browser</button>
    <span id="hashOut" class="mono" style="font-size:12px;color:var(--muted)"></span>
  </div>
</div>

<h2>2 · A household profile</h2>
<div class="card grid grid2">
  <div>
    <label for="pmt">PMT score — <span id="pmtVal" class="mono" style="color:var(--accent);font-size:18px">24</span></label>
    <input type="range" id="pmt" min="0" max="100" value="24" />
    <div id="cutoffs" style="font-size:11px;color:var(--muted);display:flex;justify-content:space-between"></div>
    <div id="flags" style="margin-top:12px"></div>
  </div>
  <div>
    <div class="kv"><span>packed input (LSB first)</span><b class="mono" id="packed" style="color:var(--accent)"></b></div>
    <div style="margin-top:10px">
      <div class="kv"><span>this browser, from the netlist</span><b id="localOut"></b></div>
      <div class="kv"><span>the rule as written in this page</span><b id="descOut"></b></div>
      <div class="kv"><span>agree?</span><b id="agreeOut"></b></div>
    </div>
    <div style="margin-top:14px" id="verdict"></div>
  </div>
</div>

<h2>3 · Every gate, in order</h2>
<div class="card"><div class="trace mono" id="trace"></div></div>

<h2>4 · The same bytes, on X Layer</h2>
<div class="card">
  <p style="margin-top:0">
    <code>eval()</code> is a free read, so this needs no wallet, no key and no permission. The call is pinned to a block hash with
    <code>requireCanonical</code>, which is what makes the answer reproducible forever.
  </p>
  <div class="grid grid2">
    <div><label for="rpc">X Layer RPC</label><input type="text" id="rpc" value="${PRIMARY_RPC}" spellcheck="false" /></div>
    <div><label for="circuit">processor &amp; circuit id</label><input type="text" id="circuit" placeholder="0x… / 12" spellcheck="false" /></div>
  </div>
  <div class="row" style="margin-top:10px">
    <button class="primary" id="onchain">evaluate on X Layer</button>
    <span id="chainOut" style="font-size:13px"></span>
  </div>
  <div id="chainDetail" style="margin-top:10px"></div>
</div>

<h2>5 · A ledger export, re-walked here</h2>
<div class="card">
  <p style="margin-top:0">
    Paste the JSON from <code>/api/ledger/export</code>. Every entry's hash is recomputed in this browser with Web Crypto and checked
    against the one before it. A single altered byte anywhere breaks the chain at that entry.
  </p>
  <input type="text" id="ledgerUrl" placeholder="https://…/api/ledger/export  (or paste the JSON below)" spellcheck="false" />
  <textarea id="ledgerJson" rows="4" placeholder='{"items":[…]}' style="width:100%;margin-top:8px;background:var(--raised);border:1px solid var(--edge);border-radius:8px;color:var(--ink);padding:8px;font-family:ui-monospace,monospace;font-size:11px"></textarea>
  <div class="row" style="margin-top:8px">
    <button id="walk">walk the chain</button>
    <button id="fetchLedger">fetch, then walk</button>
    <span id="ledgerOut" style="font-size:13px"></span>
  </div>
  <div id="ledgerDetail" style="margin-top:8px"></div>
</div>

<footer>
  <b>Determination.</b> The netlist bytes above are generated from the compiler, so this page cannot drift from the registry.
  Every rule version's eligible count over the full 1,616-profile space, and the exact profiles that move between any two versions, are in
  the full application. ${PUBLISHED_CITATION}
  <br /><br />
  The PMT scoring formula itself is not published: this freezes the eligibility test, not the score.
</footer>
</div>

<script>
// ---- the registry, baked in at build time from the compiler ----
const RULES = ${JSON.stringify(rules, null, 1)};

// ---- netlist codec: NAND 0x00|u24 a|u24 b, big-endian ----
function decode(hex) {
  if (!/^0x([0-9a-fA-F]{2})*$/.test(hex)) throw new Error('netlist is not whole hex bytes');
  const b = [];
  for (let i = 2; i < hex.length; i += 2) b.push(parseInt(hex.slice(i, i + 2), 16));
  const out = [];
  let i = 0;
  const u24 = () => { if (i + 3 > b.length) throw new Error('truncated u24 at ' + i); const v = (b[i] << 16) | (b[i+1] << 8) | b[i+2]; i += 3; return v; };
  while (i < b.length) {
    const op = b[i++];
    if (op === 0x00) out.push({ op: 0, a: u24(), bb: u24() });
    else if (op === 0x01) { out.push({ op: 1, d: u24() }); }
    else throw new Error('opcode 0x' + op.toString(16) + ' at byte ' + (i - 1) + ' — this page evaluates combinational NAND circuits only');
  }
  return out;
}

// ---- the evaluator: signals 0/1 constants, inputs 2..2+nIn-1, gate i -> 2+nIn+i ----
function run(records, nIn, bits) {
  const s = [false, true];
  for (let k = 0; k < nIn; k++) s[2 + k] = !!bits[k];
  records.forEach((r, gi) => {
    if (r.op !== 0) throw new Error('gate ' + gi + ' is not a NAND');
    const a = s[r.a], bv = s[r.bb];
    if (a === undefined || bv === undefined) throw new Error('gate ' + gi + ' reads a signal that does not exist yet');
    s[2 + nIn + gi] = !(a && bv);
  });
  return s;
}

const NIN = 11;
function packBits(bits) {
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((bit, i) => { if (bit) bytes[i >> 3] |= 1 << (i & 7); });
  return '0x' + Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * The rule, written out here from BISP's published pages — on purpose, and
 * deliberately NOT derived from the netlist. If this disagrees with the bytes
 * above, one of them is wrong, and you found it in your own browser.
 */
function ruleAsWritten(v, t, ex) {
  const income = v.pmt <= t.standard || (v.disabledMember && v.pmt <= t.pwd);
  const excluded = (ex.govtEmployee && v.govtEmployee) || (ex.govtEmployeeSpouse && v.govtEmployeeSpouse) || (ex.largeLandholder && v.largeLandholder);
  return income && !excluded;
}

const FLAGS = [
  ['disabledMember', 'Differently abled member'],
  ['govtEmployee', 'Government employee'],
  ['govtEmployeeSpouse', 'Spouse of a government employee'],
  ['largeLandholder', 'Large landholder'],
];
const UNSOURCED = { govtEmployee: 1, govtEmployeeSpouse: 1, largeLandholder: 1 };
const $ = (id) => document.getElementById(id);
const state = { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false };
let rule = RULES[0];

function sel() {
  $('rule').innerHTML = RULES.map((r, i) =>
    '<option value="' + i + '">' + (r.kind === 'main' ? 'Main entry — cut-offs ' + r.thresholds.standard + ' / ' + r.thresholds.pwd + ', with three exclusions'
      : r.kind === 'comparison' ? 'Comparison — the published cut-offs alone, no exclusions'
      : 'what-if — ' + r.title) + '</option>').join('');
}

function flagsUi() {
  $('flags').innerHTML = FLAGS.map(([k, label]) =>
    '<div class="flag" data-k="' + k + '"><span>' + label + (UNSOURCED[k] && rule.exclusions[k] ? ' <b style="color:var(--amber)">†</b>' : '') +
    '</span><span class="pill ' + (state[k] ? 'ok' : 'dim') + '">' + (state[k] ? 'yes' : 'no') + '</span></div>').join('') +
    '<div style="font-size:11px;color:var(--amber);margin-top:4px">† not found in BISP\\u2019s published pages</div>';
  document.querySelectorAll('.flag').forEach((el) => el.onclick = () => { state[el.dataset.k] = !state[el.dataset.k]; render(); });
}

async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}
const hexToBytes = (hex) => new Uint8Array((hex.replace(/^0x/, '').match(/../g) || []).map((h) => parseInt(h, 16)));

function render() {
  $('pmtVal').textContent = state.pmt;
  $('cutoffs').innerHTML = '<span>0</span><span style="color:var(--ok)">cut-off ' + rule.thresholds.standard + '</span>' +
    (rule.thresholds.pwd > rule.thresholds.standard ? '<span style="color:var(--lime)">PWD ' + rule.thresholds.pwd + '</span>' : '<span>no PWD relaxation</span>') + '<span>100</span>';
  $('ruleMeta').innerHTML =
    '<div class="mono" style="color:var(--bright);font-size:13.5px">' + rule.ruleText + '</div>' +
    '<div style="margin-top:10px">' +
    '<div class="kv"><span>version</span><b class="mono">' + rule.ruleId + '</b></div>' +
    '<div class="kv"><span>shape</span><b>' + rule.gateCount + ' NAND gates · ' + rule.byteLength + ' bytes</b></div>' +
    '<div class="kv"><span>netlist sha-256</span><b class="mono" style="font-size:11px">' + rule.netlistSha256 + '</b></div>' +
    '<div class="kv"><span>eligible, of the 1,616 valid profiles</span><b>' + rule.eligibleProfiles.toLocaleString() + '</b></div>' +
    (rule.circuitId !== null ? '<div class="kv"><span>circuit on X Layer</span><b class="mono">#' + rule.circuitId + '</b></div>'
      : '<div class="kv"><span>circuit on X Layer</span><b style="color:var(--muted)">not taped out yet</b></div>') +
    '</div>';
  $('netlist').textContent = rule.netlistHex;

  const bits = [];
  for (let i = 0; i < 7; i++) bits.push(((state.pmt >> i) & 1) === 1);
  bits.push(state.disabledMember, state.govtEmployee, state.govtEmployeeSpouse, state.largeLandholder);
  const packed = packBits(bits);
  $('packed').textContent = packed;

  let records, signals, out, err = null;
  try {
    records = decode(rule.netlistHex);
    signals = run(records, NIN, bits);
    out = signals[2 + NIN + records.length - 1];
  } catch (e) { err = e.message; }

  const written = ruleAsWritten(state, rule.thresholds, rule.exclusions);
  const pill = (good, text) => '<span class="pill ' + (good ? 'ok' : 'bad') + '">' + text + '</span>';
  $('localOut').innerHTML = err ? '<span class="pill bad">' + err + '</span>' : pill(out, out ? 'ELIGIBLE' : 'NOT ELIGIBLE');
  $('descOut').innerHTML = pill(written, written ? 'ELIGIBLE' : 'NOT ELIGIBLE');
  $('agreeOut').innerHTML = err ? '<span class="pill dim">—</span>'
    : out === written ? '<span class="pill ok">yes</span>' : '<span class="pill bad">NO — you found a counterexample</span>';
  $('verdict').innerHTML = err ? '' :
    '<div class="big" style="color:' + (out ? 'var(--ok)' : 'var(--danger)') + '">' + (out ? 'ELIGIBLE' : 'NOT ELIGIBLE') + '</div>' +
    '<div style="font-size:12px;color:var(--muted)">' + rule.gateCount + ' NAND gates over ' + NIN + ' bits. No model, no discretion.</div>';

  if (!err) {
    const sig = (n) => 's' + String(n).padStart(2, '0');
    const unsourcedSignals = new Set(Object.keys(UNSOURCED).filter((k) => rule.exclusions[k]).map((k) => 2 + 7 + FLAGS.findIndex(([f]) => f === k)));
    $('trace').textContent = '/* constants s00=0 s01=1 · inputs s02…' + sig(1 + NIN) + ' */\\n' +
      records.map((r, i) => {
        const o = 2 + NIN + i;
        const mark = unsourcedSignals.has(r.a) || unsourcedSignals.has(r.bb) ? '   <-- reads a pin not in the publication' : '';
        const last = i === records.length - 1 ? '   <-- the output' : '';
        return 'g' + String(i).padStart(2, '0') + '  NAND(' + sig(r.a) + '=' + (signals[r.a] ? 1 : 0) + ', ' + sig(r.bb) + '=' + (signals[r.bb] ? 1 : 0) + ') -> ' + sig(o) + '=' + (signals[o] ? 1 : 0) + mark + last;
      }).join('\\n');
  }
  if (rule.processor && rule.circuitId !== null) $('circuit').value = rule.processor + ' / ' + rule.circuitId;
}

// ---- eval(uint256,bytes), encoded by hand: selector | id | offset | length | RIGHT-padded data ----
function evalCalldata(circuitId, packedHex) {
  const data = packedHex.replace(/^0x/, '').toLowerCase();
  if (!/^[0-9a-f]*$/.test(data) || data.length % 2) throw new Error('packed input must be whole hex bytes');
  const word = (n) => BigInt(n).toString(16).padStart(64, '0');
  return '0x934d06ea' + word(circuitId) + word(64) + word(data.length / 2) + data.padEnd(Math.ceil(data.length / 64) * 64, '0');
}

async function rpc(url, method, params) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message || 'rpc error');
  return body.result;
}

$('onchain').onclick = async () => {
  const outEl = $('chainOut'), detail = $('chainDetail');
  outEl.innerHTML = '<span class="pill dim">reading…</span>'; detail.innerHTML = '';
  try {
    const [proc, idRaw] = ($('circuit').value || '').split('/').map((x) => x.trim());
    if (!/^0x[0-9a-fA-F]{40}$/.test(proc || '')) throw new Error('give a processor address and a circuit id, as 0x… / 12');
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id < 1) throw new Error('circuit id must be a positive integer');
    const url = $('rpc').value.trim();
    const chainId = await rpc(url, 'eth_chainId', []);
    const head = await rpc(url, 'eth_getBlockByNumber', ['latest', false]);
    const bits = []; for (let i = 0; i < 7; i++) bits.push(((state.pmt >> i) & 1) === 1);
    bits.push(state.disabledMember, state.govtEmployee, state.govtEmployeeSpouse, state.largeLandholder);
    const packed = packBits(bits);
    const calldata = evalCalldata(id, packed);
    // pinned by block hash, requireCanonical — the node refuses rather than
    // answering from a side chain
    const result = await rpc(url, 'eth_call', [{ to: proc, data: calldata }, { blockHash: head.hash, requireCanonical: true }]);
    const chainBit = (parseInt(result.slice(-2), 16) & 1) === 1;
    const records = decode(rule.netlistHex);
    const local = run(records, NIN, bits)[2 + NIN + records.length - 1];
    const same = chainBit === local;
    outEl.innerHTML = '<span class="pill ' + (same ? 'ok' : 'bad') + '">' + (same ? 'the chain agrees with this browser' : 'DISAGREEMENT') + '</span>';
    detail.innerHTML =
      '<div class="kv"><span>chain id</span><b>' + parseInt(chainId, 16) + (parseInt(chainId, 16) === 196 ? ' (X Layer)' : ' — not X Layer') + '</b></div>' +
      '<div class="kv"><span>pinned at block</span><b class="mono" style="font-size:11px">' + parseInt(head.number, 16).toLocaleString() + ' · ' + head.hash + '</b></div>' +
      '<div class="kv"><span>eval() returned</span><b class="mono">' + result + '</b></div>' +
      '<div class="kv"><span>on chain / in this browser</span><b>' + (chainBit ? 'ELIGIBLE' : 'NOT ELIGIBLE') + ' / ' + (local ? 'ELIGIBLE' : 'NOT ELIGIBLE') + '</b></div>' +
      '<div style="margin-top:8px"><label>the exact call, for any client</label><div class="hex mono">curl -s ' + url +
      " -H 'content-type: application/json' -d '" + JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: proc, data: calldata }, { blockHash: head.hash, requireCanonical: true }] }) + "'</div></div>";
  } catch (e) {
    outEl.innerHTML = '<span class="pill bad">' + e.message + '</span>';
  }
};

// ---- re-walk a ledger export's hash chain, here ----
async function walk(text) {
  const parsed = JSON.parse(text);
  const items = (parsed.items || parsed).slice().sort((a, b) => a.seq - b.seq);
  if (!items.length) throw new Error('no entries');
  let prev = '0'.repeat(64);
  for (const e of items) {
    const payload = typeof e.payload === 'string' ? e.payload : JSON.stringify(e.payload);
    const expect = await sha256Hex(new TextEncoder().encode(prev + '|' + e.seq + '|' + e.ts + '|' + e.kind + '|' + payload));
    if (e.prevHash !== prev || e.hash !== expect) return { intact: false, brokenAt: e.seq, length: items.length };
    prev = e.hash;
  }
  return { intact: true, length: items.length, head: prev };
}

async function doWalk(text) {
  const outEl = $('ledgerOut'), detail = $('ledgerDetail');
  outEl.innerHTML = '<span class="pill dim">walking…</span>'; detail.innerHTML = '';
  try {
    const r = await walk(text);
    outEl.innerHTML = r.intact
      ? '<span class="pill ok">chain intact · ' + r.length + ' entries</span>'
      : '<span class="pill bad">BROKEN at #' + r.brokenAt + '</span>';
    detail.innerHTML = r.intact
      ? '<div class="kv"><span>recomputed head</span><b class="mono" style="font-size:11px">' + r.head + '</b></div>' +
        '<div style="font-size:12px;color:var(--muted)">Every entry\\u2019s hash was recomputed here and matched the one before it. If an anchor is deployed, this head is what the contract should hold.</div>'
      : '<div style="font-size:12px;color:var(--muted)">Entry #' + r.brokenAt + ' does not hash to what the chain requires: it, or something before it, was altered after the fact.</div>';
  } catch (e) {
    outEl.innerHTML = '<span class="pill bad">' + e.message + '</span>';
  }
}
$('walk').onclick = () => doWalk($('ledgerJson').value);
$('fetchLedger').onclick = async () => {
  try {
    const r = await fetch($('ledgerUrl').value.trim());
    const t = await r.text();
    $('ledgerJson').value = t.slice(0, 200000);
    await doWalk(t);
  } catch (e) { $('ledgerOut').innerHTML = '<span class="pill bad">' + e.message + '</span>'; }
};

$('copyNetlist').onclick = () => navigator.clipboard?.writeText(rule.netlistHex);
$('hashNetlist').onclick = async () => {
  const h = await sha256Hex(hexToBytes(rule.netlistHex));
  $('hashOut').innerHTML = h === rule.netlistSha256
    ? '<span class="pill ok">matches the published sha-256</span>'
    : '<span class="pill bad">' + h + ' — does NOT match</span>';
};
$('pmt').oninput = (e) => { state.pmt = Number(e.target.value); render(); };
$('rule').onchange = (e) => { rule = RULES[Number(e.target.value)]; flagsUi(); render(); };

sel(); flagsUi(); render();
</script>
</body>
</html>
`;

const rules = bake();
mkdirSync(outDir, { recursive: true });
const html = page(rules);
writeFileSync(path.join(outDir, 'index.html'), html);
console.log(`verifier/index.html — ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB, ${rules.length} rule versions baked in`);
for (const r of rules) console.log(`  ${r.ruleId.padEnd(26)} ${String(r.gateCount).padStart(3)} NAND · ${r.byteLength} bytes · sha ${r.netlistSha256.slice(0, 12)}…`);
