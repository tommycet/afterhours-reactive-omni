import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type ProviderReading = {
  reserveWei: string;
  outstandingDebtWei: string;
  blockNumber: string;
  finality: string;
};

type PublicArtifact = {
  loop: {
    events: {
      close: {
        origin: { txHash: string };
        reactive: { txHash: string };
        callback: { txHash: string };
      };
      open: {
        origin: { txHash: string };
        reactive: { txHash: string };
        callback: { txHash: string };
      };
    };
    deltas: { closeOriginToReactive: { seconds: string } };
    reserves: { react: ProviderReading; callback: ProviderReading };
  };
};

const historicalArtifact = JSON.parse(await readFile(
  new URL('../../research/iteration-9/timing-observation.json', import.meta.url),
  'utf8',
)) as PublicArtifact['loop'];

const EXPLORERS = {
  origin: 'https://sepolia.basescan.org',
  reactive: 'https://lasna.reactscan.net',
  destination: 'https://sepolia.uniscan.xyz',
} as const;

async function readPublicArtifact(page: Page): Promise<PublicArtifact> {
  const response = await page.request.get('/evidence/public-testnet.json');
  expect(response.ok()).toBe(true);
  return await response.json() as PublicArtifact;
}

async function expectReceipt(
  page: Page,
  session: number,
  index: number,
  role: keyof typeof EXPLORERS,
  hash: string,
) {
  const receipt = page.getByTestId(`session-receipt-${session}-${index}`);
  await expect(receipt).toBeVisible();
  await expect(receipt).toHaveAttribute('href', `${EXPLORERS[role]}/tx/${hash}`);
}

async function expectProviderReadings(page: Page, artifact: PublicArtifact) {
  const disclosure = page.locator('details.provider-disclosure').filter({
    has: page.getByText('Provider reserve and debt readings', { exact: true }),
  });
  await expect(disclosure).toHaveCount(1);
  if (await disclosure.getAttribute('open') === null) {
    await disclosure.locator('summary').click();
  }
  await expect(disclosure).toHaveAttribute('open', '');

  for (const [role, reading] of [
    ['reactive', artifact.loop.reserves.react],
    ['destination', artifact.loop.reserves.callback],
  ] as const) {
    const panel = page.getByTestId(`provider-reserve-${role}`);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(`${reading.reserveWei} wei`);
    await expect(panel).toContainText(`${reading.outstandingDebtWei} wei`);
    await expect(panel).toContainText(`Block ${reading.blockNumber} · ${reading.finality}`);
  }
}

async function expectStableHeroReceipt(page: Page, id: 'hero-close-4' | 'hero-open-5') {
  const receipt = page.getByTestId(id);
  await expect(receipt).toBeVisible();
  expect(await receipt.getAttribute('hidden')).toBeNull();
  expect(await receipt.getAttribute('inert')).toBeNull();
  await expect(receipt).not.toHaveAttribute('aria-hidden', 'true');
  await expect.poll(() => receipt.evaluate((element) => Number.parseFloat(getComputedStyle(element).opacity))).toBeGreaterThan(0);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
}

const MAIN_SECTION_IDS = [
  'top',
  'demo',
  'failure-lab',
  'paired-scheduled-proof',
  'evidence',
  'protocol',
  'deployments',
] as const;

async function expectAllSectionBounds(page: Page) {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 820, height: 1180 },
    { width: 768, height: 1024 },
    { width: 391, height: 844 },
    { width: 390, height: 844 },
    { width: 320, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate((ids) => {
      const failures: string[] = [];
      if (document.documentElement.scrollWidth > window.innerWidth + 1) {
        failures.push(`document: ${document.documentElement.scrollWidth}px wide at ${window.innerWidth}px`);
      }
      const regions = [
        ...ids.map((id) => document.getElementById(id)),
        document.querySelector('footer'),
      ];
      for (const region of regions) {
        if (!region) {
          failures.push('missing main section or footer');
          continue;
        }
        const label = region.id || 'footer';
        for (const element of [region, region.querySelector(':scope > .wrap')]) {
          if (!element) continue;
          const box = element.getBoundingClientRect();
          if (box.width <= 0 || box.height <= 0) failures.push(`${label}: empty ${element === region ? 'section' : 'wrap'}`);
          if (box.left < -1 || box.right > window.innerWidth + 1) {
            failures.push(`${label}: ${element === region ? 'section' : 'wrap'} bounds ${box.left}px–${box.right}px exceed ${window.innerWidth}px`);
          }
          if (element.scrollWidth > element.clientWidth + 1) {
            failures.push(`${label}: ${element === region ? 'section' : 'wrap'} content overflows horizontally`);
          }
        }
      }
      return failures;
    }, [...MAIN_SECTION_IDS])).toEqual([]);
  }
}

