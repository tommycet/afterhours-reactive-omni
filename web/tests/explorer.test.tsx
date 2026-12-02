import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import publicEvidence from '../public/evidence/public-testnet.json';
import ackReturnsRaw from '../public/evidence/ack-return.json?raw';
import { webcrypto } from 'node:crypto';
import historicalPublicLoop from '../../research/iteration-9/timing-observation.json';

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url.endsWith('ack-return.json') ? ackReturnsRaw : JSON.stringify(publicEvidence), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function sessionTabs() {
  return within(screen.getByRole('tablist', { name: 'Select a public session' }));
}

function expectFocusedSelection(name: RegExp) {
  const tabs = sessionTabs();
  const selected = tabs.getByRole('tab', { name });
  expect(selected).toHaveAttribute('aria-selected', 'true');
  expect(selected).toHaveAttribute('tabindex', '0');
  expect(selected).toHaveAttribute('aria-controls', 'session-panel');
  expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', selected.id);
  expect(selected).toHaveFocus();
  for (const tab of tabs.getAllByRole('tab')) {
    expect(tab).toHaveAttribute('aria-controls', 'session-panel');
    if (tab !== selected) {
      expect(tab).toHaveAttribute('aria-selected', 'false');
      expect(tab).toHaveAttribute('tabindex', '-1');
    }
  }
}

