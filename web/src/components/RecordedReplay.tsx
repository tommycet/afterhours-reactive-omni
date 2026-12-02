import { useState } from 'react';
import { useRecordedEvidence, type RecordedEvidenceLoader } from './RecordedEvidence';
import { compactHash, explorerTransaction } from '../protocol';

const STAGES = [
  { label: 'Announce the close', chain: 'Base Sepolia', title: 'Base announces the end of round 4.', copy: 'Two traders are matched in round 4. The test operator announces its scheduled close on Base. The trading balances are held on another network, Unichain.', rule: 'This uses controlled test prices, not a live market feed. The linked test report shows how the two traders were matched.' },
  { label: 'Ask the book to close', chain: 'Reactive Lasna', title: 'Reactive asks Unichain to close the round.', copy: 'Reactive sees the announcement and sends an instruction to Unichain. Sending the instruction does not mean the round has closed. We still need confirmation.', rule: 'The next round must wait until the close is confirmed.' },
  { label: 'Confirm the balances', chain: 'Unichain Sepolia', title: 'Unichain updates the balances and confirms.', copy: 'Unichain checks the instruction, closes the trade and records how much each trader is owed. It sends a confirmation with the balances and any unpaid debt.', rule: 'Each trader is owed 50 MockUSD. The book holds all 100 MockUSD needed, so no debt remains.' },
  { label: 'Next open', chain: 'Base → Reactive → Unichain', title: 'Round 5 opens after round 4 closes.', copy: 'After round 4 is confirmed closed, the operator announces round 5. The new record links to the exact close-4 record. Reactive passes the request along and Unichain confirms the opening.', rule: 'The saved records link the two rounds. Unichain separately checks the round, price, unpaid debt and both traders’ funds before opening.' },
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
      <header className="section-head"><div className="section-head__title"><p className="eyebrow">01 / Guided replay</p><h2 id="replay-title">Follow the close.<br />See what unlocks.</h2></div><p className="section-lead">Follow four steps from a real test-network run on November 25, 2026. You are viewing saved results, not making a live trade.</p></header>
      {state.status === 'loading' ? <p className="replay-feedback" role="status">Checking the saved test records…</p> : null}
      {state.status === 'error' ? <div className="replay-feedback evidence-error" role="alert"><h3>Recorded evidence is unavailable.</h3><p>{state.message}</p><p>No success state or substitute data is shown.</p><button className="btn btn--secondary" type="button" onClick={retry}>Retry recorded evidence</button></div> : null}
      {state.status === 'ready' ? <div className="replay-shell" data-testid="recorded-replay-ready">
        <div className="replay-selector" role="group" aria-label="Recorded replay steps">{STAGES.map((item, index) => <button key={item.label} type="button" aria-pressed={step === index} aria-controls="replay-stage" onClick={() => setStep(index)}><span className="replay-step-number">{index + 1}</span><span>{item.label}</span><span className="replay-step-arrow" aria-hidden="true">↗</span></button>)}</div>
        <div className="replay-stage" id="replay-stage" data-testid="replay-stage" aria-live="polite" aria-atomic="true">
          <div className="replay-stage-meta"><span>{String(step + 1).padStart(2, '0')} / 04</span><span>{stage.chain}</span></div>
          <h3>{stage.title}</h3><p className="replay-stage-copy">{stage.copy}</p><p className="replay-rule">{stage.rule}</p>
          <div className="replay-receipts">
            {step === 0 ? <Receipt label="Base close announcement" role="origin" hash={state.loop.events.close.origin.txHash} /> : null}
            {step === 1 ? <Receipt label="Reactive close request" role="reactive" hash={state.loop.events.close.reactive.txHash} /> : null}
            {step === 2 ? <Receipt label="Unichain close confirmation" role="destination" hash={state.loop.events.close.callback.txHash} /> : null}
            {step === 3 ? <><Receipt label="Base opening announcement" role="origin" hash={state.loop.events.open.origin.txHash} /><Receipt label="Reactive opening request" role="reactive" hash={state.loop.events.open.reactive.txHash} /><Receipt label="Unichain opening confirmation" role="destination" hash={state.loop.events.open.callback.txHash} /></> : null}
          </div>
        </div>
        <div className="replay-controls"><span>Step {step + 1} of 4 · your pace, no autoplay</span><div><button type="button" className="text-button replay-reset" onClick={() => setStep(0)}>Restart walkthrough</button><button type="button" className="btn btn--secondary" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>Previous step</button><button type="button" className="btn btn--primary" disabled={step === 3} onClick={() => setStep((value) => value + 1)}>Next step <span aria-hidden="true">→</span></button></div></div>
      </div> : null}
      {state.status === 'ready' ? <div className="replay-boundaries"><p><strong>One run took 382 seconds</strong><span>Includes 376 seconds of manual work. Times come from the networks’ block timestamps. This is one observation, not a speed guarantee.</span></p><p><strong>Confirmations can still change</strong><span>The networks marked these records as “safe,” but they were not yet final. These checks were made after the test, not enforced by the contracts.</span></p><p><strong>A controlled test</strong><span>One buyer, one seller and test tokens. The prices are controlled inputs. Running it again requires checking there is enough funding to deliver the requests.</span></p></div> : null}
    </div>
  </section>;
}
