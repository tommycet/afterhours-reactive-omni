/**
 * Canonical trace boundary.
 *
 * Runtime sources, and only these:
 *   1. `fixtures/golden-traces.json`, emitted by
 *      `bun harness/run.ts --all --seed 0xA17E` and copied verbatim to
 *      `traces/golden-traces.json` by `web/scripts/sync-traces.ts`.
 *   2. `POST /api/scenarios/:id` on `tools/trace-server.ts`, which invokes the fixed
 *      harness allowlist.
 *
 * JSON is parsed once, here. Missing provenance, hashes, balances, or block labels are
 * never inferred or filled in by the UI.
 */

import { z } from 'zod';
import { SCENARIO_ALLOWLIST, type ScenarioId } from '../lib/scenarios';

export const TRACE_BUNDLE_SOURCE = 'fixtures/golden-traces.json';
export const TRACE_BUNDLE_PUBLIC_PATH = 'traces/golden-traces.json';
export const TRACE_MANIFEST_PUBLIC_PATH = 'traces/source.json';

export const PROVENANCES = ['AUTHORIZED_FIXTURE', 'LOCAL_ANVIL', 'PUBLIC_TESTNET'] as const;
export const PHASES = [
  'UNOPENED',
  'ACTIVE',
  'CUTOFF',
  'CLOSED',
  'PAUSED_INSOLVENT',
  'DISPUTED',
  'DIVERGED',
] as const;
export const STEP_STATUSES = [
  'observed',
  'requested',
  'acknowledged',
  'reconciled',
  'unresolved',
  'disputed',
] as const;
export const STEP_CHAINS = [
  'base-sepolia',
  'reactive-lasna',
  'unichain-sepolia',
  'local-harness',
] as const;

export type Provenance = (typeof PROVENANCES)[number];
export type Phase = (typeof PHASES)[number];
export type StepStatus = (typeof STEP_STATUSES)[number];
export type StepChain = (typeof STEP_CHAINS)[number];

const decimal = z.string().regex(/^-?\d+$/, 'expected a decimal string');
const hash = z.string().regex(/^0x[0-9a-fA-F]+$/, 'expected a 0x hash string');

const snapshotSchema = z.object({
  phase: z.enum(PHASES),
  currentSession: decimal,
  currentRound: decimal,
  orderCutoff: decimal,
  entryBasis: decimal,
  longClaim: decimal,
  shortClaim: decimal,
  feeClaim: decimal,
  accountedEscrow: decimal,
  outstandingDeficit: decimal,
  tokenBalance: decimal,
  nextLongMarginReady: z.boolean(),
  nextShortMarginReady: z.boolean(),
});

const logRecordSchema = z.object({
  chainId: decimal,
  emitter: z.string().min(1),
  txHash: z.string().min(1),
  blockHash: z.string().min(1),
  blockNumber: decimal,
  logIndex: decimal,
});

const confidenceSchema = z.object({
  latest: z.boolean(),
  safe: z.boolean().nullable(),
  finalized: z.boolean().nullable(),
});

const stepSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  action: z.string().min(1),
  status: z.enum(STEP_STATUSES),
  chain: z.enum(STEP_CHAINS),
  transitionKey: hash.nullable(),
  payloadDigest: hash.nullable(),
  callbackRequestOrdinal: z.string().min(1).nullable(),
  logRecord: logRecordSchema.nullable(),
  confidence: confidenceSchema.nullable(),
  before: snapshotSchema.nullable(),
  after: snapshotSchema.nullable(),
});

const assertionSchema = z.object({
  expression: z.string().min(1),
  expected: z.string(),
  observed: z.string(),
  passed: z.boolean(),
});

const traceSchema = z.object({
  schemaVersion: z.literal(1),
  scenario: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    narrative: z.string().min(1),
    provenance: z.enum(PROVENANCES),
  }),
  canonical: z.object({
    testPath: z.string().min(1),
    testFunction: z.string().min(1),
    seed: z.string().min(1),
  }),
  initial: snapshotSchema,
  final: snapshotSchema,
  steps: z.array(stepSchema),
  assertions: z.array(assertionSchema),
});

