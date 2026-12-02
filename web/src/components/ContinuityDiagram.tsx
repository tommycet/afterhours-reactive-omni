import { useId } from 'react';

function NetworkIcon({ kind }: { kind: 'source' | 'reactive' | 'book' }) {
  return <svg viewBox="0 0 40 40" aria-hidden="true" className="network-icon"><g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{kind === 'source' ? <><rect x="10" y="6" width="21" height="28" rx="3" /><path d="M15 14h11M15 20h11M15 26h6M6 11v18" /></> : kind === 'reactive' ? <><path d="m22 4-14 19h11l-2 13 15-21H21z" /></> : <><path d="m5 12 15-7 15 7-15 7zM5 20l15 7 15-7M5 28l15 7 15-7" /></>}</g></svg>;
}

export function ContinuityDiagram() {
  const descriptionId = useId();
  return (
    <figure className="continuity-map" aria-describedby={descriptionId}>
      <figcaption><span>How the handoff works</span><span className="diagram-tag">Three test networks</span></figcaption>
      <div className="diagram-route"><div className="chain-flow">
        <div className="chain-node" data-testid="hero-close-4"><NetworkIcon kind="source" /><small>Base Sepolia</small><strong>Announce the close</strong><span>Controlled test input</span></div>
        <div className="chain-connector" aria-hidden="true"><svg viewBox="0 0 30 14"><path d="M1 7h26m-6-5 6 5-6 5" /></svg></div>
        <div className="chain-node chain-node--reactive" data-testid="diagram-reactive"><NetworkIcon kind="reactive" /><small>Reactive Lasna</small><strong>Ask the book to close</strong><span>Pass the instruction along</span></div>
        <div className="chain-connector" aria-hidden="true"><svg viewBox="0 0 30 14"><path d="M1 7h26m-6-5 6 5-6 5" /></svg></div>
        <div className="chain-node" data-testid="hero-open-5"><NetworkIcon kind="book" /><small>Unichain Sepolia</small><strong>Update balances & confirm</strong><span>The trading book confirms the result</span></div>
      </div>
      <svg className="ack-return-line ack-return-line--desktop" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="M99 0V30H1V1M0 7l1-6 1 6" /></svg>
      <svg className="ack-return-line ack-return-line--mobile" viewBox="0 0 36 100" preserveAspectRatio="none" aria-hidden="true"><path d="M1 99H30V1H0m6-1L0 1l6 1" /></svg>
      </div>
      <p className="acknowledgement-caption">Confirmation goes back to Reactive</p>
      <div className="acknowledgement-gate"><span className="gate-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M9 15l2 2 4-4" /></svg></span><div><strong>Wait for confirmation. Then check the funds.</strong><p>The next round needs a confirmed close, no unpaid debt and enough money from both traders.</p></div></div>
      <p className="diagram-note" id={descriptionId}>Asking the book to close does not mean it has finished. The saved records link the two rounds; Unichain checks the round, price, unpaid debt and available funds before opening.</p>
    </figure>
  );
}
