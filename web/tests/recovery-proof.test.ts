import { describe, expect, it } from 'vitest';
import { parseTraceBundle, type Trace } from '../src/api/traces';
import { recoveryCheckpoints } from '../src/lib/recoveryProof';
import raw from '../../fixtures/golden-traces.json';

function fixture(): Trace {
  const trace = parseTraceBundle(structuredClone(raw), 'fixtures/golden-traces.json')
    .find((item) => item.scenario.id === 'partial-coverage');
  if (!trace) throw new Error('Missing canonical recovery fixture');
  return structuredClone(trace);
}

describe('recorded recovery proof', () => {
  it('locates economic recovery by verified action and outcome, not a guessed timeline index', () => {
    const checkpoints = recoveryCheckpoints(fixture());
    expect(checkpoints?.map((item) => item.cursor)).toEqual([9, 15, 17, 19, 20, 21, 22]);
    expect(checkpoints?.map((item) => item.id)).toEqual([
      'deficit', 'partial', 'covered', 'margin-rejection', 'margin-restored', 'resume-request', 'activated',
    ]);
    expect(checkpoints?.find((item) => item.id === 'covered')?.title).toBe('Debt cleared. Still closed.');
    expect(checkpoints?.find((item) => item.id === 'resume-request')?.title).toBe('Ready evidence requested the open.');
  });

  it('recognizes a readiness-triggered first request without describing it as an owner resume', () => {
    const trace = fixture();
    trace.steps[20].action = 'SessionContinuityReactive.react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256)) [0x0d152c2c]';
    const request = recoveryCheckpoints(trace)?.find((item) => item.id === 'resume-request');
    expect(request?.label).toBe('6 · Open requested');
    expect(request?.title).toBe('Ready evidence requested the open.');
    expect(request?.explanation).toContain('exact close acknowledgement');
    expect(request?.explanation).not.toContain('authorized owner');
  });

  it('keeps a legacy owner-request recording explicit about who requests recovery', () => {
    const trace = fixture();
    trace.steps[20].action = 'SessionContinuityReactive.resumeOpenAfterCoverage(uint64) [0xa9781fb2]';
    const request = recoveryCheckpoints(trace)?.find((item) => item.id === 'resume-request');
    expect(request?.label).toBe('6 · Resume requested');
    expect(request?.title).toBe('Resume requested. Not yet open.');
    expect(request?.explanation).toContain('authorized owner');
  });

  it.each(['transitionKey', 'payloadDigest', 'callbackRequestOrdinal'] as const)('rejects an unrelated readiness request binding: %s', (field) => {
    const trace = fixture();
    trace.steps[20].action = 'SessionContinuityReactive.react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256)) [0x0d152c2c]';
    trace.steps[20][field] = field === 'callbackRequestOrdinal' ? '2' : `0x${'1'.repeat(64)}`;
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it.each(['observed', 'acknowledged'] as const)('rejects a react step without a requested result: %s', (status) => {
    const trace = fixture();
    trace.steps[20].action = 'SessionContinuityReactive.react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256)) [0x0d152c2c]';
    trace.steps[20].status = status;
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('rejects an unrelated react signature', () => {
    const trace = fixture();
    trace.steps[20].action = 'SessionContinuityReactive.react(bytes) [0x0d152c2c]';
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('resolves actions after a harmless inserted observation instead of trusting old offsets', () => {
    const trace = fixture();
    trace.steps.unshift({ ...structuredClone(trace.steps[0]), id: 'additional-observation' });
    expect(recoveryCheckpoints(trace)?.map((item) => item.cursor)).toEqual([10, 16, 18, 20, 21, 22, 23]);
  });

  it.each([9, 15, 17, 19, 20, 21, 22])('rejects checkpoint %i on the wrong chain', (cursor) => {
    const trace = fixture();
    trace.steps[cursor - 1].chain = cursor === 21 ? 'unichain-sepolia' : 'reactive-lasna';
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it.each(
    (['transitionKey', 'payloadDigest', 'callbackRequestOrdinal'] as const).flatMap((field) => [
      { field, cursors: [21], missing: false },
      { field, cursors: [22], missing: false },
      { field, cursors: [21], missing: true },
      { field, cursors: [22], missing: true },
      { field, cursors: [21, 22], missing: true },
    ]),
  )('rejects a resume/delivery binding change: $field, $cursors, missing=$missing', ({ field, cursors, missing }) => {
    const trace = fixture();
    for (const cursor of cursors) {
      trace.steps[cursor - 1][field] = missing ? null : field === 'callbackRequestOrdinal' ? '2' : '0xdeadbeef';
    }
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('skips an unrelated accepted open and selects the delivery bound to the recorded resume', () => {
    const trace = fixture();
    const unrelated = { ...structuredClone(trace.steps[21]), id: 'unrelated-open', callbackRequestOrdinal: '2' };
    trace.steps.splice(21, 0, unrelated);
    expect(recoveryCheckpoints(trace)?.find((item) => item.id === 'activated')?.cursor).toBe(23);
  });

  it('describes the top-up as restoring only the missing short-side readiness', () => {
    const checkpoint = recoveryCheckpoints(fixture())?.find((item) => item.id === 'margin-restored');
    expect(checkpoint?.explanation).toContain('restores the missing short-side margin readiness');
    expect(checkpoint?.explanation).toContain('long-side readiness was already true');
    expect(checkpoint?.explanation).not.toContain('restores both');
  });

  it.each([false, true])('does not describe a long-side restoration as the recorded short-side top-up (short ready=%s)', (shortReady) => {
    const trace = fixture();
    trace.steps[19].before!.nextLongMarginReady = false;
    trace.steps[19].before!.nextShortMarginReady = shortReady;
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('does not invent a recovery path if full coverage still records a deficit', () => {
    const trace = fixture();
    trace.steps[16].after!.outstandingDeficit = '1000000000000000000';
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('does not infer a margin rejection from an unrelated failed call', () => {
    const trace = fixture();
    trace.steps[18].action = 'SessionBook.withdrawMargin(uint256)';
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('does not turn an owner resume request into destination activation', () => {
    const trace = fixture();
    trace.steps[21].status = 'requested';
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('withholds the guided success story when any recorded assertion failed', () => {
    const trace = fixture();
    trace.assertions[0].passed = false;
    expect(recoveryCheckpoints(trace)).toBeNull();
  });

  it('rejects a different scenario or canonical test identity', () => {
    const trace = fixture();
    trace.canonical.testFunction = 'testAnotherScenario';
    expect(recoveryCheckpoints(trace)).toBeNull();
    trace.canonical.testFunction = 'testPartialCoverage';
    trace.scenario.id = 'replay';
    expect(recoveryCheckpoints(trace)).toBeNull();
  });
});