test('static assets and the production hero expose accepted and historical receipts without mutation controls', async ({ page }) => {
  const [manifest, traces] = await Promise.all([
    page.request.get('/traces/source.json'),
    page.request.get('/traces/golden-traces.json'),
  ]);
  expect(manifest.ok()).toBe(true);
  expect(traces.ok()).toBe(true);
  await readPublicArtifact(page);

  await page.goto('/');
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Finish the old round. Then start the next.',
    exact: true,
  })).toBeVisible();
  await expectStableHeroReceipt(page, 'hero-close-4');
  await expectStableHeroReceipt(page, 'hero-open-5');
  await page.locator('.nav__link[href="#demo"]').click();
  await expect(page.locator('.nav__link[href="#demo"]')).toHaveAttribute('aria-current', 'location');
  await expect(page.locator('.nav__link[href="#paired-scheduled-proof"]')).not.toHaveAttribute('aria-current', 'location');

  const accepted = page.locator('#paired-scheduled-proof');
  await accepted.locator('summary').click();
  await expect(page.getByTestId('paired-scheduled-measurement')).toBeVisible();
  for (let stage = 1; stage <= 6; stage += 1) {
    await expect(page.getByTestId(`paired-scheduled-stage-${stage}`)).toBeVisible();
  }
  await expect(accepted.getByText('382s', { exact: true })).toBeVisible();
  await expect(accepted.getByText('600s', { exact: true })).toBeVisible();
  await expect(accepted.getByText(/\+376s middle interval is operator work/)).toBeVisible();
  await expect(accepted.getByText(/safe=true and finalized=false/)).toBeVisible();

  const historicalRail = page.locator('#evidence #rail');
  await historicalRail.locator(':scope > summary').click();
  await expect(page.getByTestId('public-measurement-status')).toBeVisible();
  for (let stage = 1; stage <= 6; stage += 1) {
    await expect(page.getByTestId(`public-stage-${stage}`)).toBeVisible();
  }
  await expect(historicalRail.getByText('898s', { exact: true })).toBeVisible();
  await expect(historicalRail.getByText('120s', { exact: true })).toBeVisible();
  await expect(historicalRail.getByText('FAILED', { exact: true })).toBeVisible();
  await expect(page.getByTestId('public-stage-3').getByRole('link')).toHaveAttribute(
    'href',
    `${EXPLORERS.destination}/tx/${historicalArtifact.events.close.callback.txHash}`,
  );
  await expect(page.getByTestId('public-stage-6').getByRole('link')).toHaveAttribute(
    'href',
    `${EXPLORERS.destination}/tx/${historicalArtifact.events.open.callback.txHash}`,
  );
  await expect(page.getByRole('button', { name: /sign|submit|execute|send/i })).toHaveCount(0);
  await expectAllSectionBounds(page);
});

