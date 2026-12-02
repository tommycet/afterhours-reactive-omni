import type { Provenance as ProvenanceKind, Trace } from '../api/traces';

const PROVENANCE_COPY: Record<ProvenanceKind, { heading: string; detail: string; caution: string }> = {
  AUTHORIZED_FIXTURE: {
    heading: 'Authorized fixture',
    detail: 'Reference authority is explicitly simulated by the canonical Solidity fixture.',
    caution: 'Not exchange data, issuer attestation, an oracle report, or a live tokenized-equity feed.',
  },
  LOCAL_ANVIL: {
    heading: 'Local Anvil',
    detail: 'This is local-chain mechanism evidence.',
    caution: 'Not public testnet delivery and not finality. A local state reset proves nothing about a public chain.',
  },
  PUBLIC_TESTNET: {
    heading: 'Public testnet',
    detail: 'This trace names public testnet execution evidence.',
    caution: 'Testnet evidence is not mainnet execution, production availability, or settlement finality.',
  },
};

export function ProvenanceBadge({ provenance }: { provenance: ProvenanceKind }) {
  return (
    <span className="provenance-badge" data-testid="provenance-badge">
      <span className="provenance-mark" aria-hidden="true" />
      {provenance}
    </span>
  );
}

export function ProvenancePanel({ trace }: { trace: Trace }) {
  const copy = PROVENANCE_COPY[trace.scenario.provenance];
  return (
    <aside className="provenance-panel" aria-label="Evidence provenance">
      <div className="provenance-panel-head">
        <ProvenanceBadge provenance={trace.scenario.provenance} />
        <span className="source-kind">Canonical cast</span>
      </div>
      <p className="provenance-lede">
        <strong>{copy.heading}.</strong> {copy.detail}
      </p>
      <p className="provenance-caution">{copy.caution}</p>
      <CanonicalSource
        testPath={trace.canonical.testPath}
        testFunction={trace.canonical.testFunction}
        seed={trace.canonical.seed}
      />
    </aside>
  );
}

export function CanonicalSource({
  testPath,
  testFunction,
  seed,
  compact = false,
}: {
  testPath: string;
  testFunction: string;
  seed: string;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'canonical-source canonical-source-compact' : 'canonical-source'}>
      <span className="canonical-label">Canonical artifact</span>
      <code className="canonical-path" data-testid="canonical-source-path">
        <span>{testPath}</span>
        <span className="canonical-sep">::</span>
        <span>{testFunction}</span>
      </code>
      <span className="canonical-seed">
        fixture seed <code>{seed}</code>
      </span>
    </div>
  );
}
