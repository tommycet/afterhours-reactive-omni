#!/usr/bin/env node
/** Deployment receipt capture: broadcast file cross-checked against a public testnet RPC.
 *
 * Read-only evidence tool. Reads a Forge broadcast file, verifies it against the live
 * public RPC (chain ID, receipt identity, deployer, created contract address, deployed
 * code), and writes a deterministic JSON receipt artifact through a temporary file and
 * rename. No private key is read, nothing is signed, no transaction is sent, and no
 * chain state is written. Any mismatch fails closed: no output file is left behind.
 *
 * Loaded skills applied for this artifact: hackathon-playbook, writing-plans,
 * verification-before-completion (docs/deployment.md receipt discipline).
 *
 * Usage:
 *   bun tools/capture-deployment.ts --broadcast PATH --rpc URL --chain-id N \
 *     --role origin|reactive|destination --contract 0xADDRESS --deployer 0xADDRESS \
 *     --output PATH [--transaction 0xHASH] [--timeout-ms N] [--overwrite]
 */

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  big,
  decimal,
  isAddress,
  isBytes32,
  isTxHash,
  keccakHex,
  normalizeAddress,
  normalizeBytes32,
} from "./lib/afterhours.mjs";
import { assertCode, redactRpc } from "./lib/deployment.mjs";

/** Version of this artifact's JSON shape; bumped on any field or semantic change. */
export const SCHEMA_VERSION = 1;
/** Roles a captured deployment can belong to; mirrors config/chains.json. */
export const ROLES = ["origin", "reactive", "destination"] as const;
/** Provenance label written into accepted artifacts. */
export const PROVENANCE = "PUBLIC_TESTNET_RPC_VERIFIED";

export type Role = (typeof ROLES)[number];

/** One Forge broadcast transaction entry. `hash` is the only required field. */
export interface BroadcastTransaction {
  hash?: unknown;
  transactionType?: unknown;
  contractName?: unknown;
}

/** One Forge broadcast receipt entry. */
export interface BroadcastReceipt {
  transactionHash?: unknown;
  status?: unknown;
  blockNumber?: unknown;
  blockHash?: unknown;
  contractAddress?: unknown;
  from?: unknown;
  gasUsed?: unknown;
  effectiveGasPrice?: unknown;
  type?: unknown;
}

/** Parsed Forge broadcast document containing deployment transactions and receipts. */
export interface BroadcastFile {
  transactions?: unknown;
  receipts?: unknown;
  chain?: unknown;
  timestamp?: unknown;
}

/** Normalized, validated view of the selected broadcast transaction and its receipt. */
export interface BroadcastFacts {
  transactionHash: string;
  from: string;
  contractAddress: string;
  blockNumber: bigint;
  blockHash: string;
  gasUsed: bigint;
  effectiveGasPrice: bigint;
  status: bigint;
}

/** Ethereum JSON-RPC result payload for eth_getTransactionReceipt. */
export interface RpcReceipt {
  transactionHash?: unknown;
  status?: unknown;
  blockNumber?: unknown;
  blockHash?: unknown;
  contractAddress?: unknown;
  from?: unknown;
  gasUsed?: unknown;
  effectiveGasPrice?: unknown;
  type?: unknown;
}

/** Deployed runtime bytecode fetched with eth_getCode at the contract address. */
export interface CodeAtContract {
  code: string;
  codeHash: string;
}

/** Complete validated evidence bundle, ready for artifact assembly. */
export interface CapturedDeployment {
  transactionHash: string;
  blockNumber: bigint;
  blockHash: string;
  status: bigint;
  from: string;
  contractAddress: string;
  gasUsed: bigint;
  effectiveGasPrice: bigint | null;
  code: string;
  codeHash: string;
}

/** Deterministic JSON artifact written on success. */
export interface DeploymentReceiptArtifact {
  schemaVersion: number;
  provenance: string;
  role: Role;
  chainId: string;
  contractAddress: string;
  transactionHash: string;
  blockNumber: string;
  blockHash: string;
  status: string;
  from: string;
  gasUsed: string;
  effectiveGasPriceWei: string | null;
  codeHash: string;
  observedAt: string;
  finality: null;
}

