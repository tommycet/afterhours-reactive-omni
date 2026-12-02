import { useEffect, useMemo, useState } from 'react';
import {
  loadTraceLibrary,
  parseTraceBundle,
  TRACE_BUNDLE_SOURCE,
  type Snapshot,
  type Trace,
  type TraceLibrary,
} from '../api/traces';
import { conservationCheck } from '../lib/outcome';
import { recoveryCheckpoints } from '../lib/recoveryProof';
import { ACTION_LABELS, SCENARIO_DESCRIPTIONS } from '../lib/plainLanguage';
import './FailureLab.css';

const SCENARIOS = [
  { id: 'early-open', label: 'Next open arrives too soon' },
  { id: 'partial-coverage', label: 'Only part of the debt is paid' },
  { id: 'under-margined-reopen', label: 'Not enough money to trade' },
  { id: 'conflicting-close', label: 'Two closes disagree' },
  { id: 'replay', label: 'Same close arrives twice' },
] as const;

type FailureScenarioId = (typeof SCENARIOS)[number]['id'];
export type FailureLabLoader = (signal?: AbortSignal) => Promise<TraceLibrary>;

type LabState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; library: TraceLibrary & { manifest: NonNullable<TraceLibrary['manifest']> }; traces: Trace[] };

const STATUS_COPY: Record<Trace['steps'][number]['status'], string> = {
  observed: 'Message seen — waiting',
  requested: 'Request sent — waiting',
  acknowledged: 'Confirmed',
  reconciled: 'Recorded',
  unresolved: 'Blocked',
  disputed: 'Conflicting records',
};

const PHASE_COPY: Record<Snapshot['phase'], string> = {
  UNOPENED: 'Unopened',
  ACTIVE: 'Active',
  CUTOFF: 'Order deadline passed',
  CLOSED: 'Closed',
  PAUSED_INSOLVENT: 'Paused · money still owed',
  DISPUTED: 'Disputed',
  DIVERGED: 'Records do not match',
};

function formatTokenAmount(value: string): string {
  // MockUSD uses 18 decimals; display tokens, not base units.
  const raw = BigInt(value);
  const magnitude = raw < 0n ? -raw : raw;
  const base = 10n ** 18n;
  const fraction = (magnitude % base).toString().padStart(18, '0').replace(/0+$/, '');
  return `${raw < 0n ? '-' : ''}${magnitude / base}${fraction ? `.${fraction}` : ''} MockUSD`;
}

function claimsTotal(snapshot: Snapshot): bigint {
  return BigInt(snapshot.longClaim) + BigInt(snapshot.shortClaim) + BigInt(snapshot.feeClaim);
}

function snapshotFacts(snapshot: Snapshot | null) {
  if (!snapshot) return null;
  return {
    phase: PHASE_COPY[snapshot.phase],
    session: snapshot.currentSession,
    deficit: formatTokenAmount(snapshot.outstandingDeficit),
    longReady: snapshot.nextLongMarginReady,
    shortReady: snapshot.nextShortMarginReady,
  };
}

function SnapshotSide({ title, snapshot }: { title: string; snapshot: Snapshot | null }) {
  const facts = snapshotFacts(snapshot);
  return (
    <div className="failure-snapshot">
      <span>{title}</span>
      {facts ? (
        <dl>
          <div><dt>Status</dt><dd>{facts.phase}</dd></div>
          <div><dt>Round</dt><dd>{facts.session}</dd></div>
          <div><dt>Money still owed</dt><dd>{facts.deficit}</dd></div>
          <div><dt>Buyer’s funds</dt><dd>{facts.longReady ? 'Ready' : 'Not ready'}</dd></div>
          <div><dt>Seller’s funds</dt><dd>{facts.shortReady ? 'Ready' : 'Not ready'}</dd></div>
        </dl>
      ) : <p>Not recorded in this trace step.</p>}
    </div>
  );
}

