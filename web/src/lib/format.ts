import type { Confidence, Phase, StepChain, StepStatus } from '../api/traces';

export function formatRaw(value: string): string {
  try {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, useGrouping: true }).format(BigInt(value));
  } catch {
    return value;
  }
}

export function signedDelta(before: string, after: string): string {
  try {
    const delta = BigInt(after) - BigInt(before);
    if (delta === 0n) return '0';
    return `${delta > 0n ? '+' : '-'}${formatRaw((delta < 0n ? -delta : delta).toString())}`;
  } catch {
    return '/';
  }
}

export function shortValue(value: string | null, head = 10, tail = 8): string {
  if (!value) return 'not supplied';
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export function formatTimestamp(value: string): string {
  let seconds: bigint;
  try {
    const numeric = BigInt(value);
    if (numeric <= 0n) return value;
    seconds = numeric > 100_000_000_000n ? numeric / 1000n : numeric;
  } catch {
    return value;
  }
  const date = new Date(Number(seconds) * 1000);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().replace('T', ' ').replace('.000Z', ' UTC');
}

export function chainLabel(chain: StepChain): string {
  switch (chain) {
    case 'base-sepolia':
      return 'Base Sepolia';
    case 'reactive-lasna':
      return 'Reactive Lasna';
    case 'unichain-sepolia':
      return 'Unichain Sepolia';
    case 'local-harness':
      return 'Local harness';
  }
}

export function statusLabel(status: StepStatus): string {
  switch (status) {
    case 'observed':
      return 'Observed';
    case 'requested':
      return 'Requested';
    case 'acknowledged':
      return 'Acknowledged';
    case 'reconciled':
      return 'Reconciled';
    case 'unresolved':
      return 'Unresolved';
    case 'disputed':
      return 'Disputed';
  }
}

export function phaseLabel(phase: Phase): string {
  if (phase === 'PAUSED_INSOLVENT') return 'Paused / insolvent';
  return phase;
}

export type ConfidenceCell = {
  key: keyof Confidence;
  label: string;
  text: string;
  state: 'yes' | 'no' | 'not-exposed' | 'not-supplied';
};

export function confidenceCells(confidence: Confidence | null): ConfidenceCell[] {
  const definitions: Array<{ key: keyof Confidence; label: string }> = [
    { key: 'latest', label: 'latest' },
    { key: 'safe', label: 'safe' },
    { key: 'finalized', label: 'finalized' },
  ];
  return definitions.map(({ key, label }) => {
    if (!confidence) {
      return { key, label, text: 'not supplied', state: 'not-supplied' as const };
    }
    const value = confidence[key];
    if (value === null) {
      return { key, label, text: 'not exposed', state: 'not-exposed' as const };
    }
    return {
      key,
      label,
      text: value ? 'yes at observation' : 'no at observation',
      state: value ? ('yes' as const) : ('no' as const),
    };
  });
}

export function shortChainId(chainId: string): string {
  const known: Record<string, string> = {
    '84532': 'Base Sepolia 84532',
    '5318007': 'Reactive Lasna 5318007',
    '1301': 'Unichain Sepolia 1301',
  };
  return known[chainId] ?? chainId;
}
