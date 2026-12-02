import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchPublicEvidence, type PublicEvidence, type PublicMeasuredLoop } from '../api/publicEvidence';

import { validateRecordedEvidence } from '../api/recordedEvidence';

export type RecordedEvidenceLoader = (url: string, signal?: AbortSignal) => Promise<PublicEvidence>;
export type RecordedEvidenceState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; loop: PublicMeasuredLoop; evidence: PublicEvidence };
type RecordedEvidenceValue = { state: RecordedEvidenceState; retry: () => void };
const EvidenceContext = createContext<RecordedEvidenceValue | null>(null);

function useEvidenceSource(loader: RecordedEvidenceLoader | null): RecordedEvidenceValue {
  const [state, setState] = useState<RecordedEvidenceState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    if (!loader) return;
    const controller = new AbortController();
    let active = true;
    setState({ status: 'loading' });
    Promise.resolve().then(() => loader('./evidence/public-testnet.json', controller.signal)).then((evidence) => {
      const loop = validateRecordedEvidence(evidence);
      if (active) setState({ status: 'ready', loop, evidence });
    }).catch((error: unknown) => {
      if (active) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    });
    return () => { active = false; controller.abort(); };
  }, [loader, attempt]);
  return { state, retry };
}

export function RecordedEvidenceProvider({ children }: { children: ReactNode }) {
  const value = useEvidenceSource(fetchPublicEvidence);
  return <EvidenceContext.Provider value={value}>{children}</EvidenceContext.Provider>;
}

export function useRecordedEvidence(loader?: RecordedEvidenceLoader): RecordedEvidenceValue {
  const shared = useContext(EvidenceContext);
  // An explicit loader isolates component tests; the app shares one accepted-route result.
  const local = useEvidenceSource(loader ?? (shared ? null : fetchPublicEvidence));
  return loader || !shared ? local : shared;
}
