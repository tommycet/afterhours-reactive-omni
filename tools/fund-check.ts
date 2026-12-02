#!/usr/bin/env node
/** Read-only public RPC funding/reserve checks. No signing key is read and no transaction is sent. */
import { addressWord, functionSelector, decimal } from "./lib/afterhours.mjs";
import { DEFAULT_CONFIG, CHAIN_CONFIG, loadDeployment, RpcClient, assertCode } from "./lib/deployment.mjs";

const HELP = `Usage: node tools/fund-check.ts --print-config|--require-reserves [options]
  --config FILE       deployment manifest (default config/deployments.json)
  --chains FILE      chain configuration (default config/chains.json)
  --template         validate checked-in null-address template instead of deployment
  --origin-rpc URL   override BASE_RPC
  --react-rpc URL    override REACTIVE_RPC
  --dest-rpc URL     override UNICHAIN_RPC
  --timeout-ms N     per-request timeout, default 15000
  --print-config     print validated public configuration; no RPC requests
  --require-reserves query balances/code/debt and require configured reserve thresholds
  --min-origin-deployer-wei N
  --min-origin-reporter-wei N
  --min-destination-deployer-wei N
  --min-owner-wei N
  --min-long-wei N
  --min-short-wei N
  --min-long-collateral N
  --min-short-collateral N
  --min-callback-reserve-wei N   required native units held by the callback proxy for the book
  --min-react-reserve-wei N      required native units held by the Reactive system for the coordinator
Reserve threshold flags also accept env: AFTERHOURS_ORIGIN_DEPLOYMENT_RESERVE_WEI,
AFTERHOURS_ORIGIN_REPORTER_RESERVE_WEI, AFTERHOURS_DESTINATION_DEPLOYMENT_RESERVE_WEI,
AFTERHOURS_OWNER_RESERVE_WEI, AFTERHOURS_LONG_NATIVE_RESERVE_WEI,
AFTERHOURS_SHORT_NATIVE_RESERVE_WEI, AFTERHOURS_LONG_COLLATERAL_RESERVE_ATOMIC,
AFTERHOURS_SHORT_COLLATERAL_RESERVE_ATOMIC, AFTERHOURS_CALLBACK_RESERVE_WEI,
AFTERHOURS_REACT_RESERVE_WEI. Native balances, provider reserves and debt use wei; collateral
uses token atomic units. Reserve checks require zero provider debt and sufficient provider-held
reserves. Book/coordinator account balances are not treated as protocol reserves. Read receipts
separately with tools/measure.mjs.
`;

function failure(message) {
  console.error(JSON.stringify({valid: false, error: message}));
  process.exitCode = 1;
}
function requireValue(args, index) {
  if (index >= args.length || args[index] === undefined) throw new Error(`missing value after ${args[index - 1]}`);
  return args[index];
}
function parseArgs(args) {
  const options = {config: DEFAULT_CONFIG, chains: CHAIN_CONFIG, template: false,
    print: true, reserves: false, timeoutMs: 15000, thresholds: {}};
  const thresholdFlags = new Map([
    ["originDeployerWei", "--min-origin-deployer-wei"],
    ["originReporterWei", "--min-origin-reporter-wei"],
    ["destinationDeployerWei", "--min-destination-deployer-wei"],
    ["ownerWei", "--min-owner-wei"],
    ["longWei", "--min-long-wei"],
    ["shortWei", "--min-short-wei"],
    ["longCollateralAtomic", "--min-long-collateral"],
    ["shortCollateralAtomic", "--min-short-collateral"],
    ["callbackReserveWei", "--min-callback-reserve-wei"],
    ["reactReserveWei", "--min-react-reserve-wei"],
  ]);
  for (let n = 0; n < args.length; n++) {
    const arg = args[n];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--print-config") options.print = true;
    else if (arg === "--require-reserves") { options.reserves = true; options.print = false; }
    else if (arg === "--template") options.template = true;
    else if (arg === "--config") options.config = requireValue(args, ++n);
    else if (arg === "--chains") options.chains = requireValue(args, ++n);
    else if (arg === "--origin-rpc") options.originRpc = requireValue(args, ++n);
    else if (arg === "--react-rpc") options.reactRpc = requireValue(args, ++n);
    else if (arg === "--dest-rpc") options.destRpc = requireValue(args, ++n);
    else if (arg === "--timeout-ms") options.timeoutMs = Number(requireValue(args, ++n));
    else {
      let matched = false;
      for (const [name, flag] of thresholdFlags) {
        if (arg === flag) {
          options.thresholds[name] = requireValue(args, ++n);
          matched = true;
          break;
        }
      }
      if (!matched) throw new Error(`unknown argument: ${arg}`);
    }
  }
  for (const [name, flag] of thresholdFlags) {
    const envName = {
      originDeployerWei: "AFTERHOURS_ORIGIN_DEPLOYMENT_RESERVE_WEI",
      originReporterWei: "AFTERHOURS_ORIGIN_REPORTER_RESERVE_WEI",
      destinationDeployerWei: "AFTERHOURS_DESTINATION_DEPLOYMENT_RESERVE_WEI",
      ownerWei: "AFTERHOURS_OWNER_RESERVE_WEI",
      longWei: "AFTERHOURS_LONG_NATIVE_RESERVE_WEI",
      shortWei: "AFTERHOURS_SHORT_NATIVE_RESERVE_WEI",
      longCollateralAtomic: "AFTERHOURS_LONG_COLLATERAL_RESERVE_ATOMIC",
      shortCollateralAtomic: "AFTERHOURS_SHORT_COLLATERAL_RESERVE_ATOMIC",
      callbackReserveWei: "AFTERHOURS_CALLBACK_RESERVE_WEI",
      reactReserveWei: "AFTERHOURS_REACT_RESERVE_WEI",
    }[name];
    if (!options.thresholds[name] && process.env[envName]?.trim()) options.thresholds[name] = process.env[envName].trim();
    if (options.thresholds[name] !== undefined && !/^\d+$/.test(options.thresholds[name])) {
      throw new Error(`${flag}: expected non-negative decimal integer`);
    }
  }
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 120000) {
    throw new Error("--timeout-ms must be an integer in 1..120000");
  }
  if (options.reserves && options.template) throw new Error("--template cannot be used with --require-reserves");
  return options;
}

