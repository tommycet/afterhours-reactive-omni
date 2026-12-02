#!/usr/bin/env bun
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { createServer, type ServerResponse } from 'node:http';
import { SCENARIO_ALLOWLIST, type ScenarioId } from '../web/src/lib/scenarios';

export const REPO_ROOT = process.cwd();
export const HARNESS_SEED = '0xA17E';
export const ALLOWLIST_VERSION = '1';
export const MAX_HARNESS_OUTPUT = 8 * 1024 * 1024;

const ALLOWLIST = new Set<string>(SCENARIO_ALLOWLIST);
const SCENARIO_PATH = /^\/api\/scenarios\/([a-z0-9-]+)$/;
const LOOPBACK_HOST = '127.0.0.1';
const ALLOWED_UI_ORIGINS: Record<string, true> = {
  'http://127.0.0.1:4173': true,
  'http://localhost:4173': true,
  'http://127.0.0.1:5173': true,
  'http://localhost:5173': true,
};
const META_FILES = new Set(['index.html', 'traces/golden-traces.json', 'traces/source.json']);
const SPA_PATH = /^\/((?!assets\/)[A-Za-z0-9._~!$&'()+,=@%-]+\/?)*$/;
const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type ScenarioFile = { readonly path: string; readonly absolute: string };
let scenarioFileCounter = 0;

export function fixedScenarioFile(id: ScenarioId): ScenarioFile {
  return {
    path: `fixtures/trace-${id}.json`,
    absolute: resolve(REPO_ROOT, `fixtures/trace-${id}.json`),
  };
}

export function fixedScenarioArgv(id: ScenarioId, out: ScenarioFile = fixedScenarioFile(id)): string[] {
  return [
    '--scenario', id,
    '--seed', HARNESS_SEED,
    '--out', out.path,
  ];
}

export function decodeScenarioRequest(request: { method?: string; url?: string }): ScenarioId {
  if (request.method !== 'POST') {
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Scenario execution requires POST with no body or parameters.');
  }
  let url: URL;
  try {
    url = new URL(request.url ?? '', 'http://localhost');
  } catch {
    throw new ApiError(400, 'INVALID_PATH', 'Malformed scenario path.');
  }
  if (url.search || request.url?.includes('?')) {
    throw new ApiError(400, 'QUERY_REJECTED', 'Scenario execution accepts no query parameters, path overrides, or seed overrides.');
  }
  // URL parsing can throw for malformed percent escapes, but pathname is always checked
  // against the literal path grammar FIRST so "/%2e%2e" and "/../" never reach parse routing.
  const parsed = new URL(request.url ?? '', 'http://localhost');
  let pathname: string;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    throw new ApiError(400, 'INVALID_PATH', 'Percent-encoded path traversal is not accepted.');
  }
  if (pathname !== parsed.pathname || pathname.includes('\\') || pathname.includes('\0')) {
    throw new ApiError(400, 'ENCODED_PATH_REJECTED', 'Only literal scenario ids are accepted.');
  }
  // Reject dot segments explicitly before URL normalization removes them.
  const rawPath = request.url ?? '';
  if (/(?:^|\/)\.\.?(?:\/|%|$)/.test(rawPath) || rawPath.includes('%') || rawPath.includes('#')) {
    throw new ApiError(400, 'TRAVERSAL_REJECTED', 'No encoded, parameterized, or traversal paths are accepted.');
  }
  if (/^\/{2}/.test(rawPath) || /[\u007f\u0000]/.test(rawPath)) {
    throw new ApiError(400, 'INVALID_PATH', 'Malformed scenario path.');
  }
  const match = SCENARIO_PATH.exec(parsed.pathname);
  if (!match?.[1] || !ALLOWLIST.has(match[1])) {
    throw new ApiError(404, 'INVALID_SCENARIO', `Scenario "${match?.[1] ?? parsed.pathname}" is not in the fixed harness allowlist.`);
  }
  return match[1] as ScenarioId;
}

function assertHttpVisibleResponse(response: ServerResponse): void {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  response.setHeader('Cache-Control', 'no-store');
}

function jsonResponse(response: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  assertHttpVisibleResponse(response);
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Content-Length', Buffer.byteLength(body));
  response.end(body);
}

export async function readCanonicalTrace(file: ScenarioFile, expectedId: string, signal?: AbortSignal): Promise<{ trace: unknown; raw: Buffer }> {
  let raw: Buffer;
  try {
    raw = await readFile(file.absolute, { signal });
  } catch {
    throw new ApiError(502, 'INVALID_HARNESS_OUTPUT', 'The requested canonical trace was not persisted. No fallback fixture is returned.');
  }
  let unknownPayload: unknown;
  try {
    unknownPayload = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new ApiError(502, 'INVALID_HARNESS_OUTPUT', 'The harness output is not valid JSON. No fallback fixture is returned.');
  }
  const canonicalPath = resolve(REPO_ROOT, 'fixtures/golden-traces.json');
  let bundleMatches = false;
  try {
    bundleMatches = (await readFile(canonicalPath, 'utf8')) === raw.toString('utf8');
  } catch { /* rejected below when array count is invalid */ }
  void bundleMatches;
  const array = Array.isArray(unknownPayload)
    ? unknownPayload
    : unknownPayload && typeof unknownPayload === 'object' && Array.isArray((unknownPayload as Record<string, unknown>).traces)
      ? (unknownPayload as Record<string, unknown>).traces as unknown[]
      : null;
  if (!array) {
    throw new ApiError(502, 'INVALID_HARNESS_OUTPUT', 'The harness did not produce a canonical trace array.');
  }
  const traces = array.filter((entry) => {
    const candidate = entry && typeof entry === 'object' && !Array.isArray(entry)
      ? (entry as { scenario?: { id?: unknown } }).scenario?.id
      : undefined;
    return candidate === expectedId;
  });
  if (traces.length !== 1) {
    throw new ApiError(502, 'INVALID_HARNESS_OUTPUT', `Expected exactly one trace for "${expectedId}"; found ${traces.length}.`);
  }
  return { trace: traces[0], raw };
}

export async function executeCanonicalScenario(id: ScenarioId, signal?: AbortSignal): Promise<{ trace: unknown; execution: Record<string, unknown> }> {
  const file = fixedScenarioFile(id);
  await mkdir(resolve(REPO_ROOT, 'fixtures'), { recursive: true });
  const argv = fixedScenarioArgv(id, file);
  scenarioFileCounter += 1;
  const requestId = `${process.pid}-${scenarioFileCounter}`;
  // Validate that the fixed file is inside the repo at invocation time too.
  if (relative(REPO_ROOT, file.absolute).split(sep).includes('..') || isAbsolute(relative(REPO_ROOT, file.absolute))) {
    throw new ApiError(500, 'INVALID_FIXED_CONFIG', 'Fixed scenario output path escapes the repository.');
  }
  try {
    await rm(file.absolute, { force: false });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const startedAt = new Date().toISOString();
  const started = performance.now();
  let child: Bun.Subprocess<'ignore', 'pipe', 'pipe'>;
  try {
    child = Bun.spawn(['bun', 'harness/run.ts', ...argv], {
      cwd: REPO_ROOT,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        PATH: process.env.PATH ?? '',
        FOUNDRY_DISABLE_NIGHTLY_WARNING: '1',
      },
      signal,
    });
  } catch {
    throw new ApiError(503, 'HARNESS_UNAVAILABLE', 'Bun could not start the fixed harness. Run the server in the repository with Bun and Foundry available.');
  }
  const outputLimit = MAX_HARNESS_OUTPUT + 1;
  let stdout = '';
  let stderr = '';
  async function capture(stream: ReadableStream<Uint8Array>, which: 'stdout' | 'stderr'): Promise<void> {
    const decoder = new TextDecoder();
    const reader = stream.getReader();
    let text = '';
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) { text += decoder.decode(); break; }
      text += decoder.decode(chunk.value, { stream: true });
      if (text.length > outputLimit) {
        try { await child.kill(); } finally {
          throw new ApiError(502, 'HARNESS_OUTPUT_LIMIT', 'Fixed harness output exceeded the safety limit; no trace was accepted.');
        }
      }
    }
    if (which === 'stdout') stdout = text; else stderr = text;
  }
  let exitCode: number | null;
  try {
    const streams = Promise.all([capture(child.stdout, 'stdout'), capture(child.stderr, 'stderr')]);
    if (signal?.aborted) {
      await child.kill();
      throw new ApiError(499, 'REQUEST_ABORTED', 'Request was aborted before the trace was accepted.');
    }
    exitCode = await child.exited;
    await streams;
  } catch (error) {
    try { await child.kill(); } catch { /* already dead */ }
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'HARNESS_FAILED', 'Fixed harness failed before it produced an accepted trace.');
  }
  const finishedAt = new Date().toISOString();
  const durationMs = Math.round(performance.now() - started);
  if (exitCode !== 0) {
    throw new ApiError(500, 'CANONICAL_FAILURE', `Fixed harness failed (exit ${exitCode ?? 'unknown'}): ${stderr.trim().slice(-4000)}`);
  }
  let persisted: boolean;
  try { persisted = (await stat(file.absolute)).isFile(); } catch { persisted = false; }
  if (!persisted) {
    throw new ApiError(502, 'MISSING_CANONICAL_OUTPUT', 'Harness exited zero but did not persist the requested canonical trace. No stdout demo trace is substituted.');
  }
  const { trace } = await readCanonicalTrace(file, id, signal);
  return {
    trace,
    execution: {
      scenario: id,
      seed: HARNESS_SEED,
      argv: ['bun', 'harness/run.ts', ...argv],
      exitCode,
      durationMs,
      startedAt,
      finishedAt,
      canonicalTracePath: file.path,
      harnessMessage: stdout.trim().slice(-400) || null,
      requestId,
    },
  };
}

