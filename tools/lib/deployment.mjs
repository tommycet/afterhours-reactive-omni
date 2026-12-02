import fs from "node:fs/promises";
import {
  normalizeAddress, normalizeBytes32, isAddress, isTxHash, big, decimal, keccakHex, abiEncodeWords,
} from "./afterhours.mjs";

export const DEFAULT_CONFIG = "config/deployments.json";
export const TEMPLATE_CONFIG = "config/deployments.template.json";
export const CHAIN_CONFIG = "config/chains.json";

const ADDRESS_ENV = [
  ["origin.session", "AFTERHOURS_ORIGIN_SESSION"],
  ["origin.reporter", "AFTERHOURS_ORIGIN_REPORTER"],
  ["origin.deployer", "AFTERHOURS_DEPLOYER"],
  ["reactive.coordinator", "AFTERHOURS_COORDINATOR"],
  ["reactive.owner", "AFTERHOURS_REACTIVE_OWNER"],
  ["reactive.reactiveSystem", "REACTIVE_SYSTEM"],
  ["destination.book", "AFTERHOURS_BOOK"],
  ["destination.collateral", "AFTERHOURS_COLLATERAL"],
  ["destination.callbackProxy", "CALLBACK_PROXY"],
  ["destination.deployer", "AFTERHOURS_DEPLOYER"],
  ["destination.longParty", "AFTERHOURS_LONG_PARTY"],
  ["destination.shortParty", "AFTERHOURS_SHORT_PARTY"],
  ["destination.feeRecipient", "AFTERHOURS_FEE_RECIPIENT"],
];
const INSTRUMENT_ENV = [
  ["venue", "AFTERHOURS_INSTRUMENT_VENUE"],
  ["marketId", "AFTERHOURS_INSTRUMENT_MARKET_ID"],
  ["issuerOrWrapperId", "AFTERHOURS_INSTRUMENT_ISSUER_OR_WRAPPER_ID"],
  ["underlyingId", "AFTERHOURS_INSTRUMENT_UNDERLYING_ID"],
  ["settlementAssetId", "AFTERHOURS_INSTRUMENT_SETTLEMENT_ASSET_ID"],
];
const NUMBER_ENV = [
  ["reactive.closeCallbackGas", "AFTERHOURS_CLOSE_CALLBACK_GAS"],
  ["reactive.openCallbackGas", "AFTERHOURS_OPEN_CALLBACK_GAS"],
  ["reactive.maxReactiveDebt", "AFTERHOURS_MAX_REACTIVE_DEBT"],
  ["destination.positionSize", "AFTERHOURS_POSITION_SIZE"],
  ["destination.minSessionMargin", "AFTERHOURS_MIN_SESSION_MARGIN"],
  ["destination.holdingFeePerParty", "AFTERHOURS_HOLDING_FEE_PER_PARTY"],
];
const LABEL_PLACEHOLDERS = new Set([
  "placeholder", "todo", "tbd", "changeme", "change_me", "set_me", "fixme", "xxx", "0x", "0x0",
]);
const NULL_ADDRESSES = ADDRESS_ENV.filter(([field]) => field !== "reactive.reactiveSystem" && field !== "destination.callbackProxy");

export const cloneJson = (value) => JSON.parse(JSON.stringify(value));
export function envValue(name, env = process.env) {
  return env[name] === undefined || env[name].trim() === "" ? undefined : env[name].trim();
}