async function nativeCheck(client, address, label, threshold) {
  const balance = await client.balance(address);
  const required = threshold === undefined ? null : decimal(threshold);
  const pass = threshold === undefined || balance >= threshold;
  return {role: client.role, label, address, balanceWei: balance.toString(),
    requiredWei: required, sufficient: pass, pledged: false, mechanism: "eth_getBalance", block: "latest",
    units: "wei", ...(threshold === undefined ? {} : {check: "native-reserve"})};
}

async function reserveCheck(client, target, label, threshold) {
  const provider = client.role === "destination" ? client.chain.callbackProxy : client.chain.reactiveSystem;
  const targetWord = addressWord(target);
  const tagBlock = await client.block("latest");
  const tag = tagBlock.number;
  const [reserveRaw, debtRaw] = await Promise.all([
    client.ethCall(provider, functionSelector("reserves(address)") + targetWord, tag),
    client.ethCall(provider, functionSelector("debt(address)") + targetWord, tag),
  ]);
  const reserve = BigInt(reserveRaw);
  const outstandingDebt = BigInt(debtRaw);
  const sufficientReserve = threshold === undefined || reserve >= threshold;
  const pass = sufficientReserve && outstandingDebt === 0n;
  return {role: client.role, label, address: target, balanceWei: reserve.toString(),
    requiredWei: threshold === undefined ? null : decimal(threshold), sufficient: pass,
    pledged: true, mechanism: "eth_call reserves(address) on protocol provider",
    debtProvider: provider, outstandingDebtWei: outstandingDebt.toString(),
    blockNumber: decimal(tagBlock.number), blockHash: tagBlock.hash,
    units: "wei", check: "provider-reserve-and-zero-debt",
    ...(pass ? {} : {error: sufficientReserve ? "nonzero provider debt" : "insufficient provider reserve"})};
}

async function tokenBalance(client, token, owner) {
  const call = [functionSelector("balanceOf(address)"), addressWord(owner)].join("");
  const raw = await client.ethCall(token, call);
  return BigInt(raw);
}

async function tokenCheck(client, token, owner, label, threshold) {
  const atomic = await tokenBalance(client, token, owner);
  const pass = threshold === undefined || atomic >= threshold;
  return {role: client.role, label, address: owner, token, balanceAtomic: atomic.toString(),
    requiredAtomic: threshold === undefined ? null : decimal(threshold), sufficient: pass,
    units: "collateral atomic units", block: "latest", mechanism: "balanceOf(address)"};
}

