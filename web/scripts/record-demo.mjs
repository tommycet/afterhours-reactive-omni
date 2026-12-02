import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const work = process.env.DEMO_WORK_DIR || '/root/.hermes/cache/scratch/afterhours-demo-recorder';
const frames = path.join(work, 'frames');
const output = process.env.DEMO_OUTPUT || path.join(root, 'web/public/demo/afterhours-demo-updated.mp4');
const manifestPath = process.env.DEMO_MANIFEST || path.join(root, 'evidence/demo/recording-manifest-updated.json');
const sourceArtifact = path.join(root, 'evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json');
const captureOnly = process.argv.includes('--capture-only');
const captureUi = process.argv.includes('--capture-ui');
const keepFrames = process.argv.includes('--keep-frames');
const port = Number(process.env.DEMO_PORT || 4193);
const baseUrl = process.env.DEMO_URL || `http://127.0.0.1:${port}`;
let server;

const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
};
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const runMedia = (command, args) => new Promise((resolve, reject) => {
  const process = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let error = '';
  process.stderr.on('data', (data) => { error = (error + data).slice(-8000); });
  process.on('error', reject);
  process.on('close', (code, signal) => code === 0 ? resolve() : reject(new Error(`${command} failed (${signal ?? code}): ${error}`)));
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

async function captureApp(page) {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="public-evidence-ready"]').waitFor();
  await page.getByTestId('recorded-proof-ready').waitFor();
  await page.getByTestId('ack-return-proof').waitFor({ state: 'attached' });
  await page.addStyleTag({ content: '* { cursor: none !important; }' });
  const shot = async (name) => {
    await settle();
    await page.screenshot({ path: path.join(frames, name) });
    console.log(`captured ${name}`);
  };
  const reveal = async (selector, block = 'center') => {
    const target = page.locator(selector).first();
    await target.waitFor();
    await target.evaluate((element, position) => element.scrollIntoView({ block: position, inline: 'nearest' }), block);
    if (block === 'start') await page.evaluate(() => window.scrollBy(0, -88));
    await settle();
  };

  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('02-hero.png');
  if (captureOnly) return;
  await page.locator('.continuity-map').scrollIntoViewIfNeeded();
  await shot('overview-diagram.png');
  await reveal('[data-testid="recovery-mechanism"]', 'start');
  await shot('recovery-drawing.png');

  await page.getByTestId('recorded-replay-ready').waitFor();
  for (let step = 0; step < 4; step += 1) {
    await page.locator('.replay-selector button').nth(step).click();
    await reveal('#replay-stage');
    await shot(`replay-${step + 1}.png`);
  }
  const lab = page.locator('#failure-lab');
  await lab.getByTestId('failure-lab-ready').waitFor();
  const guide = lab.getByTestId('recovery-guide');
  await guide.getByRole('button', { name: 'View the recovery proof', exact: true }).click();
  const checkpointShot = async (label, file) => {
    await guide.getByRole('button', { name: label, exact: true }).click();
    await reveal('[data-testid="recovery-guide"]', 'start');
    await shot(file);
  };
  await checkpointShot('1 · Settlement shortfall', 'lab-shortfall.png');
  await checkpointShot('2 · Partial payment', 'lab-partial-debt.png');
  await checkpointShot('3 · Debt cleared', 'lab-margin-held.png');
  await checkpointShot('6 · Open requested', 'lab-ready-request.png');
  await checkpointShot('7 · Destination accepted', 'lab-recovered.png');
  await page.locator('#paired-scheduled-proof details > summary').click();
  await reveal('[data-testid="paired-scheduled-stage-2"]');
  await shot('04-close-receipts.png');
  await reveal('[data-testid="paired-scheduled-stage-5"]');
  await shot('05-open-receipts.png');
  await reveal('#paired-scheduled-proof .loop-note');
  await shot('09-measurement.png');
  await reveal('#paired-scheduled-proof .session-receipts');
  await shot('10-paired-orders.png');
  await reveal('[data-testid="ack-return-proof"]');
  await shot('ack-return.png');

  await page.locator('#public-evidence .evidence-technical > summary').click();
  await page.locator('#session-tab-5').click();
  await page.locator('#session-panel [data-testid="public-evidence-ready"]').waitFor();
  await reveal('#session-panel .session-console');
  await shot('07-open5-evidence.png');

  await page.locator('#session-tab-4').click();
  await page.locator('#session-panel [data-testid="public-evidence-ready"]').waitFor();
  await reveal('#session-panel .session-console');
  await shot('11-close4-evidence.png');

  await page.locator('#order-lab > summary').click();
  await reveal('#order-lab', 'start');
  await shot('12-order-lab.png');
  await reveal('#order-lab .payload-panel', 'start');
  await shot('13-payload.png');

  await page.locator('#session-tab-2').click();
  await page.locator('#session-panel [data-testid="public-evidence-ready"]').waitFor();
  await reveal('#session-panel .session-console');
  await shot('15-historical-deficit.png');
  await page.locator('#rail > summary').click();
  await reveal('#rail .loop-note');
  await shot('16-historical-loop.png');
}

async function captureCard(page, file, kicker, title, lines) {
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;width:1280px;height:720px;background:#f8f9f6;color:#202620;font-family:Inter,Arial,sans-serif;padding:62px 72px;display:flex;flex-direction:column;justify-content:space-between}
    header{display:flex;justify-content:space-between;align-items:center;color:#a7381b;font:700 15px/1.2 monospace;letter-spacing:2px}header span:last-child{color:#626b62}
    main{max-width:1100px}h1{font-size:52px;line-height:1.06;letter-spacing:-2px;margin:18px 0 28px;max-width:1080px}ul{list-style:none;padding:0;margin:0;display:grid;gap:13px}li{font-size:25px;line-height:1.3;color:#43543e;padding-left:25px;position:relative}li:before{content:'→';position:absolute;left:0;color:#a7381b}
    footer{border-top:1px solid #dce2da;padding-top:18px;color:#626b62;font:14px monospace;letter-spacing:1px;display:flex;justify-content:space-between}.tag{color:#ffffff;background:#a7381b;padding:6px 9px;font-weight:700}
  </style></head><body><header><span>AFTERHOURS / EVERY SECOND COUNTS</span><span>LOCAL MECHANISM · HISTORICAL PUBLIC PROOF</span></header><main><div style="color:#a7381b;font:700 16px monospace;letter-spacing:2px">${kicker}</div><h1>${title}</h1><ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul></main><footer><span>READ-ONLY EVIDENCE · LOCAL BUILDER · NO WALLET</span><span class="tag">SAFE ≠ FINALIZED</span></footer></body></html>`);
  await page.screenshot({ path: path.join(frames, file) });
  console.log(`captured ${file}`);
}

const cards = [
  ['01-intro.png', 'CROSS-CHAIN SESSION HANDOFF', 'A close request is not a settled book.', ['A close receipt preserves history; fresh readiness controls the next request.', 'An uncovered deficit or missing fresh margin keeps the next round closed.', 'Inspect the local readiness mechanism, then historical public-testnet proof.']],
  ['03-six.png', 'ACCEPTED CLOSE-4 → OPEN-5', 'Six receipts. Three chains. One explicit lineage.', ['Close 4: origin → Reactive request → destination acknowledgement.', 'Open 5: origin → Reactive request → destination acknowledgement.', 'Every hash links to a public testnet explorer.']],
  ['06-lineage.png', 'EXACT PARENT CONTINUITY', 'Origin lineage and destination enforcement are distinct.', ['Historical public proof: the origin names the close; the verifier checks equality.', 'The deployed historical route gates on the prior close ACK and zero deficit.', 'Unichain checks session, round, basis, solvency and margin.']],
  ['08-accounting.png', 'CONSERVED ACCOUNTING', '50e18 + 50e18 = 100e18 + 0.', ['Long claim 50e18 · short claim 50e18.', 'Accounted escrow and book collateral: 100e18.', 'Fee 0 · outstanding deficit 0 · assertAccounting passed.']],
  ['14-refusal.png', 'HISTORICAL FAILURE PATH / SESSION 2', 'A deficit pauses the loop instead of being hidden.', ['Early close at 205 left a 5e18 outstanding deficit.', 'The book entered PAUSED_INSOLVENT.', 'Coverage and explicit resume are separate from the accepted proof.']],
  ['17-scope.png', 'SCOPE / WHAT THIS DEMONSTRATES', 'Reactive performs the cross-chain coordination.', ['Exact emitter, topic and instrument subscription.', 'Bounded callbacks requested inside react().', 'Destination acknowledgement—not request emission—gates continuity.']],
  ['18-limits.png', 'MEASUREMENT / LIMITATIONS', '382 seconds against an explicit 600-second rehearsal envelope.', ['Includes 376 seconds of operator work; not a latency SLA.', 'Independent-chain block headers at one-second granularity.', 'Post-run RPC-safe observation; no runtime finality gate.']],
  ['19-close.png', 'AFTERHOURS', 'An inspectable financial handoff, not a new messaging primitive.', ['IBC, Pact and Bell bound generic acknowledgement novelty.', 'A durable keeper could implement the same workflow; demand is unvalidated.', 'Public source and BUIDL publication remain separate submission steps.']],
];

// A captioned evidence walkthrough made from actual production UI captures.
// Four replay checkpoints are in the encoded timeline, not just the capture folder.
const slides = [
  ['01-intro.png', 7], ['02-hero.png', 7], ['recovery-drawing.png', 7],
  ['lab-shortfall.png', 8], ['lab-partial-debt.png', 8],
  ['lab-margin-held.png', 9], ['lab-ready-request.png', 9], ['lab-recovered.png', 8],
  ['replay-1.png', 7], ['replay-2.png', 7], ['replay-3.png', 7], ['replay-4.png', 8],
  ['04-close-receipts.png', 7], ['05-open-receipts.png', 7], ['ack-return.png', 8],
  ['06-lineage.png', 8], ['08-accounting.png', 7], ['09-measurement.png', 8],
  ['12-order-lab.png', 6], ['13-payload.png', 4],
  ['18-limits.png', 9], ['19-close.png', 7],
];
// The payload and order-lab frames share a ten-second local-builder segment.
const expectedDuration = slides.reduce((sum, [, duration]) => sum + duration, 0);
if (expectedDuration >= 180) throw new Error('Demo timeline must be shorter than 180 seconds.');

try {
  await rm(work, { recursive: true, force: true });
  await mkdir(frames, { recursive: true });
  await mkdir(path.dirname(output), { recursive: true });
  await mkdir(path.dirname(manifestPath), { recursive: true });
  if (!process.env.DEMO_URL) {
    server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', path.join(root, 'web/dist')], { stdio: 'ignore' });
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try { if ((await fetch(baseUrl)).ok) break; } catch {}
      if (attempt === 49) throw new Error('Local demo preview did not start');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const app = await context.newPage();
    await captureApp(app);
    if (!captureOnly && !captureUi) {
      const cardPage = await context.newPage();
      await cardPage.setViewportSize({ width: 1280, height: 720 });
      for (const [file, kicker, title, lines] of cards) await captureCard(cardPage, file, kicker, title, lines);
      const concat = [...slides.map(([file, duration]) => `file '${path.join(frames, file)}'\nduration ${duration}`), `file '${path.join(frames, slides.at(-1)[0])}'`].join('\n');
      await writeFile(path.join(work, 'slides.txt'), concat);
      await runMedia('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(work, 'slides.txt'), '-t', String(expectedDuration), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-threads', '2', '-preset', 'fast', '-crf', '19', '-movflags', '+faststart', output]);
      const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt', '-show_entries', 'format=duration,size', '-of', 'json', output]));
      await runMedia('ffmpeg', ['-v', 'error', '-i', output, '-f', 'null', '-']);
      const bytes = await readFile(output);
      const source = await readFile(sourceArtifact);
      const uiSources = ['web/src/App.tsx', 'web/src/styles.css', 'web/src/components/FailureLab.tsx', 'web/src/components/FailureLab.css', 'web/src/lib/recoveryProof.ts', 'web/src/api/traces.ts', 'web/src/components/ContinuityDiagram.tsx', 'web/src/components/RecoveryMechanism.tsx', 'web/src/components/RecoveryMechanism.css', 'web/src/components/RecordedReplay.tsx', 'web/src/components/RecordedEvidence.tsx', 'web/src/components/AckReturnEvidence.tsx', 'web/src/api/recordedEvidence.ts', 'web/src/api/publicEvidence.ts', 'web/scripts/record-demo.mjs'];
      const sourceFiles = Object.fromEntries(await Promise.all(uiSources.map(async (file) => [file, sha256(await readFile(path.join(root, file)))])));
      const sourceArtifacts = Object.fromEntries(await Promise.all(['web/public/traces/golden-traces.json', 'web/public/traces/source.json', 'web/public/evidence/public-testnet.json', 'web/public/evidence/ack-return.json', 'web/public/evidence/pair-4-result.json', 'web/public/evidence/execution-report.md'].map(async (file) => [file, sha256(await readFile(path.join(root, file)))])));
      const duration = Number(probe.format.duration);
      if (duration >= 180 || Math.abs(duration - expectedDuration) > 0.05) throw new Error(`Unexpected encoded duration ${duration}`);
      const previousManifest = await readFile(manifestPath, 'utf8').then(JSON.parse).catch(() => null);
      const manifest = {
        schemaVersion: 1,
        recordingType: 'captioned production-UI evidence walkthrough; no audio or new transactions',
        sourceFiles,
        sourceArtifacts,
        sourceArtifact: path.relative(root, sourceArtifact),
        sourceSha256: sha256(source),
        output: path.relative(root, output),
        outputSha256: sha256(bytes),
        outputBytes: bytes.length,
        durationSeconds: Number(probe.format.duration),
        targetDurationSeconds: expectedDuration,
        codec: probe.streams[0].codec_name,
        pixelFormat: probe.streams[0].pix_fmt,
        width: probe.streams[0].width,
        height: probe.streams[0].height,
        frameRate: 30,
        audio: false,
        browser: `Chromium ${browser.version()}`,
        viewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
        baseUrl: 'local static production build',
        captureLayout: 'Unmodified production layout; content-heavy sections expand intrinsically without viewport overflow.',
        slides: slides.map(([file, durationSeconds]) => ({ file, durationSeconds })),
        verification: { ffprobe: true, fullDecode: true, under180Seconds: Number(probe.format.duration) < 180 },
        reproduce: ['bun run build', 'node web/scripts/record-demo.mjs'],
        publishPath: 'demo/afterhours-demo-updated.mp4',
        publicationStatus: 'LOCAL_ONLY_NOT_PUBLISHED',
      };
      if (previousManifest?.outputSha256 === manifest.outputSha256 && previousManifest.publicUrl) {
        manifest.publicUrl = previousManifest.publicUrl;
        manifest.publicVerification = previousManifest.publicVerification;
      }
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      console.log(JSON.stringify({ output, manifestPath, duration: manifest.durationSeconds, bytes: bytes.length, sha256: manifest.outputSha256 }, null, 2));
    }
  } finally {
    await browser.close();
  }
} finally {
  server?.kill('SIGTERM');
  if (!captureOnly && !captureUi && !keepFrames) await rm(work, { recursive: true, force: true });
}