export async function readJson(file, label = "JSON configuration") {
  const text = await fs.readFile(file, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} ${file}: ${error.message}`);
  }
}

function merge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== "object" || Array.isArray(target[key])) target[key] = {};
      merge(target[key], value);
    } else target[key] = value;
  }
  return target;
}

export function getPath(obj, key) {
  let value = obj;
  for (const part of key.split(".")) value = value?.[part];
  return value;
}
function setPath(obj, key, value) {
  const parts = key.split(".");
  let target = obj;
  for (const part of parts.slice(0, -1)) target = target[part] ??= {};
  target[parts.at(-1)] = value;
}

function placeholderAddress(value) {
  const body = String(value).toLowerCase();
  if (body === "0x" + "0".repeat(40)) return true;
  if (body === "0x000000000000000000000000000000000000dead") return true;
  if (body === "0x000000000000000000000000000000000000beef") return true;
  if (body === "0x1234567890123456789012345678901234567890") return true;
  if (body === "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd") return true;
  if (body === "0x" + "0".repeat(39) + "1") return true;
  return /^0x([0-9a-f])\1{39}$/.test(body);
}

function injectEnv(deployment, env) {
  for (const [field, name] of ADDRESS_ENV) {
    const value = envValue(name, env);
    if (value === undefined) continue;
    const next = normalizeAddress(value, name);
    const prior = getPath(deployment, field);
    if (prior && normalizeAddress(prior) !== next) throw new Error(`${name} conflicts with ${field} in manifest`);
    setPath(deployment, field, next);
  }
  for (const [field, name] of INSTRUMENT_ENV) {
    const value = envValue(name, env);
    if (value === undefined) continue;
    const prior = getPath(deployment, `instrument.${field}`);
    if (prior && prior !== value) throw new Error(`${name} conflicts with instrument label in manifest`);
    setPath(deployment, `instrument.${field}`, value);
  }
  for (const [field, name] of NUMBER_ENV) {
    const value = envValue(name, env);
    if (value === undefined) continue;
    const parsed = decimal(big(value, name));
    const prior = getPath(deployment, field);
    if (prior !== null && prior !== undefined && decimal(big(prior)) !== parsed) {
      throw new Error(`${name} conflicts with ${field} in manifest`);
    }
    setPath(deployment, field, parsed);
  }
  const key = envValue("AFTERHOURS_INSTRUMENT_KEY", env);
  if (key) {
    const current = deployment.instrument.instrumentKey;
    if (current && normalizeBytes32(current) !== normalizeBytes32(key)) throw new Error("instrument key env/manifest mismatch");
    deployment.instrument.instrumentKey = normalizeBytes32(key);
  }
  const status = envValue("AFTERHOURS_DEPLOYMENT_STATUS", env);
  if (status) deployment.status = status;
}

function checkAddress(value, field, result, required = true) {
  if (value === null || value === undefined || value === "") {
    if (required) result.errors.push(`${field}: missing address`);
    return;
  }
  if (!isAddress(value)) result.errors.push(`${field}: malformed address`);
  else if (placeholderAddress(value)) result.errors.push(`${field}: zero or placeholder address rejected`);
}

function uintField(value, field, result, {required = true, min = 0n, max = null} = {}) {
  if (value === null || value === undefined || value === "") {
    if (required) result.errors.push(`${field}: missing integer`);
    return null;
  }
  try {
    const resultValue = big(value, field);
    if (resultValue < min) result.errors.push(`${field}: below minimum ${min}`);
    if (max !== null && resultValue > max) result.errors.push(`${field}: above maximum ${max}`);
    return resultValue;
  } catch (error) {
    result.errors.push(`${field}: ${error.message}`);
    return null;
  }
}

export function validateDeployment(deployment, chains, {template = false} = {}) {
  const errors = [];
  const result = {errors, warnings: []};
  if (deployment.schemaVersion !== 1) errors.push("deployment.schemaVersion must be 1");
  if (deployment.provenance !== "PUBLIC_TESTNET") errors.push("deployment.provenance must be PUBLIC_TESTNET");
  if (template) {
    if (deployment.status !== "UNCONFIGURED") errors.push("template.status must remain UNCONFIGURED");
  } else if (!["DEPLOYED_UNVERIFIED", "PUBLIC_TESTNET_OBSERVED"].includes(deployment.status)) {
    errors.push("deployment.status must be DEPLOYED_UNVERIFIED or PUBLIC_TESTNET_OBSERVED");
  }
  for (const role of ["origin", "reactive", "destination"]) {
    if (!deployment[role] || !chains[role]) {
      errors.push(`${role}: missing deployment or chain configuration object`);
      continue;
    }
    try {
      if (BigInt(deployment[role].chainId) !== BigInt(chains[role].chainId)) {
        errors.push(`${role}.chainId must be ${chains[role].chainId}`);
      }
    } catch {
      errors.push(`${role}.chainId must be an integer string`);
    }
  }
  const expectedProxy = normalizeAddress(chains.destination.callbackProxy);
  const expectedSystem = normalizeAddress(chains.reactive.reactiveSystem);
  if (normalizeAddress(deployment.destination?.callbackProxy) !== expectedProxy) {
    errors.push("destination.callbackProxy must match pinned Unichain proxy");
  }
  if (normalizeAddress(deployment.reactive?.reactiveSystem) !== expectedSystem) {
    errors.push("reactive.reactiveSystem must match pinned Lasna system");
  }
  for (const [field] of NULL_ADDRESSES) {
    const required = !template && field !== "destination.feeRecipient";
    checkAddress(getPath(deployment, field), field, result, required);
    if (template && getPath(deployment, field) !== null) errors.push(`${field}: template address must be null`);
  }
  if (template) {
    for (const field of ["instrumentKey", ...INSTRUMENT_ENV.map(([key]) => key)]) {
      if (deployment.instrument?.[field] !== null) errors.push(`instrument.${field}: template value must be null`);
    }
  }
  const labels = INSTRUMENT_ENV.map(([field]) => deployment.instrument?.[field]);
  for (const index of labels.keys()) {
    if (labels[index] === null || labels[index] === undefined || labels[index] === "") {
      if (!template) errors.push(`instrument.${INSTRUMENT_ENV[index][0]}: missing UTF-8 label`);
    } else if (LABEL_PLACEHOLDERS.has(String(labels[index]).toLowerCase())) {
      errors.push(`instrument.${INSTRUMENT_ENV[index][0]}: placeholder label rejected`);
    }
  }
  if (labels.every((label) => typeof label === "string" && label.length > 0)) {
    const derived = keccakHex(abiEncodeWords(labels.map((label) => keccakHex(label))));
    try {
      if (deployment.instrument.instrumentKey && normalizeBytes32(deployment.instrument.instrumentKey) !== derived) {
        errors.push("instrumentKey does not match all five labels");
      }
    } catch {
      errors.push("instrumentKey is not a bytes32 value");
    }
    deployment.instrument.instrumentKey = derived;
    if (/^0x([0-9a-f])\1{63}$/.test(derived)) errors.push("instrumentKey is repeated-byte placeholder-like");
  } else if (!template && deployment.instrument?.instrumentKey) {
    try {
      normalizeBytes32(deployment.instrument.instrumentKey);
    } catch {
      errors.push("instrumentKey must be bytes32");
    }
  }

  uintField(deployment.reactive?.closeCallbackGas, "reactive.closeCallbackGas", result,
    {required: !template, min: 300000n, max: 5000000n});
  uintField(deployment.reactive?.openCallbackGas, "reactive.openCallbackGas", result,
    {required: !template, min: 300000n, max: 5000000n});
  uintField(deployment.reactive?.maxReactiveDebt, "reactive.maxReactiveDebt", result, {required: !template});
  uintField(deployment.destination?.positionSize, "destination.positionSize", result,
    {required: !template, min: "1000000000000000000", max: "100000000000000000000"});
  uintField(deployment.destination?.minSessionMargin, "destination.minSessionMargin", result,
    {required: !template, min: 1n});
  const holdingFee = uintField(deployment.destination?.holdingFeePerParty, "destination.holdingFeePerParty",
    result, {required: !template});
  if (!template && deployment.destination.longParty && deployment.destination.shortParty &&
      normalizeAddress(deployment.destination.longParty) === normalizeAddress(deployment.destination.shortParty)) {
    errors.push("longParty and shortParty must be distinct");
  }
  if (holdingFee > 0n) {
    checkAddress(deployment.destination.feeRecipient, "destination.feeRecipient", result);
    if (deployment.destination.longParty && deployment.destination.shortParty && deployment.destination.feeRecipient &&
        [deployment.destination.longParty, deployment.destination.shortParty].map(normalizeAddress).includes(
          normalizeAddress(deployment.destination.feeRecipient))) {
      errors.push("feeRecipient must not be one of the financial parties");
    }
  }

  const gate = deployment.reactive?.executionGasGate ?? {};
  uintField(gate.cap, "executionGasGate.cap", result, {min: 900000n, max: 900000n});
  const localGas = uintField(gate.localMaxMeasuredGas, "executionGasGate.localMaxMeasuredGas",
    result, {required: false, min: 1n, max: 900000n});
  const publicGas = uintField(gate.publicFirstOpenReactGas, "executionGasGate.publicFirstOpenReactGas",
    result, {required: false, min: 1n, max: 900000n});
  if (template) {
    if (gate.localProvenance !== null || gate.publicEvidence !== null) errors.push("template gas evidence must be null");
    if (gate.status !== "PENDING") errors.push("template executionGasGate.status must be PENDING");
    if (localGas !== null || publicGas !== null) errors.push("template react gas observations must be null");
  } else {
    if (!["LOCAL_PASS", "PUBLIC_PASS"].includes(gate.status)) {
      errors.push("execution gas gate is PENDING/invalid; do not start a public loop");
    }
    if (gate.status === "LOCAL_PASS" && localGas === null) errors.push("LOCAL_PASS needs localMaxMeasuredGas");
    if (gate.status === "PUBLIC_PASS" && publicGas === null) errors.push("PUBLIC_PASS needs publicFirstOpenReactGas");
    if (deployment.status === "PUBLIC_TESTNET_OBSERVED" && publicGas === null) {
      errors.push("PUBLIC_TESTNET_OBSERVED requires public first-open react gas below cap");
    }
    if (localGas !== null && !(typeof gate.localProvenance === "string" && gate.localProvenance.startsWith("LOCAL_"))) {
      errors.push("localMaxMeasuredGas needs LOCAL_ provenance; it is not public react gas");
    }
    if (publicGas !== null && !gate.publicEvidence) errors.push("public react gas needs publicEvidence");
  }
  for (const key of ["originDeployment", "reactiveDeployment", "destinationDeployment", "bindCoordinator"]) {
    const tx = deployment.transactions?.[key];
    if (deployment.status === "PUBLIC_TESTNET_OBSERVED" && !isTxHash(tx)) {
      errors.push(`transactions.${key}: observed deployment requires a real transaction hash`);
    } else if (tx !== null && tx !== undefined && !isTxHash(tx)) {
      errors.push(`transactions.${key}: malformed transaction hash`);
    }
  }
  return result;
}

export async function loadDeployment({file = DEFAULT_CONFIG, chainsFile = CHAIN_CONFIG,
  template = false, env = process.env, inject = true} = {}) {
  const chainDocument = await readJson(chainsFile, "chain configuration");
  const chains = chainDocument.chains ?? chainDocument;
  if (template) {
    const selected = file === DEFAULT_CONFIG ? TEMPLATE_CONFIG : file;
    const deployment = await readJson(selected, "deployment template");
    return {deployment, chains, file: selected, fileExists: true, validation: validateDeployment(deployment, chains, {template})};
  }
  const deployment = cloneJson(await readJson(TEMPLATE_CONFIG));
  let fileExists = true;
  try {
    merge(deployment, await readJson(file, "deployment manifest"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    fileExists = false;
  }
  if (inject) injectEnv(deployment, env);
  return {deployment, chains, file, fileExists, validation: validateDeployment(deployment, chains, {template: false})};
}

export function rpcEndpoint(role, chains, override = undefined, env = process.env) {
  if (override) return override;
  const name = chains[role].rpcEnv;
  return envValue(name, env) ?? chains[role].defaultRpc;
}

export function redactRpc(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "<invalid endpoint redacted>";
  }
}

export class RpcClient {
  constructor(role, chains, {rpc = undefined, env = process.env, timeoutMs = 15000} = {}) {
    this.role = role;
    this.chain = chains[role];
    this.url = rpcEndpoint(role, chains, rpc, env);
    this.timeoutMs = timeoutMs;
    this.nextId = 1;
  }
  async call(method, params = []) {
    const response = await fetch(this.url, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({jsonrpc: "2.0", id: this.nextId++, method, params}),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`${this.role} ${method}: HTTP ${response.status}`);
    const body = await response.json();
    if (body.error) throw new Error(`${this.role} ${method}: RPC error ${JSON.stringify(body.error)}`);
    if (body.result === null || body.result === undefined) throw new Error(`${this.role} ${method}: RPC result missing`);
    return body.result;
  }
  async assertChain() {
    const actual = await this.call("eth_chainId");
    if (BigInt(actual) !== BigInt(this.chain.chainId)) {
      throw new Error(`${this.role}: chain id ${actual} does not match ${this.chain.chainId}`);
    }
    return decimal(actual);
  }
  async ethCall(address, data, tag = "latest") {
    try {
      return await this.call("eth_call", [{"data": data, "to": address}, tag]);
    } catch (error) {
      throw new Error(`${this.role} eth_call to=${address} selector=${data.slice(0, 10)} tag=${tag}: ${error.message}`);
    }
  }
  async getCode(address) {
    return await this.call("eth_getCode", [address, "latest"]);
  }
  async balance(address) {
    return BigInt(await this.call("eth_getBalance", [address, "latest"]));
  }
  async block(tag) {
    return await this.call("eth_getBlockByNumber", [tag, false]);
  }
  async receipt(hash) {
    return await this.call("eth_getTransactionReceipt", [hash]);
  }
  async transaction(hash) {
    return await this.call("eth_getTransactionByHash", [hash]);
  }
}

export function assertCode(code, label) {
  if (typeof code !== "string" || code === "0x" || code === "0x0") throw new Error(`${label}: no deployed bytecode`);
}
