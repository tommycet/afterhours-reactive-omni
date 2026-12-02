import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  parsePublicEvidence,
  PublicEvidenceImportError,
  type PublicChainRole,
  type PublicMeasuredEvent,
  type PublicMeasuredLoop,
} from '../src/api/publicEvidence';
import livePublicLoop from '../public/evidence/public-testnet.json';
import historicalPublicLoop from '../../research/iteration-9/timing-observation.json';
import { PublicEvidencePanel, type PublicSession } from '../src/components/PublicEvidence';
import { traceFor } from './fixtures';

const SOURCE = 'https://operator.example.test/afterhours-public-evidence.json';
const CHAIN_IDS: Record<PublicChainRole, string> = {
  origin: '84532',
  reactive: '5318007',
  destination: '1301',
};
const ADDRESSES: Record<PublicChainRole, string> = {
  origin: `0x${'01'.repeat(20)}`,
  reactive: `0x${'02'.repeat(20)}`,
  destination: `0x${'03'.repeat(20)}`,
};
const HASHES: Record<PublicChainRole, string> = {
  origin: `0x${'a'.repeat(64)}`,
  reactive: `0x${'b'.repeat(64)}`,
  destination: `0x${'c'.repeat(64)}`,
};

const SESSION_TWO: PublicSession = {
  id: '2',
  label: 'Session 2',
  status: 'COVERED',
  title: 'Unpaid debt paused trading.',
  copy: 'A valid unscheduled close left a deficit that was subsequently covered.',
  facts: [['Phase at close', 'PAUSED_INSOLVENT'], ['Long claim', '205e18'], ['Outstanding deficit', '5e18']],
  note: 'Early close, not a scheduled cutoff.',
  receipts: [
    {
      label: 'Open origin',
      role: 'origin',
      hash: historicalPublicLoop.events.open.origin.txHash,
      blockNumber: historicalPublicLoop.events.open.origin.blockNumber,
    },
    {
      label: 'Open destination ACK',
      role: 'destination',
      hash: historicalPublicLoop.events.open.callback.txHash,
      blockNumber: historicalPublicLoop.events.open.callback.blockNumber,
    },
  ],
};

const SESSION_ONE: PublicSession = {
  ...SESSION_TWO,
  id: '1',
  label: 'Session 1',
  status: 'CLOSED UNPAIRED',
  title: 'The round ended with no matched trade.',
  facts: [['Outcome', 'TIMEOUT_CLOSED_UNPAIRED'], ['Outstanding deficit', '0']],
  note: 'The scheduled cutoff had no submitted orders.',
  receipts: [
    {
      label: 'Scheduled close origin',
      role: 'origin',
      hash: historicalPublicLoop.events.close.origin.txHash,
      blockNumber: historicalPublicLoop.events.close.origin.blockNumber,
    },
    {
      label: 'Close destination ACK',
      role: 'destination',
      hash: historicalPublicLoop.events.close.callback.txHash,
      blockNumber: historicalPublicLoop.events.close.callback.blockNumber,
    },
  ],
};

function evidenceWithArtifactReadings() {
  return parsePublicEvidence(livePublicLoop, SOURCE);
}

function deployment(role: PublicChainRole) {
  return {
    schemaVersion: 1,
    provenance: 'PUBLIC_TESTNET_RPC_VERIFIED',
    role,
    chainId: CHAIN_IDS[role],
    contractAddress: ADDRESSES[role],
    transactionHash: HASHES[role],
    blockNumber: '100',
    blockHash: `0x${'d'.repeat(64)}`,
    status: 'SUCCESS',
    from: `0x${'04'.repeat(20)}`,
    gasUsed: '200000',
    effectiveGasPriceWei: '1000',
    codeHash: `0x${'e'.repeat(64)}`,
    observedAt: '2026-11-22T00:00:00.000Z',
    finality: null,
  };
}

