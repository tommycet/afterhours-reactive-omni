import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../../fixtures/golden-traces.json', import.meta.url));
const destination = fileURLToPath(new URL('../public/traces/golden-traces.json', import.meta.url));
const manifestPath = fileURLToPath(new URL('../public/traces/source.json', import.meta.url));

try {
  const bytes = await readFile(source);
  const parsed = JSON.parse(bytes.toString('utf8')) as unknown;
  const traces = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { traces?: unknown }).traces)
      ? (parsed as { traces: unknown[] }).traces
      : null;
  if (!traces || traces.length === 0) {
    throw new Error('Empty canonical trace bundle; no demo fixture will be substituted.');
  }
  const ids = traces.map((entry) => {
    if (!entry || typeof entry !== 'object') return null;
    const id = (entry as { scenario?: { id?: unknown } }).scenario?.id;
    return typeof id === 'string' ? id : null;
  });
  if (ids.some((id) => id === null) || new Set(ids).size !== traces.length) {
    throw new Error(`Canonical bundle must contain ${traces.length} distinct traces with scenario.id provenance. No demo fixtures are accepted.`);
  }
  await mkdir(new URL('../public/traces/', import.meta.url), { recursive: true });
  await writeFile(destination, bytes);
  await writeFile(
    manifestPath,
    `${JSON.stringify({
    source: 'fixtures/golden-traces.json',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    }, null, 2)}\n`,
  );
  console.log(`Copied ${ids.length} canonical traces byte-for-byte (${bytes.length} bytes) from ${source} to ${destination}.`);
} catch (error) {
  console.error('CANONICAL TRACES UNAVAILABLE. Generate fixtures with `bun harness/run.ts --all --seed 0xA17E`.');
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