type Running = ReturnType<typeof executeCanonicalScenario>;
const runningScenarios = new Map<ScenarioId, Running>();

async function soleFlight(id: ScenarioId, signal?: AbortSignal) {
  const previous = runningScenarios.get(id);
  if (previous) return previous;
  const next = executeCanonicalScenario(id, signal).finally(() => runningScenarios.delete(id));
  runningScenarios.set(id, next);
  return next;
}

async function assertNoBody(request: IncomingMessage): Promise<void> {
  const length = Number(request.headers['content-length'] ?? 0);
  if (request.headers['transfer-encoding'] || length > 0) {
    request.resume();
    throw new ApiError(400, 'BODY_REJECTED', 'Scenario execution accepts no body, private key, RPC endpoint, or mutable parameters.');
  }
  for await (const chunk of request) {
    const bytes = typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.byteLength;
    if (bytes > 0) {
      throw new ApiError(400, 'body_rejected', 'Scenario execution accepts no body.');
    }
  }
}

type ScenarioResult = { trace: unknown; execution: Record<string, unknown> };

function assertScenarioExecutionRequest(request: IncomingMessage, response: ServerResponse): void {
  const expectedHost = `${LOOPBACK_HOST}:${request.socket.localPort}`;
  if (request.headers.host !== expectedHost) {
    throw new ApiError(403, 'HOST_REJECTED', 'Scenario execution requires the configured loopback Host header.');
  }
  const origin = request.headers.origin;
  if (origin !== undefined) {
    if (!ALLOWED_UI_ORIGINS[origin] && origin !== `http://${expectedHost}`) {
      throw new ApiError(403, 'ORIGIN_REJECTED', 'Scenario execution Origin is not an allowed loopback UI.');
    }
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
  }
  if (request.headers['x-afterhours-scenario'] !== '1') {
    throw new ApiError(403, 'SCENARIO_HEADER_REQUIRED', 'Scenario execution requires X-Afterhours-Scenario: 1.');
  }
}

