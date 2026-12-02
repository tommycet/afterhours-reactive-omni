#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const prefix = 'RECOVERY_BUDGET_RESULT=';
const fail = message => { throw new Error(message); };
const check = (condition, message) => { if (!condition) fail(message); };
const hex32 = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value);
const rowsPayloadHash = row => row.actions[0]?.payloadHash;
const selector = value => typeof value === 'string' && /^0x[0-9a-f]{8}$/i.test(value);
function state(s) {
  check(s && typeof s === 'object', 'missing state');
  for (const field of ['phase', 'session', 'round', 'timestamp', 'cutoff']) check(Number.isSafeInteger(s[field]) && s[field] >= 0, `malformed state ${field}`);
  for (const field of ['longClaim', 'shortClaim', 'feeClaim', 'escrow', 'deficit', 'tokenBalance', 'minMargin']) check(typeof s[field] === 'string' && /^(0|[1-9][0-9]*)$/.test(s[field]), `malformed state ${field}`);
  check(typeof s.processed === 'boolean', 'malformed state processed');
}

/** Parse only actual emitted markers; do not derive economic outcomes. */
export function parseRecoveryBudget(stdout) {
  check(typeof stdout === 'string', 'malformed stdout');
  check(/Suite result: ok\. 9 passed; 0 failed; 0 skipped;/.test(stdout) && !/\[FAIL|Suite result: FAILED/.test(stdout), 'Forge suite missing or failed');
  const rows = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.includes(prefix)) continue;
    check(line.trimStart().startsWith(prefix), 'malformed marker');
    let row;
    try { row = JSON.parse(line.trim().slice(prefix.length)); } catch { fail('malformed JSON marker'); }
    check(row && Number.isInteger(row.n) && row.n >= 0 && row.n <= 8, 'run domain must be 0..8');
    check(!rows.some(other => other.n === row.n), 'duplicate run');
    check(row.reactiveChainId === 5318008, 'wrong fixture chain');
    for (const field of ['transitionKey', 'digest', 'bookCodeHash', 'coordinatorCodeHash']) check(hex32(row[field]), `malformed ${field}`);
    for (const field of ['book', 'coordinator']) check(typeof row[field] === 'string' && /^0x[0-9a-f]{40}$/i.test(row[field]), `malformed ${field}`);
    for (const field of ['activatedViaFreshRequest', 'oldPayloadAccepted']) check(typeof row[field] === 'boolean', `missing ${field}`);
    for (const field of ['resumeRevertSelector', 'retryRevertSelector']) check(selector(row[field]), `malformed ${field}`);
    check(Number.isInteger(row.callbackRequests) && row.callbackRequests >= 0 && row.callbackRequests <= 8, 'malformed request count');
    check(typeof row.historicalDeficitSnapshot === 'string' && /^(0|[1-9][0-9]*)$/.test(row.historicalDeficitSnapshot), 'missing historical deficit');
    state(row.readyState); state(row.finalState);
    check(row.preReadyBlockedAttempts === 8, 'missing pre-ready budget protection');
    check(row.historicalDeficitSnapshot === '5000000000000000000', 'wrong historical deficit');
    check(row.activatedViaFreshRequest === (row.n < 8) && row.oldPayloadAccepted === (row.n === 8), 'wrong recovery boundary outcome');
    check(row.callbackRequests === Math.min(row.n + 1, 8), 'wrong boundary request count');
    const expectedError = row.n === 8 ? '0x19328bcf' : '0x00000000';
    check(row.resumeRevertSelector === expectedError && row.retryRevertSelector === expectedError, 'wrong boundary revert selector');
    const ready = row.readyState, final = row.finalState;
    check(ready.phase === 3 && ready.session === 1 && ready.round === 2 && !ready.processed
      && ready.deficit === '0' && ready.longClaim === '205000000000000000000'
      && ready.shortClaim === '50000000000000000000' && ready.minMargin === '50000000000000000000', 'wrong ready state');
    check(final.phase === 1 && final.session === 2 && final.round === 3 && final.processed
      && final.deficit === '0', 'final state did not activate session two');
    for (const field of ['longClaim', 'shortClaim', 'feeClaim', 'escrow', 'tokenBalance', 'minMargin', 'timestamp', 'cutoff'])
      check(final[field] === ready[field], `activation changed ${field}`);
    for (const snapshot of [ready, final]) {
      check(BigInt(snapshot.longClaim) + BigInt(snapshot.shortClaim) + BigInt(snapshot.feeClaim) === BigInt(snapshot.escrow)
        && snapshot.escrow === snapshot.tokenBalance && snapshot.timestamp < snapshot.cutoff
        && BigInt(snapshot.longClaim) >= BigInt(snapshot.minMargin) && BigInt(snapshot.shortClaim) >= BigInt(snapshot.minMargin), 'unbacked or expired state');
    }
    check(Array.isArray(row.actions) && row.actions.length === row.n, 'missing action sequence');
    row.actions.forEach((action, index) => {
      check(action.ordinal === index + 1, 'malformed action ordinal');
      check(action.requestCountBefore === index && action.requestCountAfter === index + 1 && action.emittedCallbackCount === 1, 'malformed request evidence');
      check(action.result === 'REVERT' && selector(action.revertSelector) && hex32(action.payloadHash), 'malformed callback result');
      check(action.revertSelector === '0x41c092a9', 'wrong destination rejection');
      state(action.destinationBefore); state(action.destinationAfter);
      const before = action.destinationBefore;
      check(before.phase === 3 && before.session === 1 && before.round === 2 && !before.processed
        && before.deficit === '0' && before.shortClaim === '49000000000000000000', 'wrong fault state');
      check(BigInt(before.shortClaim) < BigInt(before.minMargin), 'fault does not violate margin');
      for (const field of ['longClaim', 'feeClaim', 'minMargin', 'timestamp', 'cutoff'])
        check(before[field] === ready[field], `fault changed ${field}`);
      check(BigInt(before.escrow) + 10n ** 18n === BigInt(ready.escrow)
        && before.tokenBalance === before.escrow, 'wrong fault backing');
      check(action.payloadHash === rowsPayloadHash(row), 'callback payload changed');
      check(JSON.stringify(action.destinationBefore) === JSON.stringify(action.destinationAfter), 'rejected callback changed state');
    });
    rows.push(row);
  }
  check(rows.length === 9, 'missing runs: exactly nine required');
  return rows.sort((a, b) => a.n - b.n);
}

