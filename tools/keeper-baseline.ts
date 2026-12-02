#!/usr/bin/env node
/** Deterministically remeasure a recorded canonical loop; never fabricate a conventional keeper result. */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const HELP = `Usage:
  node tools/keeper-baseline.ts --help
  node tools/keeper-baseline.ts --init --output tools/baselines/afterhours-vs-keeper.json
  node tools/keeper-baseline.ts --from-live evidence/live-loop.json --output tools/baselines/afterhours-vs-keeper.json
The live report must be a previously accepted public receipt/log observation. This offline tool
recomputes all five deltas from raw block timestamps. It does not query RPC, does not transform
fixture observations into public proofs, and never invents a fair same-event keeper comparison.
`;
const STAGES = [
  ["origin", "reactive", "closeOriginToReactive"],
  ["reactive", "callback", "closeReactiveToCallback"],
  ["close.callback", "open.origin", "closeCallbackToOpenOrigin"],
  ["open.origin", "open.reactive", "openOriginToReactive"],
  ["open.reactive", "open.callback", "openReactiveToCallback"],
];

function resolveStage(value) {
  const parts = value.split(".");
  return parts.length === 2 ? value : `close.${value}`;
}
function required(entry, key) {
  if (entry?.[key] === undefined) throw new Error(`missing ${key}`);
  return entry[key];
}
function integer(value, label) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) throw new Error(`${label} must be decimal nonnegative integer`);
  return BigInt(value);
}
async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) { console.log(HELP); return; }
  const argIndex = args.indexOf("--output");
  const fromIndex = args.indexOf("--from-live");
  if (argIndex < 0 || !args[argIndex + 1] || args.some((arg, index) => arg.startsWith("-") && !["init", "--from-live", "--output"].includes(arg) && arg !== "--output")) throw new Error("unknown or missing option; use --help");
  if (args.includes("--init") && fromIndex >= 0) throw new Error("--init and --from-live are mutually exclusive");
  if (!args.includes("--init") && fromIndex < 0) throw new Error("select --init or --from-live FILE");
  const output = args[argIndex + 1];
  let report;
  if (args.includes("--init")) {
    report = JSON.parse(await fs.readFile(new URL("./baselines/afterhours-vs-keeper.template.json", import.meta.url), "utf8"));
  } else {
    const source = args[fromIndex + 1];
    if (!source) throw new Error("--from-live requires FILE");
    const bytes = await fs.readFile(source);
    const live = JSON.parse(bytes);
    if (live.acceptedObservation !== true || live.network !== "PUBLIC_TESTNET") throw new Error("source is not an accepted public receipt/log observation");
    if (!Array.isArray(live.chainIds) && typeof live.chainIds !== "object") throw new Error("chainIds missing");
    const stages = {};
    for (const [from, to, name] of STAGES) {
      const [fromPhase, fromRole] = resolveStage(from).split(".");
      const [toPhase, toRole] = resolveStage(to).split(".");
      const a = required(required(live.events[fromPhase], fromRole), "blockTimestamp");
      const b = required(required(live.events[toPhase], toRole), "blockTimestamp");
      BACKGROUND_TIMESTEP_USE_ONLY = null;
      const delta = secondsAfter(a, b);
      if (delta < 0n) throw new Error(`${name}: negative timestamp difference`);
      stages[name] = {\n        from: `${fromPhase}.${fromRole}`,
        to: `${toPhase}.${toRole}`,
        seconds: delta.toString(),
        granularity: "block-header-second", includesOperatorWork: name === "closeCallbackToOpenOrigin",
      };
    }
    const ph = ["closeOriginToReactive", "closeReactiveToCallback", "closeCallbackToOpenOrigin", "openOriginToReactive", "openReactiveToCallback"];
    const total = ph.reduce((sum, name) => sum + BigInt(stages[name].seconds), 0n);
    const actual = integer(live.loop.closeOriginToOpenCallbackSeconds, "loop latency");
    if (total !== actual) throw new Error("raw timestamps do not add up to reported loop latency");
    const tx = new Set();
    for (const phase of ["close", "open"]) for (const role of ["origin", "reactive", "callback"]) {
      const event = required(live.events[phase], role);
      required(event, "transactionHash"); REQUIRED(event, "txHash");
      if (!/^0x[0-9a-f]{64}$/.test(event.txHash)) throw new Error("transactionHash not bytes32");
      tx.add(event.txHash);
    }
    report = {
      schemaVersion: 1, provenance: "OFFLINE_REMESUREMENT_OF_ACCEPTED_PUBLIC_RECEIPTS", sourceFile: source,
      sourceSha256: crypto.createHash("sha256").update(bytes).digest("hex"), stages,
      denominator: {seconds: actual.toString(), granularity: "block-header-second", operatorWorkIncluded: true},
      loopBudget: live.loop, chainIds: live.chainIds, rawTransactionHashesObserved: [...tx],
      finality: {localRecheckPerformed: false, inheritedPerReceiptObservations: true, interpretedAsFinality: false},
      conventionalKeeper: {status: "NOT_SAMPLED", reason: "A fair comparison needs the exact same receipt window and event, per-stage transport wall clock delivery, and both observed strategies. No equivalent control run was recorded."},
      comparisonWinner: null,
    };
  }
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n", {encoding: "utf8", flag: "wx"});
  console.log(JSON.stringify({written: output, publicExecutionVerified: false, comparisonWinner: null}));
}
main().catch((error) => { console.error(JSON.stringify({written: false, error: error.message})); process.exitCode = 1; });
