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
  await checkpointShot('1 · Money is missing', 'lab-shortfall.png');
  await checkpointShot('2 · Partial payment', 'lab-partial-debt.png');
  await checkpointShot('3 · Debt cleared', 'lab-margin-held.png');
  await checkpointShot('6 · Open requested', 'lab-ready-request.png');
  await checkpointShot('7 · Trading resumes', 'lab-recovered.png');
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
  ['01-intro.png', 'FINISH ONE ROUND. THEN START THE NEXT.', 'Asking to close is not the same as finishing.', ['The closing receipt keeps the original result.', 'Pay the debt and check both traders have money for the next round.', 'Then ask to reopen, and wait for the trading book to confirm.']],
  ['03-six.png', 'RECORDED ROUND 4 → ROUND 5', 'Six transaction records across three test networks.', ['Close 4: Base announcement → Reactive request → Unichain confirmation.', 'Open 5: Base announcement → Reactive request → Unichain confirmation.', 'Each record links to a public transaction explorer.']],
  ['06-lineage.png', 'LINKING THE TWO ROUNDS', 'Round 5 points to the exact close of round 4.', ['The saved source records link the rounds; our record checker checks that link.', 'The historical public version waits for a closing confirmation and no unpaid debt.', 'Unichain separately checks the round, price, unpaid debt and available funds.']],
  ['08-accounting.png', 'CHECK THE BALANCES', '50 MockUSD + 50 MockUSD = 100 MockUSD held.', ['Each trader is owed 50 MockUSD.', 'The book holds all 100 MockUSD needed.', 'No fee and no unpaid debt. These are test tokens.']],
  ['14-refusal.png', 'EARLIER TEST / ROUND 2', 'Unpaid debt pauses trading.', ['An early close at a price of 205 left 5 MockUSD unpaid.', 'Trading paused instead of hiding the missing money.', 'Paying the debt and asking to restart were separate steps.']],
  ['17-scope.png', 'WHAT REACTIVE DOES', 'Carry the instruction. Wait for the result.', ['Watch the specified contract and event.', 'Ask the trading book on another network to act.', 'Wait for a closing confirmation before the next round can open.']],
  ['18-limits.png', 'WHAT THE TIMING SHOWS', 'One recorded handoff took 382 seconds.', ['376 seconds were manual work between closing and opening announcements.', 'Times come from the networks’ block timestamps.', 'One run is not a speed guarantee. The recorded confirmations were not yet final.']],
  ['19-close.png', 'AFTERHOURS', 'Finish the old round. Then start the next.', ['Explore the recovery example, then inspect the recorded tests.', 'Current recovery code is locally tested; public receipts show an earlier version.', 'Source: github.com/tommycet/afterhours-reactive-omni. No hackathon submission sent.']],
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