/** Clock and randomness injection points; tests pass fakes to stay deterministic. */
export interface CaptureEnv {
  /** Returns a UTC ISO-8601 timestamp string, e.g. new Date().toISOString(). */
  now(): string;
  /** Returns a decimal string unique per temporary-file write, e.g. process id. */
  uniqueId(): string;
}

/** Default live environment: wall clock and OS process id. */
export const liveEnv: CaptureEnv = {
  now: (): string => new Date().toISOString(),
  uniqueId: (): string => String(process.pid),
};

/** Shared CaptureError with its consumer-visible error code. */
export class CaptureError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "CaptureError";
    this.code = code;
  }
}

const HEX_DIGITS = /^[0-9a-fA-F]+$/;
const HEX_QUANTITY = /^0x[0-9a-fA-F]*$/;
const DECIMAL_CHAIN_ID = /^[0-9]+$/;
const CHAIN_ID_CEILING = 2n ** 64n; // exclusive; a real chain id cannot reach 2^64
const ERROR_USAGE = "invalid-arguments";
const ERROR_BROADCAST = "invalid-broadcast-file";

/** Print the CLI usage text. */
export function usage(): string {
  return `Usage: bun tools/capture-deployment.ts --broadcast PATH --rpc URL --chain-id N \\
  --role origin|reactive|destination --contract 0xADDRESS --deployer 0xADDRESS --output PATH
  --broadcast PATH   Forge run-latest.json to cross-check (required)
  --rpc URL          public testnet JSON-RPC endpoint (required; never a private key source)
  --chain-id N       expected decimal chain id, e.g. 84532 (required)
  --role NAME        origin | reactive | destination (required)
  --contract 0x..    expected created contract address, 20-byte 0x address (required)
  --deployer 0x..    expected transaction sender, 20-byte 0x address (required)
  --output PATH      receipt artifact path; written only after every check passes (required)
  --transaction 0x.. select one 32-byte transaction hash from a multi-transaction broadcast
  --timeout-ms N     per-RPC-request timeout, default 15000 (1..120000)
  --overwrite        allow replacing an existing output artifact
Read-only: no private key, no signing, no transaction sent, no chain writes.
Exit 0 and write the artifact only when broadcast and RPC agree; otherwise exit 1`;
}

/** Type guard for a plain JSON object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse a 0x-prefixed hex quantity; rejects decimals, 0X and other prefixes. */
export function parseHexQuantity(value: unknown, label: string): bigint {
  if (typeof value !== "string") throw new CaptureError(ERROR_BROADCAST, `${label}: expected a hex quantity string`);
  if (!HEX_QUANTITY.test(value)) throw new CaptureError(ERROR_BROADCAST, `${label}: expected a 0x-prefixed hex quantity`);
  const body = value.slice(2);
  if (!HEX_DIGITS.test(body)) throw new CaptureError(ERROR_BROADCAST, `${label}: expected a 0x-prefixed hex quantity`);
  try {
    return BigInt(`0x${body}`);
  } catch {
    throw new CaptureError(ERROR_BROADCAST, `${label}: expected a 0x-prefixed hex quantity`);
  }
}

/** Validate a JSON-RPC-style byte string (must start 0x, may be empty for "0x"). */
function requireData(value: unknown, label: string): string {
  if (typeof value !== "string") throw new CaptureError(ERROR_BROADCAST, `${label}: expected a 0x-prefixed hex string`);
  if (value === "0x") return value;
  if (!HEX_QUANTITY.test(value) || !HEX_DIGITS.test(value.slice(2)) || value.slice(2).length % 2 !== 0) {
    throw new CaptureError(ERROR_BROADCAST, `${label}: expected a 0x-prefixed hex string`);
  }
  return value;
}

