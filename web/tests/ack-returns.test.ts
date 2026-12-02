import { afterEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { fetchAckReturns, validateAckReturns, validateRecordedEvidence } from '../src/api/recordedEvidence';
import { parsePublicEvidence } from '../src/api/publicEvidence';
import artifact from '../public/evidence/public-testnet.json';
import supplement from '../../evidence/live/20261130/ack-return.json';
import supplementRaw from '../public/evidence/ack-return.json?raw';

const loop = validateRecordedEvidence(parsePublicEvidence(artifact, './evidence/public-testnet.json'));
type Supplement = typeof supplement;
afterEach(() => vi.unstubAllGlobals());

describe('ACK-return route binding', () => {
  it('correlates both successful journal receipts to exact canonical callbacks', () => {
    const entries = validateAckReturns(supplement, loop);
    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.blockNumber)).toEqual(['9206807', '9207162']);
  });

  const mutations: [string, (value: Supplement) => void][] = [
    ['chain', (value) => { value.observedChainId = '0x1'; }],
    ['coordinator', (value) => { value.coordinator = `0x${'1'.repeat(40)}`; }],
    ['duplicate close', (value) => { value.matches[1].kind = 'close'; }],
    ['callback source', (value) => { value.matches[0].decoded.sourceTxHash = `0x${'1'.repeat(64)}`; }],
    ['transition', (value) => { value.matches[0].decoded.transitionKey = `0x${'1'.repeat(64)}`; }],
    ['payload', (value) => { value.matches[0].log.topics[2] = `0x${'1'.repeat(64)}`; }],
    ['block reference', (value) => { value.matches[0].decoded.sourceBlockHash = `0x${'1'.repeat(64)}`; }],
    ['source log', (value) => { value.matches[0].decoded.sourceLogIndex = '9'; }],
    ['replay', (value) => { value.matches[0].decoded.replayed = true; }],
    ['conflict', (value) => { value.matches[0].decoded.conflicted = true; }],
    ['failed receipt', (value) => { value.matches[0].receipt.status = '0x0'; }],
    ['missing journal log', (value) => { value.matches[0].receipt.logs = []; }],
    ['removed event', (value) => { value.matches[0].log.removed = true; }],
    ['encoded journal source', (value) => { value.matches[0].log.data = `0x${'0'.repeat(512)}`; }],
    ['receipt source chain', (value) => { value.matches[0].receipt.refChainId = '0x1'; }],
  ];
  it.each(mutations)('rejects mismatched %s without trusting stored verified flags', (_name, mutate) => {
    const changed = structuredClone(supplement);
    mutate(changed);
    expect(() => validateAckReturns(changed, loop)).toThrow();
  });

  it('pins the raw artifact and rejects byte drift before using it', async () => {
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(supplementRaw)));
    expect(await fetchAckReturns(loop)).toHaveLength(2);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(supplementRaw + ' ')));
    await expect(fetchAckReturns(loop)).rejects.toThrow(/integrity mismatch/);
  });
});
