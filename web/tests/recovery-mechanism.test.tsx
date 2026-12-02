import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RecoveryMechanism } from '../src/components/RecoveryMechanism';

describe('recovery explanation', () => {
  it('keeps debt-cleared distinct from permission to request and destination acceptance', () => {
    render(<RecoveryMechanism />);
    const figure = screen.getByTestId('recovery-mechanism');
    const readout = (label: string) => within(figure).getByText(label, { selector: 'dt' }).nextElementSibling;
    fireEvent.click(screen.getByRole('button', { name: '02 Debt paid' }));
    expect(readout('Deficit')).toHaveTextContent('Cleared');
    expect(readout('Margin')).toHaveTextContent('Below minimum');
    expect(readout('Callback')).toHaveTextContent('Withheld');
    expect(readout('Book')).toHaveTextContent('Closed');
    expect(screen.getByRole('img')).toHaveAccessibleDescription(/Original receipt unchanged/);
    fireEvent.click(screen.getByRole('button', { name: '03 Margin restored' }));
    expect(readout('Readiness')).toHaveTextContent('Emitted');
    expect(readout('Callback')).toHaveTextContent('Withheld');
    fireEvent.click(screen.getByRole('button', { name: '04 Ready delivered' }));
    expect(readout('Callback')).toHaveTextContent('Requested');
    expect(readout('Book')).toHaveTextContent('Closed');
    fireEvent.click(screen.getByRole('button', { name: '05 Callback accepted' }));
    expect(readout('Book')).toHaveTextContent('Active');
    expect(screen.getByText(/Readiness can go stale before execution/)).toBeInTheDocument();
    expect(screen.getByText('Not live state')).toBeInTheDocument();
  });

  it('supports reversible scrubbing and bounded previous/next controls without changing proof data', () => {
    render(<RecoveryMechanism />);
    const slider = screen.getByRole('slider', { name: 'Explore the stages' });
    const next = screen.getByRole('button', { name: 'Next explanation stage' });
    const previous = screen.getByRole('button', { name: 'Previous explanation stage' });
    expect(previous).toBeDisabled();
    fireEvent.change(slider, { target: { value: '4' } });
    expect(next).toBeDisabled();
    expect(slider).toHaveAttribute('aria-valuetext', 'Callback accepted');
    fireEvent.click(previous);
    expect(screen.getByTestId('mechanism-book-state')).toHaveTextContent('Closed');
    fireEvent.change(slider, { target: { value: '0' } });
    expect(previous).toBeDisabled();
    expect(screen.getByRole('button', { name: '01 Close acknowledged' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Inspect the recorded recovery' })).toHaveAttribute('href', '#failure-lab');
  });
});