/** Validate and normalize a 20-byte address argument from the operator. */
export function requireAddressArgument(value: string | undefined, flag: string): string {
  if (value === undefined || value.trim() === "") {
    throw new CaptureError(ERROR_USAGE, `${flag}: missing 20-byte 0x address`);
  }
  if (!isAddress(value)) throw new CaptureError(ERROR_USAGE, `${flag}: expected a 20-byte 0x address`);
  return normalizeAddress(value, flag);
}

/** Validate a decimal chain id argument against the supported ceiling. */
export function requireChainIdArgument(value: string | undefined): string {
  if (value === undefined || value.trim() === "") throw new CaptureError(ERROR_USAGE, "--chain-id: missing decimal chain id");
  if (!DECIMAL_CHAIN_ID.test(value)) throw new CaptureError(ERROR_USAGE, "--chain-id: expected a decimal integer string");
  const parsed = big(value, "--chain-id");
  if (parsed === 0n || parsed >= CHAIN_ID_CEILING) {
    throw new CaptureError(ERROR_USAGE, `--chain-id: expected 1..${(CHAIN_ID_CEILING - 1n).toString()}`);
  }
  return value;
}

/** Validate the --role argument against the supported set. */
export function requireRoleArgument(value: string | undefined): Role {
  if (value === undefined || value.trim() === "") throw new CaptureError(ERROR_USAGE, "--role: missing origin|reactive|destination");
  if (!(ROLES as readonly string[]).includes(value)) {
    throw new CaptureError(ERROR_USAGE, `--role: unknown role ${JSON.stringify(value)}; expected origin|reactive|destination`);
  }
  return value as Role;
}

/** Validate and normalize an optional transaction hash used to select a broadcast entry. */
export function requireTransactionArgument(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (!isTxHash(value)) throw new CaptureError(ERROR_USAGE, "--transaction: expected a 32-byte 0x transaction hash");
  return normalizeBytes32(value, "--transaction");
}

/** Parse CLI arguments into a typed options object. */
export function parseArgs(args: readonly string[]): Record<string, string> {
  const options: Record<string, string> = {};
  const flags = new Set(["--broadcast", "--rpc", "--chain-id", "--role", "--contract", "--deployer", "--output", "--transaction", "--timeout-ms"]);
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] as string;
    if (arg === "--help" || arg === "-h") {
      options.help = "1";
      continue;
    }
    if (arg === "--overwrite") {
      options.overwrite = "1";
      continue;
    }
    if (!flags.has(arg)) throw new CaptureError(ERROR_USAGE, `unknown argument: ${arg}`);
    const value = args[index + 1];
    if (value === undefined) throw new CaptureError(ERROR_USAGE, `missing value after ${arg}`);
    if (options[arg.slice(2)] !== undefined) throw new CaptureError(ERROR_USAGE, `${arg} given more than once`);
    options[arg.slice(2)] = value;
    index++;
  }
  if (options.help !== undefined) return options;
  for (const required of ["broadcast", "rpc", "chain-id", "role", "contract", "deployer", "output"]) {
    if (options[required] === undefined) throw new CaptureError(ERROR_USAGE, `missing required argument --${required}`);
  }
  if (options.rpc === "") throw new CaptureError(ERROR_USAGE, "--rpc: endpoint URL is empty");
  if (!/^https?:\/\//.test(options.rpc)) throw new CaptureError(ERROR_USAGE, "--rpc: expected an http(s) JSON-RPC URL");
  if (options.timeoutMs !== undefined) {
    if (!/^[0-9]+$/.test(options.timeoutMs)) throw new CaptureError(ERROR_USAGE, "--timeout-ms: expected a positive integer");
    const parsed = Number(options.timeoutMs);
    if (parsed < 1 || parsed > 120_000) throw new CaptureError(ERROR_USAGE, "--timeout-ms: expected 1..120000");
  }
  return options;
}

