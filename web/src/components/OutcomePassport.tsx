import type { Step, Trace } from '../api/traces';
import {
  acknowledgementStep,
  assertionStats,
  cutoffLabel,
  deriveOutcome,
  marginStates,
  snapshotChecks,
  sumClaims,
  type OutcomeStageKey,
  type OutcomeTone,
} from '../lib/outcome';
import { confidenceCells, formatRaw, shortChainId, shortValue, statusLabel } from '../lib/format';

const STAGE_ORDER: OutcomeStageKey[] = ['observed', 'requested', 'acknowledged', 'reconciled'];

const TONE_LABEL: Record<OutcomeTone, string> = {
  observed: 'OBSERVED ONLY',
  requested: 'REQUESTED / NOT ACKNOWLEDGED',
  acknowledged: 'ACKNOWLEDGED / NOT RECONCILED',
  reconciled: 'RECONCILED',
  unresolved: 'UNRESOLVED',
  disputed: 'DISPUTED',
  diverged: 'DIVERGED',
};

const TONE_COPY: Record<OutcomeTone, string> = {
  observed:
    'Origin or coordinator evidence is recorded. This artifact makes no callback-delivery claim.',
  requested:
    'A callback was requested, but no destination effect is acknowledged. Delivery is not inferred from a request.',
  acknowledged:
    'The destination reported an effect with Omni LogRecord provenance. An acknowledgement is not settlement finality.',
  reconciled:
    'Post-effect invariants are recorded as reconciled. Reconciliation is evidence state, not de facto finality.',
  unresolved:
    'A callback remains unresolved. Absence of an acknowledgement proves neither success nor failure.',
  disputed:
    'Conflicting evidence is journaled. Advancement is blocked and no unattended reopen issues.',
  diverged:
    'Canonical state disagrees. Advancement is frozen for operator reconciliation; no reversal is fabricated.',
};

function stageState(stageCount: number, tone: OutcomeTone): 'recorded' | 'empty' | 'critical' {
  if (stageCount > 0) return 'recorded';
  if (tone === 'disputed' || tone === 'diverged' || tone === 'unresolved') return 'critical';
  return 'empty';
}

function StepRefs({ steps }: { steps: Step[] }) {
  if (steps.length === 0) return <span className="stage-empty">not recorded</span>;
  return (
    <span className="step-refs">
      {steps.map((step) => (
        <span key={step.id} className={`step-ref status-${step.status}`} title={step.label}>
          {step.id}
        </span>
      ))}
    </span>
  );
}

