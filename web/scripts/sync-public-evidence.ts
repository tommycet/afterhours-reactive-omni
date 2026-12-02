import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const output = new URL('../public/evidence/public-testnet.json', import.meta.url);
const roles = ['origin', 'reactive', 'destination'] as const;


try {
  const [deployments, loop] = await Promise.all([
    Promise.all(roles.map(async (role) => JSON.parse(
      await readFile(new URL(`evidence/live/20261123/deployment-${role}.json`, root), 'utf8'),
    ))),
    JSON.parse(await readFile(new URL('evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json', root), 'utf8')),
  ]);
  const envelope = {
    schemaVersion: 1,
    provenance: 'PUBLIC_TESTNET',
    status: 'COMPLETE',
    deployments,
    loop,
  };
  await mkdir(new URL('../public/evidence/', import.meta.url), { recursive: true });
  await writeFile(output, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8');
  console.log(`Copied ${deployments.length} RPC-verified 2026-11-23 deployments and the accepted measured loop to ${fileURLToPath(output)}.`);
} catch (error) {
  console.error('PUBLIC EVIDENCE UNAVAILABLE. No demo or fixture substitute was written.');
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
