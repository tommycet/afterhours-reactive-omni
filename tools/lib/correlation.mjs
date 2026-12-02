import {
  addressWord, bytes32At, decimal, eventTopic, functionSelector, isTxHash, addressAt, uintAt,
  keccakHex, abiEncodeWords, normalizeAddress, normalizeBytes32,
} from "./afterhours.mjs";
import { assertCode } from "./deployment.mjs";

export const ACTION_OPEN = 1n;
export const ACTION_CLOSE = 2n;
const SESSION_TOPIC = eventTopic(
  "SessionAction(bytes32,uint64,uint8,uint64,int256,int256,uint256,uint256,uint8,bytes32,bytes32,bytes32)",
);
const ACK_TOPIC = eventTopic(
  "Acknowledgement(bytes32,bytes32,uint8,uint64,uint64,bool,uint256,uint256,uint256,uint256,uint256)",
);
const REQUEST_TOPIC = eventTopic(
  "CallbackRequested(bytes32,bytes32,uint8,uint64,uint64,uint256,address,uint64,uint8)",
);
const RECORD_DOMAIN = keccakHex("AFTERHOURS_REFERENCE_RECORD_V1");
const PAYLOAD_DOMAIN = keccakHex("AFTERHOURS_CALLBACK_PAYLOAD_V1");
const TRANSITION_DOMAIN = keccakHex("AFTERHOURS_TRANSITION_V1");


function dataWords(log, expected, label) {
  if (typeof log.data !== "string" || log.data.length !== 2 + 64 * expected) {
    throw new Error(`${label}: expected exactly ${expected} ABI data words`);
  }
}

function getLogs(contract, topic, receipt) {
  if (receipt.removed) throw new Error("receipt is marked removed");
  return receipt.logs.filter((log) => normalizeAddress(log.address) === normalizeAddress(contract) &&
    normalizeBytes32(log.topics[0]) === topic &&
    !log.removed && normalizeBytes32(log.transactionHash) === normalizeBytes32(receipt.transactionHash) &&
    normalizeBytes32(log.blockHash) === normalizeBytes32(receipt.blockHash));
}

function payloadWords(record, instrumentKey) {
  return [
    instrumentKey, record.sessionId, record.roundId, record.action, record.price, record.basis,
    record.effectiveAt, record.orderCutoff, record.closeReason,
  ];
}

export function deriveTransition(config, record) {
  const d = config.destination;
  const r = config.reactive;
  const o = config.origin;
  const key = config.instrument.instrumentKey;
  const payload = payloadWords(record, key);
  const digest = keccakHex(abiEncodeWords([
    PAYLOAD_DOMAIN, d.chainId, addressWord(d.book), addressWord(r.coordinator), ...payload,
  ]));
  const transitionKey = keccakHex(abiEncodeWords([
    TRANSITION_DOMAIN, r.chainId, addressWord(r.coordinator), o.chainId, addressWord(o.session),
    d.chainId, addressWord(d.book), digest,
  ]));
  return {digest, transitionKey, payload};
}

export function readOriginAction(receipt, config, expectedAction, txLabel) {
  const matches = getLogs(config.origin.session, SESSION_TOPIC, receipt).filter((log) =>
    normalizeBytes32(log.topics[1]) === normalizeBytes32(config.instrument.instrumentKey) &&
    BigInt(log.topics[3]) === expectedAction);
  if (matches.length !== 1) throw new Error(`${txLabel}: expected one canonical SessionAction, found ${matches.length}`);
  const log = matches[0];
  dataWords(log, 9, "SessionAction");
  const record = {
    sessionId: BigInt(log.topics[2]), roundId: uintAt(log.data, 0),
    action: BigInt(log.topics[3]), price: uintAt(log.data, 1), basis: uintAt(log.data, 2),
    effectiveAt: uintAt(log.data, 3), orderCutoff: uintAt(log.data, 4), closeReason: uintAt(log.data, 5),
    recordDigest: bytes32At(log.data, 6), evidenceKey: bytes32At(log.data, 7), parentDigest: bytes32At(log.data, 8),
  };
  if (record.sessionId === 0n || record.roundId === 0n || record.evidenceKey === "0x" + "0".repeat(64)) {
    throw new Error(`${txLabel}: zero session, round, or evidence identity`);
  }
  const expectedDigest = keccakHex(abiEncodeWords([
    RECORD_DOMAIN, config.origin.chainId, addressWord(config.origin.session),
    ...payloadWords(record, config.instrument.instrumentKey), record.parentDigest,
  ]));
  if (expectedDigest !== record.recordDigest) throw new Error(`${txLabel}: record digest does not bind canonical payload`);
  const identities = deriveTransition(config, record);
  return {record, ...identities, log, txHash: normalizeBytes32(receipt.transactionHash)};
}