/** Git is optional provenance; content hashes remain the reproduction identity. */
export function readGitMetadata(cwd = root) {
  const unavailable = { gitHead: null, dirty: null, gitMetadata: 'UNAVAILABLE' };
  const run = args => spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const location = run(['rev-parse', '--show-toplevel']);
  if (location.error || location.status !== 0 || resolve(location.stdout.trim()) !== resolve(cwd)) return unavailable;
  const head = run(['rev-parse', 'HEAD']);
  const status = run(['status', '--porcelain']);
  if (head.error || status.error || head.status !== 0 || status.status !== 0
    || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(head.stdout.trim())) return unavailable;
  return { gitHead: head.stdout.trim(), dirty: status.stdout.trim().length > 0, gitMetadata: 'AVAILABLE' };
}

function command(name, args) {
  const result = spawnSync(name, args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) fail(`${name} failed: ${result.error ?? result.stderr ?? result.status}`);
  return result.stdout.trim();
}
function sourceHashes() {
  const files = ['foundry.toml', 'test/helpers/AfterhoursFixture.sol', 'test/integration/RecoveryBudgetBoundary.t.sol', 'tools/run-recovery-budget.mjs', 'tools/recovery-budget.test.mjs'];
  function walk(dir) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (entry.isFile() && entry.name.endsWith('.sol')) files.push(rel);
    }
  }
  walk('src'); walk('vendor');
  return Object.fromEntries(files.sort().map(file => [file, createHash('sha256').update(readFileSync(join(root, file))).digest('hex')]));
}
export function runRecoveryBudget(outputPath) {
  check(outputPath, 'usage: node tools/run-recovery-budget.mjs /absolute/scratch/result.json');
  const out = resolve(outputPath);
  check(!existsSync(out) && !existsSync(`${out}.forge.log`), 'refusing to overwrite existing artifacts');
  const before = sourceHashes();
  const run = spawnSync('forge', ['test', '--match-contract', 'RecoveryBudgetBoundaryTest', '-vv'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  writeFileSync(`${out}.forge.log`, `${run.stdout ?? ''}\n${run.stderr ?? ''}`, { flag: 'wx' });
  check(!run.error && run.status === 0, `Forge execution failed; inspect ${out}.forge.log`);
  const runs = parseRecoveryBudget(run.stdout);
  check(JSON.stringify(before) === JSON.stringify(sourceHashes()), 'source changed during Forge execution; discard run');
  const report = {
    schemaVersion: 2,
    provenance: 'AUTHORIZED_FIXTURE',
    source: { ...readGitMetadata(), sourceFileHashes: before, forgeVersion: command('forge', ['--version']) },
    model: { nValues: runs.map(row => row.n), proxyMode: 'LOCAL_CONFIGURED_PROXY', timePolicy: 'FIXED_BEFORE_CUTOFF', preReadyPolicy: 'EIGHT_OWNER_ATTEMPTS_REJECTED_WITH_ZERO_REQUESTS', deliveryFault: 'WITHDRAWAL_AFTER_READY_BEFORE_DELIVERY', readinessDeliveryPolicy: 'WITHDRAWAL_REVISIONS_DELAYED_DURING_FAULT_SCHEDULE', serviceRedeliveryAssumed: false, redeliveryControl: 'LOCAL_CAPABILITY_ONLY_NOT_TRANSPORT_GUARANTEE', excluded: ['public network execution', 'transport redelivery guarantee', 'permanent irrecoverability', 'global minimality', 'latency or keeper comparison'] },
    rawForgeLog: relative(root, out).startsWith('..') || isAbsolute(relative(root, out)) ? `${out}.forge.log` : `${relative(root, out)}.forge.log`,
    runs
  };
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  console.log(JSON.stringify({ artifact: out, runsObserved: runs.length, rows: runs.map(({ n, activatedViaFreshRequest, oldPayloadAccepted, callbackRequests }) => ({ n, activatedViaFreshRequest, oldPayloadAccepted, callbackRequests })) }, null, 2));
  return report;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { runRecoveryBudget(process.argv[2]); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
