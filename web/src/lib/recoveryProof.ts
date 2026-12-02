import type { Trace } from '../api/traces';

export type RecoveryCheckpoint = {
  id: string;
  cursor: number;
  label: string;
  title: string;
  explanation: string;
};

type RecordedStep = Trace['steps'][number];
type Rule = Omit<RecoveryCheckpoint, 'cursor'> & { matches: (step: RecordedStep) => boolean };

const REACT_ACTION = 'SessionContinuityReactive.react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256)) [0x0d152c2c]';
const OWNER_ACTION = 'SessionContinuityReactive.resumeOpenAfterCoverage(uint64) [0xa9781fb2]';
const requestMode = (step: RecordedStep) => step.action === REACT_ACTION && step.callbackRequestOrdinal === '1'
  ? 'readiness' : step.action === OWNER_ACTION ? 'owner' : null;
const linkedHash = (value: string | null | undefined) => !!value && /^0x[0-9a-f]{64}$/i.test(value) && !/^0x0{64}$/i.test(value);

const isClosed = (step: RecordedStep) => step.after?.phase === 'CLOSED' && step.after.outstandingDeficit === '0';
const hasMargin = (step: RecordedStep) => step.after?.nextLongMarginReady && step.after.nextShortMarginReady;
const unchanged = (step: RecordedStep) => !!step.before && !!step.after && JSON.stringify(step.before) === JSON.stringify(step.after);

const RULES: Rule[] = [
  {
    id: 'deficit', label: '1 · Settlement shortfall', title: 'The close leaves a deficit.',
    explanation: 'The destination acknowledged settlement, but claims exceed escrow. An acknowledgement alone does not make the next round eligible.',
    matches: (step) => step.action.startsWith('SessionBook.onClose(') && step.status === 'acknowledged'
      && step.after?.phase === 'PAUSED_INSOLVENT' && BigInt(step.after.outstandingDeficit) > 0n,
  },
  {
    id: 'partial', label: '2 · Partial payment', title: 'Part paid. Still blocked.',
    explanation: 'Coverage reduces the destination deficit. It does not create a payer claim or restore either party’s margin.',
    matches: (step) => step.action.startsWith('SessionBook.coverDeficit(') && step.status === 'reconciled'
      && !!step.before && !!step.after && step.after.phase === 'PAUSED_INSOLVENT'
      && BigInt(step.after.outstandingDeficit) > 0n
      && BigInt(step.after.outstandingDeficit) < BigInt(step.before.outstandingDeficit),
  },
  {
    id: 'covered', label: '3 · Debt cleared', title: 'Debt cleared. Still closed.',
    explanation: 'The deficit is zero, but recorded margin is still insufficient. Coverage did not refresh the coordinator’s old deficit acknowledgement or activate the next session.',
    matches: (step) => step.action.startsWith('SessionBook.coverDeficit(') && step.status === 'reconciled'
      && !!step.before && BigInt(step.before.outstandingDeficit) > 0n && isClosed(step) && !hasMargin(step),
  },
  {
    id: 'margin-rejection', label: '4 · Open rejected', title: 'Zero debt is not enough.',
    explanation: 'The recorded destination open fails with zero deficit and insufficient margin. Its before and after snapshots are identical.',
    matches: (step) => step.action.startsWith('SessionBook.onOpen(') && step.status === 'unresolved'
      && isClosed(step) && !hasMargin(step) && unchanged(step),
  },
  {
    id: 'margin-restored', label: '5 · Margin restored', title: 'Margin restored. Still closed.',
    explanation: 'The recorded top-up restores the missing short-side margin readiness; long-side readiness was already true. A top-up is not an open acknowledgement; the coordinator must still request delivery.',
    matches: (step) => step.action.startsWith('SessionBook.depositMarginFor(') && step.status === 'reconciled'
      && !!step.before && step.before.nextLongMarginReady && !step.before.nextShortMarginReady
      && isClosed(step) && !!hasMargin(step),
  },
  {
    id: 'resume-request', label: '6 · Resume requested', title: 'Resume requested. Not yet open.',
    explanation: 'The authorized owner requests recovery. The destination must still accept the callback and recheck its actual deficit and margin.',
    matches: (step) => requestMode(step) !== null
      && step.status === 'requested' && isClosed(step) && !!hasMargin(step) && unchanged(step),
  },
  {
    id: 'activated', label: '7 · Destination accepted', title: 'The next session is active.',
    explanation: 'Only the destination open acknowledgement records the new active session. These are local Solidity fixture outcomes, not a new public transaction.',
    matches: (step) => step.action.startsWith('SessionBook.onOpen(') && step.status === 'acknowledged'
      && !!step.before && step.before.phase === 'CLOSED' && !!step.after
      && step.after.phase === 'ACTIVE' && step.after.outstandingDeficit === '0'
      && BigInt(step.after.currentSession) === BigInt(step.before.currentSession) + 1n && !!hasMargin(step),
  },
];

/** Select recorded outcomes only; this does not compute a financial state or execute recovery. */
export function recoveryCheckpoints(trace: Trace): RecoveryCheckpoint[] | null {
  if (trace.scenario.id !== 'partial-coverage' || trace.scenario.provenance !== 'AUTHORIZED_FIXTURE'
    || trace.canonical.testPath !== 'test/integration/Interleavings.t.sol'
    || trace.canonical.testFunction !== 'testPartialCoverage'
    || trace.assertions.length === 0 || trace.assertions.some((assertion) => !assertion.passed)) return null;

  const checkpoints: RecoveryCheckpoint[] = [];
  let previousIndex = -1;
  let resumeRequest: RecordedStep | undefined;
  for (const { matches, ...copy } of RULES) {
    const expectedChain = copy.id === 'resume-request' ? 'reactive-lasna' : 'unichain-sepolia';
    const index = trace.steps.findIndex((step, at) => at > previousIndex
      && step.chain === expectedChain && matches(step)
      && (copy.id !== 'activated' || (!!resumeRequest && linkedHash(resumeRequest.transitionKey)
        && linkedHash(resumeRequest.payloadDigest) && /^[1-9][0-9]*$/.test(resumeRequest.callbackRequestOrdinal ?? '')
        && step.transitionKey === resumeRequest.transitionKey
        && step.payloadDigest === resumeRequest.payloadDigest
        && step.callbackRequestOrdinal === resumeRequest.callbackRequestOrdinal)));
    if (index < 0) return null;
    if (copy.id === 'resume-request') resumeRequest = trace.steps[index];
    const requestCopy = copy.id === 'resume-request' && requestMode(trace.steps[index]) === 'readiness'
      ? { label: '6 · Open requested', title: 'Ready evidence requested the open.',
        explanation: 'The coordinator joined the exact close acknowledgement, next-open evidence and close-bound destination readiness. It requested the first callback automatically. The destination still rechecks its actual deficit, margin and cutoff before opening.' }
      : {};
    checkpoints.push({ ...copy, ...requestCopy, cursor: index + 1 });
    previousIndex = index;
  }
  return checkpoints;
}