export function readCallbackRequest(receipt, config, origin, label) {
  const {transitionKey, digest} = origin;
  const expected = [REQUEST_TOPIC, transitionKey, normalizeBytes32(digest), origin.record.action];
  const matches = getLogs(config.reactive.coordinator, REQUEST_TOPIC, receipt).filter((log) =>
    normalizeBytes32(log.topics[1]) === expected[1] &&
    normalizeBytes32(log.topics[2]) === expected[2] && BigInt(log.topics[3]) === expected[3]);
  if (matches.length !== 1) throw new Error(`${label}: no unique matching CallbackRequested (${matches.length} candidates)`);
  const log = matches[0];
  dataWords(log, 6, "CallbackRequested");
  const sessionId = uintAt(log.data, 0);
  const roundId = uintAt(log.data, 1);
  const destinationChainId = uintAt(log.data, 2);
  const recipient = addressAt(log.data, 3);
  const callbackGasLimit = uintAt(log.data, 4);
  const requestOrdinal = uintAt(log.data, 5);
  if (sessionId !== origin.record.sessionId || roundId !== origin.record.roundId ||
      destinationChainId !== BigInt(config.destination.chainId) ||
      recipient !== normalizeAddress(config.destination.book) || callbackGasLimit > 900000n) {
    throw new Error(`${label}: callback recipient/session/round/chain/gas mismatch`);
  }
  return {log, sessionId: decimal(sessionId), roundId: decimal(roundId),
    destinationChainId: decimal(destinationChainId), recipient,
    callbackGasLimit: decimal(callbackGasLimit), requestOrdinal: decimal(requestOrdinal)};
}

export function readDestinationAck(receipt, config, origin, label) {
  const matches = getLogs(config.destination.book, ACK_TOPIC, receipt).filter((log) =>
    normalizeBytes32(log.topics[1]) === normalizeBytes32(origin.transitionKey) &&
    normalizeBytes32(log.topics[2]) === normalizeBytes32(origin.digest) &&
    BigInt(log.topics[3]) === origin.record.action);
  if (matches.length !== 1) throw new Error(`${label}: no unique matching Acknowledgement (${matches.length} candidates)`);
  const log = matches[0];
  dataWords(log, 8, "Acknowledgement");
  const sessionId = uintAt(log.data, 0);
  const roundId = uintAt(log.data, 1);
 const replayed = uintAt(log.data, 2) !== 0n;
  if (sessionId !== origin.record.sessionId || roundId !== origin.record.roundId) {
    throw new Error(`${label}: acknowledgement session or round mismatch`);
  }
  if (replayed) throw new Error(`${label}: replayed acknowledgement is not proof of a new state transition`);
  const longClaim = uintAt(log.data, 3);
  const shortClaim = uintAt(log.data, 4);
  const feeClaim = uintAt(log.data, 5);
  const accountedEscrow = uintAt(log.data, 6);
  const outstandingDeficit = uintAt(log.data, 7);
  if (longClaim + shortClaim + feeClaim !== accountedEscrow + outstandingDeficit) {
    throw new Error(`${label}: acknowledgement accounting identity mismatch`);
  }
  if (outstandingDeficit !== 0n) throw new Error(`${label}: acknowledgement has outstanding deficit`);
  return {log, replayed, sessionId: decimal(sessionId), roundId: decimal(roundId),
    longClaim: decimal(longClaim), shortClaim: decimal(shortClaim),
    feeClaim: decimal(feeClaim), accountedEscrow: decimal(accountedEscrow),
    outstandingDeficit: decimal(outstandingDeficit)};
}

