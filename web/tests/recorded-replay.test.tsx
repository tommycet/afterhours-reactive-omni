import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecordedReplay } from '../src/components/RecordedReplay';
import { parsePublicEvidence } from '../src/api/publicEvidence';
import artifact from '../public/evidence/public-testnet.json';

const accepted = () => parsePublicEvidence(structuredClone(artifact), './evidence/public-testnet.json');
afterEach(() => vi.restoreAllMocks());

describe('recorded public replay', () => {
  it('walks the recorded close, request, acknowledgement and next-open without sending transactions', async () => {
    const user = userEvent.setup();
    const loader = vi.fn(async () => accepted());
    render(<RecordedReplay loader={loader} />);
    await screen.findByTestId('recorded-replay-ready');
    const stage = () => within(screen.getByTestId('replay-stage'));
    expect(stage().getByRole('heading', { name: 'Base announces the end of round 4.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous step' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(stage().getByText(/Sending the instruction does not mean the round has closed/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(stage().getByRole('link', { name: /Unichain close confirmation/ })).toHaveAttribute('href', `https://sepolia.uniscan.xyz/tx/${artifact.loop.events.close.callback.txHash}`);
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(stage().getByText(/exact close-4 record/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next step' })).toBeDisabled();
    expect(screen.getByText(/376 seconds of manual work/)).toBeInTheDocument();
    expect(screen.getByText(/not making a live trade/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restart walkthrough' }));
    expect(screen.getByRole('button', { name: /1.*Announce the close/ })).toHaveAttribute('aria-pressed', 'true');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('fails closed and allows retry when the recorded artifact cannot load', async () => {
    const user = userEvent.setup();
    const loader = vi.fn().mockRejectedValueOnce(new Error('HTTP 503')).mockResolvedValueOnce(accepted());
    render(<RecordedReplay loader={loader} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 503');
    expect(screen.queryByTestId('recorded-replay-ready')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry recorded evidence' }));
    await screen.findByTestId('recorded-replay-ready');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('rejects a valid envelope from another route rather than labelling it close 4 / open 5', async () => {
    const changed = structuredClone(artifact);
    changed.loop.events.close.reactive.txHash = `0x${'a'.repeat(64)}`;
    const otherRoute = parsePublicEvidence(changed, './other.json');
    render(<RecordedReplay loader={async () => otherRoute} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/recorded close-4\/open-5 route/);
    expect(screen.queryByTestId('recorded-replay-ready')).not.toBeInTheDocument();
  });
});
