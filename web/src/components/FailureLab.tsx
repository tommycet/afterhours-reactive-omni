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
import './FailureLab.css';

const SCENARIOS = [
  { id: 'early-open', label: 'Next open arrives too soon' },
  { id: 'partial-coverage', label: 'Only part of the debt is paid' },
  { id: 'under-margined-reopen', label: 'Not enough margin' },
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
  observed: 'Observed — no result',
  requested: 'Requested — no result',
  acknowledged: 'Acknowledged',
  reconciled: 'Reconciled',
  unresolved: 'Unresolved — failed',
  disputed: 'Disputed',
};

const PHASE_COPY: Record<Snapshot['phase'], string> = {
  UNOPENED: 'Unopened',
  ACTIVE: 'Active',
  CUTOFF: 'Cutoff',
  CLOSED: 'Closed',
  PAUSED_INSOLVENT: 'Paused · insolvent',
  DISPUTED: 'Disputed',
  DIVERGED: 'Diverged',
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
          <div><dt>Phase</dt><dd>{facts.phase}</dd></div>
          <div><dt>Session</dt><dd>{facts.session}</dd></div>
          <div><dt>Deficit</dt><dd>{facts.deficit}</dd></div>
          <div><dt>Long margin</dt><dd>{facts.longReady ? 'Ready' : 'Not ready'}</dd></div>
          <div><dt>Short margin</dt><dd>{facts.shortReady ? 'Ready' : 'Not ready'}</dd></div>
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
        <h3 id="failure-state-title">State at cursor</h3>
        <span className={`failure-led ${hasDeficit ? 'failure-led--warning' : ''}`}>
          {hasDeficit ? 'Deficit remains' : 'No deficit recorded'}
        </span>
      </div>
      <dl className="failure-state-grid">
        <div><dt>Phase</dt><dd><span data-testid="failure-lab-phase">{snapshot.phase}</span> · {PHASE_COPY[snapshot.phase]}</dd></div>
        <div><dt>Session</dt><dd data-testid="failure-lab-session">{snapshot.currentSession}</dd></div>
        <div><dt>Long claim</dt><dd>{formatTokenAmount(snapshot.longClaim)}</dd></div>
        <div><dt>Short claim</dt><dd>{formatTokenAmount(snapshot.shortClaim)}</dd></div>
        <div><dt>Fee claim</dt><dd>{formatTokenAmount(snapshot.feeClaim)}</dd></div>
        <div><dt>Total claims</dt><dd>{formatTokenAmount(total.toString())}</dd></div>
        <div><dt>Accounted escrow</dt><dd>{formatTokenAmount(snapshot.accountedEscrow)}</dd></div>
        <div className={hasDeficit ? 'failure-state-grid__warning' : ''}><dt>Outstanding deficit</dt><dd data-testid="failure-lab-deficit">{formatTokenAmount(snapshot.outstandingDeficit)}</dd></div>
      </dl>
      <div className="failure-margin" aria-label="Next margin readiness">
        <div>
          <span>Next long margin</span>
          <strong className={snapshot.nextLongMarginReady ? 'is-ready' : 'is-blocked'}>{snapshot.nextLongMarginReady ? 'Ready' : 'Not ready'}</strong>
        </div>
        <div>
          <span>Next short margin</span>
          <strong className={snapshot.nextShortMarginReady ? 'is-ready' : 'is-blocked'}>{snapshot.nextShortMarginReady ? 'Ready' : 'Not ready'}</strong>
        </div>
      </div>
      <div className={`failure-invariant failure-invariant--${conservation.status}`} data-testid="failure-invariant">
        <span>Accounting invariant</span>
        <strong>{conservation.status === 'holds' ? 'Claims = escrow + deficit' : conservation.status === 'breach' ? 'Accounting equality breached' : 'Accounting equality unavailable'}</strong>
        <code>{formatTokenAmount(total.toString())} = {formatTokenAmount(snapshot.accountedEscrow)} + {formatTokenAmount(snapshot.outstandingDeficit)}</code>
        <p>{hasDeficit
          ? 'The accounting equality holds, but the deficit is still outstanding. Equality alone does not mean solvent or ready to reopen.'
          : 'The accounting equality holds. It does not, by itself, establish that either side has enough margin to reopen.'}</p>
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
            <div className="section-head__title"><p className="eyebrow">02 / Failure lab</p><h2 id="failure-lab-title">Watch the guardrail hold.</h2></div>
            <p className="section-lead">Loading and validating the recorded Solidity failure traces.</p>
          </header>
          <p className="failure-feedback" role="status">Validating source bytes, SHA-256 and trace schema…</p>
        </div>
      </section>
    );
  }

  if (state.status === 'error') {
    return (
      <section className="section failure-lab" id="failure-lab" aria-labelledby="failure-lab-title">
        <div className="wrap">
          <header className="section-head">
            <div className="section-head__title"><p className="eyebrow">02 / Failure lab</p><h2 id="failure-lab-title">Watch the guardrail hold.</h2></div>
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
          <div className="section-head__title"><p className="eyebrow">02 / Failure lab</p><h2 id="failure-lab-title">Watch the guardrail hold.</h2></div>
          <p className="section-lead">A request asks for work. A result is a recorded callback outcome. This explorer advances through recorded actions only; it never executes a scenario, calls an RPC, or posts a transaction.</p>
        </header>

        <div className="failure-boundary">
          <strong>Contract-level failure evidence, separate from public chain evidence.</strong>
          <span>These are authorized Solidity fixture traces. They explain rejection and recovery mechanics; they are not public receipts, finality, or a live settlement.</span>
        </div>

        <div className="failure-lab-shell" data-testid="failure-lab-ready">
          <p className="failure-announcement" role="status" aria-atomic="true">{positionLabel}: {activeCheckpoint?.title ?? selectedStep?.label ?? 'Initial state'}</p>
          {checkpoints ? <section className="recovery-guide" data-testid="recovery-guide" aria-label="Recorded debt and margin recovery">
            <div className="recovery-guide__intro">
              <div><p className="eyebrow">Local Solidity recording · no transactions sent</p><h3>Debt paid. Still blocked?</h3><p>Follow seven recorded contract outcomes. Debt, fresh margin and a destination acknowledgement are separate conditions.</p></div>
              <button className="btn btn--primary" type="button" onClick={() => { setScenarioId('partial-coverage'); setCursor(checkpoints[0].cursor); }}>View the recovery proof</button>
            </div>
            <div className="recovery-checkpoints" role="group" aria-label="Recorded recovery checkpoints">
              {checkpoints.map((checkpoint) => <button key={checkpoint.id} type="button" aria-pressed={activeCheckpoint?.id === checkpoint.id} onClick={() => { setScenarioId('partial-coverage'); setCursor(checkpoint.cursor); }}>{checkpoint.label}</button>)}
            </div>
            {activeCheckpoint ? <div className="recovery-verdict">
              <div><span>Recorded outcome · action {cursor}</span><h4>{activeCheckpoint.title}</h4><p>{activeCheckpoint.explanation}</p></div>
              <dl><div><dt>Destination deficit</dt><dd>{formatTokenAmount(currentSnapshot.outstandingDeficit)}</dd></div><div><dt>Long margin</dt><dd>{currentSnapshot.nextLongMarginReady ? 'Recorded ready' : 'Not ready'}</dd></div><div><dt>Short margin</dt><dd>{currentSnapshot.nextShortMarginReady ? 'Recorded ready' : 'Not ready'}</dd></div><div><dt>Session {currentSnapshot.currentSession}</dt><dd>{PHASE_COPY[currentSnapshot.phase]}</dd></div></dl>
              {activeCheckpoint.id === 'covered' ? <strong>Coverage did not activate the next session.</strong> : null}
            </div> : null}
            <details className="recovery-mechanism"><summary>Why wait for readiness?</summary><p>A close receipt preserves settlement history. Separate destination readiness records whether that exact close has no deficit, both margins meet the minimum and the book is still closed. Only the full evidence join schedules a first open request. After a deficit close, premature recovery attempts spend no callback budget; later retries retain the eight-request cap. Readiness can be revoked, and the destination checks live state again.</p><p>The local Solidity experiment checks the budget boundary; it does not establish public delivery, finality or reopening after cutoff.</p><a href="docs/recovery-mechanism.md" target="_blank" rel="noreferrer noopener">Read the mechanism and test sources ↗</a></details>
            <p className="recovery-guide__boundary">Local Solidity recording, not the public close-4/open-5 run. Buttons only select evidence. A callback request is separate from destination acceptance; no payment or callback is executed.</p>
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
              <span>Recorded Solidity test · authorized fixture · not a live transaction</span>
              <p>{selectedTrace.scenario.narrative}</p>
            </div>
          </div>

          <div className="failure-workspace">
            <section className="failure-action" data-testid="failure-lab-action" aria-labelledby="failure-action-title">
              <div className="failure-action-meta">
                <span>{positionLabel}</span>
                <span>{selectedStep?.chain ?? 'Initial snapshot'}</span>
              </div>
              <h3 id="failure-action-title">{selectedStep?.label ?? 'Initial state'}</h3>
              {selectedStep ? (
                <>
                  <code className="failure-action-call">{selectedStep.action}</code>
                  <span className={`failure-status failure-status--${selectedStep.status}`} data-testid="failure-step-status">{STATUS_COPY[selectedStep.status]}</span>
                  <div className="failure-before-after">
                    <SnapshotSide title="Before action" snapshot={selectedStep.before} />
                    <span className="failure-arrow" aria-hidden="true">→</span>
                    <SnapshotSide title="After action" snapshot={selectedStep.after} />
                  </div>
                </>
              ) : (
                <p className="failure-initial-copy">The book starts before the first recorded action. Use Next action to walk the exact trace; no state changes until a recorded after-snapshot exists.</p>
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
              <span>Assertion summary</span>
              <strong id="failure-proof-title" data-testid="failure-assertion-summary">
                {allAssertionsPassed
                  ? `All ${selectedTrace.assertions.length} recorded assertions passed.`
                  : `${selectedTrace.assertions.length - passedAssertions} of ${selectedTrace.assertions.length} recorded assertions failed; this trace is not successful.`}
              </strong>
              <p>Assertion status is recorded by the canonical Solidity test. It is never inferred from a button press.</p>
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
