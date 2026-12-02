import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ALLOWLIST_VERSION,
  createTraceServer,
  decodeScenarioRequest,
  fixedScenarioArgv,
} from '../../tools/trace-server';
import { traceFor } from './fixtures';
import { SCENARIO_ALLOWLIST } from '../src/lib/scenarios';

const runScenario = vi.fn();

let server: ReturnType<typeof createTraceServer>;
let base = '';
let testRoot = '';

beforeAll(async () => {
  testRoot = await mkdtemp(join(tmpdir(), 'afterhours-trace-server-test-'));
  const distribution = join(testRoot, 'web/dist');
  await mkdir(join(distribution, 'evidence'), { recursive: true });
  await copyFile(join(process.cwd(), 'web/public/evidence/public-testnet.json'), join(distribution, 'evidence/public-testnet.json'));
  await writeFile(join(distribution, 'index.html'), '<!doctype html><title>Fixture SPA fallback</title>');
  server = createTraceServer(testRoot, runScenario);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test socket unavailable.');
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  try {
    if (server?.listening) await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  } finally {
    if (testRoot) await rm(testRoot, { recursive: true, force: true });
  }
});
beforeEach(() => {
  runScenario.mockReset();
});

function scenarioRequest(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('X-Afterhours-Scenario', '1');
  return fetch(`${base}${path}`, { ...init, method: 'POST', headers });
}


describe('loopback fixed harness API', () => {
  it('exposes only an allowlisted health list', async () => {
    const response = await fetch(`${base}/api/health`);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    const data = await response.json() as { scenarios: string[] };
    expect(data.scenarios).toEqual([...SCENARIO_ALLOWLIST]);
    expect(ALLOWLIST_VERSION).toBe('1');
  });

  it.each([
    '/api/scenarios/golden-settlement?out=../../.env&seed=custom',
    '/api/scenarios/golden-settlement%2f..%2fsecrets',
    '/api/scenarios/%2e%2e/private',
    '/api/scenarios/../../etc/passwd',
    '/api/scenarios/golden-settlement --out /tmp/pwned',
    '/api/scenarios/%252e%252e%252fkeys',
    '/api/scenarios/not-allowlisted',
  ])('rejects path, query, encoded traversal and unknown id: %s', async (path) => {
    const result = await scenarioRequest(path);
    expect([400, 404, 405]).toContain(result.status);
    expect((await result.json()).error.message).toBeTruthy();
  });

  it('rejects body, key, endpoint and path-injection parameters without spawning', async () => {
    for (const value of ['{"out":"../../.env"}', '{"privateKey":"0xdeadbeef"}', '{"rpcUrl":"https://example.test"}', '0']) {
      const result = await scenarioRequest('/api/scenarios/golden-settlement', {
        headers: { 'content-type': 'application/json', 'content-length': String(value.length) },
        body: value,
      });
      expect(result.status).toBe(400);
      expect((await result.json()).error.code).toBe('BODY_REJECTED');
    }
    const method = await fetch(`${base}/api/scenarios/golden-settlement`, { method: 'GET' });
    expect(method.status).toBe(405);
    expect(() => decodeScenarioRequest({ method: 'POST', url: '/api/scenarios/golden-settlement?x=1' })).toThrow('no query');
  });
  it('rejects a simple form-style POST before fixture deletion or process spawn', async () => {
    const result = await fetch(`${base}/api/scenarios/golden-settlement`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(result.status).toBe(403);
    expect((await result.json()).error.code).toBe('SCENARIO_HEADER_REQUIRED');
    expect(runScenario).not.toHaveBeenCalled();
  });

  it('rejects a disallowed Origin with the scenario header before execution', async () => {
    const result = await scenarioRequest('/api/scenarios/golden-settlement', {
      headers: { Origin: 'https://attacker.example' },
    });
    expect(result.status).toBe(403);
    expect((await result.json()).error.code).toBe('ORIGIN_REJECTED');
    expect(runScenario).not.toHaveBeenCalled();
  });

  it('allows a configured UI Origin with the scenario header through the mocked scenario path', async () => {
    const trace = traceFor('golden-settlement');
    runScenario.mockResolvedValue({ trace, execution: { scenario: 'golden-settlement', exitCode: 0 } });
    const origin = 'http://127.0.0.1:5173';
    const result = await scenarioRequest('/api/scenarios/golden-settlement', {
      headers: { Origin: origin },
    });
    expect(result.status).toBe(200);
    expect(result.headers.get('access-control-allow-origin')).toBe(origin);
    expect(runScenario).toHaveBeenCalledTimes(1);
    expect(runScenario).toHaveBeenCalledWith('golden-settlement');
    expect((await result.json()).trace).toEqual(trace);
  });

  it('serves public evidence as JSON, never the SPA fallback', async () => {
    const response = await fetch(`${base}/evidence/public-testnet.json`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    const data = await response.json() as { provenance: string };
    expect(data.provenance).toBe('PUBLIC_TESTNET');
  });

  it('returns a JSON 404 for missing evidence even when an SPA fallback exists', async () => {
    const fallback = await fetch(`${base}/`);
    expect(fallback.status).toBe(200);
    expect(await fallback.text()).toContain('Fixture SPA fallback');
    const missing = await fetch(`${base}/evidence/missing.json`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toContain('application/json');
    expect((await missing.json()).error.code).toBe('NOT_FOUND');
    expect(runScenario).not.toHaveBeenCalled();
  });


  it('uses a fixed executable and literal Bun spawn argument arrays', async () => {
    const argv = fixedScenarioArgv('golden-settlement');
    expect(argv).toEqual([
      '--scenario', 'golden-settlement', '--seed', '0xA17E',
      '--out', 'fixtures/trace-golden-settlement.json',
    ]);
    expect(argv.join(' ')).not.toMatch(/PRIVATE_KEY|RPC_URL|tar|curl|&&/);
  });
  it('can serve only the checked-in bundle, not invented fallback state', () => {
    const golden = traceFor('golden-settlement');
    expect(golden.scenario.provenance).toBe('AUTHORIZED_FIXTURE');
    expect(golden.canonical.testPath).toMatch(/test\/integration\/Interleavings\.t\.sol|AfterhoursLifecycle\.t\.sol/);
  });
});