function event(
  hash: string,
  blockNumber: string,
  wallTimeUTC: string,
  blockTimestamp: string,
): PublicMeasuredEvent {
  return {
    txHash: hash,
    status: 'INCLUDED',
    blockNumber,
    blockHash: `0x${'f'.repeat(64)}`,
    blockTimestamp,
    wallTimeUTC,
  };
}

function measuredLoop(): PublicMeasuredLoop {
  const closeRecordDigest = `0x${'6'.repeat(64)}`;
  const phase = (
    prefix: string,
    startBlock: number,
    sessionId: string,
    roundId: string,
    recordDigest: string,
    parentDigest: string,
    timestamps: readonly [string, string, string],
  ) => ({
    origin: {
      ...event(`0x${prefix}${'1'.repeat(64 - prefix.length)}`, String(startBlock), '2026-11-22T00:01:00.000Z', timestamps[0]),
      sessionId,
      roundId,
      recordDigest,
      parentDigest,
    },
    reactive: event(`0x${prefix}${'2'.repeat(64 - prefix.length)}`, String(startBlock + 1), '2026-11-22T00:01:02.000Z', timestamps[1]),
    callback: {
      ...event(`0x${prefix}${'3'.repeat(64 - prefix.length)}`, String(startBlock + 2), '2026-11-22T00:01:05.000Z', timestamps[2]),
      acknowledgement: {
        replayed: false,
        sessionId,
        roundId,
        longClaim: '1000000000000000000',
        shortClaim: '1000000000000000000',
        feeClaim: '0',
        accountedEscrow: '2000000000000000000',
        outstandingDeficit: '0',
      },
    },
  });
  const delta = (seconds: string, operatorWorkIncluded = false) => ({
    seconds,
    granularity: 'block headers, one-second precision',
    operatorWorkIncluded,
  });
  return {
    schemaVersion: 1,
    acceptedObservation: true,
    mode: 'PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION',
    network: 'PUBLIC_TESTNET',
    chainIds: CHAIN_IDS,
    identity: {
      instrumentKey: `0x${'5'.repeat(64)}`,
      originSession: ADDRESSES.origin,
      coordinator: ADDRESSES.reactive,
      book: ADDRESSES.destination,
    },
    events: {
      close: phase('a', 100, '1', '2', closeRecordDigest, `0x${'7'.repeat(64)}`, ['1795300000', '1795300002', '1795300005']),
      open: phase('b', 200, '2', '3', `0x${'8'.repeat(64)}`, closeRecordDigest, ['1795300035', '1795300037', '1795300041']),
    },
    deltas: {
      closeOriginToReactive: delta('2'),
      closeReactiveToCallback: delta('3'),
      closeCallbackToOpenOrigin: delta('30', true),
      openOriginToReactive: delta('2'),
      openReactiveToCallback: delta('4'),
    },
    loop: {
      closeOriginToOpenCallbackSeconds: '41',
      budgetSeconds: '120',
      budgetPassed: true,
      caveat: 'Test caveat: independent-chain block headers, not a latency guarantee.',
    },
  };
}

function envelope({ complete = false, withLoop = false } = {}) {
  return {
    schemaVersion: 1,
    provenance: 'PUBLIC_TESTNET',
    status: complete ? 'COMPLETE' : 'PARTIAL',
    deployments: complete
      ? (['origin', 'reactive', 'destination'] as const).map((role) => deployment(role))
      : [deployment('origin')],
    loop: withLoop ? measuredLoop() : null,
  };
}

function corruptedMeasuredLoop(mutate: (loop: PublicMeasuredLoop) => void) {
  const loop = measuredLoop();
  mutate(loop);
  return { ...envelope({ complete: true }), loop };
}

function structuralLoop(): PublicMeasuredLoop {
  const loop = measuredLoop();
  loop.mode = 'PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION_STRUCTURAL_ONLY';
  loop.structuralOnly = true;
  loop.deltas = null;
  loop.loop.closeOriginToOpenCallbackSeconds = null;
  loop.loop.budgetSeconds = null;
  loop.loop.budgetPassed = null;
  return loop;
}

