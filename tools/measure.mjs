#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_CONFIG, CHAIN_CONFIG, loadDeployment, RpcClient,
} from "./lib/deployment.mjs";
import {
  addressAt, bytes32At, decimal, functionSelector, keccakHex, abiEncodeWords,
} from "./lib/afterhours.mjs";
import {
  ACTION_OPEN, ACTION_CLOSE, getCanonicalReceipt, readOriginAction, readCallbackRequest,
  readDestinationAck, receiptEvidence, verifyLogSource, readBinding, readDebtAndReserve, checkBindings,
} from "./lib/correlation.mjs";
import { measureWebsocket, writeBaseline } from "./lib/websocket-baseline.mjs";
import {deriveTiming} from "./timing.mjs";

const HELP = `Usage:
  node tools/measure.mjs --help
  node tools/measure.mjs --close-origin-tx HASH --close-reactive-tx HASH \
    --close-callback-tx HASH --open-origin-tx HASH --open-reactive-tx HASH \
    --open-callback-tx HASH [options]
  node tools/measure.mjs --baseline-only --ws-url WSS_URL [--ws-samples 3]

All six transaction hashes are required because this tool does not send transactions and
does not guess which partially matching event is canonical. Matches require exact signed
payload and transition digests, session/round continuity, and successful receipts.
Options:
  --config FILE         default config/deployments.json
  --chains FILE        default config/chains.json
  --origin-rpc URL     BASE_RPC override; react/dest use --react-rpc/--dest-rpc
  --timeout-ms N       per JSON-RPC request, default 15000
  --budget-seconds N   close-origin to open-callback ceiling, default 120
  --structural-only   verify all six receipts and acknowledgements; latency and budget are null
  --require-safe       exclude truncated/partial finality and require safe on all chains
  --require-finalized  require finalized on all chains; unsafe or unavailable fails closed
  --output FILE        default evidence/live-loop.json; written only for a complete run
  --csv FILE           default evidence/live-loop.csv; only the same accepted run
  --overwrite          explicitly replace both prior files; default refuses existing files
  --baseline-only      do not query deployment config or make live-loop claims
  --ws-url URL         repeatable node endpoint, WebSocket or HTTP for explicit TCP baseline
  --ws-samples N       sequential probes per URL, 1..20
  --baseline-output F  default evidence/websocket-baseline.json
No private key is read, no transaction is broadcast, no RPC secret is written.
`;

function parseArgs(args) {
  const o = {config: DEFAULT_CONFIG, chains: CHAIN_CONFIG, timeoutMs: 15000, budget: 120n,
    output: "evidence/live-loop.json", csv: "evidence/live-loop.csv", wsUrls: [], wsSamples: 1,
    baselineOutput: "evidence/websocket-baseline.json"};
  const named = new Map([
    ["--config", "config"], ["--chains", "chains"], ["--origin-rpc", "originRpc"],
    ["--react-rpc", "reactRpc"], ["--dest-rpc", "destRpc"], ["--output", "output"],
    ["--csv", "csv"], ["--baseline-output", "baselineOutput"], ["--timeout-ms", "timeoutMs"],
    ["--budget-seconds", "budget"], ["--close-origin-tx", "closeOrigin"], ["--close-reactive-tx", "closeReactive"],
    ["--close-callback-tx", "closeCallback"], ["--open-origin-tx", "openOrigin"],
    ["--open-reactive-tx", "openReactive"], ["--open-callback-tx", "openCallback"], ["--ws-samples", "wsSamples"],
  ]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (["--help", "-h"].includes(arg)) o.help = true;
    else if (arg === "--baseline-only") o.baseline = true;
    else if (arg === "--overwrite") o.overwrite = true;
    else if (arg === "--require-safe") o.requireSafe = true;
    else if (arg === "--require-finalized") o.requireFinalized = true;
    else if (arg === "--structural-only") o.structuralOnly = true;
    else if (arg === "--ws-url") o.wsUrls.push(args[++i] ?? (() => { throw new Error("missing --ws-url value"); })());
    else if (named.has(arg)) {
      const value = args[++i];
      if (value === undefined) throw new Error(`missing value after ${arg}`);
      o[named.get(arg)] = value;
    } else throw new Error(`unknown option: ${arg}`);
  }
  if (!Number.isInteger(Number(o.timeoutMs)) || Number(o.timeoutMs) < 1 || Number(o.timeoutMs) > 120000) throw new Error("timeout-ms out of range");
  o.timeoutMs = Number(o.timeoutMs);
  if (!/^\d+$/.test(String(o.budget)) || o.budget > 86400) throw new Error("budget-seconds must be 0..86400");
  o.budget = BigInt(o.budget);
  if (!Number.isInteger(Number(o.wsSamples)) || o.wsSamples < 1 || o.wsSamples > 20) throw new Error("ws-samples must be 1..20");
  o.wsSamples = Number(o.wsSamples);
  return {o, required: ["closeOrigin", "closeReactive", "closeCallback", "openOrigin", "openReactive", "openCallback"]};
}