const manifestSchema = z.object({
  source: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().nonnegative(),
});

const localApiSchema = z.object({
  service: z.literal('afterhours-trace-server'),
  scenarios: z.array(z.string()),
  allowlistVersion: z.string().min(1),
});

const executionSchema = z.object({
  scenario: z.string().min(1),
  seed: z.string().min(1),
  argv: z.array(z.string()),
  exitCode: z.number().int(),
  durationMs: z.number().nonnegative(),
  startedAt: z.string(),
  finishedAt: z.string(),
});

export type Snapshot = z.infer<typeof snapshotSchema>;
export type LogRecord = z.infer<typeof logRecordSchema>;
export type Confidence = z.infer<typeof confidenceSchema>;
export type Step = z.infer<typeof stepSchema>;
export type Assertion = z.infer<typeof assertionSchema>;
export type Trace = z.infer<typeof traceSchema>;
export type TraceManifest = z.infer<typeof manifestSchema>;
export type LocalApiInfo = {
  service: string;
  scenarios: ScenarioId[];
  allowlistVersion: string;
};
export type HarnessExecution = z.infer<typeof executionSchema>;
export type LocalTraceEnvelope = { trace: Trace; execution: HarnessExecution };

export type TraceLibrary = {
  traces: Trace[];
  sourceUrl: string;
  sourceLabel: string;
  manifest: TraceManifest | null;
  localRuntime: boolean;
  api: LocalApiInfo | null;
};

export class TraceImportError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TraceImportError';
    this.code = code;
  }
}

function formatIssues(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'unknown validation failure';
  const path = first.path.length > 0 ? first.path.join('.') : 'root';
  return `${path}: ${first.message}`;
}

function parseTrace(value: unknown, source: string): Trace {
  const result = traceSchema.safeParse(value);
  if (!result.success) {
    throw new TraceImportError(
      'INVALID_TRACE',
      `${source} does not satisfy the canonical trace contract at ${formatIssues(result.error)}. ` +
        'No field was defaulted, and provenance is never inferred by the explorer.',
    );
  }
  const trace = result.data;
  const stepIds = new Set<string>();
  for (const step of trace.steps) {
    if (stepIds.has(step.id)) {
      throw new TraceImportError(
        'INVALID_TRACE',
        `Trace "${trace.scenario.id}" repeats step id "${step.id}"; rejecting ambiguous evidence.`,
      );
    }
    stepIds.add(step.id);
  }
  return trace;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/**
 * Canonical harness forms accepted:
 *   Trace[]
 *   { traces: Trace[] }
 *   a single Trace
 *   a scenario-keyed object
 * Anything else fails loudly; there is no demo trace fallback.
 */
export function parseTraceBundle(raw: unknown, source = TRACE_BUNDLE_SOURCE): Trace[] {
  let traces: Trace[];

  if (Array.isArray(raw)) {
    traces = raw.map((entry, index) => parseTrace(entry, `${source}[${index}]`));
  } else if (typeof raw === 'object' && raw !== null && 'traces' in raw && Array.isArray(raw.traces)) {
    traces = raw.traces.map((entry, index) => parseTrace(entry, `${source}.traces[${index}]`));
  } else if (typeof raw === 'object' && raw !== null && 'scenario' in raw) {
    traces = [parseTrace(raw, source)];
  } else if (typeof raw === 'object' && raw !== null) {
    const values = Object.values(raw);
    if (values.length === 0) {
      throw new TraceImportError('EMPTY_BUNDLE', `${source} is an empty object; no demo trace will be substituted.`);
    }
    traces = values.map((entry, index) => parseTrace(entry, `${source}[${index}]`));
  } else {
    throw new TraceImportError(
      'INVALID_BUNDLE',
      `${source} is not a Trace array, { traces: Trace[] }, a scenario-keyed map, or one canonical Trace.`,
    );
  }

  if (traces.length === 0) {
    throw new TraceImportError('EMPTY_BUNDLE', `${source} contains no traces; no demo trace will be substituted.`);
  }

  const seen = new Set<string>();
  for (const trace of traces) {
    if (seen.has(trace.scenario.id)) {
      throw new TraceImportError(
        'DUPLICATE_SCENARIO',
        `${source} contains more than one trace for scenario "${trace.scenario.id}".`,
      );
    }
    seen.add(trace.scenario.id);
  }

  return deepFreeze(traces);
}

export function isLocalRuntime(): boolean {
  if (import.meta.env.VITE_PUBLIC_MODE === '1' || import.meta.env.VITE_PUBLIC_MODE === 'true') {
    return false;
  }
  if (typeof window === 'undefined') return false;
  const { protocol, hostname } = window.location;
  if (protocol === 'file:') return false;
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  );
}

