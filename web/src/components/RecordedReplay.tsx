import { useState } from 'react';
import { useRecordedEvidence, type RecordedEvidenceLoader } from './RecordedEvidence';
import { compactHash, explorerTransaction } from '../protocol';

const STAGES = [
  { label: 'Reference close', chain: 'Base Sepolia', title: 'The reference publishes a close.', copy: 'Session 4 has a matched long and short pair. The authorized reporter publishes its scheduled close on Base; the book is on a different chain.', rule: 'Authorized fixture, not a live exchange feed. Pairing is separately sourced from the operator execution report linked in the evidence section.' },
  { label: 'Callback request', chain: 'Reactive Lasna', title: 'Reactive requests the transition.', copy: 'The coordinator observes the exact source event and requests a bounded callback to Unichain. A request is not delivery: there is no destination settlement receipt yet.', rule: 'The next open stays gated while the close acknowledgement is missing.' },
  { label: 'Destination receipt', chain: 'Unichain Sepolia', title: 'The destination settles and acknowledges.', copy: 'The destination authenticates the callback and settles the matched pair. Its acknowledgement records the resulting claims, escrow and deficit.', rule: 'Long and short claims are 50 MockUSD each; escrow is 100 MockUSD and deficit is zero.' },
  { label: 'Next open', chain: 'Base → Reactive → Unichain', title: 'The next open names the exact close.', copy: 'After the close acknowledgement, the operator publishes open 5. Its parent digest names the exact close-4 record. Reactive coordinates the open, and Unichain acknowledges it.', rule: 'The origin commits the parent link; the evidence verifier checks it. Unichain checks session, round, basis, solvency and margin—not parent-digest bytes.' },
];

function Receipt({ label, role, hash }: { label: string; role: 'origin' | 'reactive' | 'destination'; hash: string }) {
  return <a className="replay-receipt" href={explorerTransaction(role, hash)} target="_blank" rel="noreferrer noopener"><span>{label} <span aria-hidden="true">↗</span></span><code>{compactHash(hash, 10, 6)}</code></a>;
}

export function RecordedReplay({ loader }: { loader?: RecordedEvidenceLoader }) {
  const { state, retry } = useRecordedEvidence(loader);
  const [step, setStep] = useState(0);
  const stage = STAGES[step];
  return <section className="section replay-section" id="demo" aria-labelledby="replay-title">
    <div className="wrap">
      <header className="section-head"><div className="section-head__title"><p className="eyebrow">01 / Guided replay</p><h2 id="replay-title">Follow the close.<br />See what unlocks.</h2></div><p className="section-lead">Four steps through the recorded public-testnet run from November 25, 2026. This is a walkthrough, not a live transaction or a simulated trade.</p></header>
      {state.status === 'loading' ? <p className="replay-feedback" role="status">Loading and validating the recorded evidence…</p> : null}
      {state.status === 'error' ? <div className="replay-feedback evidence-error" role="alert"><h3>Recorded evidence is unavailable.</h3><p>{state.message}</p><p>No success state or substitute data is shown.</p><button className="btn btn--secondary" type="button" onClick={retry}>Retry recorded evidence</button></div> : null}
      {state.status === 'ready' ? <div className="replay-shell" data-testid="recorded-replay-ready">
        <div className="replay-selector" role="group" aria-label="Recorded replay steps">{STAGES.map((item, index) => <button key={item.label} type="button" aria-pressed={step === index} aria-controls="replay-stage" onClick={() => setStep(index)}><span className="replay-step-number">{index + 1}</span><span>{item.label}</span><span className="replay-step-arrow" aria-hidden="true">↗</span></button>)}</div>
        <div className="replay-stage" id="replay-stage" data-testid="replay-stage" aria-live="polite" aria-atomic="true">
          <div className="replay-stage-meta"><span>{String(step + 1).padStart(2, '0')} / 04</span><span>{stage.chain}</span></div>
          <h3>{stage.title}</h3><p className="replay-stage-copy">{stage.copy}</p><p className="replay-rule">{stage.rule}</p>
          <div className="replay-receipts">
            {step === 0 ? <Receipt label="Reference close receipt" role="origin" hash={state.loop.events.close.origin.txHash} /> : null}
            {step === 1 ? <Receipt label="Callback request receipt" role="reactive" hash={state.loop.events.close.reactive.txHash} /> : null}
            {step === 2 ? <Receipt label="Close acknowledgement receipt" role="destination" hash={state.loop.events.close.callback.txHash} /> : null}
            {step === 3 ? <><Receipt label="Next-open origin receipt" role="origin" hash={state.loop.events.open.origin.txHash} /><Receipt label="Next-open request receipt" role="reactive" hash={state.loop.events.open.reactive.txHash} /><Receipt label="Open acknowledgement receipt" role="destination" hash={state.loop.events.open.callback.txHash} /></> : null}
          </div>
        </div>
        <div className="replay-controls"><span>Step {step + 1} of 4 · your pace, no autoplay</span><div><button type="button" className="text-button replay-reset" onClick={() => setStep(0)}>Restart walkthrough</button><button type="button" className="btn btn--secondary" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>Previous step</button><button type="button" className="btn btn--primary" disabled={step === 3} onClick={() => setStep((value) => value + 1)}>Next step <span aria-hidden="true">→</span></button></div></div>
      </div> : null}
      {state.status === 'ready' ? <div className="replay-boundaries"><p><strong>One 382s observation</strong><span>Includes a 376s operator interval. Independent-chain block headers, not a latency SLA.</span></p><p><strong>Safe, not finalized</strong><span>Post-run RPC-safe observations, not a contract finality gate. The destination acknowledgements were not finalized.</span></p><p><strong>Evidence, not an oracle</strong><span>Read-only browser. Authorized reference fixture. One matched pair. Testnet tokens only. A new live run requires operator reserve preflight.</span></p></div> : null}
    </div>
  </section>;
}
