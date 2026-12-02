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
    id: 'deficit', label: '1 · Money is missing', title: 'The round closes with money still owed.',
    explanation: 'The book confirms the close, but it owes more than it holds. Trading must wait until the missing money is paid.',
    matches: (step) => step.action.startsWith('SessionBook.onClose(') && step.status === 'acknowledged'
      && step.after?.phase === 'PAUSED_INSOLVENT' && BigInt(step.after.outstandingDeficit) > 0n,
  },
  {
    id: 'partial', label: '2 · Partial payment', title: 'Part paid. Still blocked.',
    explanation: 'A payment reduces the debt. That payment is used to cover what is missing; it does not add trading funds for either trader.',
    matches: (step) => step.action.startsWith('SessionBook.coverDeficit(') && step.status === 'reconciled'
      && !!step.before && !!step.after && step.after.phase === 'PAUSED_INSOLVENT'
      && BigInt(step.after.outstandingDeficit) > 0n
      && BigInt(step.after.outstandingDeficit) < BigInt(step.before.outstandingDeficit),
  },
  {
    id: 'covered', label: '3 · Debt cleared', title: 'Debt cleared. Still closed.',
    explanation: 'Nothing is left unpaid, but a trader still needs more money to trade. The old closing receipt stays unchanged and the next round stays closed.',
    matches: (step) => step.action.startsWith('SessionBook.coverDeficit(') && step.status === 'reconciled'
      && !!step.before && BigInt(step.before.outstandingDeficit) > 0n && isClosed(step) && !hasMargin(step),
  },
  {
    id: 'margin-rejection', label: '4 · Open rejected', title: 'Zero debt is not enough.',
    explanation: 'The book refuses to open. The debt is paid, but a trader still has too little money for the next round. The failed attempt changes no balances.',
    matches: (step) => step.action.startsWith('SessionBook.onOpen(') && step.status === 'unresolved'
      && isClosed(step) && !hasMargin(step) && unchanged(step),
  },
  {
    id: 'margin-restored', label: '5 · Funds added', title: 'Funds added. Still closed.',
    explanation: 'The seller adds the missing funds; the buyer already has enough. Both are now funded, but adding money does not open trading. Reactive must still send the opening request.',
    matches: (step) => step.action.startsWith('SessionBook.depositMarginFor(') && step.status === 'reconciled'
      && !!step.before && step.before.nextLongMarginReady && !step.before.nextShortMarginReady
      && isClosed(step) && !!hasMargin(step),
  },
  {
    id: 'resume-request', label: '6 · Resume requested', title: 'Resume requested. Not yet open.',
    explanation: 'The owner asks to restart trading. The book must still accept the request and check the unpaid debt and available funds again.',
    matches: (step) => requestMode(step) !== null
      && step.status === 'requested' && isClosed(step) && !!hasMargin(step) && unchanged(step),
  },
  {
    id: 'activated', label: '7 · Trading resumes', title: 'The next round is open.',
    explanation: 'The book accepts the request and confirms that the next round is open. This is a saved code-test result, not a new public transaction.',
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
      ? { label: '6 · Open requested', title: 'Reactive asks to open the next round.',
        explanation: 'Reactive has matching records for the close, the planned next round and both traders’ funds. It automatically asks the book to open. The book still has to check the debt, available funds and deadline.' }
      : {};
    checkpoints.push({ ...copy, ...requestCopy, cursor: index + 1 });
    previousIndex = index;
  }
  return checkpoints;
}