async function debt(client, target) {
  const provider = client.role === "destination" ? client.chain.callbackProxy : client.chain.reactiveSystem;
  const call = [functionSelector("debt(address)"), addressWord(target)].join("");
  return decimal(await client.ethCall(provider, call));
}

function printConfig(loaded) {
  console.log(JSON.stringify({valid: loaded.validation.errors.length === 0,
    errors: loaded.validation.errors, warnings: loaded.validation.warnings,
    configFile: loaded.file, fileExists: loaded.fileExists, deployment: loaded.deployment}, null, 2));
}

async function main() {
  let options;
  try { options = parseArgs(process.argv.slice(2)); } catch (error) { failure(error.message); return; }
  if (options.help) { console.log(HELP); return; }
  let loaded;
  try { loaded = await loadDeployment({file: options.config, chainsFile: options.chains, template: options.template}); }
  catch (error) { failure(error.message); return; }
  const {deployment: d, chains} = loaded;
  const thresholds = Object.fromEntries(Object.entries(options.thresholds).map(([key, value]) => [key, BigInt(value)]));
  if (!options.reserves || loaded.validation.errors.length) printConfig(loaded);
  if (loaded.validation.errors.length) { process.exitCode = 1; return; }
  if (!options.reserves) return;
  if (thresholds.callbackReserveWei === undefined || thresholds.reactReserveWei === undefined) {
    failure("--require-reserves needs non-negative callback and react reserve thresholds"); return;
  }
  try {
    const common = {env: process.env, timeoutMs: options.timeoutMs};
    const origin = new RpcClient("origin", chains, {...common, rpc: options.originRpc});
    const reactive = new RpcClient("reactive", chains, {...common, rpc: options.reactRpc});
    const destination = new RpcClient("destination", chains, {...common, rpc: options.destRpc});
    await Promise.all([origin.assertChain(), reactive.assertChain(), destination.assertChain()]);
    const [originCode, reactiveCode, bookCode, collateralCode] = await Promise.all([
      origin.getCode(d.origin.session), reactive.getCode(d.reactive.coordinator),
      destination.getCode(d.destination.book), destination.getCode(d.destination.collateral),
    ]);
    assertCode(originCode, "origin session"); assertCode(reactiveCode, "coordinator");
    assertCode(bookCode, "book"); assertCode(collateralCode, "collateral");
    const checks = await Promise.all([
      nativeCheck(origin, d.origin.deployer, "origin deployer native", thresholds.originDeployerWei),
      nativeCheck(origin, d.origin.reporter, "origin reporter native", thresholds.originReporterWei),
      nativeCheck(destination, d.destination.deployer, "destination deployer native", thresholds.destinationDeployerWei),
      nativeCheck(reactive, d.reactive.owner, "coordinator owner native", thresholds.ownerWei),
      nativeCheck(destination, d.destination.longParty, "long party native", thresholds.longWei),
      nativeCheck(destination, d.destination.shortParty, "short party native", thresholds.shortWei),
      reserveCheck(destination, d.destination.book, "Unichain callback reserve", thresholds.callbackReserveWei),
      nativeCheck(destination, chains.destination.callbackProxy, "callback proxy observation"),
      reserveCheck(reactive, d.reactive.coordinator, "Lasna react reserve", thresholds.reactReserveWei),
      nativeCheck(reactive, d.reactive.reactiveSystem, "Lasna system observation"),
      tokenCheck(destination, d.destination.collateral, d.destination.longParty, "long party collateral", thresholds.longCollateralAtomic),
      tokenCheck(destination, d.destination.collateral, d.destination.shortParty, "short party collateral", thresholds.shortCollateralAtomic),
    ]);
    const coordinatorDebt = await debt(reactive, d.reactive.coordinator);
    const bookDebt = await debt(destination, d.destination.book);
    const reserved = checks.filter((check) => !check.sufficient);
    console.log(JSON.stringify({
      valid: checks.every((check) => check.sufficient), source: "PUBLIC_RPC_LATEST_READ",
      chain: {origin: origin.chain.chainId, reactive: reactive.chain.chainId, destination: destination.chain.chainId},
      checks, debt: {coordinator: coordinatorDebt, book: bookDebt}, finality: null,
      ...(reserved.length ? {errors: reserved.map((check) => `${check.label}: ${check.error ?? "insufficient balance"}`)} : {}),
    }, null, 2));
    if (!checks.every((check) => check.sufficient)) process.exitCode = 1;
  } catch (error) {
    failure(`funding check failed: ${error.message}`);
  }
}

await main();
