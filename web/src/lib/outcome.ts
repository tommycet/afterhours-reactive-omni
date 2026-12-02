import type { Phase, Snapshot, Step, Trace } from '../api/traces';
import { formatRaw, formatTimestamp } from './format';

export type OutcomeStageKey = 'observed' | 'requested' | 'acknowledged' | 'reconciled';
export type OutcomeTone =
  | 'observed'
  | 'requested'
  | 'acknowledged'
  | 'reconciled'
  | 'unresolved'
  | 'disputed'
  | 'diverged';

export type OutcomeStage = {
  key: OutcomeStageKey;
  label: string;
  count: number;
  steps: Step[];
  note: string;
};

export type EvidenceCheck = {
  label: string;
  status: 'holds' | 'breach' | 'unavailable';
  detail: string;
};

function safelyBigInt(value: string): bigint | null {
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

export function sumClaims(snapshot: Snapshot): string {
  const long = safelyBigInt(snapshot.longClaim);
  const short = safelyBigInt(snapshot.shortClaim);
  const fee = safelyBigInt(snapshot.feeClaim);
  if (long === null || short === null || fee === null) return 'unavailable';
  return (long + short + fee).toString();
}

export function conservationCheck(snapshot: Snapshot): EvidenceCheck {
  const claims = sumClaims(snapshot);
  const escrow = safelyBigInt(snapshot.accountedEscrow);
  const deficit = safelyBigInt(snapshot.outstandingDeficit);
  if (claims === 'unavailable' || escrow === null || deficit === null) {
    return { label: 'Claims = escrow + deficit', status: 'unavailable', detail: 'Non-decimal value in snapshot.' };
  }
  const expected = escrow + deficit;
  return {
    label: 'Claims = escrow + deficit',
    status: BigInt(claims) === expected ? 'holds' : 'breach',
    detail: `${formatRaw(claims)} vs ${formatRaw(escrow.toString())} + ${formatRaw(deficit.toString())} = ${formatRaw(expected.toString())}`,
  };
}

export function backingCheck(snapshot: Snapshot): EvidenceCheck {
  const token = safelyBigInt(snapshot.tokenBalance);
  const escrow = safelyBigInt(snapshot.accountedEscrow);
  if (token === null || escrow === null) {
    return {
      label: 'Token balance >= accounted escrow',
      status: 'unavailable',
      detail: 'Non-decimal value in snapshot.',
    };
  }
  return {
    label: 'Token balance >= accounted escrow',
    status: token >= escrow ? 'holds' : 'breach',
    detail: `${formatRaw(token.toString())} vs ${formatRaw(escrow.toString())}`,
  };
}

export function snapshotChecks(snapshot: Snapshot): EvidenceCheck[] {
  return [conservationCheck(snapshot), backingCheck(snapshot)];
}

export function deriveOutcome(trace: Trace): {
  stages: Record<OutcomeStageKey, OutcomeStage>;
  disputed: Step[];
  unresolved: Step[];
  tone: OutcomeTone;
} {
  const select = (status: Step['status']) => trace.steps.filter((step) => step.status === status);
  const observed = select('observed');
  const requested = select('requested');
  const acknowledged = select('acknowledged');
  const reconciled = select('reconciled');
  const disputed = select('disputed');
  const unresolved = select('unresolved');
  const acknowledgementSteps = [...acknowledged, ...reconciled];

  const tone: OutcomeTone =
    disputed.length > 0 || trace.final.phase === 'DISPUTED'
      ? 'disputed'
      : trace.final.phase === 'DIVERGED'
        ? 'diverged'
        : unresolved.length > 0
          ? 'unresolved'
          : reconciled.length > 0
            ? 'reconciled'
            : acknowledged.length > 0
              ? 'acknowledged'
              : requested.length > 0
                ? 'requested'
                : 'observed';

  return {
    stages: {
      observed: {
        key: 'observed',
        label: 'Observed',
        count: observed.length,
        steps: observed,
        note: 'Origin or coordinator evidence recorded. Observation alone proves neither callback delivery nor a destination effect.',
      },
      requested: {
        key: 'requested',
        label: 'Requested',
        count: requested.length,
        steps: requested,
        note: 'The coordinator issued callback evidence. A request is not delivery, and an acknowledgement does not backfill a missing request step.',
      },
      acknowledged: {
        key: 'acknowledged',
        label: 'Acknowledged',
        count: acknowledgementSteps.length,
        steps: acknowledgementSteps,
        note: 'The destination reported an effect with Omni LogRecord provenance. This is an acknowledgement, not settlement finality.',
      },
      reconciled: {
        key: 'reconciled',
        label: 'Reconciled',
        count: reconciled.length,
        steps: reconciled,
        note: 'The canonical artifact records post-effect invariants as reconciled. The UI does not upgrade acknowledgement into finality.',
      },
    },
    disputed,
    unresolved,
    tone,
  };
}

export function phaseSentence(trace: Trace): string {
  const snapshot = trace.final;
  const deficit = safelyBigInt(snapshot.outstandingDeficit) ?? 0n;
  const claimTotal = sumClaims(snapshot);
  const missingMargins = [
    snapshot.nextLongMarginReady ? null : 'long',
    snapshot.nextShortMarginReady ? null : 'short',
  ].filter((party): party is string => party !== null);
  const acknowledgementCount = trace.steps.filter(
    (step) => step.status === 'acknowledged' || step.status === 'reconciled',
  ).length;
  const acknowledgementPhrase =
    acknowledgementCount > 0
      ? `${acknowledgementCount} destination acknowledgement${acknowledgementCount === 1 ? '' : 's'} recorded`
      : 'no destination acknowledgement recorded';
  const deficitPhrase =
    deficit === 0n
      ? 'no outstanding deficit'
      : `an outstanding deficit of ${formatRaw(deficit.toString())} raw units`;
  const session = `Session ${snapshot.currentSession}, round ${snapshot.currentRound}`;

  let sentence: string;
  switch (snapshot.phase) {
    case 'UNOPENED':
      sentence = `${session} is UNOPENED: no matched exposure has been admitted, so there is no close settlement to acknowledge.`;
      break;
    case 'ACTIVE':
      sentence = `${session} is ACTIVE with ${deficitPhrase}; ${acknowledgementPhrase}. A close has not reached the destination, and this trace does not show order admission frozen.`;
      break;
    case 'CUTOFF':
      sentence = `${session} is at CUTOFF with ${deficitPhrase}. Destination-local order admission is frozen, but no close settlement is acknowledged yet: cut-off and settlement are separate states.`;
      break;
    case 'CLOSED':
      sentence =
        deficit === 0n
          ? `${session} is CLOSED at the destination book with no outstanding deficit: ${formatRaw(claimTotal)} raw units of claims are backed exactly, and ${acknowledgementPhrase}.`
          : `${session} is CLOSED at the destination book with ${deficitPhrase}: ${formatRaw(claimTotal)} raw units of claims stay recorded, ${acknowledgementPhrase}, and the gap between claims and backing is explicit.`;
      break;
    case 'PAUSED_INSOLVENT':
      sentence = `${session} is PAUSED_INSOLVENT with ${deficitPhrase}; ${acknowledgementPhrase}. Withdrawals remain blocked and no unattended reopen issues.`;
      break;
    case 'DISPUTED':
      sentence = `${session} is in the terminal DISPUTED branch with ${deficitPhrase}; ${acknowledgementPhrase}. Conflicting evidence is journaled and no unattended reopen will issue.`;
      break;
    case 'DIVERGED':
      sentence = `${session} has DIVERGED with ${deficitPhrase}; ${acknowledgementPhrase}. Canonical state disagrees, advancement is frozen, and an operator must reconcile through the documented safe-close path.`;
      break;
  }

  if (deficit > 0n) {
    sentence +=
      ' Withdrawals are blocked until coverage clears the deficit; coverage alone does not satisfy next-session margin.';
  } else if (snapshot.phase === 'CLOSED' && missingMargins.length > 0) {
    sentence += ` Reopening still waits on fresh minimum margin for ${missingMargins.join(' and ')}.`;
  } else if (snapshot.phase === 'CLOSED') {
    sentence +=
      ' Both fresh minimum margins are ready, but the acknowledgement is destination evidence, not finality.';
  }

  if (trace.steps.some((step) => step.status === 'unresolved') && snapshot.phase !== 'DISPUTED') {
    sentence +=
      ' An unresolved callback step remains; absence of an acknowledgement is not evidence of success.';
  }

  return sentence;
}

export function cutoffVsSettlement(trace: Trace): { admission: string; settlement: string } {
  const snapshot = trace.final;
  const admissionByPhase: Record<Phase, string> = {
    UNOPENED: 'Market clock not started',
    ACTIVE: 'Order admission open until destination-local cutoff',
    CUTOFF: 'Order admission frozen at destination-local cutoff',
    CLOSED: 'Old-session order admission frozen',
    PAUSED_INSOLVENT: 'Admission blocked by insolvency state',
    DISPUTED: 'Admission frozen; dispute blocks reopen',
    DIVERGED: 'Admission frozen; canonical divergence blocks advancement',
  };
  const acknowledged = trace.steps.filter((step) => step.status === 'acknowledged').length;
  const reconciled = trace.steps.filter((step) => step.status === 'reconciled').length;
  const disputed =
    trace.steps.some((step) => step.status === 'disputed') || snapshot.phase === 'DISPUTED';
  const unresolved = trace.steps.some((step) => step.status === 'unresolved');

  let settlement: string;
  if (disputed) {
    settlement = 'Dispute recorded; no unattended reopen';
  } else if (reconciled > 0) {
    settlement = `Reconciled by ${reconciled} evidence step${reconciled === 1 ? '' : 's'}`;
  } else if (acknowledged > 0) {
    settlement = `Acknowledged, not reconciled (${acknowledged} step${acknowledged === 1 ? '' : 's'})`;
  } else if (unresolved) {
    settlement = 'Unresolved; settlement not evidenced';
  } else {
    settlement = 'No settlement evidence recorded';
  }

  return { admission: admissionByPhase[snapshot.phase], settlement };
}

export function cutoffLabel(value: string): string {
  const timestamp = formatTimestamp(value);
  return timestamp === value ? `${formatRaw(value)} raw` : `${timestamp} (${value} raw)`;
}

export function assertionStats(trace: Trace): { passed: number; failed: number; total: number } {
  const passed = trace.assertions.filter((assertion) => assertion.passed).length;
  return { passed, failed: trace.assertions.length - passed, total: trace.assertions.length };
}

export function acknowledgementStep(trace: Trace): Step | null {
  const acknowledged = trace.steps.filter(
    (step) => step.status === 'acknowledged' || step.status === 'reconciled',
  );
  return acknowledged[acknowledged.length - 1] ?? null;
}

export type MarginState = {
  party: 'Long' | 'Short';
  ready: boolean;
  label: 'READY' | 'NOT READY';
};

export function marginStates(snapshot: Snapshot): MarginState[] {
  return [
    {
      party: 'Long',
      ready: snapshot.nextLongMarginReady,
      label: snapshot.nextLongMarginReady ? 'READY' : 'NOT READY',
    },
    {
      party: 'Short',
      ready: snapshot.nextShortMarginReady,
      label: snapshot.nextShortMarginReady ? 'READY' : 'NOT READY',
    },
  ];
}

export type ReplayComparison = {
  step: Step;
  changedFields: string[] | null;
  note: string;
};

export type ReplayEvidence = {
  state: 'not-recorded' | 'not-comparable' | 'unchanged' | 'changed';
  labelled: Step[];
  comparisons: ReplayComparison[];
};

const REPLAY_PATTERN = /replay|duplicate|repeat|idempot|exactly-once|same close|unchanged/i;

function changedEconomicFields(before: Snapshot | null, after: Snapshot | null): string[] | null {
  if (!before || !after) return null;
  const fields: Array<keyof Snapshot> = [
    'phase',
    'longClaim',
    'shortClaim',
    'feeClaim',
    'accountedEscrow',
    'outstandingDeficit',
    'tokenBalance',
    'nextLongMarginReady',
    'nextShortMarginReady',
  ];
  return fields.filter((field) => before[field] !== after[field]);
}

export function replayEvidence(trace: Trace): ReplayEvidence {
  const labelled = trace.steps.filter((step) => REPLAY_PATTERN.test(`${step.action} ${step.label}`));
  const comparisons: ReplayComparison[] = labelled.map((step) => {
    const changedFields = changedEconomicFields(step.before, step.after);
    let note: string;
    if (!step.before || !step.after) {
      note = 'Before/after evidence is incomplete; economics cannot be compared.';
    } else if (changedFields && changedFields.length === 0) {
      note = 'Claims, escrow, deficit, token balance, phase and margin readiness are unchanged.';
    } else {
      note = `Observed economic change: ${(changedFields ?? []).join(', ')}.`;
    }
    return { step, changedFields, note };
  });

  let state: ReplayEvidence['state'] = 'not-comparable';
  if (labelled.length === 0) state = 'not-recorded';
  else if (comparisons.some((comparison) => comparison.changedFields === null)) state = 'not-comparable';
  else if (comparisons.some((comparison) => (comparison.changedFields ?? []).length > 0)) state = 'changed';
  else state = 'unchanged';

  return { state, labelled, comparisons };
}

export type FundingStage = {
  id: 'destination' | 'lasna';
  label: string;
  description: string;
  steps: Step[];
};

const DESTINATION_FUNDING_PATTERN =
  /(destination|callback|unichain)[^.]*(reserve|fund|gas|budget)|(reserve|fund|gas|budget)[^.]*(destination|callback|unichain)/i;

const LASNA_FUNDING_PATTERN =
  /(lasna|reactive|react)[^.]*(reserve|fund|gas|debt|budget)|(reserve|fund|gas|debt|budget)[^.]*(lasna|reactive|react)/i;

export function fundingStages(trace: Trace): FundingStage[] {
  const destination = trace.steps.filter((step) =>
    DESTINATION_FUNDING_PATTERN.test(`${step.label} ${step.action}`),
  );
  const lasna = trace.steps.filter((step) =>
    LASNA_FUNDING_PATTERN.test(`${step.label} ${step.action}`),
  );
  return [
    {
      id: 'destination',
      label: 'Destination callback reserve / gas',
      description:
        'The destination book needs its own callback reserve and gas budget. Refilling this stage does not settle Lasna REACT debt.',
      steps: destination,
    },
    {
      id: 'lasna',
      label: 'Lasna REACT reserve / debt',
      description:
        'The Reactive coordinator bills REACT execution separately. Refill only the missing stage; recovery must reuse the original transition key.',
      steps: lasna,
    },
  ];
}

export function originLogStep(trace: Trace): Step | null {
  return (
    trace.steps.find((step) => step.chain === 'base-sepolia' && step.logRecord !== null) ??
    trace.steps.find((step) => step.logRecord !== null) ??
    null
  );
}