export function traceBundleUrl(): string {
  return `${import.meta.env.BASE_URL}${TRACE_BUNDLE_PUBLIC_PATH}`;
}

export function traceManifestUrl(): string {
  return `${import.meta.env.BASE_URL}${TRACE_MANIFEST_PUBLIC_PATH}`;
}

export async function fetchTraceManifest(signal?: AbortSignal): Promise<TraceManifest | null> {
  const response = await fetch(traceManifestUrl(), {
    cache: 'no-store',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) return null;
  const parsed = manifestSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new TraceImportError(
      'INVALID_MANIFEST',
      `${traceManifestUrl()} does not describe the canonical source bundle: ${formatIssues(parsed.error)}.`,
    );
  }
  return parsed.data;
}

async function verifyTraceBundle(body: ArrayBuffer, manifest: TraceManifest | null): Promise<void> {
  if (!manifest) {
    throw new TraceImportError('TRACE_MANIFEST_MISSING', 'Canonical trace bundle manifest is missing.');
  }
  if (manifest.source !== TRACE_BUNDLE_SOURCE) {
    throw new TraceImportError(
      'TRACE_MANIFEST_SOURCE',
      `Canonical trace bundle manifest source must be ${TRACE_BUNDLE_SOURCE}.`,
    );
  }
  if (manifest.bytes !== body.byteLength) {
    throw new TraceImportError(
      'TRACE_MANIFEST_BYTES',
      `Canonical trace bundle has ${body.byteLength} bytes; manifest declares ${manifest.bytes}.`,
    );
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new TraceImportError(
      'TRACE_MANIFEST_CRYPTO_UNAVAILABLE',
      'Canonical trace verification requires Web Crypto in a secure browser context (HTTPS or loopback).',
    );
  }
  const digest = await subtle.digest('SHA-256', body);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (sha256 !== manifest.sha256) {
    throw new TraceImportError('TRACE_MANIFEST_HASH', 'Canonical trace bundle SHA-256 does not match its manifest.');
  }
}

