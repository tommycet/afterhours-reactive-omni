import { useId, useState } from 'react';
import './RecoveryMechanism.css';

// An explanatory sequence, not a second settlement engine or a claim of live state.
const PHASES = [
  { label: 'Close acknowledged', title: 'A receipt records what happened.', copy: 'The book has closed with an unpaid deficit. Its acknowledgement is permanent. Replaying it must preserve the original result, even after balances change.', debt: 'Unpaid', margin: 'Below minimum', readiness: 'Waiting', request: 'Withheld', book: 'Paused', route: 0 },
  { label: 'Debt paid', title: 'Zero debt is only one gate.', copy: 'Coverage clears the deficit, but the next round still waits when margin is too low. The old receipt stays unchanged. No premature recovery request spends a callback attempt.', debt: 'Cleared', margin: 'Below minimum', readiness: 'Waiting', request: 'Withheld', book: 'Closed', route: 0 },
  { label: 'Margin restored', title: 'The book emits fresh readiness.', copy: 'The destination now has zero deficit and enough margin for both parties. It emits a versioned readiness event tied to this exact close. Reactive has not received that event yet.', debt: 'Cleared', margin: 'Sufficient', readiness: 'Emitted', request: 'Withheld', book: 'Closed', route: 1 },
  { label: 'Ready delivered', title: 'Three matching records permit a request.', copy: 'Reactive joins the prior close acknowledgement, the exact next origin open and fresh, unconflicted readiness. Delivery of the final missing record automatically requests the first recovery callback.', debt: 'Cleared', margin: 'Sufficient', readiness: 'Received', request: 'Requested', book: 'Closed', route: 2 },
  { label: 'Callback accepted', title: 'The destination has the final say.', copy: 'A request alone cannot open the book. At execution, the destination checks the session, round, cutoff, solvency and live margin again. This illustrated callback passes those checks.', debt: 'Cleared', margin: 'Sufficient', readiness: 'Received', request: 'Accepted', book: 'Active', route: 3 },
] as const;
const SHORT_LABELS = ['Close', 'Debt', 'Margin', 'Ready', 'Open'];

function Balloon({ x, y, number }: { x: number; y: number; number: string }) {
  return <g className="mechanism-balloon" transform={`translate(${x} ${y})`}><circle r="13" /><text textAnchor="middle" dominantBaseline="central">{number}</text></g>;
}