async function assembleStage(o, origin, reactive, destination, d, prefix, action) {
  const [originReceipt, reactiveReceipt, callbackReceipt] = await Promise.all([
    getCanonicalReceipt(origin, o[`${prefix}Origin`]),
    getCanonicalReceipt(reactive, o[`${prefix}Reactive`]),
    getCanonicalReceipt(destination, o[`${prefix}Callback`]),
  ]);
  const originEvent = readOriginAction(originReceipt, d, action, `${prefix} origin`);
  const request = readCallbackRequest(reactiveReceipt, d, originEvent, `${prefix} reactive`);
  const ack = readDestinationAck(callbackReceipt, d, originEvent, `${prefix} callback`);
  const expectedGas = action === ACTION_CLOSE ? d.reactive.closeCallbackGas : d.reactive.openCallbackGas;
  if (request.callbackGasLimit !== decimal(expectedGas)) throw new Error(`${prefix}: onchain callback gas limit mismatch`);
  const [originProof, reactiveProof, callbackProof] = await Promise.all([
    receiptEvidence(origin, originReceipt), receiptEvidence(reactive, reactiveReceipt), receiptEvidence(destination, callbackReceipt),
  ]);
  const [originSource, reactiveSource, callbackSource] = await Promise.all([
    verifyLogSource(origin, d.origin.session, originEvent.log, `${prefix} origin`),
    verifyLogSource(reactive, d.reactive.coordinator, request.log, `${prefix} reactive`),
    verifyLogSource(destination, d.destination.book, ack.log, `${prefix} callback`),
  ]);
  return {
    origin: {...originProof, sessionId: decimal(originEvent.record.sessionId), roundId: decimal(originEvent.record.roundId),
      actionKind: decimal(action), payloadDigest: originEvent.digest, transitionKey: originEvent.transitionKey,
      recordDigest: originEvent.record.recordDigest, parentDigest: originEvent.record.parentDigest,
      evidenceKey: originEvent.record.evidenceKey, sourceQuery: originSource},
    reactive: {...reactiveProof, request, sourceQuery: reactiveSource},
    callback: {...callbackProof, acknowledgement: ack, sourceQuery: callbackSource},
  };
}

function csvEscape(value) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }

async function writeAccepted(report, events, o) {
  if (!o.overwrite) {
    const exists = await Promise.all([o.output, o.csv].map(async (file) => { try { await fs.access(file); return true; } catch { return false; } }));
    if (exists.some(Boolean)) throw new Error("evidence file already exists; choose another path or explicitly --overwrite");
  }
  await Promise.all([path.dirname(o.output), path.dirname(o.csv)].map((dir) => fs.mkdir(dir, {recursive: true})));
  const rows = [["chain", "stage", "transaction_hash", "block_number", "block_hash", "block_timestamp", "wall_time_utc", "session_id", "round_id", "transition_key", "confidence"]];
  for (const [chain, stage] of [["origin", "close.origin"], ["reactive", "close.reactive"], ["destination", "close.callback"],
    ["origin", "open.origin"], ["reactive", "open.reactive"], ["destination", "open.callback"]]) {
    const [phase, role] = stage.split(".");
    const event = events[phase][role];
    rows.push([chain, stage, event.txHash, event.blockNumber, event.blockHash, event.blockTimestamp, event.wallTimeUTC,
      decimal((phase === "close" ? events.close : events.open).origin.sessionId), decimal((phase === "close" ? events.close : events.open).origin.roundId),
      (phase === "close" ? events.close : events.open).origin.transitionKey, "included_not_final_by_default"]);
  }
  const jsonTemp = `${o.output}.${process.pid}.tmp`;
  const csvTemp = `${o.csv}.${process.pid}.tmp`;
  try {
    await fs.writeFile(jsonTemp, JSON.stringify(report, null, 2) + "\n", {encoding: "utf8", flag: "wx"});
    await fs.writeFile(csvTemp, rows.map((row) => row.map(csvEscape).join(",")).join("\n") + "\n", {encoding: "utf8", flag: "wx"});
    await fs.rename(jsonTemp, o.output); await fs.rename(csvTemp, o.csv);
  } catch (error) {
    await Promise.all([jsonTemp, csvTemp].map((file) => fs.rm(file, {force: true})));
    throw error;
  }
}