export async function probeLocalApi(signal?: AbortSignal): Promise<LocalApiInfo | null> {
  if (!isLocalRuntime()) return null;
  try {
    const response = await fetch('/api/health', {
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) return null;
    const parsed = localApiSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    const scenarios = parsed.data.scenarios.filter(
      (id): id is ScenarioId => (SCENARIO_ALLOWLIST as readonly string[]).includes(id),
    );
    if (scenarios.length !== SCENARIO_ALLOWLIST.length) return null;
    return {
      service: parsed.data.service,
      allowlistVersion: parsed.data.allowlistVersion,
      scenarios,
    };
  } catch {
    return null;
  }
}

function serverMessage(payload: unknown): string | null {
  const parsed = z
    .object({ error: z.object({ message: z.string() }).optional(), message: z.string().optional() })
    .safeParse(payload);
  if (!parsed.success) return null;
  return parsed.data.error?.message ?? parsed.data.message ?? null;
}

export class ScenarioExecutionError extends TraceImportError {
  readonly details: string | null;

  constructor(code: string, message: string, details: string | null = null) {
    super(code, message);
    this.name = 'ScenarioExecutionError';
    this.details = details;
  }
}

/**
 * POST /api/scenarios/:id with no body, no query, no key, no RPC, and no amount.
 * The non-simple scenario header prevents cross-origin browser form execution.
 * The server maps the allowlisted id to a fixed harness argv. Anything it returns
 * is validated against the same canonical trace contract.
 */
export async function executeAllowlistedScenario(
  id: ScenarioId,
  signal?: AbortSignal,
): Promise<LocalTraceEnvelope> {
  if (!SCENARIO_ALLOWLIST.includes(id)) {
    throw new ScenarioExecutionError(
      'NOT_ALLOWLISTED',
      `Scenario "${String(id)}" is not in the fixed harness allowlist.`,
    );
  }
  if (!isLocalRuntime()) {
    throw new ScenarioExecutionError(
      'LOCAL_ONLY',
      'Harness execution exists only when the explorer is served from a loopback host.',
    );
  }

  const response = await fetch(`/api/scenarios/${encodeURIComponent(id)}`, {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json', 'X-Afterhours-Scenario': '1' },
    signal,
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ScenarioExecutionError(
      'HARNESS_FAILED',
      serverMessage(payload) ?? `Local harness returned HTTP ${response.status}. No state was inferred.`,
    );
  }
  if (typeof payload !== 'object' || payload === null) {
    throw new ScenarioExecutionError(
      'INVALID_RESPONSE',
      'Local harness returned no JSON envelope. The explorer accepted nothing.',
    );
  }

  const envelope = z.object({ trace: z.unknown(), execution: z.unknown() }).safeParse(payload);
  if (!envelope.success) {
    throw new ScenarioExecutionError(
      'INVALID_RESPONSE',
      'Local harness returned no trace/execution envelope. The explorer accepted nothing.',
    );
  }
  const trace = parseTrace(envelope.data.trace, 'local harness response');
  if (trace.scenario.id !== id) {
    throw new ScenarioExecutionError(
      'SCENARIO_MISMATCH',
      `Requested "${id}" but the harness returned "${trace.scenario.id}". Discarded.`,
    );
  }
  const parsedExecution = executionSchema.safeParse(envelope.data.execution);
  if (!parsedExecution.success) {
    throw new ScenarioExecutionError(
      'MISSING_EXECUTION_PROVENANCE',
      'Local harness trace has no execution provenance; the explorer will not fabricate argv or exit status.',
    );
  }
  if (parsedExecution.data.scenario !== id) {
    throw new ScenarioExecutionError(
      'SCENARIO_MISMATCH',
      `Execution provenance names "${parsedExecution.data.scenario}", not "${id}". Discarded.`,
    );
  }
  return {
    trace,
    execution: {
      ...parsedExecution.data,
      scenario: id as ScenarioId,
    },
  };
}

export async function loadTraceLibrary(signal?: AbortSignal): Promise<TraceLibrary> {
  const [api, response, manifest] = await Promise.all([
    probeLocalApi(signal),
    fetch(traceBundleUrl(), {
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal,
    }),
    fetchTraceManifest(signal),
  ]);

  if (!response.ok) {
    throw new TraceImportError(
      'TRACE_FETCH_FAILED',
      `Canonical trace bundle is unavailable at ${traceBundleUrl()} (HTTP ${response.status}). ` +
        `Generate it with "bun harness/run.ts --all --seed 0xA17E", then "bun run sync-traces".`,
    );
  }

  const body = await response.arrayBuffer();
  await verifyTraceBundle(body, manifest);
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(body));
  } catch (error: unknown) {
    throw new TraceImportError(
      'INVALID_BUNDLE',
      `${traceBundleUrl()} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const traces = parseTraceBundle(raw, `${TRACE_BUNDLE_SOURCE} via ${traceBundleUrl()}`);

  return {
    traces,
    sourceUrl: traceBundleUrl(),
    sourceLabel: TRACE_BUNDLE_SOURCE,
    manifest,
    localRuntime: isLocalRuntime(),
    api,
  };
}