/** Validate the broadcast document shape before touching its contents. */
export function validateBroadcastFile(value: unknown, file: string): BroadcastFile {
  if (!isRecord(value)) throw new CaptureError(ERROR_BROADCAST, `${file}: expected a JSON object`);
  const document = value as BroadcastFile;
  for (const field of ["transactions", "receipts"] as const) {
    if (!Array.isArray(document[field])) throw new CaptureError(ERROR_BROADCAST, `${file}: ${field} must be an array`);
  }
  return document;
}

/** Validate the selected transaction; without a hash, require exactly one broadcast transaction. */
export function readSingleBroadcastTransaction(value: unknown, file: string, selectedHash?: string): BroadcastTransaction {
  const list = value as unknown[];
  if (selectedHash === undefined && list.length !== 1) {
    throw new CaptureError(ERROR_BROADCAST,
      `${file}: expected exactly one broadcast transaction, found ${list.length}`);
  }
  const matches = selectedHash === undefined ? list : list.filter((entry) => {
    if (!isRecord(entry) || typeof entry.hash !== "string" || !isTxHash(entry.hash)) return false;
    return normalizeBytes32(entry.hash) === selectedHash;
  });
  if (selectedHash !== undefined && matches.length !== 1) {
    throw new CaptureError(ERROR_BROADCAST,
      `${file}: expected exactly one broadcast transaction matching --transaction ${selectedHash}, found ${matches.length}`);
  }
  const entry = matches[0];
  if (!isRecord(entry)) throw new CaptureError(ERROR_BROADCAST, `${file}: transactions[0] must be an object`);
  const tx = entry as BroadcastTransaction;
  if (typeof tx.hash !== "string" || !isTxHash(tx.hash)) {
    throw new CaptureError(ERROR_BROADCAST, `${file}: transactions[0].hash must be a 32-byte 0x transaction hash`);
  }
  return tx;
}

/** Validate the selected receipt; without a hash, require exactly one broadcast receipt. */
export function readBroadcastReceipt(value: unknown, file: string, selectedHash?: string): BroadcastReceipt {
  const list = value as unknown[];
  if (selectedHash === undefined && list.length !== 1) {
    throw new CaptureError(ERROR_BROADCAST,
      `${file}: expected exactly one broadcast receipt, found ${list.length}`);
  }
  const matches = selectedHash === undefined ? list : list.filter((entry) => {
    if (!isRecord(entry) || typeof entry.transactionHash !== "string" || !isTxHash(entry.transactionHash)) return false;
    return normalizeBytes32(entry.transactionHash) === selectedHash;
  });
  if (selectedHash !== undefined && matches.length !== 1) {
    throw new CaptureError(ERROR_BROADCAST,
      `${file}: expected exactly one broadcast receipt matching --transaction ${selectedHash}, found ${matches.length}`);
  }
  const entry = matches[0];
  if (!isRecord(entry)) throw new CaptureError(ERROR_BROADCAST, `${file}: receipts[0] must be an object`);
  const receipt = entry as BroadcastReceipt;
  for (const field of ["transactionHash", "status", "blockNumber", "blockHash", "contractAddress", "from", "gasUsed", "effectiveGasPrice"] as const) {
    if (receipt[field] === undefined || receipt[field] === null) {
      throw new CaptureError(ERROR_BROADCAST, `${file}: receipts[0].${field} is missing`);
    }
  }
  return receipt;
}

