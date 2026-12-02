#!/usr/bin/env bun
// Executes canonical Foundry tests. This file has no economic-state model.
import { mkdir, rename, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const TEST_PATH = "test/integration/Interleavings.t.sol";
const SUITE = `${TEST_PATH}:InterleavingsTest`;
const DEFAULT_SEED = "0xA17E";
const REACTIVE_TX_GAS_CAP = "900000";
const PHASES: Record<string, true> = { UNOPENED: true, ACTIVE: true, CUTOFF: true, CLOSED: true, PAUSED_INSOLVENT: true, DISPUTED: true, DIVERGED: true };
const STATUSES: Record<string, true> = { observed: true, requested: true, acknowledged: true, reconciled: true, unresolved: true, disputed: true };
const MARKER_KINDS: Record<string, true> = { META: true, SNAPSHOT: true, STEP: true, ASSERT: true, DONE: true, BUDGET: true };
const SNAPSHOT_KEYS = ["phase", "currentSession", "currentRound", "orderCutoff", "entryBasis", "longClaim", "shortClaim", "feeClaim", "accountedEscrow", "outstandingDeficit", "tokenBalance", "nextLongMarginReady", "nextShortMarginReady"];
const SCENARIOS = Object.freeze([
  { id: "golden-settlement", testFunction: "testGoldenSettlement", actions: ["origin-open", "react", "book-open", "book-pair", "book-close", "ack", "cover", "withdraw"], reference: true },
  { id: "scheduled-half-pair", testFunction: "testScheduledHalfPair", actions: ["origin-open", "react", "book-open", "book-pair", "origin-close", "book-close", "freeze", "ack"], reference: false },
  { id: "early-open", testFunction: "testEarlyOpen", actions: ["origin-open", "react", "book-open", "book-pair", "origin-close", "book-close", "ack", "early-open"], reference: true },
  { id: "conflicting-close", testFunction: "testConflictingClose", actions: ["origin-open", "react", "book-open", "origin-close", "book-close", "ack", "conflict", "retry"], reference: true },
  { id: "under-margined-reopen", testFunction: "testUnderMarginedReopen", actions: ["origin-open", "react", "book-open", "origin-close", "book-close", "ack", "under-margin", "deposit", "retry", "book-open"], reference: true },
  { id: "partial-coverage", testFunction: "testPartialCoverage", actions: ["origin-open", "react", "book-open", "origin-close", "book-close", "ack", "withdraw", "under-margin", "cover", "deposit", "react"], reference: true },
  { id: "replay", testFunction: "testReplay", actions: ["origin-open", "react", "book-open", "origin-close", "book-close", "ack", "replay", "cross-book", "invalid-source"], reference: true },
  { id: "gap-reopen", testFunction: "testGapReopen", actions: ["origin-open", "react", "book-open", "origin-close", "book-close", "freeze", "ack", "gap"], reference: true },
  { id: "bounded-random", testFunction: "testBoundedDeterministicRandom", actions: ["origin-open", "react", "book-open", "origin-close", "book-close", "ack", "random"], reference: true },
] as const);
type Scenario = (typeof SCENARIOS)[number];
const BY_ID = new Map<string, Scenario>(SCENARIOS.map((scenario) => [scenario.id, scenario]));

// All selectors independently fixed to the canonical Solidity signatures.
const SELECTORS: Readonly<Record<string, readonly [string, string, string]>> = Object.freeze({
  "0x0daea4dc": ["origin-open", "ReferenceSession.submitOpen(uint64,int256,uint256,uint256)", "base-sepolia"],
  "0xec5cc426": ["origin-close", "ReferenceSession.submitClose(uint64,int256,uint256,uint256,uint8)", "base-sepolia"],
  "0x6aade03e": ["origin-recover", "ReferenceSession.recoverSession(bytes32)", "base-sepolia"],
  "0x0d152c2c": ["react", "SessionContinuityReactive.react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256))", "reactive-lasna"],
  "0x60b416d2": ["book-open", "SessionBook.onOpen(address,bytes)", "unichain-sepolia"],
  "0x415c57b8": ["book-close", "SessionBook.onClose(address,bytes)", "unichain-sepolia"],
  "0x849da266": ["book-pair", "SessionBook.submitOrder((uint256,address,address,bytes32,uint64,uint64,int256,uint8,int256,uint256,uint256),bytes)", "unichain-sepolia"],
  "0xddf25c8b": ["freeze", "SessionBook.freezeCutoff()", "unichain-sepolia"],
  "0xd05a587a": ["deposit", "SessionBook.depositMarginFor(address,uint256)", "unichain-sepolia"],
  "0x19bd1776": ["deposit", "SessionBook.depositMargin(uint256)", "unichain-sepolia"],
  "0xe3437a3c": ["cover", "SessionBook.coverDeficit(uint256)", "unichain-sepolia"],
  "0x0cea7534": ["withdraw", "SessionBook.withdrawMargin(uint256)", "unichain-sepolia"],
  "0x5e318e07": ["fee", "SessionBook.withdrawFees(uint256)", "unichain-sepolia"],
  "0x9d97071b": ["retry", "SessionContinuityReactive.retryCallback(bytes32)", "reactive-lasna"],
  "0xa9781fb2": ["resume", "SessionContinuityReactive.resumeOpenAfterCoverage(uint64)", "reactive-lasna"],
} as const);

type Marker = { kind: string; payload: string; raw: string };
type JsonObject = Record<string, unknown>;
type Budget = {
  scenario: string; operation: string; source: string; ordinal: string;
  gasUsed: string; executionCap: string; withinCap: boolean; provenance: string;
};

function fail(message: string): never { throw new Error(message); }
function object(value: unknown, where: string): JsonObject {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(`${where}: expected JSON object`);
  return value as JsonObject;
}
function exactKeys(value: JsonObject, keys: readonly string[], where: string): void {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) fail(`${where}: keys ${actual.join(",")}; expected ${expected.join(",")}`);
}
function stringValue(value: unknown, where: string): string {
  if (typeof value !== "string" || value.length === 0) fail(`${where}: expected nonempty string`);
  return value;
}
function decimal(value: unknown, where: string): string {
  const result = stringValue(value, where);
  if (!/^(0|[1-9][0-9]*)$/.test(result)) fail(`${where}: expected canonical decimal string`);
  return result;
}
function hash(value: unknown, where: string): string {
  const result = stringValue(value, where);
  if (!/^0x[0-9a-fA-F]{64}$/.test(result)) fail(`${where}: expected 32-byte hash`);
  return result;
}
function nullableHash(value: unknown, where: string): string | null {
  const result = hash(value, where);
  return /^0x0{64}$/.test(result) ? null : result;
}
function boolean(value: unknown, where: string): boolean {
  if (typeof value !== "boolean") fail(`${where}: expected boolean`);
  return value;
}
function address(value: unknown, where: string): string {
  const result = stringValue(value, where);
  if (!/^0x[0-9a-fA-F]{40}$/.test(result)) fail(`${where}: expected address`);
  return result;
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value as object).sort().map((key) => `${JSON.stringify(key)}:${stable((value as JsonObject)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function equal(a: unknown, b: unknown): boolean { return stable(a) === stable(b); }
function sameActual(expected: unknown, observed: unknown): boolean {
  if (typeof expected === "boolean" || typeof observed === "boolean") return expected === observed;
  return String(expected) === String(observed);
}
function jsonParse(text: string, where: string): unknown {
  try { return JSON.parse(text); } catch (error) { fail(`${where}: malformed JSON (${(error as Error).message})`); }
}

function snapshot(value: unknown, where: string): JsonObject {
  const s = object(value, where);
  exactKeys(s, SNAPSHOT_KEYS, where);
  const phase = stringValue(s.phase, `${where}.phase`);
  if (PHASES[phase] !== true) fail(`${where}.phase: disallowed phase ${phase}`);
  for (const key of SNAPSHOT_KEYS.slice(1, 11)) decimal(s[key], `${where}.${key}`);
  boolean(s.nextLongMarginReady, `${where}.nextLongMarginReady`);
  boolean(s.nextShortMarginReady, `${where}.nextShortMarginReady`);
  if (BigInt(s.accountedEscrow as string) + BigInt(s.outstandingDeficit as string) !== BigInt(s.longClaim as string) + BigInt(s.shortClaim as string) + BigInt(s.feeClaim as string)) {
    fail(`${where}: claim conservation does not hold in captured Solidity snapshot`);
  }
  if (BigInt(s.tokenBalance as string) < BigInt(s.accountedEscrow as string)) fail(`${where}: token balance below accounted escrow`);
  return s;
}

function provenance(value: unknown, where: string): JsonObject | null {
  if (value === null) return null;
  const p = object(value, where);
  exactKeys(p, ["chainId", "emitter", "txHash", "blockHash", "blockNumber", "logIndex"], where);
  decimal(p.chainId, `${where}.chainId`); address(p.emitter, `${where}.emitter`);
  hash(p.txHash, `${where}.txHash`); hash(p.blockHash, `${where}.blockHash`);
  decimal(p.blockNumber, `${where}.blockNumber`); decimal(p.logIndex, `${where}.logIndex`);
  return p;
}

function step(value: unknown, scenario: Scenario, where: string): { step: JsonObject; category: string } {
  const s = object(value, where);
  exactKeys(s, ["id", "label", "action", "status", "chain", "transitionKey", "payloadDigest", "callbackRequestOrdinal", "logRecord", "confidence", "before", "after"], where);
  decimal(s.id, `${where}.id`); stringValue(s.label, `${where}.actionLabel`);
  const actionText = stringValue(s.action, `${where}.action`);
  const match = /^(.+) \[(0x[0-9a-fA-F]{8})\]$/.exec(actionText);
  if (!match) fail(`${where}.action: malformed canonical action/selector`);
  const expected = SELECTORS[match[2].toLowerCase()];
  if (!expected) fail(`${where}.action: selector ${match[2]} is not allowlisted`);
  if (match[1] !== expected[1]) fail(`${where}.action: ${match[1]} does not match fixed selector ${match[2]}`);
  let status = stringValue(s.status, `${where}.status`);
  if (status === "replayed") status = "reconciled";
  if (STATUSES[status] !== true) fail(`${where}.status: frozen schema violation ${status}`);
  if (s.chain !== expected[2]) fail(`${where}.chain: selector ${match[1]} cannot be assigned to ${String(s.chain)}`);
  s.status = status;
  const transition = s.transitionKey === null ? null : nullableHash(s.transitionKey, `${where}.transitionKey`);
  const digest = s.payloadDigest === null ? null : nullableHash(s.payloadDigest, `${where}.payloadDigest`);
  s.transitionKey = transition; s.payloadDigest = digest;
  if (s.callbackRequestOrdinal !== null) decimal(s.callbackRequestOrdinal, `${where}.callbackRequestOrdinal`);
  s.logRecord = provenance(s.logRecord, `${where}.logRecord`);
  if (s.confidence !== null) {
    const c = object(s.confidence, `${where}.confidence`);
    exactKeys(c, ["latest", "safe", "finalized"], `${where}.confidence`);
    if (c.latest !== true || c.safe !== null || c.finalized !== null) fail(`${where}.confidence: local authorized fixture cannot claim chain finality`);
  }
  if (s.before === null || s.after === null) fail(`${where}: before/after canonical snapshots are required`);
  s.before = snapshot(s.before, `${where}.before`); s.after = snapshot(s.after, `${where}.after`);
  const category = expected[0] === "react" && (s.label as string).includes("acknowledgement") ? "ack" : expected[0];
  return { step: s, category };
}

function markersFrom(logs: unknown[], where: string): Marker[] {
  const markers: Marker[] = [];
  for (const item of logs) {
    if (typeof item !== "string") continue;
    for (const raw of item.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line.startsWith("AH1|")) continue;
      if (/^AH1\|[^\n]*AH1\|/.test(line)) fail(`${where}: two marker records on one line`);
      const separator = line.indexOf("|", 4);
      if (separator < 0) fail(`${where}: marker without payload`);
      const kind = line.slice(4, separator);
      if (MARKER_KINDS[kind] !== true) fail(`${where}: unknown marker kind ${kind}`);
      const payload = line.slice(separator + 1);
      jsonParse(payload.startsWith("initial|") || payload.startsWith("final|") ? payload.slice(payload.indexOf("|") + 1) : payload, `${where}.${kind}`);
      markers.push({ kind, payload, raw: line });
    }
  }
  return markers;
}

async function execute(scenario: Scenario, seed: string, canonicalSeed: string): Promise<{ trace: JsonObject; budgets: Budget[] }> {
  const env = {
    ...process.env,
    AH_TRACE_MARKERS: "1",
    AH_SCENARIO_ID: scenario.id,
    AH_TEST_FUNCTION: scenario.testFunction,
    AH_SEED: seed,
    AH_CANONICAL_SEED: canonicalSeed,
    NO_COLOR: "1",
  };
  const command = [
    process.env.FORGE_BIN || "forge", "test", "--json", "-vv",
    "--match-path", TEST_PATH, "--match-contract", "^InterleavingsTest$", "--match-test", `^${scenario.testFunction}\\(`,
  ];
  const child = Bun.spawn(command, { cwd: ROOT, env, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ]);
  if (!stdout.trim()) fail(`${scenario.id}: forge exited ${code} without JSON. ${stderr.trim()}`);
  const report = object(jsonParse(stdout.trim(), `${scenario.id}.forge-json`), `${scenario.id}.forge-json`);
  const suite = object(report[SUITE], `${scenario.id}: missing exact suite ${SUITE}`);
  const results = object(suite.test_results, `${scenario.id}.test_results`);
  const result = object(results[`${scenario.testFunction}()`], `${scenario.id}: missing selected canonical test result`);
  const decoded = Array.isArray(result.decoded_logs) ? result.decoded_logs : [];
  let markers = markersFrom(decoded, scenario.id);
  if (markers.length === 0 && Array.isArray(result.logs)) markers = markersFrom(result.logs, scenario.id);
  if (code !== 0 || result.status !== "Success") fail(`${scenario.id}: canonical Forge assertion failed (${String(result.reason || result.status)}, exit ${code}). ${stderr.trim()}`);
  if (markers.length === 0) fail(`${scenario.id}: forge succeeded without canonical markers; refusing to fabricate a trace`);
  return assemble(scenario, canonicalSeed, markers);
}

function assemble(scenario: Scenario, seed: string, markers: Marker[]): { trace: JsonObject; budgets: Budget[] } {
  if (markers[0]?.kind !== "META") fail(`${scenario.id}: META must be first`);
  const meta = object(jsonParse(markers[0].payload, `${scenario.id}.META`), `${scenario.id}.META`);
  exactKeys(meta, ["seed", "scenario", "canonical", "initial", "final", "steps", "assertions"], `${scenario.id}.META`);
  stringValue(meta.seed, `${scenario.id}.META.seed`);
  const scenarioMeta = object(meta.scenario, `${scenario.id}.scenario`);
  exactKeys(scenarioMeta, ["id", "title", "narrative", "provenance"], `${scenario.id}.scenario`);
  if (scenarioMeta.id !== scenario.id || scenarioMeta.provenance !== "AUTHORIZED_FIXTURE") fail(`${scenario.id}: META scenario or provenance mismatch`);
  stringValue(scenarioMeta.title, `${scenario.id}.scenario.title`); stringValue(scenarioMeta.narrative, `${scenario.id}.scenario.narrative`);
  const canonical = object(meta.canonical, `${scenario.id}.canonical`);
  exactKeys(canonical, ["testPath", "testFunction", "seed"], `${scenario.id}.canonical`);
  if (canonical.testPath !== TEST_PATH || canonical.testFunction !== scenario.testFunction || canonical.seed !== seed || meta.seed !== seed) fail(`${scenario.id}: forged canonical identity or seed marker`);
  if (meta.initial !== "initial" || meta.final !== "final" || meta.steps !== "steps" || meta.assertions !== "assertions") fail(`${scenario.id}: META keys must address actual arrays, not data`);

  const steps: JsonObject[] = [];
  const assertions: JsonObject[] = [];
  const budgets: Budget[] = [];
  const categories = new Set<string>();
  const snapshots: Record<string, JsonObject> = {};
  let done = false;
  for (const marker of markers.slice(1)) {
    if (done) fail(`${scenario.id}: marker emitted after DONE`);
    if (marker.kind === "STEP") {
      const parsed = step(jsonParse(marker.payload, `${scenario.id}.STEP`), scenario, `${scenario.id}.step[${steps.length}]`);
      if (parsed.step.id !== String(steps.length + 1)) fail(`${scenario.id}: nonsequential step id`);
      if (steps.length > 0 && !equal(steps[steps.length - 1].after, parsed.step.before)) fail(`${scenario.id}: discontinuous canonical before/after snapshots at ${parsed.step.id}`);
      categories.add(parsed.category);
      const label = (parsed.step.label as string).toLowerCase();
      const specialActions: Record<string, string> = {
        "conflicting": "conflict", "early open": "early-open", "under-margin": "under-margin",
        "cross-book": "cross-book", "reordered": "replay", "replaying": "replay",
        "bounded random": "random", "unscheduled": "gap",
      };
      for (const [text, category] of Object.entries(specialActions)) if (label.includes(text)) categories.add(category);
      steps.push(parsed.step);
    } else if (marker.kind === "ASSERT") {
      const a = object(jsonParse(marker.payload, `${scenario.id}.ASSERT`), `${scenario.id}.assertion[${assertions.length}]`);
      exactKeys(a, ["expression", "expected", "observed", "passed"], `${scenario.id}.assertion`);
      stringValue(a.expression, `${scenario.id}.assertion.expression`);
      stringValue(a.expected, `${scenario.id}.assertion.expected`); stringValue(a.observed, `${scenario.id}.assertion.observed`);
      if (a.passed !== true || !sameActual(a.expected, a.observed)) fail(`${scenario.id}: failed or dishonest assertion ${a.expression}`);
      if (String(a.expression).startsWith("replay.invalid")) categories.add("invalid-source");
      assertions.push(a);
    } else if (marker.kind === "SNAPSHOT") {
      const separator = marker.payload.indexOf("|");
      if (separator < 0) fail(`${scenario.id}: SNAPSHOT requires initial| or final| discriminator and JSON`);
      const side = marker.payload.slice(0, separator);
      if (side !== "initial" && side !== "final") fail(`${scenario.id}: invalid SNAPSHOT discriminator ${side}`);
      if (snapshots[side]) fail(`${scenario.id}: duplicate ${side} snapshot`);
      snapshots[side] = snapshot(jsonParse(marker.payload.slice(separator + 1), `${scenario.id}.${side}`), `${scenario.id}.${side}`);
    } else if (marker.kind === "DONE") {
      const d = object(jsonParse(marker.payload, `${scenario.id}.DONE`), `${scenario.id}.DONE`);
      exactKeys(d, ["status", "steps", "assertions"], `${scenario.id}.DONE`);
      if (d.status !== "complete" || decimal(d.steps, `${scenario.id}.DONE.steps`) !== String(steps.length) || decimal(d.assertions, `${scenario.id}.DONE.assertions`) !== String(assertions.length)) fail(`${scenario.id}: DONE count/status mismatch`);
      done = true;
    } else if (marker.kind === "BUDGET") {
      const b = object(jsonParse(marker.payload, `${scenario.id}.BUDGET`), `${scenario.id}.BUDGET`);
      exactKeys(b, ["scenario", "operation", "source", "ordinal", "gasUsed", "executionCap", "withinCap", "provenance"], `${scenario.id}.BUDGET`);
      if (b.scenario !== scenario.id || b.operation !== "SessionContinuityReactive.react" || b.provenance !== "AUTHORIZED_FIXTURE") fail(`${scenario.id}: invalid reactive-gas measurement identity`);
      stringValue(b.source, `${scenario.id}.BUDGET.source`);
      if (decimal(b.gasUsed, `${scenario.id}.BUDGET.gasUsed`) === "0") fail(`${scenario.id}: missing or empty react measurement`);
      decimal(b.ordinal, `${scenario.id}.BUDGET.ordinal`);
      if (b.executionCap !== REACTIVE_TX_GAS_CAP) fail(`${scenario.id}: not the documented 900k reactive transaction cap`);
      const withinCap = boolean(b.withinCap, `${scenario.id}.BUDGET.withinCap`);
      if (withinCap !== (BigInt(b.gasUsed as string) <= BigInt(REACTIVE_TX_GAS_CAP))) fail(`${scenario.id}: falsified gas-budget result`);
      if (!withinCap) fail(`${scenario.id}: canonical react used ${String(b.gasUsed)} gas above documented 900000 cap`);
      budgets.push(b as unknown as Budget);
    } else if (marker.kind === "META") fail(`${scenario.id}: duplicate META`);
  }
  if (!done) fail(`${scenario.id}: successful test ended without DONE marker`);
  if (!snapshots.initial || !snapshots.final || steps.length === 0 || assertions.length < 3 || budgets.length === 0) fail(`${scenario.id}: incomplete trace (snapshots, steps, assertions, gas budgets required)`);
  if (snapshots.initial.phase !== "UNOPENED") fail(`${scenario.id}: initial canonical state must be UNOPENED`);
  if (!equal(steps[0].before, snapshots.initial) || !equal(steps[steps.length - 1].after, snapshots.final)) fail(`${scenario.id}: initial/final snapshots are not linked to canonical step chain`);
  for (const action of scenario.actions) if (!categories.has(action)) fail(`${scenario.id}: required canonical action missing: ${action}`);
  const expressions = assertions.map((a) => String(a.expression));
  if (!expressions.some((expression) => expression.endsWith(".sumClaims")) || !expressions.some((expression) => expression.endsWith(".tokenBacking"))) fail(`${scenario.id}: independent token/conservation assertions missing`);
  if (scenario.reference && !expressions.some((expression) => expression.includes(".reference."))) fail(`${scenario.id}: independent close arithmetic assertions missing`);
  const trace = {
    schemaVersion: 1,
    scenario: scenarioMeta,
    canonical,
    initial: snapshots.initial,
    final: snapshots.final,
    steps,
    assertions,
  };
  exactKeys(trace as unknown as JsonObject, ["schemaVersion", "scenario", "canonical", "initial", "final", "steps", "assertions"], `${scenario.id}.trace`);
  return { trace, budgets };
}

function usage(): never {
  fail("Usage: bun harness/run.ts (--all | --scenario <allowlisted-id>) [--seed 0xA17E] [--out fixtures/golden-traces.json] [--budget-out fixtures/reactive-gas-budget.json] [--check]");
}
function parseArgs(argv: string[]) {
  let all = false; let check = false; let seedInput = DEFAULT_SEED;
  const ids: string[] = []; let out = "fixtures/golden-traces.json"; let budgetOut = "fixtures/reactive-gas-budget.json";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--all") all = true;
    else if (arg === "--check") check = true;
    else if (["--scenario", "--seed", "--out", "--budget-out"].includes(arg)) {
      const value = argv[++i]; if (value === undefined) usage();
      if (arg === "--scenario") { if (!BY_ID.has(value)) fail(`Scenario not in fixed allowlist: ${value}`); ids.push(value); }
      if (arg === "--seed") seedInput = value;
      if (arg === "--out") out = value;
      if (arg === "--budget-out") budgetOut = value;
    } else usage();
  }
  if (all === (ids.length > 0)) usage();
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(seedInput)) fail("--seed must be a 0x hexadecimal value of at most 256 bits");
  const seed = BigInt(seedInput);
  if (seed === 0n) fail("--seed must be nonzero for bounded random execution");
  return { all, check, seed, canonicalSeed: `0x${seed.toString(16)}`, ids: all ? SCENARIOS.map((s) => s.id) : [...new Set(ids)], out, budgetOut };
}

async function checkedText(path: string, expected: string, check: boolean, label: string): Promise<void> {
  if (check) {
    let existing: string;
    try { existing = await readFile(path, "utf8"); } catch { fail(`${label}: --check cannot find ${path}`); }
    if (existing !== expected) fail(`${label}: canonical output differs from ${path}; no file overwritten`);
    console.log(`${label}: ${path} verified byte-for-byte`);
    return;
  }
}
async function atomicWrite(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  await Bun.write(temporary, content);
  await rename(temporary, path);
}

try {
  const options = parseArgs(Bun.argv.slice(2));
  const selected = options.ids.map((id) => BY_ID.get(id)!);
  const traces: JsonObject[] = []; const budgets: Budget[] = [];
  for (const scenario of selected) {
    const produced = await execute(scenario, options.seed.toString(), options.canonicalSeed);
    traces.push(produced.trace); budgets.push(...produced.budgets);
    console.log(`${scenario.id}: canonical Foundry path passed (${produced.trace.steps.length} steps, ${produced.trace.assertions.length} assertions, ${produced.budgets.length} react measurements)`);
  }
  const outPath = resolve(ROOT, options.out);
  const budgetPath = resolve(ROOT, options.budgetOut);
  if (outPath === budgetPath) fail("Trace and gas-budget outputs must be different files");
  const text = `${JSON.stringify(traces, null, 2)}\n`;
  const budgetText = `${JSON.stringify({
    measurement: "canonical-solidity-gasleft",
    executionCap: REACTIVE_TX_GAS_CAP,
    provenance: "AUTHORIZED_FIXTURE",
    liveReadiness: "NOT_CLAIMED",
    budgets,
  }, null, 2)}\n`;
  await checkedText(outPath, text, options.check, "golden-traces");
  await checkedText(budgetPath, budgetText, options.check, "reactive-gas-budget");
  if (!options.check) {
    await atomicWrite(outPath, text);
    await atomicWrite(budgetPath, budgetText);
    console.log(`Wrote ${selected.length} traces to ${outPath}`);
    console.log(`Wrote separate non-golden react gas measurements to ${budgetPath}`);
  }
} catch (error) {
  console.error(`HARNESS FAILURE: ${(error as Error).message}`);
  process.exitCode = 1;
}
