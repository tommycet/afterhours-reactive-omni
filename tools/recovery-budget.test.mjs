import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parseRecoveryBudget } from './run-recovery-budget.mjs';

// Parser tests mutate real observed Forge logs, never a JS settlement model.
const forge = spawnSync('forge', ['test', '--match-contract', 'RecoveryBudgetBoundaryTest', '-vv'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
assert.equal(forge.status, 0, forge.stderr + forge.stdout);
const raw = forge.stdout;
const marker = raw.split('\n').find(line => line.trim().startsWith('RECOVERY_BUDGET_RESULT='));
test('accept nine independently executed real Forge results', () => assert.equal(parseRecoveryBudget(raw).length, 9));
test('reject missing run', () => assert.throws(() => parseRecoveryBudget(raw.replace(marker, '')), /nine|missing/i));
test('reject duplicate run', () => assert.throws(() => parseRecoveryBudget(`${raw}\n${marker}`), /duplicate|nine/i));
test('reject malformed marker', () => assert.throws(() => parseRecoveryBudget(raw.replace(marker, '  RECOVERY_BUDGET_RESULT={broken')), /JSON|malformed/i));
test('reject wrong run domain', () => assert.throws(() => parseRecoveryBudget(raw.replace('"n":0', '"n":9')), /domain/i));
test('reject incomplete actions', () => assert.throws(() => parseRecoveryBudget(raw.replace('"ordinal":1', '"ordinal":99')), /ordinal/i));
test('reject missing state', () => assert.throws(() => parseRecoveryBudget(raw.replace('"readyState":', '"lostState":')), /state/i));
test('reject failed Forge suite even with markers', () => assert.throws(() => parseRecoveryBudget(raw.replace('9 passed; 0 failed; 0 skipped', '8 passed; 1 failed; 0 skipped')), /suite/i));

function mutate(change, n = 8) {
  return raw.split('\n').map(line => {
    if (!line.trim().startsWith('RECOVERY_BUDGET_RESULT=')) return line;
    const row = JSON.parse(line.trim().slice('RECOVERY_BUDGET_RESULT='.length));
    if (row.n !== n) return line;
    change(row); return '  RECOVERY_BUDGET_RESULT=' + JSON.stringify(row);
  }).join('\n');
}
for (const [name, change, n] of [
  ['false fresh outcome', r => r.activatedViaFreshRequest = false, 1],
  ['missing redelivery', r => r.oldPayloadAccepted = false, 8],
  ['zero historical deficit', r => r.historicalDeficitSnapshot = '0', 8],
  ['arbitrary boundary selector', r => r.resumeRevertSelector = '0x12345678', 8],
  ['wrong count', r => r.callbackRequests = 1, 8],
  ['not activated', r => r.finalState.session = 1, 8],
  ['pre-ready requests consumed', r => r.preReadyBlockedAttempts = 0, 8],
  ['wrong destination error', r => r.actions[0].revertSelector = '0x12345678', 8],
  ['unbacked collateral', r => { r.readyState.tokenBalance = '1'; r.finalState.tokenBalance = '1'; }, 8],
  ['zero minimum margin contradicts rejection', r => {
    for (const state of [r.readyState, r.finalState, ...r.actions.flatMap(a => [a.destinationBefore, a.destinationAfter])]) state.minMargin = '0';
  }, 8],
  ['payload changed', r => r.actions[1].payloadHash = '0x' + '1'.repeat(64), 8],
]) test('reject semantic mutation: ' + name, () => assert.throws(() => parseRecoveryBudget(mutate(change, n))));

test('archive without Git records unavailable metadata rather than aborting reproduction', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = mkdtempSync(join(tmpdir(), 'afterhours-no-git-'));
  try {
    const runner = await import('./run-recovery-budget.mjs');
    assert.deepEqual(runner.readGitMetadata(directory), { gitHead: null, dirty: null, gitMetadata: 'UNAVAILABLE' });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