async function serveStatic(url: string, response: ServerResponse, root = REPO_ROOT): Promise<void> {
  let parsed: URL;
  try { parsed = new URL(url, 'http://localhost'); } catch {
    throw new ApiError(400, 'INVALID_PATH', 'Malformed static path.');
  }
  if (parsed.pathname.includes('%') || parsed.pathname.includes('\\') || parsed.pathname.includes('\0')) {
    throw new ApiError(400, 'INVALID_PATH', 'Encoded static path is not accepted.');
  }
  if (/(?:^|\/)\.\.?(?:\/|$)/.test(parsed.pathname)) {
    throw new ApiError(400, 'TRAVERSAL_REJECTED', 'Static paths cannot traverse outside the distribution.');
  }
  let name: string;
  const pathname = parsed.pathname;
  if (pathname === '/' || pathname === '/index.html') {
    name = 'index.html';
  } else if (metaOrAssetName(pathname)) {
    name = pathname.slice(1);
  } else if (pathname.endsWith('/') || SPA_PATH.test(parsed.pathname)) {
    name = 'index.html';
  } else {
    throw new ApiError(404, 'NOT_FOUND', 'This path is not in the static distribution.');
  }
  const file = resolve(root, name);
  const rel = relative(root, file);
  if (rel === '' || rel.split(sep).includes('..') || isAbsolute(rel)) {
    throw new ApiError(403, 'PATH_PREFIX_REJECTED', 'Static file path escapes the distribution.');
  }
  const bytes = await readFile(file).catch(() => null);
  if (!bytes) {
    if (name !== 'index.html') {
      throw new ApiError(404, 'NOT_FOUND', 'This asset is not in the static distribution. Regenerate traces and build first.');
    }
    throw new ApiError(
      503,
      'DIST_NOT_BUILT',
      'Build first: bun run sync-traces && vite build. Serve the resulting web/dist artifact; no unbuilt pages are substituted.',
    );
  }
  const extension = file.slice(file.lastIndexOf('.'));
  assertHttpVisibleResponse(response);
  if (name === 'index.html' || name.startsWith('evidence/') || name.startsWith('traces/')) {
    response.setHeader('Cache-Control', 'no-cache');
  } else response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  response.setHeader('Content-Type', CONTENT_TYPES[extension] ?? 'application/octet-stream');
  response.setHeader('Content-Length', bytes.length);
  response.end(bytes);
}