/** Normalize and validate broadcast receipt fields into typed facts. */
export function readBroadcastFacts(receipt: BroadcastReceipt, file: string): BroadcastFacts {
  const transactionHash = normalizeBytes32(receipt.transactionHash as string, `${file}: receipts[0].transactionHash`);
  const status = parseHexQuantity(receipt.status, `${file}: receipts[0].status`);
  const blockNumber = parseHexQuantity(receipt.blockNumber, `${file}: receipts[0].blockNumber`);
  const blockHash = normalizeBytes32(receipt.blockHash as string, `${file}: receipts[0].blockHash`);
  const contractAddress = normalizeAddress(receipt.contractAddress as string, `${file}: receipts[0].contractAddress`);
  const from = normalizeAddress(receipt.from as string, `${file}: receipts[0].from`);
  const gasUsed = parseHexQuantity(receipt.gasUsed, `${file}: receipts[0].gasUsed`);
  const effectiveGasPrice = parseHexQuantity(receipt.effectiveGasPrice, `${file}: receipts[0].effectiveGasPrice`);
  if (typeof receipt.transactionHash !== "string" || typeof receipt.blockHash !== "string") {
    throw new CaptureError(ERROR_BROADCAST, `${file}: receipts[0] identity fields must be strings`);
  }
  return {transactionHash, from, contractAddress, blockNumber, blockHash, gasUsed, effectiveGasPrice, status};
}

/** Validate the broadcast-side chain id (number or decimal/hex string) matches --chain-id. */
export function readBroadcastChainId(chain: unknown, expected: string, file: string): void {
  if (typeof chain === "number") {
    if (!Number.isSafeInteger(chain)) throw new CaptureError(ERROR_BROADCAST, `${file}: chain must be an integer`);
    if (chain.toString() !== expected) throw new CaptureError(ERROR_BROADCAST, `broadcast chain ${chain} does not match expected ${expected}`);
    return;
  }
  if (typeof chain === "string" && chain !== "") {
    let text = chain;
    if (text.startsWith("0x") || text.startsWith("0X")) text = BigInt(text).toString();
    if (!DECIMAL_CHAIN_ID.test(text)) throw new CaptureError(ERROR_BROADCAST, `${file}: chain must be a decimal or 0x hex string`);
    if (text !== expected) throw new CaptureError(ERROR_BROADCAST, `broadcast chain ${text} does not match expected ${expected}`);
    return;
  }
  throw new CaptureError(ERROR_BROADCAST, `${file}: chain must be a number or string`);
}

/**
 * Cross-check broadcast facts against the operator-supplied expectations and the RPC
 * receipt, then require deployed code at the contract. Every mismatch throws
 * CaptureError; nothing is written on failure.
 */
export function validateCaptureInputs(params: {
  facts: BroadcastFacts;
  rpcReceipt: RpcReceipt;
  expectedContract: string;
  expectedDeployer: string;
}): void {
  const {facts, rpcReceipt, expectedContract, expectedDeployer} = params;
  if (facts.status !== 1n) {
    throw new CaptureError("receipt-failed", `broadcast receipt status ${facts.status.toString()} is not success`);
  }
  const rpcTxHash = normalizeBytes32(requireData(rpcReceipt.transactionHash, "RPC receipt.transactionHash"), "RPC receipt.transactionHash");
  if (rpcTxHash !== facts.transactionHash) {
    throw new CaptureError("tx-hash-mismatch",
      `RPC receipt transaction hash ${rpcTxHash} does not match broadcast ${facts.transactionHash}`);
  }
  const rpcStatus = parseHexQuantity(rpcReceipt.status, "RPC receipt.status");
  if (rpcStatus !== 1n) {
    throw new CaptureError("receipt-failed", `RPC receipt status ${rpcStatus.toString()} is not success`);
  }
  const rpcBlockHash = normalizeBytes32(requireData(rpcReceipt.blockHash, "RPC receipt.blockHash"), "RPC receipt.blockHash");
  if (!isBytes32(rpcBlockHash)) throw new CaptureError("invalid-receipt", "RPC receipt.blockHash must be 32 bytes");
  if (rpcBlockHash !== facts.blockHash) {
    throw new CaptureError("block-hash-mismatch",
      `RPC receipt blockHash ${rpcBlockHash} does not match broadcast ${facts.blockHash}`);
  }
  for (const field of ["blockNumber", "gasUsed"] as const) {
    const rpcValue = parseHexQuantity(rpcReceipt[field], `RPC receipt.${field}`);
    if (rpcValue !== facts[field]) {
      throw new CaptureError("receipt-field-mismatch",
        `RPC receipt ${field} ${rpcValue.toString()} does not match broadcast ${facts[field].toString()}`);
    }
  }
  if (rpcReceipt.effectiveGasPrice !== null && rpcReceipt.effectiveGasPrice !== undefined) {
    const rpcGasPrice = parseHexQuantity(rpcReceipt.effectiveGasPrice, "RPC receipt.effectiveGasPrice");
    if (rpcGasPrice !== facts.effectiveGasPrice) {
      throw new CaptureError("receipt-field-mismatch",
        `RPC receipt effectiveGasPrice ${rpcGasPrice.toString()} does not match broadcast ${facts.effectiveGasPrice.toString()}`);
    }
  }
  const rpcFrom = normalizeAddress(requireData(rpcReceipt.from, "RPC receipt.from"), "RPC receipt.from");
  if (rpcFrom !== facts.from) {
    throw new CaptureError("deployer-mismatch",
      `RPC receipt from ${rpcFrom} does not match broadcast ${facts.from}`);
  }
  if (rpcFrom !== expectedDeployer) {
    throw new CaptureError("deployer-mismatch",
      `RPC receipt from ${rpcFrom} does not match --deployer ${expectedDeployer}`);
  }
  const rpcContract = requireData(rpcReceipt.contractAddress, "RPC receipt.contractAddress");
  const rpcContractNormalized = normalizeAddress(rpcContract, "RPC receipt.contractAddress");
  if (rpcContractNormalized !== facts.contractAddress) {
    throw new CaptureError("contract-mismatch",
      `RPC receipt contractAddress ${rpcContractNormalized} does not match broadcast ${facts.contractAddress}`);
  }
  if (rpcContractNormalized !== expectedContract) {
    throw new CaptureError("contract-mismatch",
      `RPC receipt contractAddress ${rpcContractNormalized} does not match --contract ${expectedContract}`);
  }
}