describe('public AFTERHOURS overview', () => {
  it('puts accepted public proof before local failures and makes the recovery path reachable', async () => {
    render(<App />);
    await screen.findByTestId('public-evidence-ready');
    const accepted = document.getElementById('paired-scheduled-proof')!;
    const failures = document.getElementById('failure-lab')!;
    expect(accepted.compareDocumentPosition(failures) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(within(document.getElementById('top')!).getByRole('link', { name: 'Test the recovery gate' })).toHaveAttribute('href', '#failure-lab');
  });

  it('explains the acknowledgement gate with clear fixture and read-only boundaries', () => {
    const { container } = render(<App />);
    const hero = within(container.querySelector('#top') as HTMLElement);
    expect(hero.getByRole('heading', { level: 1, name: 'Settle the old round. Then open the next.' })).toBeInTheDocument();
    expect(hero.getByRole('link', { name: 'Walk through the demo' })).toHaveAttribute('href', '#demo');
    expect(hero.getByRole('link', { name: 'Inspect six receipts' })).toHaveAttribute('href', '#paired-scheduled-proof');
    expect(hero.getByText(/Read-only evidence explorer/)).toHaveTextContent('Authorized reference fixture');
    expect(hero.getByText(/No live price feed, wallet, or transaction submission/)).toBeInTheDocument();
    expect(within(screen.getByTestId('hero-close-4')).getByText('Base Sepolia')).toBeInTheDocument();
    expect(within(screen.getByTestId('hero-open-5')).getByText('Unichain Sepolia')).toBeInTheDocument();
    expect(hero.getByText('Reactive Lasna')).toBeInTheDocument();
    expect(hero.getByText('Request callback')).toBeInTheDocument();
    expect(hero.getByText('Settle & acknowledge')).toBeInTheDocument();
    expect(hero.getByText(/A callback request is not a settlement receipt/)).toBeInTheDocument();
    expect(hero.getByText(/Destination acknowledgement returns to Reactive/)).toBeInTheDocument();
    expect(screen.queryByText(/Verified source/)).not.toBeInTheDocument();
    expect(screen.queryByText(/three-second relay/i)).not.toBeInTheDocument();
  });

  it('binds the accepted rail to six close-4/open-5 receipts and the operator-inclusive 382s/600s budget', async () => {
    const { container } = render(<App />);
    await screen.findByTestId('recorded-proof-ready');
    container.querySelectorAll<HTMLDetailsElement>('#paired-scheduled-proof details').forEach((detail) => { detail.open = true; });
    const proof = within(container.querySelector('#paired-scheduled-proof') as HTMLElement);
    const measurement = within(screen.getByTestId('paired-scheduled-measurement'));

    expect(measurement.getAllByRole('listitem')).toHaveLength(6);
    expect(measurement.getByText(/Session 4 · round 8 · reason 1 · cutoff 1795598548/)).toBeInTheDocument();
    expect(measurement.getByText(/Session 5 · round 9 · operator work included · exact close-4 parent/)).toBeInTheDocument();
    expect(measurement.getAllByText('+0 seconds')).toHaveLength(2);
    expect(measurement.getAllByText('+3 seconds')).toHaveLength(2);
    expect(measurement.getByText('+376 seconds')).toBeInTheDocument();
    expect(proof.getByText('382s')).toBeInTheDocument();
    expect(proof.getByText('600s')).toBeInTheDocument();
    expect(proof.getByText('PASS')).toBeInTheDocument();
    expect(proof.getByText(/382s \/ 600s observation is operator-inclusive: its \+376s middle interval is operator work/)).toBeInTheDocument();
    expect(proof.getByText(/safe=true and finalized=false/)).toBeInTheDocument();

    const closeAcknowledgement = within(screen.getByTestId('paired-scheduled-stage-3'));
    expect(closeAcknowledgement.getByRole('link', { name: 'Close 4 acknowledged transaction' })).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${publicEvidence.loop.events.close.callback.txHash}`,
    );
    const returns = within(await screen.findByTestId('ack-return-proof'));
    expect(returns.getByRole('link', { name: /Close-4 ACK recorded on Lasna/ })).toHaveAttribute('href', 'https://lasna.reactscan.net/tx/0x2339f13b99a8ed344bfbad92152b19e45b1858b2badc8d9ab6fb83da28a3371c');
    expect(returns.getByRole('link', { name: /Open-5 ACK recorded on Lasna/ })).toHaveAttribute('href', 'https://lasna.reactscan.net/tx/0x2b56e7ebb42fe6131ce299058ad3dd6c5b55e7ef5b62f1f3aec6d6be6d75d4e3');
    expect(returns.getByRole('link', { name: /Inspect raw ACK-return RPC evidence/ })).toHaveAttribute('href', './evidence/ack-return.json');
    const openAcknowledgement = within(screen.getByTestId('paired-scheduled-stage-6'));
    expect(openAcknowledgement.getByRole('link', { name: 'Open 5 acknowledged transaction' })).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${publicEvidence.loop.events.open.callback.txHash}`,
    );
  });

  it('retains all six historical close-1/open-2 rail receipts and the failed 898s/120s budget', () => {
    const { container } = render(<App />);
    (container.querySelector('#evidence #rail') as HTMLDetailsElement).open = true;
    const rail = within(container.querySelector('#evidence #rail') as HTMLElement);
    const measurement = within(screen.getByTestId('public-measurement-status'));

    expect(measurement.getAllByRole('listitem')).toHaveLength(6);
    expect(measurement.getByText(/Session 1 · round 2/)).toBeInTheDocument();
    expect(measurement.getByText(/Session 2 · round 3 · operator work included/)).toBeInTheDocument();
    expect(measurement.getAllByText('+0 seconds')).toHaveLength(2);
    expect(measurement.getAllByText('+3 seconds')).toHaveLength(2);
    expect(measurement.getByText('+892 seconds')).toBeInTheDocument();
    expect(rail.getByText('898s')).toBeInTheDocument();
    expect(rail.getByText('120s')).toBeInTheDocument();
    expect(rail.getByText('FAILED')).toBeInTheDocument();
    expect(rail.getByText(/One block-header observation; latency guarantees remain outside the evidence/)).toBeInTheDocument();

    const closeAcknowledgement = within(screen.getByTestId('public-stage-3'));
    expect(closeAcknowledgement.getByRole('link', { name: 'Close acknowledged transaction' })).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${historicalPublicLoop.events.close.callback.txHash}`,
    );
    const openAcknowledgement = within(screen.getByTestId('public-stage-6'));
    expect(openAcknowledgement.getByRole('link', { name: 'Open acknowledged transaction' })).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${historicalPublicLoop.events.open.callback.txHash}`,
    );
    expect(screen.queryByRole('button', { name: /sign|submit|execute|send/i })).not.toBeInTheDocument();
  });

  it('defaults to Session 4 and switching sessions preserves accepted and historical accounting and receipt links', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(sessionTabs().getByRole('tab', { name: /Session 4/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Session 4 paired before cutoff.')).toBeInTheDocument();
    const accepted = await screen.findByTestId('public-evidence-ready');
    await screen.findByTestId('ack-return-proof');
    const fetcher = vi.mocked(fetch);
    expect(fetcher.mock.calls.filter(([url]) => {
      const path = String(url);
      return path.endsWith('public-testnet.json') || path.endsWith('ack-return.json');
    })).toHaveLength(2);
    expect(within(accepted).getByText('CLOSED_PAIRED')).toBeInTheDocument();
    expect(within(accepted).getByText('50e18 / 50e18')).toBeInTheDocument();
    expect(within(accepted).getByText('100e18')).toBeInTheDocument();
    expect(within(accepted).getByText('0 / 0')).toBeInTheDocument();
    const acceptedClose = screen.getByTestId('session-receipt-4-8');
    expect(acceptedClose).toHaveTextContent('Close-4 destination ACK');
    expect(acceptedClose).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${publicEvidence.loop.events.close.callback.txHash}`,
    );

    await user.click(sessionTabs().getByRole('tab', { name: /Session 2/ }));
    expect(sessionTabs().getByRole('tab', { name: /Session 2/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Insolvency paused the loop.')).toBeInTheDocument();
    const historicalDeficit = await screen.findByTestId('public-evidence-ready');
    expect(within(historicalDeficit).getByText('PAUSED_INSOLVENT')).toBeInTheDocument();
    expect(within(historicalDeficit).getByText('5e18')).toBeInTheDocument();
    const cover = screen.getByTestId('session-receipt-2-11');
    expect(cover).toHaveTextContent('Cover 5e18 deficit');
    expect(cover).toHaveAttribute(
      'href',
      'https://sepolia.uniscan.xyz/tx/0x86d02fde5b01df63e33f6393c7d941dd1170a94a3421a305231811feee34f1c4',
    );
    expect(screen.queryByTestId('session-receipt-4-8')).not.toBeInTheDocument();

    await user.click(sessionTabs().getByRole('tab', { name: /Session 1/ }));
    expect(sessionTabs().getByRole('tab', { name: /Session 1/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'session-panel');
    expect(screen.getByText('Closed unpaired.')).toBeInTheDocument();
    expect(await screen.findByText('TIMEOUT_CLOSED_UNPAIRED')).toBeInTheDocument();
    const scheduledClose = await screen.findByTestId('session-receipt-1-5');
    expect(scheduledClose).toHaveTextContent('Scheduled close origin');
    expect(scheduledClose).toHaveTextContent(`block ${historicalPublicLoop.events.close.origin.blockNumber}`);
    expect(scheduledClose).toHaveAttribute(
      'href',
      `https://sepolia.basescan.org/tx/${historicalPublicLoop.events.close.origin.txHash}`,
    );
    expect(screen.queryByTestId('session-receipt-2-11')).not.toBeInTheDocument();
    await screen.findByTestId('ack-return-proof');
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => {
      const path = String(url);
      return path.endsWith('public-testnet.json') || path.endsWith('ack-return.json');
    })).toHaveLength(2);
  });

  it('withholds accepted proof and replay when shared evidence fails validation', async () => {
    const broken = structuredClone(publicEvidence);
    broken.loop.deltas.closeOriginToReactive.seconds = '1';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(broken))));
    const { container } = render(<App />);
    const proof = within(container.querySelector('#paired-scheduled-proof') as HTMLElement);
    expect(await proof.findByRole('alert')).toHaveTextContent('budget verdict are withheld');
    expect(proof.queryByTestId('recorded-proof-ready')).not.toBeInTheDocument();
    expect(proof.queryByText('PASS')).not.toBeInTheDocument();
    expect(proof.queryByTestId('paired-scheduled-stage-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('recorded-replay-ready')).not.toBeInTheDocument();
    expect(screen.queryByTestId('public-evidence-ready')).not.toBeInTheDocument();
  });

  it('uses roving focus and selection for arrow, Home and End keys', async () => {
    const user = userEvent.setup();
    render(<App />);

    const session2 = sessionTabs().getByRole('tab', { name: /Session 2/ });
    session2.focus();
    await user.keyboard('{ArrowRight}');
    expectFocusedSelection(/Session 3/);
    await user.keyboard('{ArrowRight}');
    expectFocusedSelection(/Session 4/);
    await user.keyboard('{ArrowRight}');
    expectFocusedSelection(/Session 5/);
    await user.keyboard('{ArrowRight}');
    expectFocusedSelection(/Session 1/);
    await user.keyboard('{ArrowLeft}');
    expectFocusedSelection(/Session 5/);
    await user.keyboard('{Home}');
    expectFocusedSelection(/Session 1/);
    await user.keyboard('{End}');
    expectFocusedSelection(/Session 5/);
    await user.keyboard('{ArrowLeft}');
    expectFocusedSelection(/Session 4/);
  });

  it('exposes the skip target, documentation CTA, two-state lifecycle and gas meter semantics', () => {
    const { container } = render(<App />);
    container.querySelectorAll<HTMLDetailsElement>('details').forEach((detail) => { detail.open = true; });

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('link', { name: /Read public testnet documentation/ })).toHaveAttribute(
      'href',
      './docs/public-testnet-20261123.md',
    );

    const lifecycle = within(container.querySelector('#lifecycle') as HTMLElement);
    expect(lifecycle.getByText('01 / SIGNED INTENT')).toBeInTheDocument();
    expect(lifecycle.getByText('02 / ACKNOWLEDGED + ENFORCED')).toBeInTheDocument();
    expect(lifecycle.getByText('Open-5 follows close-4.')).toBeInTheDocument();
    expect(lifecycle.getByText('0x624eac37…e3c19cd7')).toBeInTheDocument();
    expect(lifecycle.getByRole('link', { name: 'Inspect open-5 destination ACK' })).toHaveAttribute(
      'href',
      `https://sepolia.uniscan.xyz/tx/${publicEvidence.loop.events.open.callback.txHash}`,
    );

    const meter = screen.getByRole('meter', { name: 'Maximum observed React gas' });
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '900000');
    expect(meter).toHaveAttribute('aria-valuenow', '451468');
    expect(meter).toHaveAttribute('aria-valuetext', '451,468 of 900,000 gas cap');
  });
});