test('session tabs correlate distinct requests and acknowledgements with exact artifact readings', async ({ page }) => {
  const artifact = await readPublicArtifact(page);
  await page.goto('/');

  const session4 = page.getByRole('tab', { name: /Round 4/ });
  await expect(session4).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('public-evidence-ready')).toBeVisible();
  await expect(page.getByTestId('public-evidence-status')).toHaveText('Saved records checked');
  await page.locator('#public-evidence .evidence-technical > summary').click();
  await expect(page.getByRole('tabpanel', { name: /Round 4/ }).getByText('CLOSED_PAIRED', { exact: true })).toBeVisible();
  await expectReceipt(page, 4, 6, 'origin', artifact.loop.events.close.origin.txHash);
  await expectReceipt(page, 4, 7, 'reactive', artifact.loop.events.close.reactive.txHash);
  await expectReceipt(page, 4, 8, 'destination', artifact.loop.events.close.callback.txHash);
  const acceptedCloseRequest = page.getByTestId('session-receipt-4-7');
  const acceptedCloseAcknowledgement = page.getByTestId('session-receipt-4-8');
  await expect(acceptedCloseRequest).toContainText('Close-4 Reactive request');
  await expect(acceptedCloseAcknowledgement).toContainText('Close-4 destination ACK');
  expect(await acceptedCloseRequest.getAttribute('href')).not.toBe(await acceptedCloseAcknowledgement.getAttribute('href'));
  const providerDisclosure = page.locator('details.provider-disclosure').filter({
    has: page.getByText('Provider reserve and debt readings', { exact: true }),
  });
  await expect(providerDisclosure).not.toHaveAttribute('open', '');
  await expectProviderReadings(page, artifact);

  const session2 = page.getByRole('tab', { name: /Round 2/ });
  await session2.click();
  await expect(session2).toHaveAttribute('aria-selected', 'true');
  await expect(session4).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('tabpanel', { name: /Round 2/ }).getByText('5e18', { exact: true })).toBeVisible();
  await expectReceipt(page, 2, 1, 'origin', historicalArtifact.events.open.origin.txHash);
  await expectReceipt(page, 2, 2, 'reactive', historicalArtifact.events.open.reactive.txHash);
  await expectReceipt(page, 2, 3, 'destination', historicalArtifact.events.open.callback.txHash);
  const openRequest = page.getByTestId('session-receipt-2-2');
  const openAcknowledgement = page.getByTestId('session-receipt-2-3');
  await expect(openRequest).toContainText('Open Reactive request');
  await expect(openAcknowledgement).toContainText('Open destination ACK');
  expect(await openRequest.getAttribute('href')).not.toBe(await openAcknowledgement.getAttribute('href'));
  await expectProviderReadings(page, artifact);

  const session1 = page.getByRole('tab', { name: /Round 1/ });
  await session1.click();
  await expect(session1).toHaveAttribute('aria-selected', 'true');
  await expect(session2).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByTestId('session-receipt-2-1')).toHaveCount(0);
  await expectReceipt(page, 1, 5, 'origin', historicalArtifact.events.close.origin.txHash);
  await expectReceipt(page, 1, 6, 'reactive', historicalArtifact.events.close.reactive.txHash);
  await expectReceipt(page, 1, 7, 'destination', historicalArtifact.events.close.callback.txHash);
  const closeRequest = page.getByTestId('session-receipt-1-6');
  const closeAcknowledgement = page.getByTestId('session-receipt-1-7');
  await expect(closeRequest).toContainText('Close Reactive request');
  await expect(closeAcknowledgement).toContainText('Close destination ACK');
  expect(await closeRequest.getAttribute('href')).not.toBe(await closeAcknowledgement.getAttribute('href'));
  await expectProviderReadings(page, artifact);
});

test('390px mobile keeps the reading path and order lab usable with an accessible navigation sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('public-evidence-ready')).toBeVisible();
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Finish the old round. Then start the next.',
    exact: true,
  })).toBeVisible();
  await expect(page.locator('main')).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const footerProof = page.locator('footer').getByRole('link', { name: 'Replay the recorded run', exact: true });
  await expect(footerProof).toHaveAttribute('href', '#demo');
  await footerProof.click();
  await expect(page).toHaveURL(/#demo$/);
  await page.locator('#order-lab > summary').click();
  const short = page.getByRole('button', { name: /Short/ });
  await short.click();
  await expect(short).toHaveAttribute('aria-pressed', 'true');
  const size = page.getByRole('textbox', { name: 'Position size · raw integer' });
  await size.fill('2000000000000000000');
  await expect(size).toHaveValue('2000000000000000000');
  await page.getByRole('button', { name: 'Reset order fields', exact: true }).click();
  await expect(size).toHaveValue('1000000000000000000');
  await expect(page.getByRole('button', { name: /Long/ })).toHaveAttribute('aria-pressed', 'true');
  await expectNoHorizontalOverflow(page);

  const toggle = page.getByRole('button', { name: 'Toggle navigation' });
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
  const main = page.locator('main');
  const footer = page.locator('footer');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(navigation.getByRole('link', { name: 'Evidence', exact: true })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Overview', exact: true })).toBeFocused();
  await expect(main).toHaveAttribute('inert', '');
  await expect(footer).toHaveAttribute('inert', '');
  await expectNoHorizontalOverflow(page);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(main).not.toHaveAttribute('inert', '');
  await expect(footer).not.toHaveAttribute('inert', '');
  await expectNoHorizontalOverflow(page);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(navigation.getByRole('link', { name: 'Overview', exact: true })).toBeFocused();
  await expect(main).toHaveAttribute('inert', '');
  await expect(footer).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(main).not.toHaveAttribute('inert', '');
  await expect(footer).not.toHaveAttribute('inert', '');
  await expectNoHorizontalOverflow(page);
});