/** Compute the keccak-256 code hash of the deployed bytecode. */
export function computeCodeHash(code: string): string {
  if (typeof code !== "string" || !code.startsWith("0x")) {
    throw new CaptureError("invalid-code", "eth_getCode result must be a 0x-prefixed string");
  }
  if (code.length % 2 !== 0) throw new CaptureError("invalid-code", "eth_getCode result must be even-length hex");
  return keccakHex(code);
}

/** Require nonempty deployed code and return its keccak-256 hash. */
export function requireCodeAtContract(code: unknown): CodeAtContract {
  if (typeof code !== "string") throw new CaptureError("empty-code", "eth_getCode returned a non-string result");
  assertCode(code, "contract");
  if (code.length <= 2) throw new CaptureError("empty-code", "eth_getCode returned empty bytecode at --contract");
  return {code, codeHash: computeCodeHash(code)};
}

/** Assemble the deterministic JSON artifact from validated facts. */
export function assembleArtifact(input: {
  role: Role;
  chainId: string;
  captured: CapturedDeployment;
  observedAt: string;
}): DeploymentReceiptArtifact {
  const {role, chainId, captured, observedAt} = input;
  const chainIdDecimal = decimal(big(chainId, "chainId"));
  const observed = new Date(observedAt);
  if (Number.isNaN(observed.getTime())) throw new CaptureError("invalid-timestamp", "observedAt must be an ISO timestamp");
  if (!observedAt.endsWith("Z")) throw new CaptureError("invalid-timestamp", "observedAt must end in Z");
  return {
    schemaVersion: SCHEMA_VERSION,
    provenance: PROVENANCE,
    role,
    chainId: chainIdDecimal,
    contractAddress: captured.contractAddress,
    transactionHash: captured.transactionHash,
    blockNumber: captured.blockNumber.toString(),
    blockHash: captured.blockHash,
    status: "SUCCESS",
    from: captured.from,
    gasUsed: captured.gasUsed.toString(),
    effectiveGasPriceWei: captured.effectiveGasPrice?.toString() ?? null,
    codeHash: captured.codeHash,
    observedAt: observed.toISOString(),
    finality: null,
  };
}