export function OutcomePassport({ trace }: { trace: Trace }) {
  const outcome = deriveOutcome(trace);
  const final = trace.final;
  const checks = snapshotChecks(final);
  const margins = marginStates(final);
  const claimTotal = sumClaims(final);
  const ack = acknowledgementStep(trace);
  const ackLog = ack?.logRecord ?? null;
  const ackConfidence = ack?.confidence ?? null;
  const stats = assertionStats(trace);
  const reachedStage: OutcomeStageKey =
    outcome.stages.reconciled.count > 0
      ? 'reconciled'
      : outcome.stages.acknowledged.count > 0
        ? 'acknowledged'
        : outcome.stages.requested.count > 0
          ? 'requested'
          : 'observed';
  const disputedActive = outcome.disputed.length > 0 || final.phase === 'DISPUTED';
  const unresolvedActive = outcome.unresolved.length > 0;

  return (
    <div className="passport" data-testid="outcome-passport">
      <div className={`passport-verdict tone-${outcome.tone}`} data-testid="passport-verdict">
        <div>
          <p className="kicker">Outcome Passport</p>
          <h3>{TONE_LABEL[outcome.tone]}</h3>
          <p>{TONE_COPY[outcome.tone]}</p>
        </div>
        <div className="verdict-seal">
          <span>FINAL PHASE</span>
          <strong data-testid="passport-phase">{final.phase}</strong>
          <span>
            {stats.passed}/{stats.total} assertions passed
          </span>
        </div>
      </div>

      <ol className="stage-rail" aria-label="Outcome stages">
        {STAGE_ORDER.map((key, index) => {
          const stage = outcome.stages[key];
          const state = stageState(stage.count, outcome.tone);
          const isReached = STAGE_ORDER.indexOf(reachedStage) >= index;
          return (
            <li
              key={key}
              className={`stage stage-${state} ${isReached ? 'stage-reached' : ''}`}
              data-testid={`stage-${key}`}
              data-count={stage.count}
              data-state={stage.count > 0 ? 'recorded' : 'empty'}
            >
              <span className="stage-number">{String(index + 1).padStart(2, '0')}</span>
              <div className="stage-body">
                <span className="stage-name">{stage.label}</span>
                <strong className="stage-count">
                  {stage.count > 0 ? `${stage.count} step${stage.count === 1 ? '' : 's'}` : 'none recorded'}
                </strong>
                <StepRefs steps={stage.steps} />
              </div>
              <span className="stage-connector" aria-hidden="true" />
            </li>
          );
        })}
      </ol>

      <div className="branch-grid">
        <article className={`branch-card ${disputedActive ? 'branch-active' : ''}`} data-testid="branch-disputed">
          <span className="branch-glyph" aria-hidden="true">
            !
          </span>
          <div>
            <span className="branch-label">Disputed branch</span>
            <strong>{disputedActive ? 'Active' : 'Not present in this trace'}</strong>
            <p>
              {disputedActive
                ? 'Conflicting evidence is journaled. Already-requested callbacks may land and remain visible; no contradictory callback or unattended reopen issues.'
                : 'A conflicting payload would mark the transition disputed and block unattended reopen. This artifact records no such step.'}
            </p>
            {disputedActive ? <StepRefs steps={outcome.disputed} /> : null}
          </div>
        </article>
        <article
          className={`branch-card ${unresolvedActive ? 'branch-active unresolved' : ''}`}
          data-testid="branch-unresolved"
        >
          <span className="branch-glyph" aria-hidden="true">
            ?
          </span>
          <div>
            <span className="branch-label">Unresolved branch</span>
            <strong>{unresolvedActive ? 'Active' : 'Not present in this trace'}</strong>
            <p>
              {unresolvedActive
                ? 'An authorized callback has no observed destination effect. This is not failure and not success; no open is inferred.'
                : 'An absent callback id is never treated as success. This artifact records no explicitly unresolved step.'}
            </p>
            {unresolvedActive ? <StepRefs steps={outcome.unresolved} /> : null}
          </div>
        </article>
      </div>

      <div className="passport-body">
        <section className="claims-panel" aria-labelledby="claims-heading">
          <div className="subpanel-head">
            <p className="kicker">Exact accounting · raw units</p>
            <h3 id="claims-heading">Claims, backing and margin readiness</h3>
            <p className="claims-cutoff" data-testid="passport-cutoff">Order cut-off: {cutoffLabel(final.orderCutoff)}</p>
          </div>
          <dl className="claims-grid">
            <div>
              <dt>Long claim</dt>
              <dd data-testid="claim-long">{formatRaw(final.longClaim)}</dd>
            </div>
            <div>
              <dt>Short claim</dt>
              <dd data-testid="claim-short">{formatRaw(final.shortClaim)}</dd>
            </div>
            <div>
              <dt>Fee claim</dt>
              <dd data-testid="claim-fee">{formatRaw(final.feeClaim)}</dd>
            </div>
            <div className="claim-total">
              <dt>Sum of claims</dt>
              <dd data-testid="claim-sum">{formatRaw(claimTotal)}</dd>
            </div>
            <div>
              <dt>Accounted escrow</dt>
              <dd data-testid="claim-escrow">{formatRaw(final.accountedEscrow)}</dd>
            </div>
            <div>
              <dt>Outstanding deficit</dt>
              <dd data-testid="claim-deficit">{formatRaw(final.outstandingDeficit)}</dd>
            </div>
            <div>
              <dt>Token balance</dt>
              <dd data-testid="claim-token">{formatRaw(final.tokenBalance)}</dd>
            </div>
          </dl>

          <div className="margin-row" aria-label="Next session margin readiness">
            {margins.map((margin) => (
              <span
                key={margin.party}
                className={`margin-chip ${margin.ready ? 'margin-ready' : 'margin-not-ready'}`}
                data-testid={`margin-${margin.party.toLowerCase()}`}
                data-ready={margin.ready}
              >
                <span className="margin-party">{margin.party}</span>
                <span className="margin-label">{margin.label}</span>
              </span>
            ))}
            <span className="margin-caption">fresh minimum margin · admission, not deficit coverage</span>
          </div>

          <ul className="check-list">
            {checks.map((check) => (
              <li key={check.label} className={`check check-${check.status}`} data-testid={`check-${check.label}`}>
                <span className="check-status">{check.status.toUpperCase()}</span>
                <span className="check-label">{check.label}</span>
                <span className="check-detail">{check.detail}</span>
              </li>
            ))}
          </ul>
          <p className="fine-print">
            Checked in the browser from final snapshot decimal strings. A breach is displayed, never hidden.
          </p>
        </section>

        <section className="confidence-panel" aria-labelledby="confidence-heading">
          <div className="subpanel-head">
            <p className="kicker">Omni LogRecord + RPC labels</p>
            <h3 id="confidence-heading">Acknowledged, never &ldquo;finalized&rdquo;</h3>
          </div>
          {ack ? (
            <>
              <p className="confidence-lead">
                <span className={`step-ref status-${ack.status}`}>{ack.id}</span> {statusLabel(ack.status)} ·{' '}
                {ack.label}
              </p>
              {ackLog ? (
                <dl className="log-grid" data-testid="log-record">
                  <div>
                    <dt>chainId</dt>
                    <dd>{shortChainId(ackLog.chainId)}</dd>
                  </div>
                  <div>
                    <dt>emitter</dt>
                    <dd title={ackLog.emitter}>{shortValue(ackLog.emitter)}</dd>
                  </div>
                  <div>
                    <dt>txHash</dt>
                    <dd title={ackLog.txHash}>{shortValue(ackLog.txHash)}</dd>
                  </div>
                  <div>
                    <dt>blockHash</dt>
                    <dd title={ackLog.blockHash}>{shortValue(ackLog.blockHash)}</dd>
                  </div>
                  <div>
                    <dt>blockNumber</dt>
                    <dd>{formatRaw(ackLog.blockNumber)}</dd>
                  </div>
                  <div>
                    <dt>logIndex</dt>
                    <dd>{formatRaw(ackLog.logIndex)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="confidence-missing" data-testid="log-record">
                  No LogRecord provenance supplied for this acknowledgement. The UI does not synthesize an emitter,
                  hash, block, or log index.
                </p>
              )}

              <dl className="confidence-grid" data-testid="confidence-labels">
                {confidenceCells(ackConfidence).map((cell) => (
                  <div key={cell.key} className={`confidence-cell confidence-${cell.state}`}>
                    <dt>{cell.label} block label</dt>
                    <dd data-testid={`confidence-${cell.key}-${ack.id}`} data-state={cell.state}>
                      {cell.text}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="confidence-note">
                `safe` and `finalized` are RPC block labels shown separately from the LogRecord provenance. A missing
                label is <strong>not exposed</strong>; it is never substituted with <strong>finalized</strong>. This is
                not settlement finality.
              </p>
            </>
          ) : (
            <p className="confidence-missing" data-testid="confidence-labels">
              No destination acknowledgement exists in this trace&mdash;there is no LogRecord or block-confidence
              label to show. Absence is not success.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