test('tampered measured evidence fails closed and a clean reload restores exact public readings', async ({ page }) => {
  const artifact = await readPublicArtifact(page);
  const tampered = JSON.parse(JSON.stringify(artifact)) as PublicArtifact;
  tampered.loop.deltas.closeOriginToReactive.seconds = String(
    BigInt(artifact.loop.deltas.closeOriginToReactive.seconds) + 1n,
  );
  const evidenceRoute = '**/evidence/public-testnet.json';
  await page.route(evidenceRoute, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(tampered),
  }));

  await page.goto('/');
  const error = page.getByTestId('public-evidence-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('Public evidence is unavailable.');
  await expect(error).toContainText('closeOriginToReactive seconds must exactly equal its event blockTimestamp difference');
  await expect(error).toContainText('No fixture or demo substitute is shown.');
  await expect(page.getByTestId('public-evidence-ready')).toHaveCount(0);
  await expect(page.getByTestId('recorded-proof-ready')).toHaveCount(0);
  await expect(page.getByTestId('recorded-replay-ready')).toHaveCount(0);
  await expect(page.locator('#paired-scheduled-proof')).not.toContainText('PASS');
  await expect(page.getByTestId('paired-scheduled-stage-1')).toHaveCount(0);
  await expect(page.getByTestId('session-receipt-2-1')).toHaveCount(0);
  await expect(page.getByTestId('session-receipt-4-1')).toHaveCount(0);

  await page.unroute(evidenceRoute);
  await page.reload();
  await expect(page.getByTestId('public-evidence-error')).toHaveCount(0);
  await expect(page.getByTestId('public-evidence-ready')).toBeVisible();
  await expect(page.getByTestId('public-evidence-status')).toHaveText('Saved records checked');
  const restoredSession4 = page.getByRole('tab', { name: /Round 4/ });
  await expect(restoredSession4).toHaveAttribute('aria-selected', 'true');
  await page.locator('#public-evidence .evidence-technical > summary').click();
  await expectReceipt(page, 4, 8, 'destination', artifact.loop.events.close.callback.txHash);

  const restoredSession2 = page.getByRole('tab', { name: /Round 2/ });
  await restoredSession2.click();
  await expect(restoredSession2).toHaveAttribute('aria-selected', 'true');
  await expect(restoredSession4).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('tabpanel', { name: /Round 2/ }).getByText('5e18', { exact: true })).toBeVisible();
  await expectReceipt(page, 2, 1, 'origin', historicalArtifact.events.open.origin.txHash);
  await expectReceipt(page, 2, 2, 'reactive', historicalArtifact.events.open.reactive.txHash);
  await expectReceipt(page, 2, 3, 'destination', historicalArtifact.events.open.callback.txHash);
  await expectProviderReadings(page, artifact);
});
test('guided replay explains each recorded stage, keeps receipts exact, and retries without a reload', async ({ page }) => {
  const artifact = await readPublicArtifact(page);
  await page.goto('/#demo');
  await expect(page.getByTestId('recorded-replay-ready')).toBeVisible();
  const next = page.getByRole('button', { name: 'Next step', exact: true });
  const previous = page.getByRole('button', { name: 'Previous step', exact: true });
  const stage = page.getByTestId('replay-stage');
  await expect(previous).toBeDisabled();
  await expect(stage.getByRole('heading')).toHaveText('Base announces the end of round 4.');
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(stage).toContainText('Sending the instruction does not mean the round has closed');
  await next.click();
  await expect(stage.getByRole('link', { name: /Unichain close confirmation/ })).toHaveAttribute('href', `${EXPLORERS.destination}/tx/${artifact.loop.events.close.callback.txHash}`);
  await next.click();
  await expect(stage).toContainText('exact close-4 record');
  await expect(stage.getByRole('link', { name: /Unichain opening confirmation/ })).toHaveAttribute('href', `${EXPLORERS.destination}/tx/${artifact.loop.events.open.callback.txHash}`);
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'Restart walkthrough' }).click();
  await expect(page.getByRole('button', { name: /1 Announce the close/ })).toHaveAttribute('aria-pressed', 'true');
  for (const width of [1440, 1024, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
  }

  await page.route('**/evidence/public-testnet.json', (route) => route.fulfill({ status: 503, body: 'unavailable' }));
  await page.reload();
  const demo = page.locator('#demo');
  await expect(demo.getByRole('alert')).toContainText('No success state or substitute data is shown.');
  await expect(page.getByTestId('recorded-replay-ready')).toHaveCount(0);
  await page.unroute('**/evidence/public-testnet.json');
  await demo.getByRole('button', { name: 'Retry recorded evidence' }).click();
  await expect(page.getByTestId('recorded-replay-ready')).toBeVisible();
});

