import { useEffect, useState } from 'react';
import { fetchAckReturns, type AckReturnEntry } from '../api/recordedEvidence';
import type { PublicMeasuredLoop } from '../api/publicEvidence';
import { compactHash, explorerTransaction } from '../protocol';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; entries: AckReturnEntry[] };

export function AckReturnEvidence({ loop }: { loop: PublicMeasuredLoop }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState({ status: 'loading' });
    fetchAckReturns(loop, controller.signal).then((entries) => {
      if (active) setState({ status: 'ready', entries });
    }).catch((error: unknown) => {
      if (active) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    });
    return () => { active = false; controller.abort(); };
  }, [loop, attempt]);
  return <div className="ack-return-proof">
    {state.status === 'loading' ? <p role="status">Checking the separate ACK-return evidence…</p> : null}
    {state.status === 'error' ? <div role="alert" data-testid="ack-return-error"><h3>ACK-return supplement is unavailable.</h3><p>{state.message}</p><p>No return-receipt success claim is shown.</p><button type="button" className="btn btn--secondary" onClick={() => setAttempt((value) => value + 1)}>Retry ACK-return supplement</button></div> : null}
    {state.status === 'ready' ? <div data-testid="ack-return-proof"><h3>The acknowledgement returned to Reactive.</h3><p>Two additional Lasna receipts record the exact Unichain acknowledgements in the coordinator journal. Queried November 30, 2026; separate from the six forward receipts above. No new latency or finality claim.</p><div className="receipt-link-grid">{state.entries.map((entry) => <a key={entry.kind} href={explorerTransaction('reactive', entry.transactionHash)} target="_blank" rel="noreferrer noopener"><span>{entry.kind === 'close' ? 'Close-4 ACK recorded on Lasna' : 'Open-5 ACK recorded on Lasna'}</span><small>Reactive Lasna · block {entry.blockNumber}</small><code>{compactHash(entry.transactionHash, 10, 6)} ↗</code></a>)}</div><a className="text-link" href="./evidence/ack-return.json" target="_blank" rel="noreferrer noopener">Inspect raw ACK-return RPC evidence ↗</a><p className="evidence-source-note">Pinned artifact hash plus receipt/event correlation detects drift; it is not fresh RPC verification or independent publisher authentication.</p></div> : null}
  </div>;
}
