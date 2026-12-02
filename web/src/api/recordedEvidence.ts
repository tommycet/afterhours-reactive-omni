import { z } from 'zod';
import canonicalArtifact from '../../public/evidence/public-testnet.json';
import { parsePublicEvidence, type PublicEvidence, type PublicMeasuredLoop } from './publicEvidence';
import pins from '../recordedPins.json';

// This is an immutable recorded walkthrough, not an arbitrary-envelope viewer.
// The bundled record detects hosted-artifact drift, not publisher authenticity.
const canonical = parsePublicEvidence(canonicalArtifact, './evidence/public-testnet.json');

function firstDifference(actual: unknown, expected: unknown, path: string): string | null {
  if (actual === expected) return null;
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return path;
  const left = actual as Record<string, unknown>;
  const right = expected as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const difference = firstDifference(left[key], right[key], `${path}.${key}`);
    if (difference) return difference;
  }
  return null;
}

export function validateRecordedEvidence(evidence: PublicEvidence): PublicMeasuredLoop {
  const { sourceUrl: _source, ...actual } = evidence;
  const { sourceUrl: _canonicalSource, ...expected } = canonical;
  const difference = firstDifference(actual, expected, 'recorded close-4/open-5 route');
  if (difference || !evidence.loop) {
    throw new Error(`The canonical recorded close-4/open-5 route differs at ${difference ?? 'loop'}. Success claims are withheld.`);
  }
  return evidence.loop;
}

const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const decimal = z.string().regex(/^(0|[1-9]\d*)$/);
const hex = z.string().regex(/^0x[0-9a-fA-F]+$/);
const journalLog = z.object({
  address, topics: z.array(hash).length(4), data: hex,
  transactionHash: hash, blockNumber: hex, blockHash: hash,
  logIndex: hex, removed: z.literal(false),
});
const supplementSchema = z.object({
  schemaVersion: z.literal(1), collectedAtUTC: z.string().datetime(),
  expectedChainId: decimal, observedChainId: hex, coordinator: address, eventTopic0: hash,
  matches: z.array(z.object({
    kind: z.enum(['close', 'open']), log: journalLog,
    receipt: z.object({ status: z.literal('0x1'), transactionHash: hash, blockNumber: hex, blockHash: hash, refTx: hash, refChainId: hex, logs: z.array(journalLog) }),
    block: z.object({ hash, number: hex }),
    decoded: z.object({ transitionKey: hash, payloadDigest: hash, actionKind: decimal, sessionId: decimal, roundId: decimal, replayed: z.literal(false), conflicted: z.literal(false), sourceTxHash: hash, sourceBlockNumber: decimal, sourceBlockHash: hash, sourceLogIndex: decimal }),
  })).length(2),
});

export type AckReturnEntry = { kind: 'close' | 'open'; transactionHash: string; blockNumber: string };
const equal = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

export function validateAckReturns(raw: unknown, loop: PublicMeasuredLoop): AckReturnEntry[] {
  const data = supplementSchema.parse(raw);
  const check = (valid: boolean, label: string) => { if (!valid) throw new Error(`ACK-return evidence does not match the recorded route: ${label}.`); };
  check(data.expectedChainId === loop.chainIds.reactive && BigInt(data.observedChainId).toString() === loop.chainIds.reactive, 'chain');
  check(equal(data.coordinator, loop.identity.coordinator), 'coordinator');
  check(data.matches[0].kind === 'close' && data.matches[1].kind === 'open', 'one close and one open');
  return data.matches.map(({ kind, log, receipt, decoded, block }) => {
    const phase = loop.events[kind];
    const callbackLog = z.object({ log: z.object({ logIndex: hex }) }).parse(phase.callback.acknowledgement).log;
    const origin = z.object({ actionKind: decimal, transitionKey: hash, payloadDigest: hash, sessionId: decimal, roundId: decimal }).parse(phase.origin);
    check(equal(log.address, data.coordinator) && equal(log.topics[0], '0x4a0f61485605c882e70b11497d1214dc7049343c99d03cd3afef310912c20863'), `${kind} emitter/topic`);
    check(equal(log.topics[1], origin.transitionKey) && equal(log.topics[2], origin.payloadDigest) && BigInt(log.topics[3]).toString() === origin.actionKind, `${kind} transition/payload/action`);
    check(equal(decoded.transitionKey, origin.transitionKey) && equal(decoded.payloadDigest, origin.payloadDigest) && decoded.actionKind === origin.actionKind && decoded.sessionId === origin.sessionId && decoded.roundId === origin.roundId, `${kind} decoded identity`);
    check(equal(decoded.sourceTxHash, phase.callback.txHash) && decoded.sourceBlockNumber === phase.callback.blockNumber && equal(decoded.sourceBlockHash, phase.callback.blockHash) && decoded.sourceLogIndex === BigInt(callbackLog.logIndex).toString(), `${kind} destination callback reference`);
    const words = log.data.slice(2).match(/.{64}/g);
    check(!!words && words.length === 8, `${kind} journal data`);
    const expectedWords = [origin.sessionId, origin.roundId, '0', '0', phase.callback.txHash.slice(2), phase.callback.blockNumber, phase.callback.blockHash.slice(2), decoded.sourceLogIndex];
    words?.forEach((word, index) => check(index === 4 || index === 6 ? word.toLowerCase() === expectedWords[index].toLowerCase() : BigInt(`0x${word}`).toString() === expectedWords[index], `${kind} encoded journal field ${index}`));
    check(equal(receipt.transactionHash, log.transactionHash) && equal(receipt.blockHash, log.blockHash) && BigInt(receipt.blockNumber) === BigInt(log.blockNumber), `${kind} receipt identity`);
    check(equal(block.hash, log.blockHash) && BigInt(block.number) === BigInt(log.blockNumber), `${kind} observed block`);
    check(equal(receipt.refTx, phase.callback.txHash) && BigInt(receipt.refChainId).toString() === loop.chainIds.destination, `${kind} receipt source`);
    check(receipt.logs.some((entry) => firstDifference(entry, log, 'log') === null), `${kind} receipt contains journal event`);
    return { kind, transactionHash: log.transactionHash, blockNumber: BigInt(log.blockNumber).toString() };
  });
}

export async function fetchAckReturns(loop: PublicMeasuredLoop, signal?: AbortSignal): Promise<AckReturnEntry[]> {
  const response = await fetch('./evidence/ack-return.json', { cache: 'no-store', credentials: 'omit', signal });
  if (!response.ok) throw new Error(`ACK-return evidence HTTP ${response.status}.`);
  const text = await response.text();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const actual = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== pins.ackReturnSha256) throw new Error('ACK-return evidence integrity mismatch; supplement withheld.');
  return validateAckReturns(JSON.parse(text), loop);
}
