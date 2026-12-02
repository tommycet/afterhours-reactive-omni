import { z } from 'zod';

export const PUBLIC_CHAIN_ROLES = ['origin', 'reactive', 'destination'] as const;
export type PublicChainRole = (typeof PUBLIC_CHAIN_ROLES)[number];

const PUBLIC_CHAIN_IDS: Record<PublicChainRole, string> = {
  origin: '84532',
  reactive: '5318007',
  destination: '1301',
};

const decimalPattern = /^(0|[1-9]\d*)$/;
const decimal = z.string().regex(decimalPattern, 'expected a non-negative decimal string');

function decimalBigInt(value: string | undefined): bigint | null {
  return value !== undefined && decimalPattern.test(value) ? BigInt(value) : null;
}

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'expected a 20-byte address');
const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'expected a 32-byte hash');
const isoTime = z.string().datetime({ offset: true });

const deploymentSchema = z.object({
  schemaVersion: z.literal(1),
  provenance: z.literal('PUBLIC_TESTNET_RPC_VERIFIED'),
  role: z.enum(PUBLIC_CHAIN_ROLES),
  chainId: decimal,
  contractAddress: address,
  transactionHash: bytes32,
  blockNumber: decimal,
  blockHash: bytes32,
  status: z.literal('SUCCESS'),
  from: address,
  gasUsed: decimal,
  effectiveGasPriceWei: decimal.nullable(),
  codeHash: bytes32,
  observedAt: isoTime,
  finality: z.null(),
});
const providerReserveSchema = z.object({
  address,
  reserveWei: decimal,
  outstandingDebtWei: decimal,
  blockNumber: decimal,
  finality: z.string().min(1),
});

const providerReservesSchema = z.object({
  react: providerReserveSchema,
  callback: providerReserveSchema,
});


const measuredAcknowledgementSchema = z.object({
  replayed: z.boolean().optional(),
  sessionId: decimal.optional(),
  roundId: decimal.optional(),
  longClaim: decimal.optional(),
  shortClaim: decimal.optional(),
  feeClaim: decimal.optional(),
  accountedEscrow: decimal.optional(),
  outstandingDeficit: decimal.optional(),
}).passthrough();

const measuredEventSchema = z.object({
  txHash: bytes32,
  status: z.literal('INCLUDED'),
  blockNumber: decimal,
  blockHash: bytes32,
  blockTimestamp: decimal,
  wallTimeUTC: isoTime,
  sessionId: decimal.optional(),
  roundId: decimal.optional(),
  recordDigest: bytes32.optional(),
  parentDigest: bytes32.optional(),
  acknowledgement: measuredAcknowledgementSchema.optional(),
}).passthrough();

const measuredPhaseSchema = z.object({
  origin: measuredEventSchema,
  reactive: measuredEventSchema,
  callback: measuredEventSchema,
});

const deltaSchema = z.object({
  seconds: decimal,
  granularity: z.string().min(1),
  operatorWorkIncluded: z.boolean(),
});

const originLineageFields = ['sessionId', 'roundId', 'recordDigest', 'parentDigest'] as const;
const acknowledgementFields = [
  'replayed',
  'sessionId',
  'roundId',
  'longClaim',
  'shortClaim',
  'feeClaim',
  'accountedEscrow',
  'outstandingDeficit',
] as const;

