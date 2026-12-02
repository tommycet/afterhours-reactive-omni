import { useId, useState } from 'react';
import './RecoveryMechanism.css';

// An explanatory sequence, not a second settlement engine or a claim of live state.
const PHASES = [
  { label: 'Round closed', title: 'The round ends, but money is still owed.', copy: 'Trading stops because there is not enough money to pay everyone. The closing receipt keeps that original result, even after someone pays the debt.', debt: 'Unpaid', margin: 'Below minimum', readiness: 'Waiting', request: 'Waiting', book: 'Paused', route: 0 },
  { label: 'Debt paid', title: 'Paying the debt is only the first step.', copy: 'The unpaid debt is gone. But a trader still needs to add money before trading again. The round stays closed, and the system waits instead of using up another attempt.', debt: 'Cleared', margin: 'Below minimum', readiness: 'Waiting', request: 'Waiting', book: 'Closed', route: 0 },
  { label: 'Funds added', title: 'Both traders now have enough money.', copy: 'Both traders have added enough money and no debt remains. The trading book sends a new “ready” message linked to this close. It has not reached Reactive yet.', debt: 'Cleared', margin: 'Sufficient', readiness: 'Sent', request: 'Waiting', book: 'Closed', route: 1 },
  { label: 'Message received', title: 'Reactive asks for the next round to open.', copy: 'Reactive now has three matching records: the old round is closed, the next one is planned, and the traders have enough money. It automatically asks the book to open. Trading has not started yet.', debt: 'Cleared', margin: 'Sufficient', readiness: 'Received', request: 'Requested', book: 'Closed', route: 2 },
  { label: 'Trading resumes', title: 'One final check, then trading resumes.', copy: 'Before opening, the trading book checks the round, deadline, unpaid debt and both traders’ funds again. In this example, everything passes and the next round starts.', debt: 'Cleared', margin: 'Sufficient', readiness: 'Received', request: 'Accepted', book: 'Active', route: 3 },
] as const;
const SHORT_LABELS = ['Close', 'Pay', 'Add funds', 'Ask', 'Open'];

function Balloon({ x, y, number }: { x: number; y: number; number: string }) {
  return <g className="mechanism-balloon" transform={`translate(${x} ${y})`}><circle r="13" /><text textAnchor="middle" dominantBaseline="central">{number}</text></g>;
}

export function RecoveryMechanism() {
  const [step, setStep] = useState(0);
  const id = useId();
  const phase = PHASES[step];
  const active = step === PHASES.length - 1;
  return <section className="recovery-mechanism" aria-labelledby={`${id}-title`} data-testid="recovery-mechanism">
    <header className="mechanism-heading"><div><p className="eyebrow">Getting trading started again</p><h2 id={`${id}-title`}>The debt is paid. Why can’t trading restart?</h2></div><p>Paying what is owed is not enough. Both traders also need money for the next round. Follow the five steps.</p></header>
    <div className="mechanism-sheet">
      <div className="mechanism-figure">
        <div className="mechanism-figure-meta"><span>Step-by-step example</span><span>Example, not live trading</span></div>
        <svg viewBox="0 0 640 330" className="mechanism-drawing" role="img" aria-labelledby={`${id}-drawing-title`} aria-describedby={`${id}-drawing-description`}>
          <title id={`${id}-drawing-title`}>A closing receipt, a funds check and the trading book</title>
          <desc id={`${id}-drawing-description`}>{phase.label}. Original closing receipt unchanged. Debt: {phase.debt}. Trading funds: {phase.margin}. Ready message: {phase.readiness}. Open request: {phase.request}. Trading: {phase.book}.</desc>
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
          <g className="mechanism-drawing-labels"><text x="140" y="295" textAnchor="middle">Closing receipt</text><text x="326" y="295" textAnchor="middle">Funds check</text><text x="518" y="295" textAnchor="middle">Final check</text></g>
          <circle cx="507" cy="252" r="5" className="mechanism-endpoint" data-active={active} />
        </svg>
        <dl className="mechanism-legend"><div><dt>01</dt><dd>Original result saved</dd></div><div><dt>02</dt><dd>Check both traders’ money</dd></div><div><dt>03</dt><dd>Check again before opening</dd></div></dl>
      </div>
      <div className="mechanism-explanation">
        <div className="mechanism-phase-number"><span>{String(step + 1).padStart(2, '0')}</span><span>of 05</span></div>
        <div className="mechanism-caption" aria-live="polite" aria-atomic="true"><h3>{phase.title}</h3><p>{phase.copy}</p></div>
        <dl className="mechanism-readouts"><div><dt>Money still owed</dt><dd>{phase.debt}</dd></div><div><dt>Funds for next round</dt><dd>{phase.margin}</dd></div><div><dt>Ready message</dt><dd>{phase.readiness}</dd></div><div><dt>Open request</dt><dd>{phase.request}</dd></div><div><dt>Trading</dt><dd data-testid="mechanism-book-state">{phase.book}</dd></div></dl>
      </div>
      <div className="mechanism-steps" role="group" aria-label="Recovery explanation stages">{PHASES.map((item, index) => <button key={item.label} type="button" aria-label={`${String(index + 1).padStart(2, '0')} ${item.label}`} aria-pressed={index === step} onClick={() => setStep(index)}><span>{String(index + 1).padStart(2, '0')}</span><span className="mechanism-step-full">{item.label}</span><span className="mechanism-step-short" aria-hidden="true">{SHORT_LABELS[index]}</span></button>)}</div>
      <div className="mechanism-transport"><label htmlFor={`${id}-step`}>Explore the stages</label><input id={`${id}-step`} type="range" min="0" max={PHASES.length - 1} step="1" value={step} aria-valuetext={phase.label} onChange={(event) => setStep(Number(event.target.value))} /><button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} aria-label="Previous explanation stage">←</button><button type="button" disabled={active} onClick={() => setStep(step + 1)} aria-label="Next explanation stage">→</button></div>
    </div>
    <p className="mechanism-boundary">Money can be withdrawn after the ready message is sent. If funds are too low when the request arrives, trading stays closed. <a href="#failure-lab">See the recorded test</a> or <a href="./docs/recovery-mechanism.md">read the technical details</a>.</p>
  </section>;
}