function corruptedStructuralLoop(mutate: (loop: PublicMeasuredLoop) => void) {
  const loop = structuralLoop();
  mutate(loop);
  return { ...envelope({ complete: true }), loop };
}

function expectImportIssue(raw: unknown, path: string, message: string) {
  try {
    parsePublicEvidence(raw, SOURCE);
  } catch (error) {
    expect(error).toBeInstanceOf(PublicEvidenceImportError);
    if (error instanceof PublicEvidenceImportError) {
      expect(error.message).toContain(`${path}: ${message}`);
    }
    return;
  }
  throw new Error(`Expected public-evidence import issue at ${path}`);
}

describe('operator public-evidence parser', () => {
  it('rejects missing evidence and never promotes a canonical fixture into public proof', () => {
    expect(() => parsePublicEvidence(null, SOURCE)).toThrow(PublicEvidenceImportError);
    expect(() => parsePublicEvidence({ ...envelope(), deployments: [] }, SOURCE)).toThrow(/neither an RPC-verified deployment/);
    expect(() => parsePublicEvidence(traceFor('golden-settlement'), SOURCE)).toThrow(/not an operator public-evidence envelope/);
  });

  it('rejects malformed hashes, wrong chains and false COMPLETE status', () => {
    const badHash = envelope();
    badHash.deployments[0].transactionHash = '0x1234';
    expect(() => parsePublicEvidence(badHash, SOURCE)).toThrow(/transactionHash/);

    const wrongChain = envelope();
    wrongChain.deployments[0].chainId = '1';
    expect(() => parsePublicEvidence(wrongChain, SOURCE)).toThrow(/expected 84532/);

    expect(() => parsePublicEvidence({ ...envelope(), status: 'COMPLETE' }, SOURCE)).toThrow(/says COMPLETE/);
  });

  it('preserves parsed deployment claims and leaves missing public stages unavailable', () => {
    const evidence = parsePublicEvidence(envelope(), SOURCE);
    expect(evidence.status).toBe('PARTIAL');
    expect(evidence.deployments.origin?.chainId).toBe('84532');
    expect(evidence.deployments.origin?.transactionHash).toBe(HASHES.origin);
    expect(evidence.deployments.reactive).toBeUndefined();
    expect(evidence.loop).toBeNull();
    expect(evidence.sourceUrl).toBe(SOURCE);
  });

  it('accepts a complete measured loop only with matching identities and exact durations', () => {
    const evidence = parsePublicEvidence(envelope({ complete: true, withLoop: true }), SOURCE);
    expect(evidence.status).toBe('COMPLETE');
    expect(evidence.loop?.events.close.callback.txHash).toBe(`0xa${'3'.repeat(63)}`);
    expect(evidence.loop?.events.close.origin.sessionId).toBe('1');
    expect(evidence.loop?.events.open.origin.roundId).toBe('3');
    expect(evidence.loop?.events.open.origin.parentDigest).toBe(evidence.loop?.events.close.origin.recordDigest);
    expect(evidence.loop?.events.close.callback.acknowledgement?.replayed).toBe(false);
    expect(evidence.loop?.events.open.callback.acknowledgement?.accountedEscrow).toBe('2000000000000000000');
    expect(evidence.loop?.deltas?.closeReactiveToCallback.seconds).toBe('3');
    expect(evidence.loop?.deltas?.closeCallbackToOpenOrigin.operatorWorkIncluded).toBe(true);
    expect(evidence.loop?.loop.closeOriginToOpenCallbackSeconds).toBe('41');
  });

  it('accepts the current real public close-4-to-open-5 evidence', () => {
    const evidence = parsePublicEvidence(livePublicLoop, SOURCE);
    expect(evidence.loop?.events.close.origin.sessionId).toBe('4');
    expect(evidence.loop?.events.open.origin.sessionId).toBe('5');
    expect(evidence.loop?.events.open.origin.roundId).toBe('9');
    expect(evidence.loop?.events.open.origin.parentDigest).toBe(evidence.loop?.events.close.origin.recordDigest);
    expect(evidence.loop?.events.close.callback.acknowledgement?.replayed).toBe(false);
    expect(evidence.loop?.events.open.callback.acknowledgement?.outstandingDeficit).toBe('0');
    expect(evidence.loop?.loop.closeOriginToOpenCallbackSeconds).toBe('382');
    expect(evidence.loop?.loop.budgetSeconds).toBe('600');
    expect(evidence.loop?.reserves).toEqual({
      react: {
        address: livePublicLoop.loop.reserves.react.address,
        reserveWei: livePublicLoop.loop.reserves.react.reserveWei,
        outstandingDebtWei: livePublicLoop.loop.reserves.react.outstandingDebtWei,
        blockNumber: livePublicLoop.loop.reserves.react.blockNumber,
        finality: livePublicLoop.loop.reserves.react.finality,
      },
      callback: {
        address: livePublicLoop.loop.reserves.callback.address,
        reserveWei: livePublicLoop.loop.reserves.callback.reserveWei,
        outstandingDebtWei: livePublicLoop.loop.reserves.callback.outstandingDebtWei,
        blockNumber: livePublicLoop.loop.reserves.callback.blockNumber,
        finality: livePublicLoop.loop.reserves.callback.finality,
      },
    });
  });

  it('rejects malformed provider reserve addresses and non-negative decimal fields', () => {
    const validReserves = () => ({
      react: {
        address: ADDRESSES.reactive,
        reserveWei: '10',
        outstandingDebtWei: '0',
        blockNumber: '100',
        finality: 'latest',
      },
      callback: {
        address: ADDRESSES.destination,
        reserveWei: '20',
        outstandingDebtWei: '1',
        blockNumber: '200',
        finality: 'latest',
      },
    });
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        const reserves = validReserves();
        reserves.react.address = '0x1234';
        loop.reserves = reserves;
      }),
      'loop.reserves.react.address',
      'expected a 20-byte address',
    );
    for (const field of ['reserveWei', 'outstandingDebtWei', 'blockNumber'] as const) {
      expectImportIssue(
        corruptedMeasuredLoop((loop) => {
          const reserves = validReserves();
          reserves.react[field] = '-1';
          loop.reserves = reserves;
        }),
        `loop.reserves.react.${field}`,
        'expected a non-negative decimal string',
      );
    }
  });

  it('requires lineage and acknowledgement fields for every accepted measured loop', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        Reflect.deleteProperty(loop.events.open.origin, 'recordDigest');
      }),
      'loop.events.open.origin.recordDigest',
      'open origin recordDigest is required for an accepted measured loop',
    );
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        Reflect.deleteProperty(loop.events.close.callback, 'acknowledgement');
      }),
      'loop.events.close.callback.acknowledgement.replayed',
      'close callback acknowledgement replayed is required for an accepted measured loop',
    );
  });

  it('rejects a digest discontinuity between close and open', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.events.open.origin.parentDigest = `0x${'9'.repeat(64)}`;
      }),
      'loop.events.open.origin.parentDigest',
      'open parentDigest must exactly equal close recordDigest',
    );
  });

  it('rejects a replayed callback acknowledgement', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.events.close.callback.acknowledgement!.replayed = true;
      }),
      'loop.events.close.callback.acknowledgement.replayed',
      'close callback acknowledgement replayed must be false',
    );
  });

  it('rejects a nonzero outstanding deficit even when accounting balances', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.events.close.callback.acknowledgement!.accountedEscrow = '1999999999999999999';
        loop.events.close.callback.acknowledgement!.outstandingDeficit = '1';
      }),
      'loop.events.close.callback.acknowledgement.outstandingDeficit',
      'close callback acknowledgement outstandingDeficit must be zero',
    );
  });

  it('rejects broken acknowledgement accounting with BigInt arithmetic', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.events.open.callback.acknowledgement!.accountedEscrow = '2000000000000000001';
      }),
      'loop.events.open.callback.acknowledgement.accountedEscrow',
      'open callback acknowledgement longClaim + shortClaim + feeClaim must equal accountedEscrow + outstandingDeficit',
    );
  });

  it('rejects session non-continuity between close and open', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.events.open.origin.sessionId = '3';
        loop.events.open.callback.acknowledgement!.sessionId = '3';
      }),
      'loop.events.open.origin.sessionId',
      'open sessionId must be exactly close sessionId + 1',
    );
  });

  it('accepts structural evidence only with an explicit structural flag', () => {
    const evidence = parsePublicEvidence({ ...envelope({ complete: true }), loop: structuralLoop() }, SOURCE);
    expect(evidence.loop?.structuralOnly).toBe(true);
    expect(evidence.loop?.deltas).toBeNull();

    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.structuralOnly = true;
      }),
      'loop.structuralOnly',
      'structuralOnly must not be true in measured mode',
    );
    expectImportIssue(
      corruptedStructuralLoop((loop) => {
        loop.structuralOnly = false;
      }),
      'loop.structuralOnly',
      'structuralOnly must be true in structural-only mode',
    );
    expectImportIssue(
      corruptedStructuralLoop((loop) => {
        Reflect.deleteProperty(loop, 'structuralOnly');
      }),
      'loop.structuralOnly',
      'structuralOnly must be true in structural-only mode',
    );
  });

  it('rejects every non-null timing field in structural evidence', () => {
    expectImportIssue(
      corruptedStructuralLoop((loop) => {
        loop.deltas = measuredLoop().deltas;
      }),
      'loop.deltas',
      'deltas must be null in structural-only mode',
    );
    expectImportIssue(
      corruptedStructuralLoop((loop) => {
        loop.loop.closeOriginToOpenCallbackSeconds = '41';
      }),
      'loop.loop.closeOriginToOpenCallbackSeconds',
      'closeOriginToOpenCallbackSeconds must be null in structural-only mode',
    );
    expectImportIssue(
      corruptedStructuralLoop((loop) => {
        loop.loop.budgetSeconds = '120';
      }),
      'loop.loop.budgetSeconds',
      'budgetSeconds must be null in structural-only mode',
    );
    expectImportIssue(
      corruptedStructuralLoop((loop) => {
        loop.loop.budgetPassed = true;
      }),
      'loop.loop.budgetPassed',
      'budgetPassed must be null in structural-only mode',
    );
  });

  it('requires every measured timing field', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.deltas = null;
      }),
      'loop.deltas',
      'deltas are required in measured mode',
    );
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.loop.closeOriginToOpenCallbackSeconds = null;
      }),
      'loop.loop.closeOriginToOpenCallbackSeconds',
      'closeOriginToOpenCallbackSeconds is required in measured mode',
    );
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.loop.budgetSeconds = null;
      }),
      'loop.loop.budgetSeconds',
      'budgetSeconds is required in measured mode',
    );
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.loop.budgetPassed = null;
      }),
      'loop.loop.budgetPassed',
      'budgetPassed is required in measured mode',
    );
  });

  it('rejects every delta that does not exactly match its event timestamps', () => {
    const incorrectDeltas = [
      ['closeOriginToReactive', '3'],
      ['closeReactiveToCallback', '4'],
      ['closeCallbackToOpenOrigin', '31'],
      ['openOriginToReactive', '3'],
      ['openReactiveToCallback', '5'],
    ] as const;
    for (const [field, seconds] of incorrectDeltas) {
      expectImportIssue(
        corruptedMeasuredLoop((loop) => {
          loop.deltas![field].seconds = seconds;
        }),
        `loop.deltas.${field}.seconds`,
        `${field} seconds must exactly equal its event blockTimestamp difference`,
      );
    }
  });

  it('rejects a negative event timestamp delta', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.events.close.reactive.blockTimestamp = '1795299998';
      }),
      'loop.deltas.closeOriginToReactive.seconds',
      'closeOriginToReactive event blockTimestamp difference must be non-negative',
    );
  });

  it('rejects a total that differs from the direct timestamps and delta sum', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.loop.closeOriginToOpenCallbackSeconds = '40';
      }),
      'loop.loop.closeOriginToOpenCallbackSeconds',
      'closeOriginToOpenCallbackSeconds must equal the direct event blockTimestamp difference and the sum of all deltas',
    );
  });

  it('rejects an incorrect budget verdict on either side of the budget', () => {
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.loop.budgetPassed = false;
      }),
      'loop.loop.budgetPassed',
      'budgetPassed must exactly equal closeOriginToOpenCallbackSeconds <= budgetSeconds',
    );
    expectImportIssue(
      corruptedMeasuredLoop((loop) => {
        loop.loop.budgetSeconds = '40';
        loop.loop.budgetPassed = true;
      }),
      'loop.loop.budgetPassed',
      'budgetPassed must exactly equal closeOriginToOpenCallbackSeconds <= budgetSeconds',
    );
  });
});