function StatePanel({ snapshot }: { snapshot: Snapshot }) {
  const conservation = conservationCheck(snapshot);
  const total = claimsTotal(snapshot);
  const hasDeficit = BigInt(snapshot.outstandingDeficit) > 0n;

  return (
    <aside className="failure-state" aria-labelledby="failure-state-title">
      <div className="failure-panel-heading">
        <h3 id="failure-state-title">At this step</h3>
        <span className={`failure-led ${hasDeficit ? 'failure-led--warning' : ''}`}>
          {hasDeficit ? 'Money is still owed' : 'No unpaid debt recorded'}
        </span>
      </div>
      <dl className="failure-state-grid">
        <div><dt>Status</dt><dd><span data-testid="failure-lab-phase" className="failure-announcement">{snapshot.phase}</span>{PHASE_COPY[snapshot.phase]}</dd></div>
        <div><dt>Round</dt><dd data-testid="failure-lab-session">{snapshot.currentSession}</dd></div>
        <div><dt>Buyer’s balance</dt><dd>{formatTokenAmount(snapshot.longClaim)}</dd></div>
        <div><dt>Seller’s balance</dt><dd>{formatTokenAmount(snapshot.shortClaim)}</dd></div>
        <div><dt>Fees owed</dt><dd>{formatTokenAmount(snapshot.feeClaim)}</dd></div>
        <div><dt>Total owed to traders + fees</dt><dd>{formatTokenAmount(total.toString())}</dd></div>
        <div><dt>Money held by the book</dt><dd>{formatTokenAmount(snapshot.accountedEscrow)}</dd></div>
        <div className={hasDeficit ? 'failure-state-grid__warning' : ''}><dt>Unpaid debt</dt><dd data-testid="failure-lab-deficit">{formatTokenAmount(snapshot.outstandingDeficit)}</dd></div>
      </dl>
      <div className="failure-margin" aria-label="Enough money for the next round">
        <div>
          <span>Buyer has enough to trade</span>
          <strong className={snapshot.nextLongMarginReady ? 'is-ready' : 'is-blocked'}>{snapshot.nextLongMarginReady ? 'Ready' : 'Not ready'}</strong>
        </div>
        <div>
          <span>Seller has enough to trade</span>
          <strong className={snapshot.nextShortMarginReady ? 'is-ready' : 'is-blocked'}>{snapshot.nextShortMarginReady ? 'Ready' : 'Not ready'}</strong>
        </div>
      </div>
      <div className={`failure-invariant failure-invariant--${conservation.status}`} data-testid="failure-invariant">
        <span>Do the numbers add up?</span>
        <strong>{conservation.status === 'holds' ? 'Total owed = money held + unpaid debt' : conservation.status === 'breach' ? 'The numbers do not add up' : 'Balance check unavailable'}</strong>
        <code>{formatTokenAmount(total.toString())} = {formatTokenAmount(snapshot.accountedEscrow)} + {formatTokenAmount(snapshot.outstandingDeficit)}</code>
        <p>{hasDeficit
          ? 'The numbers add up, but some money is still owed. Trading cannot restart just because the totals match.'
          : 'The numbers add up. Both traders still need enough money for the next round.'}</p>
      </div>
    </aside>
  );
}