/** Serialize the artifact deterministically (sorted keys, trailing newline). */
export function serializeArtifact(artifact: DeploymentReceiptArtifact): string {
  return `${JSON.stringify(artifact, Object.keys(artifact), 2)}\n`;
}

/**
 * Write the artifact atomically: write to `${output}.${uniqueId}.tmp` then rename
 * over the final path. Removes the temporary file if writing or renaming fails.
 */
export async function writeArtifact(outputPath: string, text: string, env: CaptureEnv = liveEnv): Promise<void> {
  const temp = `${outputPath}.${env.uniqueId()}.tmp`;
  await mkdir(path.dirname(outputPath), {recursive: true});
  try {
    await writeFile(temp, text, {encoding: "utf8", flag: "wx"});
    await rename(temp, outputPath);
  } catch (error) {
    await rm(temp, {force: true});
    throw error;
  }
}

/** Low-level JSON-RPC request with a bounded timeout; no retries, no secrets. */
async function rpcRequest(url: string, id: number, method: string, params: readonly unknown[], timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({jsonrpc: "2.0", id, method, params}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new CaptureError("rpc-unreachable", `${method} via ${redactRpc(url)}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) {
    throw new CaptureError("rpc-error", `${method} via ${redactRpc(url)}: HTTP ${response.status}`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new CaptureError("rpc-error", `${method} via ${redactRpc(url)}: invalid JSON body (${error instanceof Error ? error.message : String(error)})`);
  }
  if (!isRecord(body) || body.jsonrpc !== "2.0" || body.id !== id) {
    throw new CaptureError("rpc-error", `${method} via ${redactRpc(url)}: invalid JSON-RPC envelope`);
  }
  if (body.error !== undefined && body.error !== null) {
    throw new CaptureError("rpc-error", `${method} via ${redactRpc(url)}: JSON-RPC error ${JSON.stringify(body.error)}`);
  }
  if (!("result" in body)) {
    throw new CaptureError("rpc-error", `${method} via ${redactRpc(url)}: JSON-RPC result missing`);
  }
  return body.result;
}

/** Fetch and validate eth_chainId against --chain-id; throws CaptureError on mismatch. */
export async function fetchAndCheckChainId(url: string, expected: string, timeoutMs: number): Promise<bigint> {
  const raw = await rpcRequest(url, 1, "eth_chainId", [], timeoutMs);
  if (typeof raw !== "string" || !HEX_QUANTITY.test(raw)) {
    throw new CaptureError("chain-id-mismatch", `eth_chainId returned ${JSON.stringify(raw)}; expected a 0x hex quantity`);
  }
  const observed = BigInt(raw);
  if (observed.toString() !== big(expected, "--chain-id").toString()) {
    throw new CaptureError("chain-id-mismatch",
      `eth_chainId ${observed.toString()} does not match expected chain id ${expected}`);
  }
  return observed;
}

/** Fetch the RPC receipt for the broadcast transaction hash. */
export async function fetchRpcReceipt(url: string, txHash: string, timeoutMs: number): Promise<RpcReceipt> {
  const raw = await rpcRequest(url, 2, "eth_getTransactionReceipt", [txHash], timeoutMs);
  if (!isRecord(raw)) {
    throw new CaptureError("receipt-not-found", "eth_getTransactionReceipt returned no object; transaction unknown to this RPC");
  }
  return raw as RpcReceipt;
}

/** Fetch deployed bytecode at the contract address with eth_getCode. */
export async function fetchCodeAtContract(url: string, contractAddress: string, timeoutMs: number): Promise<string> {
  const raw = await rpcRequest(url, 3, "eth_getCode", [contractAddress, "latest"], timeoutMs);
  if (typeof raw !== "string") {
    throw new CaptureError("invalid-code", "eth_getCode returned a non-string result");
  }
  return raw;
}

/** Fetch eth_getCode and compute its keccak-256 code hash. */
export async function observeCodeAtContract(url: string, contractAddress: string, timeoutMs: number): Promise<CodeAtContract> {
  return requireCodeAtContract(await fetchCodeAtContract(url, contractAddress, timeoutMs));
}

/** Run the capture end to end. Returns the artifact; throws CaptureError on any mismatch. */
export async function runCapture(options: Record<string, string>, env: CaptureEnv = liveEnv): Promise<DeploymentReceiptArtifact> {
  const broadcastPath = options.broadcast as string;
  const rpcUrl = options.rpc as string;
  const timeoutMs = options.timeoutMs === undefined ? 15_000 : Number(options.timeoutMs);
  const role = requireRoleArgument(options.role);
  const expectedChainId = requireChainIdArgument(options["chain-id"]);
  const expectedContract = requireAddressArgument(options.contract, "--contract");
  const expectedDeployer = requireAddressArgument(options.deployer, "--deployer");
  const selectedTransactionHash = requireTransactionArgument(options.transaction);
  let text: string;
  try {
    text = await readFile(broadcastPath, "utf8");
  } catch (error) {
    throw new CaptureError(ERROR_BROADCAST, `cannot read broadcast file ${broadcastPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new CaptureError(ERROR_BROADCAST, `${broadcastPath}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
  }
  const document = validateBroadcastFile(parsed, broadcastPath);
  const transaction = readSingleBroadcastTransaction(document.transactions, broadcastPath, selectedTransactionHash);
  const receipt = readBroadcastReceipt(document.receipts, broadcastPath, selectedTransactionHash);
  const facts = readBroadcastFacts(receipt, broadcastPath);
  if (facts.transactionHash !== normalizeBytes32(transaction.hash as string, `${broadcastPath}: transactions[0].hash`)) {
    throw new CaptureError(ERROR_BROADCAST,
      `${broadcastPath}: transactions[0].hash does not match receipts[0].transactionHash`);
  }
  readBroadcastChainId(document.chain, expectedChainId, broadcastPath);

  await fetchAndCheckChainId(rpcUrl, expectedChainId, timeoutMs);
  const rpcReceipt = await fetchRpcReceipt(rpcUrl, facts.transactionHash, timeoutMs);
  validateCaptureInputs({facts, rpcReceipt, expectedContract, expectedDeployer});
  const code = await observeCodeAtContract(rpcUrl, expectedContract, timeoutMs);
  return assembleArtifact({
    role,
    chainId: expectedChainId,
    captured: {
      transactionHash: facts.transactionHash,
      blockNumber: facts.blockNumber,
      blockHash: facts.blockHash,
      status: facts.status,
      from: facts.from,
      contractAddress: facts.contractAddress,
      gasUsed: facts.gasUsed,
      effectiveGasPrice: rpcReceipt.effectiveGasPrice === null || rpcReceipt.effectiveGasPrice === undefined
        ? null : facts.effectiveGasPrice,
      code: code.code,
      codeHash: code.codeHash,
    },
    observedAt: env.now(),
  });
}

/** CLI entry point: run the capture, print a one-line summary, write the artifact. */
export async function main(argv: readonly string[]): Promise<number> {
  let options: Record<string, string>;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`capture-deployment: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  if (options.help !== undefined) {
    console.log(usage());
    return 0;
  }
  try {
    const artifact = await runCapture(options, liveEnv);
    await writeArtifact(options.output as string, serializeArtifact(artifact), liveEnv);
    console.log(JSON.stringify({
      captured: true,
      role: artifact.role,
      chainId: artifact.chainId,
      contractAddress: artifact.contractAddress,
      transactionHash: artifact.transactionHash,
      output: options.output,
    }));
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = error instanceof CaptureError ? error.code : "internal-error";
    console.error(JSON.stringify({captured: false, written: false, code, error: message}));
    return 1;
  }
}

if (import.meta.main) {
  const exit = await main(process.argv.slice(2));
  if (exit !== 0) process.exitCode = exit;
}
