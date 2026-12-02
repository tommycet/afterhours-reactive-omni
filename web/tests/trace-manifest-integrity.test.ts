import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  loadTraceLibrary,
  type TraceManifest,
} from '../src/api/traces';

const bundle = new Uint8Array(readFileSync(resolve(process.cwd(), 'fixtures/golden-traces.json')));
const manifest = JSON.parse(
  readFileSync(resolve(process.cwd(), 'web/public/traces/source.json'), 'utf8'),
) as TraceManifest;
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.unstubAllGlobals();
});

function stubFetch(manifestBody: string, manifestStatus = 200) {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/health') return new Response(null, { status: 404 });
    if (url.includes('golden-traces.json')) {
      return new Response(bundle, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.includes('source.json')) {
      return new Response(manifestBody, {
        status: manifestStatus,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;
}

function stubManifest(value: unknown) {
  stubFetch(JSON.stringify(value));
}

async function expectImportError(code: string) {
  await expect(loadTraceLibrary()).rejects.toMatchObject({
    name: 'TraceImportError',
    code,
  });
}

describe('canonical trace manifest integrity', () => {
  it('accepts the exact nine-trace bundle and its shipped manifest', async () => {
    stubManifest(manifest);

    const library = await loadTraceLibrary();

    expect(library.traces).toHaveLength(9);
    expect(library.manifest).toEqual(manifest);
  });

  it('rejects a missing manifest instead of returning unverified traces', async () => {
    stubFetch('', 404);
    await expectImportError('TRACE_MANIFEST_MISSING');
  });

  it('does not swallow a malformed manifest', async () => {
    stubFetch('{');
    await expectImportError('INVALID_MANIFEST');
  });

  it('rejects the reproduced attacker-source manifest before parsing traces', async () => {
    stubManifest({
      source: 'attacker-controlled.json',
      sha256: '0'.repeat(64),
      bytes: 1,
    });
    await expectImportError('TRACE_MANIFEST_SOURCE');
  });

  it('rejects a byte-count mismatch', async () => {
    stubManifest({ ...manifest, bytes: manifest.bytes + 1 });
    await expectImportError('TRACE_MANIFEST_BYTES');
  });

  it('rejects a digest mismatch over the exact response bytes', async () => {
    stubManifest({ ...manifest, sha256: '0'.repeat(64) });
    await expectImportError('TRACE_MANIFEST_HASH');
  });

  it('fails closed with a typed error when Web Crypto is unavailable', async () => {
    stubManifest(manifest);
    vi.stubGlobal('crypto', undefined);
    await expectImportError('TRACE_MANIFEST_CRYPTO_UNAVAILABLE');
  });
});
