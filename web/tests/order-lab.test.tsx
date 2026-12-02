import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderLab } from '../src/components/OrderLab';
import { CONTRACTS } from '../src/protocol';

const LONG_PARTY = '0x076f908462543ff08840293115f4FBC6B5Eb6956';
const SHORT_PARTY = '0x011Bedb42f9dE966cdC192aDB516456a8Fe9fa20';
const IDLE_STATUS = 'Builder only. No signature is generated and no transaction is sent.';
const COPIED_STATUS = 'EIP-712 payload copied to the local clipboard. No signature is generated and no transaction is sent.';
const COPY_ERROR_STATUS = 'Copy failed. Select the JSON and copy it manually. No signature is generated and no transaction is sent.';

const INITIAL_PAYLOAD = {
  types: {
    EIP712Domain: [
      { name: 'name', type: 'string' },
      { name: 'version', type: 'string' },
      { name: 'chainId', type: 'uint256' },
      { name: 'verifyingContract', type: 'address' },
    ],
    Order: [
      { name: 'chainId', type: 'uint256' },
      { name: 'book', type: 'address' },
      { name: 'party', type: 'address' },
      { name: 'instrumentKey', type: 'bytes32' },
      { name: 'sessionId', type: 'uint64' },
      { name: 'roundId', type: 'uint64' },
      { name: 'size', type: 'int256' },
      { name: 'side', type: 'uint8' },
      { name: 'limitPrice', type: 'int256' },
      { name: 'nonce', type: 'uint256' },
      { name: 'expiry', type: 'uint256' },
    ],
  },
  primaryType: 'Order',
  domain: {
    name: 'AFTERHOURS_BOOK',
    version: '1',
    chainId: '1301',
    verifyingContract: CONTRACTS.book,
  },
  message: {
    chainId: '1301',
    book: CONTRACTS.book,
    party: LONG_PARTY,
    instrumentKey: CONTRACTS.instrumentKey,
    sessionId: '2',
    roundId: '3',
    size: '1000000000000000000',
    side: '0',
    limitPrice: '100000000000000000000',
    nonce: '1',
    expiry: '1795462972',
  },
};

function readPayload() {
  const serialized = screen.getByLabelText('EIP-712 unsigned-order payload').textContent;
  if (!serialized) throw new Error('EIP-712 payload is empty.');
  return JSON.parse(serialized);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('local EIP-712 order builder', () => {
  it('renders the exact initial payload and preserves the side-to-party mapping', () => {
    render(<OrderLab />);

    expect(readPayload()).toEqual(INITIAL_PAYLOAD);
    expect(screen.getByRole('button', { name: /Long/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(IDLE_STATUS)).toHaveAttribute('aria-live', 'polite');

    fireEvent.click(screen.getByRole('button', { name: /Short/ }));
    expect(readPayload().message).toMatchObject({ party: SHORT_PARTY, side: '1' });
    expect(screen.getByRole('button', { name: /Short/ })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Long/ }));
    expect(readPayload().message).toMatchObject({ party: LONG_PARTY, side: '0' });
  });

  it('copies the displayed payload locally and announces success without changing it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<OrderLab />);
    const before = readPayload();
    const serialized = screen.getByLabelText('EIP-712 unsigned-order payload').textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Copy EIP-712 payload' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(serialized));
    expect(screen.getByText(COPIED_STATUS)).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('button', { name: 'Copied payload' })).toBeInTheDocument();
    expect(readPayload()).toEqual(before);
  });

  it('announces clipboard failure truthfully and leaves the payload unchanged', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('Clipboard unavailable'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<OrderLab />);
    const before = readPayload();

    fireEvent.click(screen.getByRole('button', { name: 'Copy EIP-712 payload' }));

    expect(await screen.findByText(COPY_ERROR_STATUS)).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('button', { name: 'Copy EIP-712 payload' })).toBeInTheDocument();
    expect(readPayload()).toEqual(before);
  });

  it('resets every order field and the selected side with the exact reset control', () => {
    render(<OrderLab />);

    fireEvent.click(screen.getByRole('button', { name: /Short/ }));
    const replacements: [string, string][] = [
      ['Party address', '0x0000000000000000000000000000000000000001'],
      ['Session ID', '9'],
      ['Round ID', '10'],
      ['Position size · raw integer', '2000000000000000000'],
      ['Limit price · raw integer', '200000000000000000000'],
      ['Nonce', '8'],
      ['Expiry · Unix seconds', '1795463000'],
    ];
    for (const [label, value] of replacements) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Reset order fields' }));

    expect(readPayload()).toEqual(INITIAL_PAYLOAD);
    expect(screen.getByRole('button', { name: /Long/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Short/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(IDLE_STATUS)).toHaveAttribute('aria-live', 'polite');
  });
});