function metaOrAssetName(pathname: string): boolean {
  if (pathname.startsWith('/')) {
    const trimmed = pathname.slice(1);
    if (META_FILES.has(trimmed)) return true;
    if (/^evidence\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/.test(trimmed)) return true;
    if (/^taste\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(trimmed)) return true;
    return /^assets\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmed);
  }
  return false;
}

export function createTraceServer(root = REPO_ROOT, runScenario: (id: ScenarioId) => Promise<ScenarioResult> = soleFlight): ReturnType<typeof createServer> {
  return createServer(async (request, response) => {
    try {
      const rawUrl = request.url ?? '/';
      let pathname: string;
      try { pathname = new URL(rawUrl, 'http://localhost').pathname; } catch {
        throw new ApiError(400, 'INVALID_PATH', 'Malformed request path.');
      }
      if (rawUrl.length > 512 || pathname.includes('%')) {
        throw new ApiError(400, 'ENCODED_PATH_REJECTED', 'Encoded paths and long URLs are not accepted.');
      }
      if (request.method !== 'GET' && request.method !== 'POST') {
        response.setHeader('Allow', 'GET, POST');
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Only read-only GET and bodyless scenario POST are available.');
      }
      if (pathname === '/api/health') {
        if (rawUrl.includes('?') || rawUrl.includes('#')) {
          throw new ApiError(400, 'QUERY_REJECTED', 'Health has no parameters.');
        }
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET');
          throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Health is read-only GET.');
        }
        jsonResponse(response, 200, {
          service: 'afterhours-trace-server',
          scenarios: [...SCENARIO_ALLOWLIST],
          allowlistVersion: ALLOWLIST_VERSION,
          policy: 'LOOPBACK_ONLY_READ_WRITE_SEPARATE',
          mutation: false,
        });
        return;
      }
      if (pathname.startsWith('/api/')) {
        if (request.method === 'POST') assertScenarioExecutionRequest(request, response);
        const scenario = decodeScenarioRequest(request);
        await assertNoBody(request);
        if (response.destroyed || response.writableEnded) return;
        const result = await runScenario(scenario);
        if (response.destroyed || response.writableEnded) return;
        jsonResponse(response, 200, { trace: result.trace, execution: result.execution });
        return;
      }
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Static evidence is read-only.');
      }
      await serveStatic(rawUrl, response, resolve(root, 'web/dist'));
    } catch (error) {
      if (response.destroyed || response.writableEnded) return;
      if (error instanceof ApiError) {
        jsonResponse(response, error.status === 499 ? 499 : error.status, {
          error: { code: error.code, message: error.message },
        });
        return;
      }
      console.error('Trace server request failed:', error instanceof Error ? error.message : String(error));
      jsonResponse(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'Request failed. No state inferred.' } });
    }
  });
}

if (import.meta.main) {
  const port = Number(Bun.env.PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  const server = createTraceServer();
  server.listen(port, LOOPBACK_HOST, () => {
    console.log('AFTERHOURS read-only explorer / fixed canonical harness');
    console.log(`http://127.0.0.1:${port}`);
    console.log('Loopback-only. No private keys, RPC overrides, request body, or public state mutation.');
    console.log(`Allowed scenarios: ${SCENARIO_ALLOWLIST.join(', ')}`);
  });
}
