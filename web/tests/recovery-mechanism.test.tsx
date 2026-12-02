import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RecoveryMechanism } from '../src/components/RecoveryMechanism';

describe('recovery explanation', () => {
  it('keeps debt-cleared distinct from permission to request and destination acceptance', () => {
    render(<RecoveryMechanism />);
    const figure = screen.getByTestId('recovery-mechanism');
    const readout = (label: string) => within(figure).getByText(label, { selector: 'dt' }).nextElementSibling;
    fireEvent.click(screen.getByRole('button', { name: '02 Debt paid' }));
    expect(readout('Money still owed')).toHaveTextContent('Cleared');
    expect(readout('Funds for next round')).toHaveTextContent('Below minimum');
    expect(readout('Open request')).toHaveTextContent('Waiting');
    expect(readout('Trading')).toHaveTextContent('Closed');
    expect(screen.getByRole('img')).toHaveAccessibleDescription(/Original closing receipt unchanged/);
    fireEvent.click(screen.getByRole('button', { name: '03 Funds added' }));
    expect(readout('Ready message')).toHaveTextContent('Sent');
    expect(readout('Open request')).toHaveTextContent('Waiting');
    fireEvent.click(screen.getByRole('button', { name: '04 Message received' }));
    expect(readout('Open request')).toHaveTextContent('Requested');
    expect(readout('Trading')).toHaveTextContent('Closed');
    fireEvent.click(screen.getByRole('button', { name: '05 Trading resumes' }));
    expect(readout('Trading')).toHaveTextContent('Active');
    expect(screen.getByText(/Money can be withdrawn after the ready message/)).toBeInTheDocument();
    expect(screen.getByText('Example, not live trading')).toBeInTheDocument();
  });

  it('supports reversible scrubbing and bounded previous/next controls without changing proof data', () => {
    render(<RecoveryMechanism />);
    const slider = screen.getByRole('slider', { name: 'Explore the stages' });
    const next = screen.getByRole('button', { name: 'Next explanation stage' });
    const previous = screen.getByRole('button', { name: 'Previous explanation stage' });
    expect(previous).toBeDisabled();
    fireEvent.change(slider, { target: { value: '4' } });
    expect(next).toBeDisabled();
    expect(slider).toHaveAttribute('aria-valuetext', 'Trading resumes');
    fireEvent.click(previous);
    expect(screen.getByTestId('mechanism-book-state')).toHaveTextContent('Closed');
    fireEvent.change(slider, { target: { value: '0' } });
    expect(previous).toBeDisabled();
    expect(screen.getByRole('button', { name: '01 Round closed' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'See the recorded test' })).toHaveAttribute('href', '#failure-lab');
  });
});