describe('optional public-evidence UI state', () => {
  it('does not fetch or enter public mode without a configured URL', () => {
    const loader = vi.fn();
    const { container } = render(<PublicEvidencePanel url={null} session={SESSION_TWO} loader={loader} />);
    expect(container).toBeEmptyDOMElement();
    expect(loader).not.toHaveBeenCalled();
  });

  it('fails closed for malformed or failed evidence without substituting a fixture', async () => {
    const loader = vi.fn().mockRejectedValue(new PublicEvidenceImportError('INVALID_PUBLIC_EVIDENCE', 'Malformed operator artifact.'));
    render(<PublicEvidencePanel url={SOURCE} session={SESSION_TWO} loader={loader} />);
    expect(await screen.findByTestId('public-evidence-error')).toHaveTextContent('Public evidence is unavailable.');
    expect(screen.getByRole('alert')).toHaveTextContent('Malformed operator artifact.');
    expect(screen.getByRole('alert')).toHaveTextContent('No fixture or demo substitute is shown.');
    expect(screen.queryByTestId('public-evidence-ready')).not.toBeInTheDocument();
  });

  it('renders partial provenance and selected receipt links while provider readings are unavailable', async () => {
    const evidence = parsePublicEvidence(envelope(), SOURCE);
    render(<PublicEvidencePanel url={SOURCE} session={SESSION_TWO} loader={vi.fn().mockResolvedValue(evidence)} />);
    expect(await screen.findByTestId('public-evidence-ready')).toBeInTheDocument();
    expect(screen.getByTestId('public-evidence-status')).toHaveTextContent('Some saved records are missing');
    expect(screen.getByRole('link', { name: /Open the data file/ })).toHaveAttribute('href', SOURCE);

    const technicalSummary = screen.getByText('View transactions, balances and technical details', { exact: true });
    const technicalDisclosure = technicalSummary.closest('details');
    expect(technicalSummary.tagName).toBe('SUMMARY');
    expect(technicalDisclosure).toHaveClass('evidence-technical');
    expect(technicalDisclosure).not.toHaveAttribute('open');
    expect(screen.getByTestId('session-receipt-2-1')).toBeInTheDocument();
    fireEvent.click(technicalSummary);
    expect(technicalDisclosure).toHaveAttribute('open');

    const receipt = screen.getByTestId('session-receipt-2-1');
    expect(receipt).toHaveTextContent('Open origin');
    expect(receipt).toHaveTextContent(`block ${historicalPublicLoop.events.open.origin.blockNumber}`);
    expect(receipt).toHaveAttribute(
      'href',
      `https://sepolia.basescan.org/tx/${historicalPublicLoop.events.open.origin.txHash}`,
    );
    expect(screen.getByText('PAUSED_INSOLVENT')).toBeInTheDocument();
    expect(screen.getByText('5e18')).toBeInTheDocument();
    const summary = screen.getByText('Provider reserve and debt readings', { exact: true });
    const disclosure = summary.closest('details');
    expect(summary.tagName).toBe('SUMMARY');
    expect(disclosure).toHaveClass('provider-disclosure');
    expect(disclosure).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(disclosure).toHaveAttribute('open');
    expect(screen.getByText('Provider reserve/debt readings NOT_AVAILABLE')).toBeInTheDocument();
  });

  it('keeps selected acknowledgement accounting and artifact-bound provider readings attached to receipts', async () => {
    const evidence = evidenceWithArtifactReadings();
    render(<PublicEvidencePanel url={SOURCE} session={SESSION_TWO} loader={vi.fn().mockResolvedValue(evidence)} />);
    expect(await screen.findByTestId('public-evidence-status')).toHaveTextContent('Saved records checked');
    expect(screen.getByText('Recorded test-network run', { exact: true })).toBeInTheDocument();

    const acknowledgement = screen.getByTestId('session-receipt-2-2');
    expect(acknowledgement).toHaveTextContent('Open destination ACK');
    expect(acknowledgement).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${historicalPublicLoop.events.open.callback.txHash}`,
    );
    expect(screen.getByText('205e18')).toBeInTheDocument();
    expect(screen.getByText('5e18')).toBeInTheDocument();
    expect(screen.getByText('Artifact-level latest observations, not per-session balances.')).toBeInTheDocument();

    const reactive = within(screen.getByTestId('provider-reserve-reactive'));
    expect(reactive.getByText('Reserve', { exact: true }).nextElementSibling).toHaveTextContent(`${livePublicLoop.loop.reserves.react.reserveWei} wei`);
    expect(reactive.getByText('Outstanding debt', { exact: true }).nextElementSibling).toHaveTextContent(`${livePublicLoop.loop.reserves.react.outstandingDebtWei} wei`);
    expect(reactive.getByText(`Block ${livePublicLoop.loop.reserves.react.blockNumber} · ${livePublicLoop.loop.reserves.react.finality}`)).toBeInTheDocument();
    expect(reactive.getByRole('link')).toHaveAttribute(
      'href',
      `https://lasna.reactscan.net/address/${livePublicLoop.loop.reserves.react.address}`,
    );

    const callback = within(screen.getByTestId('provider-reserve-destination'));
    expect(callback.getByText(`${livePublicLoop.loop.reserves.callback.reserveWei} wei`)).toBeInTheDocument();
    expect(callback.getByText(`Block ${livePublicLoop.loop.reserves.callback.blockNumber} · ${livePublicLoop.loop.reserves.callback.finality}`)).toBeInTheDocument();
    expect(callback.getByRole('link')).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/address/${livePublicLoop.loop.reserves.callback.address}`,
    );
  });

  it('changes correlated receipts and accounting when the selected session changes without refetching', async () => {
    const loader = vi.fn().mockResolvedValue(evidenceWithArtifactReadings());
    const { rerender } = render(<PublicEvidencePanel url={SOURCE} session={SESSION_TWO} loader={loader} />);
    expect(await screen.findByTestId('session-receipt-2-2')).toHaveTextContent('Open destination ACK');

    rerender(<PublicEvidencePanel url={SOURCE} session={SESSION_ONE} loader={loader} />);
    expect(await screen.findByTestId('session-receipt-1-1')).toHaveTextContent('Scheduled close origin');
    expect(screen.getByTestId('session-receipt-1-1')).toHaveAttribute(
      'href',
      `https://sepolia.basescan.org/tx/${historicalPublicLoop.events.close.origin.txHash}`,
    );
    expect(screen.getByText('TIMEOUT_CLOSED_UNPAIRED')).toBeInTheDocument();
    expect(screen.queryByTestId('session-receipt-2-2')).not.toBeInTheDocument();
    const persistentReactive = within(screen.getByTestId('provider-reserve-reactive'));
    expect(persistentReactive.getByText('Reserve', { exact: true }).nextElementSibling).toHaveTextContent(
      `${livePublicLoop.loop.reserves.react.reserveWei} wei`,
    );
    expect(loader).toHaveBeenCalledTimes(1);
  });
});
