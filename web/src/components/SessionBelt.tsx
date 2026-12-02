import type { Phase, Trace } from '../api/traces';
import { cutoffLabel, cutoffVsSettlement } from '../lib/outcome';

const PRIMARY: ReadonlyArray<{ phase: Phase; title: string; detail: string }> = [
  {
    phase: 'UNOPENED',
    title: 'Unopened',
    detail: 'No matched exposure. Escrow may be funded, but the pair is not active.',
  },
  {
    phase: 'ACTIVE',
    title: 'Active',
    detail: 'One opposite pair admitted. Orders validate inside the session until cutoff.',
  },
  {
    phase: 'CUTOFF',
    title: 'Cutoff',
    detail: 'Order admission frozen. This is not a settled close and implies no callback delivery.',
  },
  {
    phase: 'CLOSED',
    title: 'Closed',
    detail: 'Close economics and deficit backing recorded at the destination.',
  },
] as const;

const ALTERNATIVES: Array<{ phase: Extract<Phase, 'PAUSED_INSOLVENT' | 'DISPUTED' | 'DIVERGED'>; title: string; detail: string }> = [
  {
    phase: 'PAUSED_INSOLVENT',
    title: 'Paused / insolvent',
    detail: 'Backing is short. Withdrawals stay blocked while deficit is nonzero.',
  },
  {
    phase: 'DISPUTED',
    title: 'Disputed',
    detail: 'Conflicting evidence reached the journal. Advancement is blocked; no unattended reopen.',
  },
  {
    phase: 'DIVERGED',
    title: 'Diverged',
    detail: 'Canonical destination state disagrees with evidence. Manual reconciliation safe-closes.',
  },
];

function primaryIndex(phase: Phase): number {
  return PRIMARY.findIndex((node) => node.phase === phase);
}

export function SessionBelt({ trace }: { trace: Trace }) {
  const phase = trace.final.phase;
  const initialPhase = trace.initial.phase;
  const index = primaryIndex(phase);
  const isAlternative = index < 0;
  const states = cutoffVsSettlement(trace);
  const currentAlternative = ALTERNATIVES.find((node) => node.phase === phase);

  return (
    <div className="belt">
      <div className="belt-head">
        <div>
          <p className="kicker">Session topology</p>
          <h3>One immutable pair, four admission states</h3>
        </div>
        <div className="belt-coordinates">
          <span>
            session <strong>{trace.final.currentSession}</strong>
          </span>
          <span>
            round <strong>{trace.final.currentRound}</strong>
          </span>
          <span>
            cut-off <strong>{cutoffLabel(trace.final.orderCutoff)}</strong>
          </span>
        </div>
      </div>

      <ol className="belt-track" aria-label="Session phase belt">
        {PRIMARY.map((node, nodeIndex) => {
          const isCurrent = node.phase === phase;
          const completed = !isAlternative && index > nodeIndex;
          const state = isCurrent ? 'current' : completed ? 'complete' : isAlternative ? 'bypassed' : 'pending';
          return (
            <li
              key={node.phase}
              className={`belt-node belt-${state} ${node.phase === initialPhase ? 'belt-started' : ''}`}
              aria-current={isCurrent ? 'step' : undefined}
              data-testid={`belt-${node.phase}`}
              data-state={state}
            >
              <span className="belt-index">{String(nodeIndex + 1).padStart(2, '0')}</span>
              <div>
                <strong>{node.title}</strong>
                <span className="belt-detail">{node.detail}</span>
                <span className="belt-note">
                  {state === 'complete'
                    ? 'Traversed before current phase'
                    : state === 'current'
                      ? 'Current final phase'
                      : state === 'bypassed'
                        ? 'Not current; the trace does not prove it was never reached'
                        : node.phase === initialPhase
                          ? `Started here (${node.phase})`
                          : 'Ahead of current phase'}
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      {currentAlternative ? (
        <div className={`branch-node branch-${currentAlternative.phase.toLowerCase()}`} data-testid="belt-branch-current">
          <span className="branch-flag">Alternative branch</span>
          <strong>{currentAlternative.title}</strong>
          <span>{currentAlternative.detail}</span>
        </div>
      ) : (
        <div className="branch-row" aria-label="Alternative phases not taken">
          <span className="branch-row-label">Alternatives not taken by this trace</span>
          {ALTERNATIVES.map((node) => (
            <span key={node.phase} className="branch-chip" title={node.detail} data-testid={`belt-${node.phase}`}>
              {node.title}
            </span>
          ))}
        </div>
      )}

      <div className="distinction-grid">
        <div className="distinction">
          <span className="distinction-label">Order admission</span>
          <strong data-testid="admission-state">{states.admission}</strong>
          <span className="distinction-note">Local market-clock boundary. Can freeze with no settlement callback delivered.</span>
        </div>
        <div className="distinction-arrow" aria-hidden="true">
          <span>not the same event</span>
        </div>
        <div className="distinction">
          <span className="distinction-label">Economic settlement</span>
          <strong data-testid="settlement-state">{states.settlement}</strong>
          <span className="distinction-note">Destination accounting effect plus acknowledgement provenance. Not finality.</span>
        </div>
      </div>
    </div>
  );
}