export async function getCanonicalReceipt(client, txHash) {
  if (!isTxHash(txHash)) throw new Error(`${client.role}: transaction hash must be exactly bytes32`);
  const receipt = await client.receipt(txHash);
  if (!Array.isArray(receipt.logs)) throw new Error(`${client.role}: malformed receipt logs`);
  const canonicalHash = normalizeBytes32(txHash);
  if (normalizeBytes32(receipt.transactionHash) !== canonicalHash) {
    throw new Error(`${client.role}: receipt txHash mismatch`);
  }
  if (BigInt(receipt.status) !== 1n) throw new Error(`${client.role}: receipt ${canonicalHash} did not succeed`);
  normalizeBytes32(receipt.blockHash, "receipt block hash");
  receipt.transactionHash = canonicalHash;
  return receipt;
}

async function finalityAt(client, blockNumber, blockHash) {
  const tags = ["latest", "safe", "finalized"];
  const blocks = await Promise.all(tags.map(async (tag) => {
    try { return await client.block(tag); } catch { return null; }
  }));
  const [latest, safe, finalized] = blocks;
  if (latest === null) throw new Error(`${client.role}: cannot observe latest block`);
  if (bigIntNull(latest.number) < blockNumber) throw new Error(`${client.role}: latest block precedes receipt`);
  return {
    latest: {number: decimal(latest.number), hash: latest.hash ?? null},
    confirmations: decimal(bigIntNull(latest.number) - blockNumber + 1n),
    safe: compareFinality(safe, blockNumber),
    finalized: compareFinality(finalized, blockNumber),
    canonicalAtPoll: normalizeBytes32(latest.hash) === normalizeBytes32(blockHash) ? "RECEIPT_IS_LATEST" : "RECEIPT_IS_OLDER_THAN_LATEST",
  };
}

function compareFinality(block, target) {
  if (block === null || block === undefined) return {observed: null, blockNumber: null, blockHash: null};
  return {observed: bigIntNull(block.number) >= target, blockNumber: decimal(block.number), blockHash: block.hash ?? null};
}
function bigIntNull(value) {
  if (value === undefined || value === null) throw new Error("RPC block number missing");
  return BigInt(value);
}

export async function receiptEvidence(client, receipt) {
  const blockNumber = bigIntNull(receipt.blockNumber);
  const block = await client.block(receipt.blockNumber);
  if (normalizeBytes32(block.hash) !== normalizeBytes32(receipt.blockHash)) {
    throw new Error(`${client.role}: receipt no longer matches canonical block at ${decimal(blockNumber)}; possible reorg`);
  }
  const seconds = BigInt(block.timestamp);
  return {
    txHash: normalizeBytes32(receipt.transactionHash), status: "INCLUDED",
    blockNumber: decimal(blockNumber), blockHash: normalizeBytes32(block.hash),
    blockTimestamp: decimal(seconds), wallTimeUTC: new Date(Number(seconds) * 1000).toISOString(),
    finality: await finalityAt(client, blockNumber, block.hash),
    gasUsed: decimal(receipt.gasUsed), cumulativeGasUsed: decimal(receipt.cumulativeGasUsed),
  };
}

export async function verifyLogSource(client, expectedAddress, log, phase) {
  const result = await client.call("eth_getLogs", [{
    address: normalizeAddress(expectedAddress), fromBlock: log.blockNumber, toBlock: log.blockNumber,
    topics: [normalizeBytes32(log.topics[0]), normalizeBytes32(log.topics[1]),
      normalizeBytes32(log.topics[2]), normalizeBytes32(log.topics[3])],
  }]);
  if (!result.some((entry) => normalizeBytes32(entry.transactionHash) === normalizeBytes32(log.transactionHash) &&
    BigInt(entry.logIndex) === BigInt(log.logIndex) && entry.data === log.data &&
    !entry.removed)) throw new Error(`${phase}: eth_getLogs did not return selected receipt event`);
  return {method: "eth_getLogs", fromBlock: decimal(log.blockNumber), toBlock: decimal(log.blockNumber),
    matchedLogIndex: decimal(log.logIndex)};
}