test('reduced-motion overview and demo remain immediately available', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('recorded-replay-ready')).toBeVisible();
  await expect(page.locator('.continuity-map')).toBeVisible();
  const animations = await page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running').length);
  expect(animations).toBe(0);
});

test('canonical drift withholds every accepted surface and shared retry restores one version', async ({ page }) => {
  const artifact = JSON.parse(await readFile(new URL('../public/evidence/public-testnet.json', import.meta.url), 'utf8'));
  let requests = 0;
  await page.route('**/evidence/public-testnet.json', (route) => {
    requests += 1;
    const changed = structuredClone(artifact);
    changed.loop.events.close.origin.blockNumber = '63383439';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(changed) });
  });
  await page.goto('/');
  await expect(page.locator('#paired-scheduled-proof').getByRole('alert')).toContainText('canonical recorded');
  for (const id of ['recorded-proof-ready', 'recorded-replay-ready', 'public-evidence-ready', 'ack-return-proof']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(page.getByText('Two traders matched in round 4.', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'The last round ended. The next one opened.' })).toHaveCount(0);
  expect(requests).toBe(1);
  await page.unroute('**/evidence/public-testnet.json');
  await page.locator('#paired-scheduled-proof').getByRole('button', { name: 'Retry recorded proof' }).click();
  await expect(page.getByTestId('recorded-proof-ready')).toBeVisible();
  await expect(page.getByTestId('public-evidence-ready')).toBeAttached();
});

test('ACK supplement fails independently, binds exact receipts and recovers without changing route timing', async ({ page }) => {
  await page.route('**/evidence/ack-return.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('/');
  await expect(page.getByTestId('recorded-proof-ready')).toBeVisible();
  await page.locator('#paired-scheduled-proof details > summary').click();
  await expect(page.getByTestId('ack-return-error')).toContainText('integrity mismatch');
  await expect(page.getByTestId('ack-return-proof')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'The acknowledgement returned to Reactive.' })).toHaveCount(0);
  await expect(page.locator('#paired-scheduled-proof').getByText('382s', { exact: true })).toBeVisible();
  await page.unroute('**/evidence/ack-return.json');
  await page.getByRole('button', { name: 'Retry ACK-return supplement' }).click();
  const supplement = page.getByTestId('ack-return-proof');
  await expect(supplement).toBeVisible();
  await expect(supplement.getByRole('link', { name: /Close-4 ACK recorded/ })).toHaveAttribute('href', 'https://lasna.reactscan.net/tx/0x2339f13b99a8ed344bfbad92152b19e45b1858b2badc8d9ab6fb83da28a3371c');
  await expect(supplement.getByRole('link', { name: /Open-5 ACK recorded/ })).toHaveAttribute('href', 'https://lasna.reactscan.net/tx/0x2b56e7ebb42fe6131ce299058ad3dd6c5b55e7ef5b62f1f3aec6d6be6d75d4e3');
});