async function main() {
  let parsed;
  try { parsed = parseArgs(process.argv.slice(2)); } catch (error) { console.error(JSON.stringify({accepted: false, error: error.message})); process.exitCode = 1; return; }
  const o = parsed.o;
  if (o.help) { console.log(HELP); return; }
  if (o.baseline || o.wsUrls.length) {
    if (!o.wsUrls.length) { console.error(JSON.stringify({accepted: false, error: "baseline requires --ws-url"})); process.exitCode = 1; return; }
    const results = [];
    for (const url of o.wsUrls) for (let index = 0; index < o.wsSamples; index++) {
      results.push({sample: index + 1, ...await measureWebsocket(url, {timeoutMs: o.timeoutMs})});
    }
    await writeBaseline(results, o.baselineOutput);
    console.log(JSON.stringify({suite: "SOCKET_BASELINE_ONLY", output: o.baselineOutput, complete: results.every((sample) => sample.successful), cases: results.length}));
    if (!results.every((sample) => sample.successful)) process.exitCode = 1;
    if (o.baseline) return;
  }
  if (parsed.required.some((name) => o[name] === undefined)) { console.error(JSON.stringify({accepted: false, error: "all six origin/react/callback transaction hashes are required", required: parsed.required})); process.exitCode = 1; return; }
  let loaded;
  try { loaded = await loadDeployment({file: o.config, chainsFile: o.chains}); }
  catch (error) { console.error(JSON.stringify({accepted: false, error: error.message})); process.exitCode = 1; return; }
  if (loaded.validation.errors.length) { console.error(JSON.stringify({accepted: false, written: false, errors: loaded.validation.errors})); process.exitCode = 1; return; }
  try {
    const {deployment: d, chains} = loaded;
    const common = {env: process.env, timeoutMs: o.timeoutMs};
    const origin = new RpcClient("origin", chains, {...common, rpc: o.originRpc});
    const reactive = new RpcClient("reactive", chains, {...common, rpc: o.reactRpc});
    const destination = new RpcClient("destination", chains, {...common, rpc: o.destRpc});
    await Promise.all([origin.assertChain(), reactive.assertChain(), destination.assertChain()]);
    await checkBindings(origin, reactive, destination, d);
    const close = await assembleStage(o, origin, reactive, destination, d, "close", ACTION_CLOSE);
    const open = await assembleStage(o, origin, reactive, destination, d, "open", ACTION_OPEN);
    if (open.origin.sessionId !== decimal(BigInt(close.origin.sessionId) + 1n) ||
        BigInt(open.origin.roundId) <= BigInt(close.origin.roundId)) throw new Error("open must be next session with a higher round");
    if (open.origin.parentDigest !== close.origin.recordDigest ||
        close.origin.parentDigest === "0x" + "0".repeat(64) || BigInt(close.origin.sessionId) > 2n ** 64n - 2n) {
      throw new Error("open parentDigest must be close recordDigest");
    }
    const timing = deriveTiming(close, open, {structuralOnly: Boolean(o.structuralOnly), budgetSeconds: o.budget});
    const [callbackReserve, reactReserve] = await Promise.all([
      readDebtAndReserve(destination, d.destination.book, d.destination.callbackProxy),
      readDebtAndReserve(reactive, d.reactive.coordinator, d.reactive.reactiveSystem),
    ]);
    const entries = [close.origin, close.reactive, close.callback, open.origin, open.reactive, open.callback];
    if (o.requireSafe && entries.some((entry) => entry.finality.safe.observed !== true)) throw new Error("--require-safe: safe block not reached on every chain");
    if (o.requireFinalized && entries.some((entry) => entry.finality.finalized.observed !== true)) throw new Error("--require-finalized: finalized block not reached on every chain");
    const report = {
      schemaVersion: 1, acceptedObservation: true,
      mode: o.structuralOnly ? "PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION_STRUCTURAL_ONLY" : "PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION",
      structuralOnly: Boolean(o.structuralOnly),
      network: "PUBLIC_TESTNET",
      chainIds: {origin: decimal(origin.chain.chainId), reactive: decimal(reactive.chain.chainId), destination: decimal(destination.chain.chainId)},
      configFile: o.config, identity: {instrumentKey: d.instrument.instrumentKey, originSession: d.origin.session,
        coordinator: d.reactive.coordinator, book: d.destination.book},
      events: {close, open},
      deltas: timing.deltas, loop: {
        closeOriginToOpenCallbackSeconds: timing.closeOriginToOpenCallbackSeconds,
        budgetSeconds: timing.budgetSeconds,
        budgetPassed: timing.budgetPassed,
        caveat: o.structuralOnly
          ? "Structural receipt and acknowledgement verification only; independent chain clocks did not certify latency."
          : "not end-to-end p50 or forever; seconds come from independent chain block headers"},
      reserves: {callback: callbackReserve, react: reactReserve, twoStage: true, finalized: null},
      finality: {requiredSafe: Boolean(o.requireSafe), requiredFinalized: Boolean(o.requireFinalized),
        guarantee: "No safe/finalized claim unless each per-event finality field explicitly says true. Orphaned latest receipts fail before writing."},
      reorg: {blockConfidence: "INCLUDED", impact: "safe/finalized unavailable or lag is recorded per event; conflicting secrets/reactor service are not measured by this tool"},
      tool: {transactionsSent: 0, signingKeysRead: false, source: "eth_getTransactionReceipt, eth_getLogs, eth_getBlockByNumber, eth_call, eth_getBalance"},
    };
    await writeAccepted(report, {close, open}, o);
    console.log(JSON.stringify({accepted: true, structuralOnly: Boolean(o.structuralOnly), finalizedClaim: false, budgetPassed: report.loop.budgetPassed, output: o.output, csv: o.csv}));
  } catch (error) {
    console.error(JSON.stringify({accepted: false, written: false, error: error.message}));
    process.exitCode = 1;
  }
}
await main();