const measuredLoopSchema = z.object({
  schemaVersion: z.literal(1),
  acceptedObservation: z.literal(true),
  mode: z.enum(['PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION', 'PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION_STRUCTURAL_ONLY']),
  network: z.literal('PUBLIC_TESTNET'),
  structuralOnly: z.boolean().optional(),
  chainIds: z.object({
    origin: decimal,
    reactive: decimal,
    destination: decimal,
  }),
  identity: z.object({
    instrumentKey: bytes32,
    originSession: address,
    coordinator: address,
    book: address,
  }),
  events: z.object({
    close: measuredPhaseSchema,
    open: measuredPhaseSchema,
  }),
  deltas: z.object({
    closeOriginToReactive: deltaSchema,
    closeReactiveToCallback: deltaSchema,
    closeCallbackToOpenOrigin: deltaSchema,
    openOriginToReactive: deltaSchema,
    openReactiveToCallback: deltaSchema,
  }).nullable(),
  loop: z.object({
    closeOriginToOpenCallbackSeconds: decimal.nullable(),
    budgetSeconds: decimal.nullable(),
    budgetPassed: z.boolean().nullable(),
    caveat: z.string().min(1),
  }),
  reserves: providerReservesSchema.optional(),
}).passthrough().superRefine((loop, ctx) => {
  const addIssue = (path: (string | number)[], message: string) => {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  };
  const structural = loop.mode === 'PUBLIC_TX_RECEIPT_AND_EVENT_CORRELATION_STRUCTURAL_ONLY';
  if (structural) {
    if (loop.structuralOnly !== true) {
      addIssue(['structuralOnly'], 'structuralOnly must be true in structural-only mode');
    }
    if (loop.deltas !== null) {
      addIssue(['deltas'], 'deltas must be null in structural-only mode');
    }
    for (const field of ['closeOriginToOpenCallbackSeconds', 'budgetSeconds', 'budgetPassed'] as const) {
      if (loop.loop[field] !== null) {
        addIssue(['loop', field], `${field} must be null in structural-only mode`);
      }
    }
  } else {
    if (loop.structuralOnly === true) {
      addIssue(['structuralOnly'], 'structuralOnly must not be true in measured mode');
    }
    if (loop.loop.closeOriginToOpenCallbackSeconds === null) {
      addIssue(
        ['loop', 'closeOriginToOpenCallbackSeconds'],
        'closeOriginToOpenCallbackSeconds is required in measured mode',
      );
    }
    if (loop.loop.budgetSeconds === null) {
      addIssue(['loop', 'budgetSeconds'], 'budgetSeconds is required in measured mode');
    }
    if (loop.loop.budgetPassed === null) {
      addIssue(['loop', 'budgetPassed'], 'budgetPassed is required in measured mode');
    }

    if (loop.deltas === null) {
      addIssue(['deltas'], 'deltas are required in measured mode');
    } else {
      const deltaEvents = [
        ['closeOriginToReactive', loop.events.close.origin, loop.events.close.reactive],
        ['closeReactiveToCallback', loop.events.close.reactive, loop.events.close.callback],
        ['closeCallbackToOpenOrigin', loop.events.close.callback, loop.events.open.origin],
        ['openOriginToReactive', loop.events.open.origin, loop.events.open.reactive],
        ['openReactiveToCallback', loop.events.open.reactive, loop.events.open.callback],
      ] as const;
      let deltaSum = 0n;
      for (const [key, start, end] of deltaEvents) {
        const seconds = BigInt(loop.deltas[key].seconds);
        const expected = BigInt(end.blockTimestamp) - BigInt(start.blockTimestamp);
        deltaSum += seconds;
        if (expected < 0n) {
          addIssue(
            ['deltas', key, 'seconds'],
            `${key} event blockTimestamp difference must be non-negative`,
          );
        } else if (seconds !== expected) {
          addIssue(
            ['deltas', key, 'seconds'],
            `${key} seconds must exactly equal its event blockTimestamp difference`,
          );
        }
      }

      const total = loop.loop.closeOriginToOpenCallbackSeconds;
      if (total !== null) {
        const directTotal = BigInt(loop.events.open.callback.blockTimestamp) -
          BigInt(loop.events.close.origin.blockTimestamp);
        if (BigInt(total) !== directTotal || BigInt(total) !== deltaSum) {
          addIssue(
            ['loop', 'closeOriginToOpenCallbackSeconds'],
            'closeOriginToOpenCallbackSeconds must equal the direct event blockTimestamp difference and the sum of all deltas',
          );
        }
      }
    }

    if (
      loop.loop.closeOriginToOpenCallbackSeconds !== null &&
      loop.loop.budgetSeconds !== null &&
      loop.loop.budgetPassed !== null
    ) {
      const expectedBudgetPassed = BigInt(loop.loop.closeOriginToOpenCallbackSeconds) <=
        BigInt(loop.loop.budgetSeconds);
      if (loop.loop.budgetPassed !== expectedBudgetPassed) {
        addIssue(
          ['loop', 'budgetPassed'],
          'budgetPassed must exactly equal closeOriginToOpenCallbackSeconds <= budgetSeconds',
        );
      }
    }
  }

  for (const phase of ['close', 'open'] as const) {
    const { origin, callback } = loop.events[phase];
    for (const field of originLineageFields) {
      if (origin[field] === undefined) {
        addIssue(
          ['events', phase, 'origin', field],
          `${phase} origin ${field} is required for an accepted measured loop`,
        );
      }
    }
    for (const field of acknowledgementFields) {
      if (callback.acknowledgement?.[field] === undefined) {
        addIssue(
          ['events', phase, 'callback', 'acknowledgement', field],
          `${phase} callback acknowledgement ${field} is required for an accepted measured loop`,
        );
      }
    }
  }

  const closeOrigin = loop.events.close.origin;
  const openOrigin = loop.events.open.origin;
  const closeSessionId = decimalBigInt(closeOrigin.sessionId);
  const openSessionId = decimalBigInt(openOrigin.sessionId);
  if (closeSessionId !== null && openSessionId !== null && openSessionId !== closeSessionId + 1n) {
    addIssue(
      ['events', 'open', 'origin', 'sessionId'],
      'open sessionId must be exactly close sessionId + 1',
    );
  }
  const closeRoundId = decimalBigInt(closeOrigin.roundId);
  const openRoundId = decimalBigInt(openOrigin.roundId);
  if (closeRoundId !== null && openRoundId !== null && openRoundId <= closeRoundId) {
    addIssue(
      ['events', 'open', 'origin', 'roundId'],
      'open roundId must be greater than close roundId',
    );
  }
  if (
    closeOrigin.recordDigest !== undefined &&
    openOrigin.parentDigest !== undefined &&
    openOrigin.parentDigest !== closeOrigin.recordDigest
  ) {
    addIssue(
      ['events', 'open', 'origin', 'parentDigest'],
      'open parentDigest must exactly equal close recordDigest',
    );
  }

  for (const phase of ['close', 'open'] as const) {
    const { origin } = loop.events[phase];
    const acknowledgement = loop.events[phase].callback.acknowledgement;
    if (!acknowledgement) continue;

    const longClaim = decimalBigInt(acknowledgement.longClaim);
    const shortClaim = decimalBigInt(acknowledgement.shortClaim);
    const feeClaim = decimalBigInt(acknowledgement.feeClaim);
    const accountedEscrow = decimalBigInt(acknowledgement.accountedEscrow);
    const outstandingDeficit = decimalBigInt(acknowledgement.outstandingDeficit);

    if (
      acknowledgement.sessionId !== undefined &&
      origin.sessionId !== undefined &&
      acknowledgement.sessionId !== origin.sessionId
    ) {
      addIssue(
        ['events', phase, 'callback', 'acknowledgement', 'sessionId'],
        `${phase} callback acknowledgement sessionId must equal its origin sessionId`,
      );
    }
    if (
      acknowledgement.roundId !== undefined &&
      origin.roundId !== undefined &&
      acknowledgement.roundId !== origin.roundId
    ) {
      addIssue(
        ['events', phase, 'callback', 'acknowledgement', 'roundId'],
        `${phase} callback acknowledgement roundId must equal its origin roundId`,
      );
    }
    if (acknowledgement.replayed === true) {
      addIssue(
        ['events', phase, 'callback', 'acknowledgement', 'replayed'],
        `${phase} callback acknowledgement replayed must be false`,
      );
    }
    if (outstandingDeficit !== null && outstandingDeficit !== 0n) {
      addIssue(
        ['events', phase, 'callback', 'acknowledgement', 'outstandingDeficit'],
        `${phase} callback acknowledgement outstandingDeficit must be zero`,
      );
    }

    if (
      longClaim !== null &&
      shortClaim !== null &&
      feeClaim !== null &&
      accountedEscrow !== null &&
      outstandingDeficit !== null
    ) {
      const claims = longClaim + shortClaim + feeClaim;
      const accounted = accountedEscrow + outstandingDeficit;
      if (claims !== accounted) {
        addIssue(
          ['events', phase, 'callback', 'acknowledgement', 'accountedEscrow'],
          `${phase} callback acknowledgement longClaim + shortClaim + feeClaim must equal accountedEscrow + outstandingDeficit`,
        );
      }
    }
  }
});

const publicEvidenceEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  provenance: z.literal('PUBLIC_TESTNET'),
  status: z.enum(['PARTIAL', 'COMPLETE']),
  deployments: z.array(deploymentSchema),
  loop: measuredLoopSchema.nullable(),
});

export type PublicDeployment = z.infer<typeof deploymentSchema>;
export type PublicMeasuredEvent = z.infer<typeof measuredEventSchema>;
export type PublicMeasuredLoop = z.infer<typeof measuredLoopSchema>;
export type PublicProviderReserves = z.infer<typeof providerReservesSchema>;
export type PublicEvidence = {
  sourceUrl: string;
  schemaVersion: 1;
  provenance: 'PUBLIC_TESTNET';
  status: 'PARTIAL' | 'COMPLETE';
  deployments: Partial<Record<PublicChainRole, PublicDeployment>>;
  loop: PublicMeasuredLoop | null;
};

export class PublicEvidenceImportError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'PublicEvidenceImportError';
    this.code = code;
  }
}

function formatIssues(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'unknown validation failure';
  return `${first.path.length > 0 ? first.path.join('.') : 'root'}: ${first.message}`;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function identityAddress(loop: PublicMeasuredLoop, role: PublicChainRole): string {
  if (role === 'origin') return loop.identity.originSession;
  if (role === 'reactive') return loop.identity.coordinator;
  return loop.identity.book;
}

export function configuredPublicEvidenceUrl(): string | null {
  return import.meta.env.VITE_PUBLIC_EVIDENCE_URL?.trim() || null;
}

export function parsePublicEvidence(raw: unknown, sourceUrl: string): PublicEvidence {
  const result = publicEvidenceEnvelopeSchema.safeParse(raw);
  if (!result.success) {
    throw new PublicEvidenceImportError(
      'INVALID_PUBLIC_EVIDENCE',
      `${sourceUrl} is not an operator public-evidence envelope at ${formatIssues(result.error)}. ` +
        'No fixture, deployment, acknowledgement, finality, or latency was inferred.',
    );
  }

  const envelope = result.data;
  if (envelope.deployments.length === 0 && envelope.loop === null) {
    throw new PublicEvidenceImportError(
      'EMPTY_PUBLIC_EVIDENCE',
      `${sourceUrl} contains neither an RPC-verified deployment nor an accepted measured loop.`,
    );
  }

  const deployments: Partial<Record<PublicChainRole, PublicDeployment>> = {};
  for (const deployment of envelope.deployments) {
    if (deployments[deployment.role]) {
      throw new PublicEvidenceImportError(
        'DUPLICATE_PUBLIC_DEPLOYMENT',
        `${sourceUrl} contains more than one ${deployment.role} deployment record.`,
      );
    }
    if (deployment.chainId !== PUBLIC_CHAIN_IDS[deployment.role]) {
      throw new PublicEvidenceImportError(
        'PUBLIC_CHAIN_MISMATCH',
        `${sourceUrl} names chain ${deployment.chainId} for ${deployment.role}; expected ${PUBLIC_CHAIN_IDS[deployment.role]}.`,
      );
    }
    if (envelope.loop) {
      if (envelope.loop.chainIds[deployment.role] !== deployment.chainId) {
        throw new PublicEvidenceImportError(
          'PUBLIC_CHAIN_MISMATCH',
          `${sourceUrl} disagrees about the ${deployment.role} chain ID.`,
        );
      }
      if (identityAddress(envelope.loop, deployment.role).toLowerCase() !== deployment.contractAddress.toLowerCase()) {
        throw new PublicEvidenceImportError(
          'PUBLIC_IDENTITY_MISMATCH',
          `${sourceUrl} disagrees about the ${deployment.role} contract identity.`,
        );
      }
    }
    deployments[deployment.role] = deployment;
  }

  if (envelope.loop) {
    for (const role of PUBLIC_CHAIN_ROLES) {
      if (envelope.loop.chainIds[role] !== PUBLIC_CHAIN_IDS[role]) {
        throw new PublicEvidenceImportError(
          'PUBLIC_CHAIN_MISMATCH',
          `${sourceUrl} names chain ${envelope.loop.chainIds[role]} for ${role}; expected ${PUBLIC_CHAIN_IDS[role]}.`,
        );
      }
    }
  }

  if (envelope.status === 'COMPLETE' && (envelope.loop === null || PUBLIC_CHAIN_ROLES.some((role) => !deployments[role]))) {
    throw new PublicEvidenceImportError(
      'INCOMPLETE_PUBLIC_EVIDENCE',
      `${sourceUrl} says COMPLETE but lacks all three deployment records or the accepted measured loop.`,
    );
  }

  return deepFreeze({
    sourceUrl,
    schemaVersion: envelope.schemaVersion,
    provenance: envelope.provenance,
    status: envelope.status,
    deployments,
    loop: envelope.loop,
  });
}

export async function fetchPublicEvidence(url: string, signal?: AbortSignal): Promise<PublicEvidence> {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new PublicEvidenceImportError(
      'PUBLIC_EVIDENCE_FETCH_FAILED',
      `Operator public evidence is unavailable at ${url} (HTTP ${response.status}).`,
    );
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch (error: unknown) {
    throw new PublicEvidenceImportError(
      'INVALID_PUBLIC_EVIDENCE_JSON',
      `${url} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return parsePublicEvidence(raw, url);
}