test('schematic reflows on phones with readable caveats and node-attached return path', async ({ page }) => {
  await page.goto('/');
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    const result = await page.locator('.continuity-map').evaluate((figure) => {
      const nodes = [...figure.querySelectorAll('.chain-node')].map((node) => node.getBoundingClientRect().toJSON());
      const labels = [...figure.querySelectorAll('.chain-node small, .chain-node > span, .diagram-tag')].map((node) => parseFloat(getComputedStyle(node).fontSize));
      const caveats = [...figure.querySelectorAll('.diagram-note, .acknowledgement-caption')].map((node) => parseFloat(getComputedStyle(node).fontSize));
      const line = figure.querySelector(innerWidth <= 600 ? '.ack-return-line--mobile' : '.ack-return-line--desktop') as SVGElement;
      const path = line.getBoundingClientRect().toJSON();
      return { nodes, labels, caveats, path };
    });
    expect(result.labels.every((size) => size >= 12)).toBe(true);
    expect(result.caveats.every((size) => size >= 13)).toBe(true);
    if (width <= 600) {
      expect(result.nodes[1].top).toBeGreaterThan(result.nodes[0].bottom);
      expect(result.nodes[2].top).toBeGreaterThan(result.nodes[1].bottom);
      expect(Math.abs(result.path.left - result.nodes[1].right)).toBeLessThanOrEqual(2);
      expect(Math.abs(result.path.top - (result.nodes[1].top + result.nodes[1].height / 2))).toBeLessThanOrEqual(2);
      expect(Math.abs(result.path.bottom - (result.nodes[2].top + result.nodes[2].height / 2))).toBeLessThanOrEqual(2);
    } else {
      expect(Math.abs(result.path.top - result.nodes[1].bottom)).toBeLessThanOrEqual(2);
    }
    await expectNoHorizontalOverflow(page);
  }
});

test('recovery drawing distinguishes permission, request and acceptance on keyboard and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const mechanism = page.getByTestId('recovery-mechanism');
  await mechanism.scrollIntoViewIfNeeded();
  const slider = mechanism.getByRole('slider', { name: 'Explore the stages' });
  await slider.focus();
  await slider.press('Home');
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Debt paid');
  await expect(mechanism.getByTestId('mechanism-book-state')).toHaveText('Closed');
  await slider.press('ArrowRight');
  await expect(mechanism.locator('.mechanism-readouts').getByText('Waiting', { exact: true })).toBeVisible();
  await slider.press('ArrowRight');
  await expect(mechanism.getByText('Requested', { exact: true })).toBeVisible();
  await expect(mechanism.getByTestId('mechanism-book-state')).toHaveText('Closed');
  await slider.press('End');
  await expect(mechanism.getByTestId('mechanism-book-state')).toHaveText('Active');
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
    await expect(mechanism.getByText('Example, not live trading', { exact: true })).toBeVisible();
    expect(await mechanism.locator('.mechanism-route path').first().evaluate((node) => Number.parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThanOrEqual(0.00001);
  }
});

