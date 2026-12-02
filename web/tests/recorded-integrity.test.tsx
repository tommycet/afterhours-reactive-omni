import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { RecordedReplay } from '../src/components/RecordedReplay';
import { parsePublicEvidence } from '../src/api/publicEvidence';
import artifact from '../public/evidence/public-testnet.json';

const SOURCE = './evidence/public-testnet.json';
type Artifact = typeof artifact;
afterEach(() => vi.unstubAllGlobals());

const mutations: [string, (value: Artifact) => void][] = [
  ['receipt block number', (value) => { value.loop.events.close.origin.blockNumber = '63383439'; }],
  ['receipt block hash', (value) => { value.loop.events.close.origin.blockHash = `0x${'1'.repeat(64)}`; }],
  ['destination finality observation', (value) => { value.loop.events.close.callback.finality.safe.observed = false; }],
  ['missing finality', (value) => { delete (value.loop.events.close.callback as Partial<Artifact['loop']['events']['close']['callback']>).finality; }],
  ['finalized observation', (value) => { value.loop.events.open.callback.finality.finalized.observed = true; }],
  ['callback request recipient', (value) => { value.loop.events.close.reactive.request.recipient = `0x${'1'.repeat(40)}`; }],
  ['callback request gas', (value) => { value.loop.events.close.reactive.request.callbackGasLimit = '1'; }],
  ['callback log payload', (value) => { value.loop.events.close.callback.acknowledgement.log.topics[2] = `0x${'1'.repeat(64)}`; }],
  ['alternate valid budget', (value) => { value.loop.loop.budgetSeconds = '900'; }],
  ['operator work flag', (value) => { value.loop.deltas.closeCallbackToOpenOrigin.operatorWorkIncluded = false; }],
];

describe('immutable recorded narrative integrity', () => {
  it.each(mutations)('rejects changed %s even when the generic envelope is structurally valid', async (_name, mutate) => {
    const changed = structuredClone(artifact);
    mutate(changed);
    const parsed = parsePublicEvidence(changed, SOURCE);
    render(<RecordedReplay loader={async () => parsed} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/recorded|canonical/i);
    expect(screen.queryByTestId('recorded-replay-ready')).not.toBeInTheDocument();
  });

  it('does not claim accepted outcomes while evidence is loading', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    const { container } = render(<App />);
    const proof = within(container.querySelector('#paired-scheduled-proof') as HTMLElement);
    expect(proof.queryByRole('heading', { name: 'The last round ended. The next one opened.' })).not.toBeInTheDocument();
    expect(screen.queryByText('Two traders matched in round 4.')).not.toBeInTheDocument();
    expect(screen.queryByTestId('recorded-proof-ready')).not.toBeInTheDocument();
  });

  it('uses one canonical fetch and withholds session claims on schema-valid route drift', async () => {
    const changed = structuredClone(artifact);
    changed.loop.events.close.origin.blockNumber = '63383439';
    const fetcher = vi.fn(async (_url: string) => new Response(JSON.stringify(changed)));
    vi.stubGlobal('fetch', fetcher);
    const { container } = render(<App />);
    const proof = within(container.querySelector('#paired-scheduled-proof') as HTMLElement);
    await proof.findByRole('alert');
    expect(screen.queryByTestId('public-evidence-ready')).not.toBeInTheDocument();
    expect(screen.queryByTestId('recorded-proof-ready')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ack-return-proof')).not.toBeInTheDocument();
    expect(screen.queryByText('Two traders matched in round 4.')).not.toBeInTheDocument();
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('public-testnet.json'))).toHaveLength(1);
  });
});