export async function checkBindings(origin, reactive, destination, d) {
  const codeEntries = await Promise.all([
    origin.getCode(d.origin.session), reactive.getCode(d.reactive.coordinator), destination.getCode(d.destination.book),
  ]);
  assertCode(codeEntries[0], "origin session"); assertCode(codeEntries[1], "coordinator"); assertCode(codeEntries[2], "book");
  const [coordinatorBook, originEmitter, reactiveProvider, key, bookCoordinator, bookOrigin, bookKey, proxy, collateral] = await Promise.all([
    readBinding(reactive, d.reactive.coordinator, "book()"),
    readBinding(reactive, d.reactive.coordinator, "originEmitter()"),
    readBinding(reactive, d.reactive.coordinator, "reactiveSystem()"),
    reactive.ethCall(d.reactive.coordinator, functionSelector("instrumentKey()")),
    readBinding(destination, d.destination.book, "coordinator()"),
    readBinding(destination, d.destination.book, "originEmitter()"),
    destination.ethCall(d.destination.book, functionSelector("instrumentKey()")),
    readBinding(destination, d.destination.book, "callbackProxy()"),
    readBinding(destination, d.destination.book, "collateral()"),
  ]);
  if (coordinatorBook !== normalizeAddress(d.destination.book) || originEmitter !== normalizeAddress(d.origin.session) ||
      bookCoordinator !== normalizeAddress(d.reactive.coordinator) || bookOrigin !== normalizeAddress(d.origin.session) ||
      reactiveProvider !== normalizeAddress(d.reactive.reactiveSystem) || proxy !== normalizeAddress(d.destination.callbackProxy) ||
      collateral !== normalizeAddress(d.destination.collateral)) {
    throw new Error("onchain origin/coordinator/book/system/proxy/collateral binding mismatch");
  }
  if (bytes32At(key, 0) !== d.instrument.instrumentKey || bytes32At(bookKey, 0) !== d.instrument.instrumentKey) {
    throw new Error("onchain instrument key differs from configured five labels");
  }
  const originInstrument = await origin.ethCall(d.origin.session, functionSelector("instrument()"));
  const labels = Array.from({length: 5}, (_, index) => bytes32At(originInstrument, index));
  if (keccakHex(abiEncodeWords(labels)) !== d.instrument.instrumentKey) throw new Error("origin instrument series mismatch");
  await destination.ethCall(d.destination.book, functionSelector("assertAccounting()"));
  const [closeGas, openGas] = await Promise.all([
    reactive.ethCall(d.reactive.coordinator, functionSelector("closeCallbackGasLimit()")),
    reactive.ethCall(d.reactive.coordinator, functionSelector("openCallbackGasLimit()")),
  ]);
  if (BigInt(closeGas) !== BigInt(d.reactive.closeCallbackGas) || BigInt(openGas) !== BigInt(d.reactive.openCallbackGas)) {
    throw new Error("coordinator callback gas limits do not match manifest");
  }
}
export async function readBinding(client, address, signature) {
  return addressAt(await client.ethCall(address, functionSelector(signature)), 0);
}

export async function readDebtAndReserve(client, target, expectedProvider) {
  const provider = client.role === "destination" ? client.chain.callbackProxy
    : client.role === "reactive" ? client.chain.reactiveSystem : null;
  if (!provider) throw new Error(`unsupported debt provider role: ${client.role}`);
  if (provider && (!expectedProvider || normalizeAddress(provider) !== normalizeAddress(expectedProvider))) {
    throw new Error(`${client.role}: debt provider binding mismatch`);
  }
  const tagBlock = await client.block("latest");
  const tag = tagBlock.number;
  const targetWord = addressWord(target);
  let reserveRaw;
  let debtRaw;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      [reserveRaw, debtRaw] = await Promise.all([
        client.ethCall(provider, functionSelector("reserves(address)") + targetWord, tag),
        client.ethCall(provider, functionSelector("debt(address)") + targetWord, tag),
      ]);
      break;
    } catch (error) {
      if (!error.message.includes("block not found") || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  const observedBlock = await client.block(tag);
  if (observedBlock.hash !== tagBlock.hash) {
    throw new Error(`${client.role}: provider observation block hash changed at ${tag}`);
  }
  return {address: normalizeAddress(target), blockNumber: decimal(tagBlock.number), blockHash: tagBlock.hash,
    reserveWei: decimal(reserveRaw), outstandingDebtWei: decimal(debtRaw), debtProvider: normalizeAddress(provider),
    reserveMechanism: "eth_call reserves(address) on protocol provider",
    debtMechanism: "eth_call debt(address) on protocol provider",
    units: "wei", finality: "latest"};
}
