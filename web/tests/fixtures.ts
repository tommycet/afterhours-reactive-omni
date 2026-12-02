import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseTraceBundle, type Trace, type TraceLibrary } from '../src/api/traces';

const SOURCE = 'fixtures/golden-traces.json';
const CANONICAL_BUNDLE = resolve(process.cwd(), 'fixtures/golden-traces.json');

export function loadCanonicalTraces(): Trace[] {
  const bytes = readFileSync(CANONICAL_BUNDLE);
  // No fake nodes, outcomes, balances or provenance: test evidence is the exact bundle.
  return parseTraceBundle(JSON.parse(bytes.toString('utf8')), SOURCE);
}

export const canonicalTraces = loadCanonicalTraces();

export function canonicalLibrary(): TraceLibrary {
  return {
    traces: canonicalTraces,
    sourceUrl: 'traces/golden-traces.json',
    sourceLabel: SOURCE,
    manifest: null,
    localRuntime: false,
    api: null,
  };
}

export function traceFor(id: string): Trace {
  const trace = canonicalTraces.find((entry) => entry.scenario.id === id);
  if (!trace) throw new Error(`Required canonical harness scenario ${id} is absent.`);
  return trace;
}
