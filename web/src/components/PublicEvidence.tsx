import { useEffect, useState } from 'react';
import {
  configuredPublicEvidenceUrl,
  fetchPublicEvidence,
  type PublicChainRole,
  type PublicEvidence,
} from '../api/publicEvidence';
import { useRecordedEvidence } from './RecordedEvidence';
import { compactHash, explorerAddress, explorerTransaction } from '../protocol';

const CHAIN_METADATA: Record<PublicChainRole, { name: string }> = {
  origin: { name: 'Base Sepolia' },
  reactive: { name: 'Reactive Lasna' },
  destination: { name: 'Unichain Sepolia' },
};

export type PublicSession = {
  id: string;
  label: string;
  status: string;
  title: string;
  copy: string;
  facts: [string, string][];
  note: string;
  receipts: {
    label: string;
    role: PublicChainRole;
    hash: string;
    blockNumber?: string;
  }[];
};

type PublicEvidenceLoader = (url: string, signal?: AbortSignal) => Promise<PublicEvidence>;
type PublicEvidenceState =
  | { status: 'disabled' | 'loading' }
  | { status: 'ready'; evidence: PublicEvidence }
  | { status: 'error'; error: Error };

export function EvidenceView({ evidence, session }: { evidence: PublicEvidence; session: PublicSession }) {
  const reserves = evidence.loop?.reserves;
  const readings = reserves ? [
    { label: 'Reactive provider', role: 'reactive' as const, reading: reserves.react },
    { label: 'Callback provider', role: 'destination' as const, reading: reserves.callback },
  ] : [];
  return (
    <div className="evidence-envelope" data-testid="public-evidence-ready">
      <div className="evidence-envelope__bar">
        <div className="evidence-badges">
          <span className="status-badge"><i aria-hidden="true" />{evidence.provenance}</span>
          <span className="schema-label" data-testid="public-evidence-status">{evidence.status} · SCHEMA V{evidence.schemaVersion}</span>
        </div>
        <a className="text-link" href={evidence.sourceUrl} target="_blank" rel="noreferrer noopener">Open evidence JSON <span aria-hidden="true">↗</span></a>
      </div>
      <p className="evidence-source-note">The browser checks the recorded artifact, not fresh RPC or publisher authenticity. Session-4/5 route receipts and accounting belong to that envelope. Order/pairing and other historical session entries are separately sourced operator-report records; they are not independently established by the six-receipt envelope. See the linked report and raw records.</p>
      <details className="evidence-technical">
        <summary>View receipts, accounting and raw readings</summary>
        <div className="evidence-technical__content">
          <div className="session-console">
            <div className="session-receipts">
              <div className="console-heading"><span>SESSION {session.id} / CORRELATED RECEIPTS</span><strong>{session.receipts.length} public transactions</strong></div>
              <div className="receipt-link-grid">
                {session.receipts.map((receipt, index) => (
                  <a key={`${receipt.label}-${receipt.hash}`} data-testid={`session-receipt-${session.id}-${index + 1}`} href={explorerTransaction(receipt.role, receipt.hash)} target="_blank" rel="noreferrer noopener">
                    <span>{receipt.label}</span>
                    <small>{CHAIN_METADATA[receipt.role].name}{receipt.blockNumber ? ` · block ${receipt.blockNumber}` : ''}</small>
                    <code>{compactHash(receipt.hash, 10, 6)} ↗</code>
                  </a>
                ))}
              </div>
            </div>
            <aside className="session-accounting">
              <div className="console-heading"><span>ACK / RESERVE / DEFICIT</span><strong>SESSION {session.id}</strong></div>
              <dl>{session.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
              <p>{session.note}</p>
            </aside>
          </div>
          <details className="provider-disclosure">
            <summary>Provider reserve and debt readings</summary>
            <div className="provider-readings">
              <div className="provider-readings__head"><span>PROVIDER RESERVE / DEBT</span><p>Artifact-level latest observations, not per-session balances.</p></div>
              {readings.length ? <div className="provider-reading-grid">{readings.map(({ label, role, reading }) => (
                <article key={role} data-testid={`provider-reserve-${role}`}>
                  <div><span>{label}</span><a href={explorerAddress(role, reading.address)} target="_blank" rel="noreferrer noopener"><code>{compactHash(reading.address)} ↗</code></a></div>
                  <dl><div><dt>Reserve</dt><dd>{reading.reserveWei} wei</dd></div><div><dt>Outstanding debt</dt><dd>{reading.outstandingDebtWei} wei</dd></div><div><dt>Observation</dt><dd>Block {reading.blockNumber} · {reading.finality}</dd></div></dl>
                </article>
              ))}</div> : <p className="not-available">Provider reserve/debt readings NOT_AVAILABLE</p>}
            </div>
          </details>
        </div>
      </details>
    </div>
  );
}

export function PublicEvidencePanel({ url, session, loader = fetchPublicEvidence }: { url?: string | null; session: PublicSession; loader?: PublicEvidenceLoader }) {
  const sourceUrl = url === undefined ? configuredPublicEvidenceUrl() : url?.trim() || null;
  const [state, setState] = useState<PublicEvidenceState>(sourceUrl ? { status: 'loading' } : { status: 'disabled' });

  useEffect(() => {
    if (!sourceUrl) {
      setState({ status: 'disabled' });
      return;
    }
    let active = true;
    const controller = new AbortController();
    setState({ status: 'loading' });
    loader(sourceUrl, controller.signal)
      .then((evidence) => { if (active) setState({ status: 'ready', evidence }); })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [sourceUrl, loader]);

  if (!sourceUrl || state.status === 'disabled') return null;

  return (
    <div className="public-evidence" id="public-evidence" aria-busy={state.status === 'loading'}>
      {state.status === 'loading' ? <p className="evidence-loading" role="status">Loading the public evidence envelope…</p> : null}
      {state.status === 'error' ? (
        <div className="evidence-error" data-testid="public-evidence-error" role="alert">
          <strong>Public evidence is unavailable.</strong>
          <p>{state.error.message}</p>
          <p>No fixture or demo substitute is shown.</p>
        </div>
      ) : null}
      {state.status === 'ready' ? <EvidenceView evidence={state.evidence} session={session} /> : null}
    </div>
  );
}
// The canonical page consumes the provider result, never a second generic fetch.
export function RecordedPublicEvidencePanel({ session }: { session: PublicSession }) {
  const { state, retry } = useRecordedEvidence();
  return <div className="public-evidence" id="public-evidence" aria-busy={state.status === 'loading'}>
    {state.status === 'loading' ? <p role="status">Validating the recorded route before showing session evidence…</p> : null}
    {state.status === 'error' ? <div className="evidence-error" data-testid="public-evidence-error" role="alert"><strong>Public evidence is unavailable.</strong><p>{state.message}</p><p>Session claims are withheld. No fixture or demo substitute is shown.</p><button type="button" className="btn btn--secondary" onClick={retry}>Retry session evidence</button></div> : null}
    {state.status === 'ready' ? <EvidenceView evidence={state.evidence} session={session} /> : null}
  </div>;
}