export function FailureLab({ loader = loadTraceLibrary }: { loader?: FailureLabLoader }) {
  const [state, setState] = useState<LabState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [scenarioId, setScenarioId] = useState<FailureScenarioId>('early-open');
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState({ status: 'loading' });

    Promise.resolve()
      .then(() => loader(controller.signal))
      .then((library) => {
        if (!active) return;
        if (!library.manifest) throw new Error('The validated trace manifest is missing.');
        if (library.manifest.source !== TRACE_BUNDLE_SOURCE) {
          throw new Error(`The source manifest must identify ${TRACE_BUNDLE_SOURCE}.`);
        }
        if (!/^[0-9a-f]{64}$/.test(library.manifest.sha256)) {
          throw new Error('The validated trace manifest does not contain a SHA-256 digest.');
        }
        const traces = parseTraceBundle(library.traces, library.sourceLabel);
        const missing = SCENARIOS.map(({ id }) => id).filter((id) => !traces.some((trace) => trace.scenario.id === id));
        if (missing.length > 0) {
          throw new Error(`The validated bundle is missing required failure scenarios: ${missing.join(', ')}.`);
        }
        const validatedLibrary = { ...library, manifest: library.manifest };
        setState({ status: 'ready', library: validatedLibrary, traces });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [loader, attempt]);

  const selectedTrace = useMemo(() => {
    if (state.status !== 'ready') return null;
    return state.traces.find((trace) => trace.scenario.id === scenarioId) ?? null;
  }, [scenarioId, state]);

  if (state.status === 'loading') {
    return (
      <section className="section failure-lab" id="failure-lab" aria-labelledby="failure-lab-title">
        <div className="wrap">
          <header className="section-head">
            <div className="section-head__title"><p className="eyebrow">02 / What can go wrong</p><h2 id="failure-lab-title">See why trading waits.</h2></div>
            <p className="section-lead">Checking the saved failure tests.</p>
          </header>
          <p className="failure-feedback" role="status">Checking that the saved test records are complete and unchanged…</p>
        </div>
      </section>
    );
  }

  if (state.status === 'error') {
    return (
      <section className="section failure-lab" id="failure-lab" aria-labelledby="failure-lab-title">
        <div className="wrap">
          <header className="section-head">
            <div className="section-head__title"><p className="eyebrow">02 / What can go wrong</p><h2 id="failure-lab-title">See why trading waits.</h2></div>
            <p className="section-lead">The recorded failure evidence could not be accepted.</p>
          </header>
          <div className="failure-feedback failure-feedback--error" role="alert">
            <h3>Recorded traces are unavailable.</h3>
            <p>{state.message}</p>
            <p>No state or substitute trace is shown.</p>
            <button className="btn btn--secondary" type="button" onClick={() => setAttempt((value) => value + 1)}>Retry failure lab</button>
          </div>
        </div>
      </section>
    );
  }

  if (!selectedTrace) return null;

  const steps = selectedTrace.steps;
  const selectedStep = cursor === 0 ? null : steps[cursor - 1] ?? null;
  const currentSnapshot = selectedStep?.after ?? selectedStep?.before ?? selectedTrace.initial;
  const nextProblemIndex = steps.findIndex((step, index) => index + 1 > cursor && (step.status === 'unresolved' || step.status === 'disputed'));
  const passedAssertions = selectedTrace.assertions.filter((assertion) => assertion.passed).length;
  const allAssertionsPassed = passedAssertions === selectedTrace.assertions.length;
  const positionLabel = selectedStep ? `Action ${cursor} of ${steps.length}` : `Initial state · ${steps.length} actions`;
  const recoveryTrace = state.traces.find((trace) => trace.scenario.id === 'partial-coverage');
  const checkpoints = recoveryTrace ? recoveryCheckpoints(recoveryTrace) : null;
  const activeCheckpoint = scenarioId === 'partial-coverage'
    ? checkpoints?.find((checkpoint) => checkpoint.cursor === cursor) : null;

  return (
    <section className="section failure-lab" id="failure-lab" aria-labelledby="failure-lab-title">
      <div className="wrap">
        <header className="section-head">
          <div className="section-head__title"><p className="eyebrow">02 / What can go wrong</p><h2 id="failure-lab-title">See why trading waits.</h2></div>
          <p className="section-lead">Choose a problem, then step through what happened. You will see when trading stays closed and what lets it restart. These controls only show saved test results.</p>
        </header>

        <div className="failure-boundary">
          <strong>Recorded code tests, not live trading.</strong>
          <span>These controlled tests show what the contracts did when something went wrong. Public test-network transactions are shown separately above.</span>
        </div>

        <div className="failure-lab-shell" data-testid="failure-lab-ready">
          <p className="failure-announcement" role="status" aria-atomic="true">{positionLabel}: {activeCheckpoint?.title ?? (selectedStep ? ACTION_LABELS[selectedStep.label] ?? selectedStep.label : 'Initial state')}</p>
          {checkpoints ? <section className="recovery-guide" data-testid="recovery-guide" aria-label="Recorded debt and margin recovery">
            <div className="recovery-guide__intro">
              <div><p className="eyebrow">Recorded code test · nothing is sent</p><h3>Debt paid. Still blocked?</h3><p>Follow seven saved results. Paying the debt, adding trading funds and confirming the next round are separate steps.</p></div>
              <button className="btn btn--primary" type="button" onClick={() => { setScenarioId('partial-coverage'); setCursor(checkpoints[0].cursor); }}>View the recovery proof</button>
            </div>
            <div className="recovery-checkpoints" role="group" aria-label="Recorded recovery checkpoints">
              {checkpoints.map((checkpoint) => <button key={checkpoint.id} type="button" aria-pressed={activeCheckpoint?.id === checkpoint.id} onClick={() => { setScenarioId('partial-coverage'); setCursor(checkpoint.cursor); }}>{checkpoint.label}</button>)}
            </div>
            {activeCheckpoint ? <div className="recovery-verdict">
              <div><span>Recorded outcome · action {cursor}</span><h4>{activeCheckpoint.title}</h4><p>{activeCheckpoint.explanation}</p></div>
              <dl><div><dt>Unpaid debt</dt><dd>{formatTokenAmount(currentSnapshot.outstandingDeficit)}</dd></div><div><dt>Buyer’s funds</dt><dd>{currentSnapshot.nextLongMarginReady ? 'Recorded ready' : 'Not ready'}</dd></div><div><dt>Seller’s funds</dt><dd>{currentSnapshot.nextShortMarginReady ? 'Recorded ready' : 'Not ready'}</dd></div><div><dt>Round {currentSnapshot.currentSession}</dt><dd>{PHASE_COPY[currentSnapshot.phase]}</dd></div></dl>
              {activeCheckpoint.id === 'covered' ? <strong>Paying the debt did not start the next round.</strong> : null}
            </div> : null}
            <details className="recovery-mechanism"><summary>Why doesn’t paying the debt restart trading?</summary><p>The closing receipt keeps the original result. A separate message says when the debt is paid and both traders have enough money. Reactive waits for that message before asking to open the next round. The book checks the funds again when the request arrives. Later retries are limited to eight requests in total.</p><p>These code tests check the retry limit. They do not prove live delivery or allow trading to restart after the deadline.</p><a href="docs/recovery-mechanism.md" target="_blank" rel="noreferrer noopener">Read the technical details and tests ↗</a></details>
            <p className="recovery-guide__boundary">This recording comes from a local code test, not the public round-4/round-5 run. Clicking a step sends no money or transactions. Asking to open and actually opening remain separate events.</p>
          </section> : null}
          <div className="failure-toolbar">
            <label className="failure-scenario-field" htmlFor="failure-scenario">
              <span>Choose a failure case</span>
              <select
                id="failure-scenario"
                value={scenarioId}
                onChange={(event) => {
                  setScenarioId(event.target.value as FailureScenarioId);
                  setCursor(0);
                }}
              >
                {SCENARIOS.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.label}</option>)}
              </select>
            </label>
            <div className="failure-toolbar-copy">
              <span>Saved code test · controlled inputs · no live transaction</span>
              <p>{SCENARIO_DESCRIPTIONS[scenarioId]}</p>
            </div>
          </div>

          <div className="failure-workspace">
            <section className="failure-action" data-testid="failure-lab-action" aria-labelledby="failure-action-title">
              <div className="failure-action-meta">
                <span>{positionLabel}</span>
                <span>{selectedStep?.chain ?? 'Initial snapshot'}</span>
              </div>
              <h3 id="failure-action-title">{selectedStep ? ACTION_LABELS[selectedStep.label] ?? selectedStep.label : 'Initial state'}</h3>
              {selectedStep ? (
                <>
                  <details><summary>Technical action</summary><p>{selectedStep.label}</p><code className="failure-action-call">{selectedStep.action}</code></details>
                  <span className={`failure-status failure-status--${selectedStep.status}`} data-testid="failure-step-status">{STATUS_COPY[selectedStep.status]}</span>
                  <div className="failure-before-after">
                    <SnapshotSide title="Before action" snapshot={selectedStep.before} />
                    <span className="failure-arrow" aria-hidden="true">→</span>
                    <SnapshotSide title="After action" snapshot={selectedStep.after} />
                  </div>
                </>
              ) : (
                <p className="failure-initial-copy">Start before the first action. Choose Next action to see each saved result. Nothing runs when you click.</p>
              )}
            </section>

            <div data-testid="failure-lab-state">
              <StatePanel snapshot={currentSnapshot} />
            </div>
          </div>

          <div className="failure-timeline">
            <div className="failure-slider-head">
              <label htmlFor="failure-timeline-range">Recorded action</label>
              <span className="failure-position" aria-hidden="true">{positionLabel}</span>
            </div>
            <input
              id="failure-timeline-range"
              type="range"
              min={0}
              max={steps.length}
              step={1}
              value={cursor}
              onChange={(event) => setCursor(Number(event.target.value))}
              aria-valuetext={positionLabel}
            />
            <div className="failure-timeline-ends" aria-hidden="true"><span>Initial</span><span>Final</span></div>
          </div>

          <div className="failure-controls">
            <button className="btn btn--secondary" type="button" disabled={cursor === 0} onClick={() => setCursor((value) => Math.max(0, value - 1))}>Previous action</button>
            <button className="btn btn--primary" type="button" disabled={cursor === steps.length} onClick={() => setCursor((value) => Math.min(steps.length, value + 1))}>Next action <span aria-hidden="true">→</span></button>
            <button className="btn btn--secondary" type="button" onClick={() => setCursor(0)}>Reset scenario</button>
            <button className="btn btn--secondary" type="button" disabled={nextProblemIndex < 0} onClick={() => setCursor(nextProblemIndex + 1)}>Jump to next problem</button>
          </div>

          <section className="failure-proof" aria-labelledby="failure-proof-title">
            <div>
              <span>Test checks</span>
              <strong id="failure-proof-title" data-testid="failure-assertion-summary">
                {allAssertionsPassed
                  ? `All ${selectedTrace.assertions.length} recorded checks passed.`
                  : `${selectedTrace.assertions.length - passedAssertions} of ${selectedTrace.assertions.length} recorded checks failed; this test did not pass.`}
              </strong>
              <p>These results come from running the contract tests. Clicking through the recording cannot change them.</p>
            </div>
            <div>
              <span>Canonical test</span>
              <code>{selectedTrace.canonical.testPath}::{selectedTrace.canonical.testFunction}</code>
              <span>Fixture seed <code>{selectedTrace.canonical.seed}</code></span>
            </div>
            <div>
              <span>Validated source</span>
              <code>{state.library.sourceLabel}</code>
              <span>SHA-256</span>
              <code className="failure-sha">{state.library.manifest.sha256}</code>
              <div className="failure-source-links">
                <a href={state.library.sourceUrl} target="_blank" rel="noreferrer noopener">Open source bundle <span aria-hidden="true">↗</span></a>
                <a href={state.library.sourceUrl} download>Download source bundle</a>
              </div>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