export function RecoveryMechanism() {
  const [step, setStep] = useState(0);
  const id = useId();
  const phase = PHASES[step];
  const active = step === PHASES.length - 1;
  return <section className="recovery-mechanism" aria-labelledby={`${id}-title`} data-testid="recovery-mechanism">
    <header className="mechanism-heading"><div><p className="eyebrow">Inside the recovery gate</p><h2 id={`${id}-title`}>Debt paid. Why is the book still closed?</h2></div><p>Follow the receipt, the changing balances and the callback. Each has a different job.</p></header>
    <div className="mechanism-sheet">
      <div className="mechanism-figure">
        <div className="mechanism-figure-meta"><span>Illustrative recovery</span><span>Not live state</span></div>
        <svg viewBox="0 0 640 330" className="mechanism-drawing" role="img" aria-labelledby={`${id}-drawing-title`} aria-describedby={`${id}-drawing-description`}>
          <title id={`${id}-drawing-title`}>An immutable close receipt, a readiness gate and the destination book</title>
          <desc id={`${id}-drawing-description`}>{phase.label}. Original receipt unchanged. Debt: {phase.debt}. Margin: {phase.margin}. Readiness: {phase.readiness}. Callback: {phase.request}. Book: {phase.book}.</desc>
          <defs><pattern id={`${id}-grid`} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="currentColor" strokeWidth=".5" /></pattern></defs>
          <rect width="640" height="330" fill={`url(#${id}-grid)`} className="mechanism-grid" />
          <g className="mechanism-route-ghost"><path d="M143 220v32h170v-41M340 211v41h167v-36" /></g>
          <g className="mechanism-route" data-progress={phase.route}>
            <path pathLength="1" strokeDasharray="1 1" strokeDashoffset={phase.route >= 1 ? 0 : 1} d="M143 220v32h170v-41" />
            <path pathLength="1" strokeDasharray="1 1" strokeDashoffset={phase.route >= 2 ? 0 : 1} d="M340 211v41h167v-36" />
          </g>
          <g className="mechanism-part">
            <path className="mechanism-side" d="m62 130 84 34v60l-84-34z" /><path className="mechanism-face" d="m146 164 73-39v60l-73 39z" /><path className="mechanism-top" d="m62 130 73-39 84 34-73 39z" />
            <g className="mechanism-receipt"><path d="m89 100 55-29 51 21v67l-55 29-51-21z" /><path d="m102 110 30 12m-30 2 30 12m-30 2 21 8" /><path d="m145 130 37-20m-37 33 37-20m-37 33 23-13" /></g>
            <path className="mechanism-leader" d="M91 92 64 66H41" /><Balloon x={27} y={66} number="01" />
          </g>
          <g className="mechanism-part">
            <path className="mechanism-side" d="m250 152 82 34v30l-82-34z" /><path className="mechanism-face" d="m332 186 68-37v30l-68 37z" /><path className="mechanism-top" d="m250 152 68-37 82 34-68 37z" />
            <path className="mechanism-rail" d="M273 151V78m92 80V85m-92-7 92 7" />
            <g className="mechanism-latch" data-ready={step >= 2}>
              <path d="m278 96 11-6 68 27-11 6zM278 96v26l68 27v-26zM346 123l11-6v26l-11 6z" />
              <path d="m295 115 9 4m6 2 9 4m6 2 9 4" />
            </g>
            <path className="mechanism-leader" d="m330 91 23-32h35" /><Balloon x={403} y={59} number="02" />
          </g>
          <g className="mechanism-part">
            <path className="mechanism-side" d="m442 141 75 31v56l-75-31z" /><path className="mechanism-face" d="m517 172 71-39v56l-71 39z" /><path className="mechanism-top" d="m442 141 71-39 75 31-71 39z" />
            <path className="mechanism-book-spine" d="m453 157 51 21m-51-8 51 21m-51-8 51 21m26-21 45-25m-45 38 45-25" />
            <g className="mechanism-book-lid" data-active={active}><path d="m442 130 71-39 75 31-71 39z" /><path d="m465 128 48-26 48 20" /></g>
            <path className="mechanism-leader" d="m563 113 24-47h22" /><Balloon x={624} y={66} number="03" />
          </g>
          <g className="mechanism-drawing-labels"><text x="140" y="295" textAnchor="middle">Fixed receipt</text><text x="326" y="295" textAnchor="middle">Fresh readiness</text><text x="518" y="295" textAnchor="middle">Live checks</text></g>
          <circle cx="507" cy="252" r="5" className="mechanism-endpoint" data-active={active} />
        </svg>
        <dl className="mechanism-legend"><div><dt>01</dt><dd>History stays fixed</dd></div><div><dt>02</dt><dd>Balances can change</dd></div><div><dt>03</dt><dd>Execution decides</dd></div></dl>
      </div>
      <div className="mechanism-explanation">
        <div className="mechanism-phase-number"><span>{String(step + 1).padStart(2, '0')}</span><span>of 05</span></div>
        <div className="mechanism-caption" aria-live="polite" aria-atomic="true"><h3>{phase.title}</h3><p>{phase.copy}</p></div>
        <dl className="mechanism-readouts"><div><dt>Deficit</dt><dd>{phase.debt}</dd></div><div><dt>Margin</dt><dd>{phase.margin}</dd></div><div><dt>Readiness</dt><dd>{phase.readiness}</dd></div><div><dt>Callback</dt><dd>{phase.request}</dd></div><div><dt>Book</dt><dd data-testid="mechanism-book-state">{phase.book}</dd></div></dl>
      </div>
      <div className="mechanism-steps" role="group" aria-label="Recovery explanation stages">{PHASES.map((item, index) => <button key={item.label} type="button" aria-label={`${String(index + 1).padStart(2, '0')} ${item.label}`} aria-pressed={index === step} onClick={() => setStep(index)}><span>{String(index + 1).padStart(2, '0')}</span><span className="mechanism-step-full">{item.label}</span><span className="mechanism-step-short" aria-hidden="true">{SHORT_LABELS[index]}</span></button>)}</div>
      <div className="mechanism-transport"><label htmlFor={`${id}-step`}>Explore the stages</label><input id={`${id}-step`} type="range" min="0" max={PHASES.length - 1} step="1" value={step} aria-valuetext={phase.label} onChange={(event) => setStep(Number(event.target.value))} /><button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} aria-label="Previous explanation stage">←</button><button type="button" disabled={active} onClick={() => setStep(step + 1)} aria-label="Next explanation stage">→</button></div>
    </div>
    <p className="mechanism-boundary">Readiness can go stale before execution. A later withdrawal can still make a callback fail. <a href="#failure-lab">Inspect the recorded recovery</a> or <a href="./docs/recovery-mechanism.md">read the mechanism</a>.</p>
  </section>;
}