test('recorded failure lab exposes real gates, resets cases and remains keyboard usable', async ({ page }) => {
  const mutations: string[] = [];
  page.on('request', (request) => { if (request.method() !== 'GET') mutations.push(request.method()); });
  await page.goto('/#failure-lab');
  const lab = page.locator('#failure-lab');
  await expect(lab.getByTestId('failure-lab-ready')).toBeVisible();
  const picker = lab.getByLabel('Choose a failure case');
  const slider = lab.getByRole('slider', { name: 'Recorded action', exact: true });
  const phase = lab.getByTestId('failure-lab-phase');
  const session = lab.getByTestId('failure-lab-session');
  const deficit = lab.getByTestId('failure-lab-deficit');
  const seek = async (action: number) => {
    await slider.focus();
    await slider.press('Home');
    for (let index = 0; index < action; index += 1) await slider.press('ArrowRight');
  };
  await picker.selectOption('early-open');
  await seek(10);
  await expect(session).toHaveText('1');
  await expect(phase).toHaveText('ACTIVE');
  await seek(13);
  await expect(session).toHaveText('1');
  await expect(phase).toHaveText('CLOSED');
  await lab.getByRole('button', { name: 'Next action', exact: true }).click();
  await expect(session).toHaveText('2');
  await expect(phase).toHaveText('ACTIVE');

  await picker.selectOption('partial-coverage');
  await expect(slider).toHaveValue('0');
  await expect(lab.getByRole('button', { name: 'Previous action', exact: true })).toBeDisabled();
  await lab.getByRole('button', { name: 'Jump to next problem', exact: true }).click();
  await expect(deficit).toHaveText('5 MockUSD');
  await seek(15);
  await expect(deficit).toHaveText('2 MockUSD');
  await expect(phase).toHaveText('PAUSED_INSOLVENT');
  await seek(19);
  await expect(deficit).toHaveText('0 MockUSD');
  await expect(phase).toHaveText('CLOSED');
  await expect(session).toHaveText('1');
  await seek(22);
  await expect(session).toHaveText('2');
  await expect(phase).toHaveText('ACTIVE');

  await picker.selectOption('under-margined-reopen');
  await seek(16);
  await expect(phase).toHaveText('CLOSED');
  await expect(session).toHaveText('1');
  await seek(20);
  await expect(session).toHaveText('2');

  await picker.selectOption('conflicting-close');
  await slider.focus();
  await slider.press('End');
  await expect(phase).toHaveText('CLOSED');
  await expect(session).toHaveText('1');
  await expect(lab.getByRole('button', { name: 'Next action', exact: true })).toBeDisabled();

  await picker.selectOption('replay');
  await seek(15);
  await expect(session).toHaveText('2');
  await expect(phase).toHaveText('ACTIVE');
  await slider.press('End');
  await expect(session).toHaveText('2');
  await lab.getByRole('button', { name: 'Reset scenario', exact: true }).click();
  await expect(slider).toHaveValue('0');

  for (const width of [1440, 1024, 820, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
  }
  expect(mutations).toEqual([]);
});

test('guided recovery keeps debt, margin, readiness request and destination activation separate', async ({ page }) => {
  const mutations: string[] = [];
  page.on('request', (request) => { if (request.method() !== 'GET') mutations.push(request.method()); });
  await page.goto('/');
  const proof = page.locator('#paired-scheduled-proof');
  const lab = page.locator('#failure-lab');
  await expect(lab.getByTestId('failure-lab-ready')).toBeAttached();
  expect(await proof.evaluate((element) => !!(element.compareDocumentPosition(document.getElementById('failure-lab')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await page.locator('#top').getByRole('link', { name: 'See how it recovers', exact: true }).click();
  const guide = page.getByTestId('recovery-guide');
  await guide.getByRole('button', { name: 'View the recovery proof', exact: true }).click();
  await expect(lab.getByTestId('failure-lab-deficit')).toHaveText('5 MockUSD');
  await guide.getByRole('button', { name: '3 · Debt cleared', exact: true }).click();
  await expect(guide.getByRole('heading', { name: 'Debt cleared. Still closed.', exact: true })).toBeVisible();
  await expect(guide).toContainText('Paying the debt did not start the next round.');
  await expect(lab.getByTestId('failure-lab-phase')).toHaveText('CLOSED');
  await guide.getByRole('button', { name: '6 · Open requested', exact: true }).click();
  await expect(guide.getByRole('heading', { name: 'Reactive asks to open the next round.', exact: true })).toBeVisible();
  await expect(lab.getByTestId('failure-lab-phase')).toHaveText('CLOSED');
  await guide.getByRole('button', { name: '7 · Trading resumes', exact: true }).click();
  await expect(lab.getByTestId('failure-lab-phase')).toHaveText('ACTIVE');
  await expect(lab.getByTestId('failure-lab-session')).toHaveText('2');
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
  }
  expect(mutations).toEqual([]);
});

test('failure lab rejects missing manifest and modified traces without affecting public evidence', async ({ page }) => {
  await page.route('**/traces/source.json', (route) => route.fulfill({ status: 404, body: 'missing' }));
  await page.goto('/#failure-lab');
  const lab = page.locator('#failure-lab');
  await expect(lab.getByRole('alert')).toBeVisible();
  await expect(lab.getByTestId('failure-lab-state')).toHaveCount(0);
  await expect(page.getByTestId('recorded-replay-ready')).toBeAttached();
  await page.unroute('**/traces/source.json');
  await lab.getByRole('button', { name: 'Retry failure lab', exact: true }).click();
  await expect(lab.getByTestId('failure-lab-ready')).toBeVisible();

  await page.route('**/traces/golden-traces.json', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body.replace('early-open', 'early-evil') });
  });
  await page.reload();
  await expect(lab.getByRole('alert')).toBeVisible();
  await expect(lab.getByTestId('failure-lab-state')).toHaveCount(0);
  await expect(page.getByTestId('recorded-replay-ready')).toBeAttached();
  await page.unroute('**/traces/golden-traces.json');
  await lab.getByRole('button', { name: 'Retry failure lab', exact: true }).click();
  await expect(lab.getByTestId('failure-lab-ready')).toBeVisible();
});
