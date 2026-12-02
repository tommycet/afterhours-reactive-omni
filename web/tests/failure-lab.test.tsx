import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FailureLab, type FailureLabLoader } from '../src/components/FailureLab';
import { parseTraceBundle, type TraceLibrary } from '../src/api/traces';
import raw from '../../fixtures/golden-traces.json';

const traces = parseTraceBundle(structuredClone(raw), 'fixtures/golden-traces.json');
const library: TraceLibrary = {
  traces,
  sourceUrl: '/traces/golden-traces.json',
  sourceLabel: 'fixtures/golden-traces.json',
  manifest: {
    source: 'fixtures/golden-traces.json',
    sha256: 'a30ad9bc864739a599c4b4c00e9f14c7fa2e393d11dc383fc1b69337c2c7922f',
    bytes: 394113,
  },
  localRuntime: false,
  api: null,
};
const loader = vi.fn(async () => library);

function state() {
  return within(screen.getByTestId('failure-lab-state'));
}

async function choose(user: UserEvent, label: string) {
  await user.selectOptions(screen.getByLabelText('Choose a failure case'), label);
}

describe('failure lab', () => {
  it('keeps early open in session one until the close and open acknowledgements arrive', async () => {
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    const range = screen.getByLabelText('Recorded action');
    fireEvent.change(range, { target: { value: '10' } });
    expect(state().getByTestId('failure-lab-session')).toHaveTextContent('1');
    expect(screen.getByTestId('failure-step-status')).toHaveTextContent('Message seen — waiting');
    fireEvent.change(range, { target: { value: '14' } });
    expect(state().getByTestId('failure-lab-session')).toHaveTextContent('2');
    expect(screen.getByTestId('failure-step-status')).toHaveTextContent('Confirmed');
  });

  it('retains a positive deficit and keeps reopening blocked after partial coverage', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await choose(user, 'Only part of the debt is paid');
    const range = screen.getByLabelText('Recorded action');
    await user.click(range);
    fireEvent.change(range, { target: { value: '15' } });
    expect(state().getByTestId('failure-lab-deficit')).toHaveTextContent(/^2 MockUSD$/);
    expect(state().getAllByText('Not ready')).toHaveLength(2);
    fireEvent.change(range, { target: { value: '19' } });
    expect(state().getByTestId('failure-lab-deficit')).toHaveTextContent(/^0 MockUSD$/);
    expect(state().getByTestId('failure-lab-session')).toHaveTextContent('1');
    expect(screen.getByTestId('failure-step-status')).toHaveTextContent('Blocked');
  });

  it('keeps the under-margined callback closed and does not infer acknowledgement', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await choose(user, 'Not enough money to trade');
    const range = screen.getByLabelText('Recorded action');
    await user.click(range);
    fireEvent.change(range, { target: { value: '15' } });
    expect(state().getByTestId('failure-lab-phase')).toHaveTextContent('CLOSED');
    expect(state().getByTestId('failure-lab-session')).toHaveTextContent('1');
    expect(screen.getByTestId('failure-step-status')).toHaveTextContent('Blocked');
    expect(screen.queryByText('Confirmed')).not.toBeInTheDocument();
  });

  it('never opens a conflicting close', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await choose(user, 'Two closes disagree');
    await user.click(screen.getByRole('button', { name: 'Jump to next problem' }));
    expect(state().getByTestId('failure-lab-phase')).toHaveTextContent('CLOSED');
    expect(state().getByTestId('failure-lab-session')).toHaveTextContent('1');
    expect(screen.getByTestId('failure-step-status')).toHaveTextContent('Conflicting records');
  });

  it('does not settle twice or regress the session on replay', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await choose(user, 'Same close arrives twice');
    const range = screen.getByLabelText('Recorded action');
    fireEvent.change(range, { target: { value: '15' } });
    expect(state().getByTestId('failure-lab-session')).toHaveTextContent('2');
    expect(state().getByTestId('failure-lab-phase')).toHaveTextContent('ACTIVE');
    expect(screen.getByTestId('failure-step-status')).toHaveTextContent('Recorded');
  });

  it('resets the cursor on scenario change and on reset scenario', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await user.click(screen.getByRole('button', { name: 'Next action' }));
    expect(screen.getByTestId('failure-lab-action')).toHaveTextContent('Action 1');
    await choose(user, 'Only part of the debt is paid');
    expect(screen.getByTestId('failure-lab-action')).toHaveTextContent('Initial state');
    await user.click(screen.getByRole('button', { name: 'Next action' }));
    await user.click(screen.getByRole('button', { name: 'Reset scenario' }));
    expect(screen.getByTestId('failure-lab-action')).toHaveTextContent('Initial state');
  });

  it('guides the debt-to-margin recovery without treating the resume request as activation', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await user.click(screen.getByRole('button', { name: 'View the recovery proof' }));
    expect(screen.getByLabelText('Choose a failure case')).toHaveValue('partial-coverage');
    const guide = within(screen.getByTestId('recovery-guide'));
    expect(guide.getByRole('heading', { name: 'The round closes with money still owed.' })).toBeInTheDocument();
    expect(state().getByTestId('failure-lab-deficit')).toHaveTextContent(/^5 MockUSD$/);
    await user.click(guide.getByRole('button', { name: '3 · Debt cleared' }));
    expect(guide.getByRole('heading', { name: 'Debt cleared. Still closed.' })).toBeInTheDocument();
    expect(state().getByTestId('failure-lab-phase')).toHaveTextContent('CLOSED');
    expect(guide.getByText('Paying the debt did not start the next round.', { exact: true })).toBeInTheDocument();
    await user.click(guide.getByRole('button', { name: '6 · Open requested' }));
    expect(guide.getByRole('heading', { name: 'Reactive asks to open the next round.' })).toBeInTheDocument();
    expect(state().getByTestId('failure-lab-phase')).toHaveTextContent('CLOSED');
    await user.click(guide.getByRole('button', { name: '7 · Trading resumes' }));
    expect(guide.getByRole('heading', { name: 'The next round is open.' })).toBeInTheDocument();
    expect(state().getByTestId('failure-lab-phase')).toHaveTextContent('ACTIVE');
  });

  it('announces a checkpoint concisely without making both detail panels live regions', async () => {
    const user = userEvent.setup();
    render(<FailureLab loader={loader} />);
    await screen.findByTestId('failure-lab-ready');
    await user.click(screen.getByRole('button', { name: 'View the recovery proof' }));
    const lab = document.getElementById('failure-lab')!;
    expect(lab.querySelectorAll('[aria-live], [role="status"]')).toHaveLength(1);
    expect(within(lab).getByRole('status')).toHaveTextContent('The round closes with money still owed.');
    expect(within(lab).getByRole('status')).not.toHaveTextContent('Long margin');
  });

  it('does not show a guided success story if the recovery checkpoints are absent', async () => {
    const changed = structuredClone(library);
    const recovery = changed.traces.find((trace) => trace.scenario.id === 'partial-coverage')!;
    recovery.canonical.testFunction = 'testUnknownRecovery';
    render(<FailureLab loader={async () => changed} />);
    await screen.findByTestId('failure-lab-ready');
    expect(screen.queryByRole('button', { name: 'View the recovery proof' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('recovery-guide')).not.toBeInTheDocument();
  });

  it('fails closed and retries a fresh load without showing substitute state', async () => {
    const user = userEvent.setup();
    const failing = vi.fn<FailureLabLoader>().mockRejectedValueOnce(new Error('SHA-256 mismatch')).mockResolvedValue(library);
    render(<FailureLab loader={failing} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('SHA-256 mismatch');
    expect(screen.queryByTestId('failure-lab-ready')).not.toBeInTheDocument();
    expect(screen.queryByTestId('failure-lab-state')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry failure lab' }));
    await screen.findByTestId('failure-lab-ready');
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
