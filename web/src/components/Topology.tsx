import type { Step, Trace } from '../api/traces';
import {
  cutoffVsSettlement,
  deriveOutcome,
  fundingStages,
  originLogStep,
  type FundingStage,
  type OutcomeTone,
} from '../lib/outcome';
import { chainLabel, shortValue, statusLabel } from '../lib/format';
import { ProvenanceBadge } from './Provenance';

type Lane = {
  id: string;
  label: string;
  state: string;
  detail: string;
  tone: OutcomeTone | 'idle' | 'info';
};

function stepState(step: Step): string {
  return `${statusLabel(step.status)} at ${chainLabel(step.chain)}`;
}

export function Topology({ trace }: { trace: Trace }) {
  const outcome = deriveOutcome(trace);
  const states = cutoffVsSettlement(trace);
  const origin = originLogStep(trace);
  const requested = outcome.stages.requested;
  const acknowledged = outcome.stages.acknowledged;
  const reconciled = outcome.stages.reconciled;
  const disputed = outcome.disputed;
  const unresolved = outcome.unresolved;
  const divergence =
    trace.final.phase === 'DIVERGED'
      ? 'Diverged'
      : disputed.length > 0
        ? 'Disputed'
        : 'None observed';

  const lanes: Lane[] = [
    {
      id: 'cutoff',
      label: 'Order cut-off',
      state:
        trace.final.phase === 'CUTOFF' || trace.final.phase === 'CLOSED'
          ? 'Frozen'
          : trace.final.phase === 'ACTIVE'
            ? 'Open'
            : 'Not reached',
      detail: states.admission,
      tone:
        trace.final.phase === 'CUTOFF' || trace.final.phase === 'CLOSED'
          ? 'disputed'
          : trace.final.phase === 'ACTIVE'
            ? 'requested'
            : 'idle',
    },
    {
      id: 'delivery',
      label: 'Callback delivery',
      state:
        requested.count > 0
          ? 'Requested'
          : acknowledged.count > 0
            ? 'Not separately recorded'
            : 'No evidence',
      detail:
        requested.count > 0
          ? `${requested.count} request step${requested.count === 1 ? '' : 's'} journaled; delivery is not inferred.`
          : 'This artifact does not separately record a callback request.',
      tone: requested.count > 0 ? 'requested' : acknowledged.count > 0 ? 'info' : 'idle',
    },
    {
      id: 'ack',
      label: 'Destination acknowledgement',
      state: acknowledged.count > 0 ? 'Recorded' : 'Not recorded',
      detail:
        acknowledged.count > 0
          ? 'Effect reported with Omni LogRecord provenance. This is not finality.'
          : 'No acknowledgement step. Absence is not success and not failure.',
      tone: acknowledged.count > 0 ? 'acknowledged' : 'idle',
    },
    {
      id: 'reconciliation',
      label: 'Reconciliation / divergence',
      state: divergence,
      detail:
        reconciled.count > 0
          ? `${reconciled.count} reconciliation step${reconciled.count === 1 ? '' : 's'} journaled.`
          : unresolved.length > 0
            ? `${unresolved.length} unresolved step${unresolved.length === 1 ? '' : 's'} remain.`
            : 'The trace records no reconciliation step.',
      tone:
        trace.final.phase === 'DIVERGED'
          ? 'diverged'
          : disputed.length > 0
            ? 'disputed'
            : reconciled.count > 0
              ? 'reconciled'
              : unresolved.length > 0
                ? 'unresolved'
                : 'idle',
    },
  ];

  return (
    <div className="topology">
      <div className="topology-map" role="group" aria-label="Session settlement topology">
        <article className="topology-node origin" aria-label="Origin reference session">
          <span className="node-index">01</span>
          <span className="node-chain">Base Sepolia</span>
          <h3>ReferenceSession</h3>
          <p>Authorized market-clock cartridge</p>
          <ProvenanceBadge provenance={trace.scenario.provenance} />
          <span className="node-state">
            {origin?.logRecord ? `log ${shortValue(origin.logRecord.logIndex, 4, 4)} recorded` : 'no source LogRecord'}
          </span>
        </article>

        <div className="topology-link" aria-hidden="true">
          <span className="link-line" />
          <span className="link-label">origin evidence</span>
          <span className="link-arrow">to Lasna</span>
        </div>

        <article className="topology-node coordinator" aria-label="Reactive coordinator">
          <span className="node-index">02</span>
          <span className="node-chain">Reactive Lasna</span>
          <h3>SessionContinuityReactive</h3>
          <p>Independent accepted / requested / acknowledged journals</p>
          <span className="node-state">
            {requested.count > 0
              ? `callback requested${requested.steps[0]?.callbackRequestOrdinal ? ` #${requested.steps[0].callbackRequestOrdinal}` : ''}`
              : 'no callback request step'}
          </span>
        </article>

        <div className="topology-link" aria-hidden="true">
          <span className="link-line" />
          <span className="link-label">immutable-key callback</span>
          <span className="link-arrow">one direction</span>
        </div>

        <article className="topology-node destination" aria-label="Destination session book">
          <span className="node-index">03</span>
          <span className="node-chain">Unichain Sepolia</span>
          <h3>SessionBook</h3>
          <p>Atomic close, deficit backing and exact claims</p>
          <span className="node-state">
            {acknowledged.count > 0 ? 'effect acknowledged' : 'no effect acknowledged'}
          </span>
        </article>
      </div>

      <div className="topology-return">
        <span className="return-line" aria-hidden="true" />
        <span>
          destination acknowledgement with LogRecord provenance returns to Reactive — never treated as
          finality
        </span>
      </div>

      <div className="lane-grid" aria-label="Independent lifecycle phases">
        {lanes.map((lane) => (
          <div key={lane.id} className={`lane lane-${lane.tone}`}>
            <span className="lane-label">{lane.label}</span>
            <strong className="lane-state">{lane.state}</strong>
            <span className="lane-detail">{lane.detail}</span>
          </div>
        ))}
      </div>

      <div className="topology-notes">
        <p>
          <strong>Cut-off is not settlement.</strong> The destination-local order boundary can freeze while the
          economic close callback is still undelivered. This view keeps both facts separate.
        </p>
      </div>

      <div className="two-up">
        <KeeperComparison trace={trace} />
        <FundingRecovery trace={trace} />
      </div>
    </div>
  );
}

