import historicalEvidence from '../../research/iteration-9/timing-observation.json';

export const OBSERVED_LOOP = historicalEvidence;

export function formatEvidenceE18(value: string) {
  const units = BigInt(value);
  const base = 10n ** 18n;
  const fraction = units % base;
  if (fraction === 0n) return `${units / base}e18`;
  return `${units / base}.${fraction.toString().padStart(18, '0').replace(/0+$/, '')}e18`;
}

export const CONTRACTS = {
  origin: '0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0',
  coordinator: '0x47ba1994186C66E5Dc291E0078e40a658baAa875',
  book: '0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5',
  collateral: '0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d',
  instrumentKey: '0x4c967d00540ca5cefe565ca0e5f78ba6307e04651ae8009fc0ebdce3a13d9170',
} as const;

export const EXPLORERS = {
  origin: 'https://sepolia.basescan.org',
  reactive: 'https://lasna.reactscan.net',
  destination: 'https://sepolia.uniscan.xyz',
} as const;

export type ChainRole = keyof typeof EXPLORERS;

export const NETWORKS = [
  {
    role: 'origin' as const,
    chain: 'Base Sepolia',
    id: '84532',
    job: 'Origin',
    contract: 'ReferenceSession',
    address: CONTRACTS.origin,
    description: 'Emits the session event and its exact digest lineage.',
  },
  {
    role: 'reactive' as const,
    chain: 'Reactive Lasna',
    id: '5318007',
    job: 'Coordination',
    contract: 'SessionContinuityReactive',
    address: CONTRACTS.coordinator,
    description: 'Observes origin events and requests the destination transition.',
  },
  {
    role: 'destination' as const,
    chain: 'Unichain Sepolia',
    id: '1301',
    job: 'Settlement',
    contract: 'SessionBook',
    address: CONTRACTS.book,
    description: 'Verifies signed orders, acknowledges transitions and accounts for collateral.',
  },
];

const close = OBSERVED_LOOP.events.close;
const open = OBSERVED_LOOP.events.open;
const deltas = OBSERVED_LOOP.deltas;
const elapsed = (seconds: string) => `+${seconds} ${seconds === '1' ? 'second' : 'seconds'}`;

export const LIFECYCLE = [
  {
    number: '01',
    title: 'Close observed',
    role: 'origin' as const,
    chain: 'Base Sepolia',
    detail: `Session ${close.origin.sessionId} · round ${close.origin.roundId}`,
    delta: 'Start',
    hash: close.origin.txHash,
  },
  {
    number: '02',
    title: 'Close requested',
    role: 'reactive' as const,
    chain: 'Reactive Lasna',
    detail: 'Reactive callback request',
    delta: elapsed(deltas.closeOriginToReactive.seconds),
    hash: close.reactive.txHash,
  },
  {
    number: '03',
    title: 'Close acknowledged',
    role: 'destination' as const,
    chain: 'Unichain Sepolia',
    detail: 'Destination acknowledgement',
    delta: elapsed(deltas.closeReactiveToCallback.seconds),
    hash: close.callback.txHash,
  },
  {
    number: '04',
    title: 'Next open observed',
    role: 'origin' as const,
    chain: 'Base Sepolia',
    detail: `Session ${open.origin.sessionId} · round ${open.origin.roundId} · operator work included`,
    delta: elapsed(deltas.closeCallbackToOpenOrigin.seconds),
    hash: open.origin.txHash,
  },
  {
    number: '05',
    title: 'Open requested',
    role: 'reactive' as const,
    chain: 'Reactive Lasna',
    detail: 'Reactive callback request',
    delta: elapsed(deltas.openOriginToReactive.seconds),
    hash: open.reactive.txHash,
  },
  {
    number: '06',
    title: 'Open acknowledged',
    role: 'destination' as const,
    chain: 'Unichain Sepolia',
    detail: `Session ${open.callback.acknowledgement.sessionId} · exact parent digest`,
    delta: elapsed(deltas.openReactiveToCallback.seconds),
    hash: open.callback.txHash,
  },
];

export const DEPLOYMENT_TRANSACTIONS = {
  origin: '0xb1a8a37aba72e58528e78f20b8e28cf5ac168cb56f195d90c6f3965775c31d15',
  reactive: '0xd1af0ed15e40e5cbabed9c9b652e9e7743a264223d1e7cfc91fdd3ed0224074c',
  destination: '0xd585926f6e81774db035ae45ac493f9ca168f8f66d71d2576393f7f4ff03618f',
} as const;

export function explorerAddress(role: ChainRole, address: string) {
  return `${EXPLORERS[role]}/address/${address}`;
}

export function explorerTransaction(role: ChainRole, hash: string) {
  return `${EXPLORERS[role]}/tx/${hash}`;
}

export function compactHash(hash: string, start = 10, end = 8) {
  return `${hash.slice(0, start)}…${hash.slice(-end)}`;
}