function KeeperComparison({ trace }: { trace: Trace }) {
  const origin = originLogStep(trace);
  const outcome = deriveOutcome(trace);
  return (
    <section className="subpanel" aria-labelledby="keeper-heading">
      <div className="subpanel-head">
        <p className="kicker">Same-event comparison</p>
        <h3 id="keeper-heading">Reactive journal vs. event-listening keeper</h3>
      </div>
      <p className="subpanel-lede">
        Equal-validation wording: both designs can validate the same origin log. This is not a latency contest,
        and the console declares no guaranteed winner.
      </p>
      <div className="comparison-grid">
        <div className="comparison-lane">
          <span className="comparison-label">Reactive journal</span>
          <p>
            {origin ? (
              <>
                Source <code>tx {shortValue(origin.logRecord?.txHash ?? null, 8, 6)}</code>
              </>
            ) : (
              'No origin LogRecord is present in this trace.'
            )}
          </p>
          <ul>
            <li>accepted evidence · {outcome.stages.observed.count}</li>
            <li>callback requests · {outcome.stages.requested.count}</li>
            <li>destination acknowledgements · {outcome.stages.acknowledged.count}</li>
          </ul>
        </div>
        <div className="comparison-lane">
          <span className="comparison-label">Event-listening keeper</span>
          <p>
            {origin
              ? 'Observes the same source transaction; this artifact does not include keeper delivery measurements.'
              : 'No source event to compare.'}
          </p>
          <ul>
            <li>separate durability and operator infrastructure</li>
            <li>not run by this read-only bundle</li>
            <li>no winner label without measured evidence</li>
          </ul>
        </div>
      </div>
      <p className="fine-print">
        Why Reactive still matters here: durable on-chain ordering and acknowledgement journaling without an
        operator daemon. That is not a universal latency theorem.
      </p>
    </section>
  );
}

function FundingRecovery({ trace }: { trace: Trace }) {
  const stages = fundingStages(trace);
  return (
    <section className="subpanel" aria-labelledby="funding-heading">
      <div className="subpanel-head">
        <p className="kicker">Two-stage funding</p>
        <h3 id="funding-heading">Recovery stays stage-local</h3>
      </div>
      <p className="subpanel-lede">
        Destination callback funding and Lasna REACT debt are separate budgets. Refill only the missing stage;
        recovery reuses the original transition key and must not double-execute.
      </p>
      <ol className="funding-list">
        {stages.map((stage, index) => (
          <FundingStageRow key={stage.id} stage={stage} index={index} />
        ))}
      </ol>
      <p className="fine-print">No absolute reserve balances are inferred from absent trace fields.</p>
    </section>
  );
}

function FundingStageRow({ stage, index }: { stage: FundingStage; index: number }) {
  return (
    <li className={`funding-stage ${stage.steps.length > 0 ? 'funding-seen' : ''}`}>
      <span className="funding-index">0{index + 1}</span>
      <div>
        <strong>{stage.label}</strong>
        <span>{stage.description}</span>
        {stage.steps.length > 0 ? (
          <span className="funding-evidence">
            Trace evidence:{' '}
            {stage.steps.map((step) => (
              <span key={step.id} className={`mini-status status-${step.status}`}>
                {step.id} · {stepState(step)}
              </span>
            ))}
          </span>
        ) : (
          <span className="funding-absent">Not exercised in this trace.</span>
        )}
      </div>
    </li>
  );
}
