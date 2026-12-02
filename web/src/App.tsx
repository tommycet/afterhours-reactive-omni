import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AckReturnEvidence } from './components/AckReturnEvidence';
import { OrderLab } from './components/OrderLab';
import { ContinuityDiagram } from './components/ContinuityDiagram';
import { RecoveryMechanism } from './components/RecoveryMechanism';
import { RecordedReplay } from './components/RecordedReplay';
import { FailureLab } from './components/FailureLab';
import { RecordedEvidenceProvider, useRecordedEvidence } from './components/RecordedEvidence';
import { RecordedPublicEvidencePanel, type PublicSession } from './components/PublicEvidence';
import {
  CONTRACTS,
  DEPLOYMENT_TRANSACTIONS,
  LIFECYCLE,
  NETWORKS,
  OBSERVED_LOOP,
  compactHash,
  explorerAddress,
  explorerTransaction,
} from './protocol';

function Arrow() {
  return <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path className="m-arrow__stem" d="M1 6h9" /><path className="m-arrow__head" d="m6.5 2.5 3.5 3.5-3.5 3.5" /></svg>;
}

function Brand() {
  return <span className="brand"><span className="mark mark--initial" aria-hidden="true">A</span><span>AFTERHOURS</span></span>;
}

function SectionHead({ eyebrow, title, lead, index, level = 2 }: { eyebrow: string; title: string; lead?: string; index?: string; level?: 2 | 3 }) {
  const Heading = `h${level}` as 'h2' | 'h3';
  return (
    <header className="section-head">
      <div className="section-head__title">
        <p className="eyebrow">{index ? `${index} / ` : ''}{eyebrow}</p>
        <Heading>{title}</Heading>
      </div>
      {lead ? <p className="section-lead">{lead}</p> : null}
    </header>
  );
}

const NAV_ITEMS = [
  { id: 'top', label: 'Overview' },
  { id: 'demo', label: 'Demo' },
  { id: 'failure-lab', label: 'Failure lab' },
  { id: 'paired-scheduled-proof', label: 'Evidence' },
  { id: 'evidence', label: 'Sessions' },
  { id: 'deployments', label: 'Networks' },
] as const;

function Header() {
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('');
  const navRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const marker = window.scrollY + Math.min(window.innerHeight * 0.35, 280);
      let current = '';
      let currentTop = -Infinity;
      for (const { id } of NAV_ITEMS) {
        const section = document.getElementById(id);
        if (!section) continue;
        const top = section.getBoundingClientRect().top + window.scrollY;
        if (top <= marker && top > currentTop) {
          current = id;
          currentTop = top;
        }
      }
      setActiveSection(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  useEffect(() => {
    const nav = navRef.current;
    const toggle = toggleRef.current;
    const main = document.querySelector<HTMLElement>('main');
    const footer = document.querySelector<HTMLElement>('footer');
    if (!nav || !toggle) return;
    if (main) main.inert = open;
    if (footer) footer.inert = open;
    if (!open) return;

    const frame = requestAnimationFrame(() => nav.querySelector<HTMLElement>('.nav__link')?.focus({ preventScroll: true }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        requestAnimationFrame(() => toggle.focus({ preventScroll: true }));
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = [...nav.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
        .filter((control) => control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || !nav.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const desktop = window.matchMedia('(min-width: 821px)');
    const onDesktop = (event: MediaQueryListEvent) => { if (event.matches) setOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', onDesktop);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', onDesktop);
      if (main) main.inert = false;
      if (footer) footer.inert = false;
    };
  }, [open]);

  const close = () => setOpen(false);
  return (
    <nav className="nav" id="site-navigation" aria-label="Primary navigation" ref={navRef}>
      <div className="wrap nav__bar">
        <a className="nav__logo" href="#top" aria-label="AFTERHOURS home" onClick={close}><Brand /></a>
        <div className={`nav__links${open ? ' is-open' : ''}`} id="navigation-links">
          {NAV_ITEMS.map(({ id, label }) => <a key={id} className={`nav__link${activeSection === id ? ' is-current' : ''}`} href={`#${id}`} aria-current={activeSection === id ? 'location' : undefined} onClick={close}>{label}</a>)}
        </div>
        <a className="btn btn--primary nav__cta" href="#demo">Try the walkthrough <Arrow /></a>
        <button className="nav__toggle" id="navigation-toggle" type="button" aria-label="Toggle navigation" aria-controls="navigation-links" aria-expanded={open} ref={toggleRef} onClick={() => setOpen((value) => !value)}><span /><span /></button>
      </div>
    </nav>
  );
}

function Hero() {
  return (
    <section className="hero" id="top">
      <div className="wrap hero__grid">
        <div className="hero__copy">
          <p className="eyebrow">Reactive Omni · Public testnet prototype</p>
          <h1>Settle the old round.<br /><span>Then open the next.</span></h1>
          <p className="hero__lead">For builders of cross-chain trading books: sending a close request does not mean the money has settled. AFTERHOURS keeps the next round waiting until the book confirms the close, with no unpaid deficit and enough margin.</p>
          <div className="hero__cta">
            <a className="btn btn--primary btn--xl" href="#demo">Walk through the demo <Arrow /></a>
            <a className="btn btn--secondary" href="#paired-scheduled-proof">Inspect six receipts</a>
            <a className="hero-recovery-link" href="#failure-lab">Test the recovery gate <Arrow /></a>
          </div>
          <p className="hero__scope">Read-only evidence explorer + recorded failure lab · Authorized reference fixture<br />No live price feed, wallet, or transaction submission.</p>
        </div>
        <ContinuityDiagram />
      </div>
      <div className="wrap overview-context">
        <div><span>The risk</span><p>The next round starts while the last round’s balances are still unresolved.</p></div>
        <div><span>The rule</span><p>Confirm the close. Clear the deficit. Check margin. Only then reopen.</p></div>
        <div><span>The proof</span><p>Recorded close 4 → open 5. Six receipts across three testnets.</p></div>
      </div>
      <div className="wrap"><RecoveryMechanism /></div>
    </section>
  );
}

function Rail() {
  return (
    <details className="technical-disclosure historical-disclosure" id="rail">
      <summary><span>Historical close-1/open-2 route</span><small>Receipts and missed budget</small></summary>
      <div className="disclosure-content">
        <SectionHead level={3} eyebrow="RETAINED FOR AUDIT" title="Historical close-1/open-2 route." lead="This earlier route crossed into open 2 but missed its 120-second budget. It remains separate from the accepted close-4/open-5 proof." />
        <div className="measured-loop" data-testid="public-measurement-status">
          <ol className="lifecycle-list rail-route">
            {LIFECYCLE.map((step, index) => <li key={step.number} data-testid={`public-stage-${index + 1}`}><span className="lifecycle-number">{step.number}</span><div className="lifecycle-title"><h3>{step.title}</h3><p>{step.chain} · {step.detail}</p></div><strong className="lifecycle-delta">{step.delta}</strong><a href={explorerTransaction(step.role, step.hash)} target="_blank" rel="noreferrer noopener" aria-label={`${step.title} transaction`}><code>{compactHash(step.hash, 10, 6)}</code><Arrow /></a></li>)}
          </ol>
        </div>
        <div className="loop-note">
          <div><span>HISTORICAL CLOSE-1 → OPEN-2</span><strong>{OBSERVED_LOOP.loop.closeOriginToOpenCallbackSeconds}s</strong></div>
          <div><span>OPERATOR BUDGET</span><strong>{OBSERVED_LOOP.loop.budgetSeconds}s</strong></div>
          <div className="budget-result"><span>BUDGET RESULT</span><strong>{OBSERVED_LOOP.loop.budgetPassed ? 'PASS' : 'FAILED'}</strong></div>
          <p>Close-1 origin to open-2 callback. Origin→Reactive legs are +{OBSERVED_LOOP.deltas.closeOriginToReactive.seconds}s; both Reactive→destination callbacks are +{OBSERVED_LOOP.deltas.closeReactiveToCallback.seconds}s. The +{OBSERVED_LOOP.deltas.closeCallbackToOpenOrigin.seconds}s middle interval includes operator work. One block-header observation; latency guarantees remain outside the evidence.</p>
        </div>
      </div>
    </details>
  );
}
const PAIRED_SCHEDULED_STEPS = [
  { number: '01', title: 'Close 4 observed', role: 'origin' as const, chain: 'Base Sepolia', detail: 'Session 4 · round 8 · reason 1 · cutoff 1795598548', delta: 'Start', hash: '0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8', blockNumber: '63383438' },
  { number: '02', title: 'Close 4 requested', role: 'reactive' as const, chain: 'Reactive Lasna', detail: 'Session 4 · round 8 · callback request', delta: '+0 seconds', hash: '0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5', blockNumber: '9206805' },
  { number: '03', title: 'Close 4 acknowledged', role: 'destination' as const, chain: 'Unichain Sepolia', detail: 'Session 4 · destination acknowledgement · deficit 0', delta: '+3 seconds', hash: '0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73', blockNumber: '68746131' },
  { number: '04', title: 'Open 5 observed', role: 'origin' as const, chain: 'Base Sepolia', detail: 'Session 5 · round 9 · operator work included · exact close-4 parent', delta: '+376 seconds', hash: '0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8', blockNumber: '63385334' },
  { number: '05', title: 'Open 5 requested', role: 'reactive' as const, chain: 'Reactive Lasna', detail: 'Session 5 · round 9 · callback request', delta: '+0 seconds', hash: '0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b', blockNumber: '9207160' },
  { number: '06', title: 'Open 5 acknowledged', role: 'destination' as const, chain: 'Unichain Sepolia', detail: 'Session 5 · round 9 · destination accounting acknowledged', delta: '+3 seconds', hash: '0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334', blockNumber: '68746510' },
];

const PAIRED_ORDERS = [
  { label: 'Long order · side 0 · 1e18', hash: '0x585f8b8d9353822c9c448273499119681e4beb5d46fccd7452a629d10fd79093', timestamp: '1795597888' },
  { label: 'Short order · side 1 · 1e18', hash: '0x04c55e4753024ec0115b0b77ba5da6c2d9cfd510d6d17db94dd4e517ec1a362c', timestamp: '1795597890' },
];

function PairedScheduledProof() {
  const { state, retry } = useRecordedEvidence();
  return (
    <section className="section proof-section" id="paired-scheduled-proof" data-testid="paired-scheduled-proof">
      <div className="wrap">
        <SectionHead index="02" eyebrow="RECORDED EVIDENCE" title={state.status === 'ready' ? "Six receipts. One linked outcome." : "Inspect the recorded route."} lead={state.status === 'ready' ? "The validated November 25 close acknowledgement and next open preserve the same accounting. Order/pairing facts are separately sourced below. This is not a live feed." : "Recorded outcomes are shown only after the canonical artifact passes validation."} />
        {state.status === 'loading' ? <p role="status">Loading the recorded proof…</p> : null}
        {state.status === 'error' ? <div className="replay-feedback evidence-error" role="alert"><h3>Recorded proof is unavailable.</h3><p>{state.message}</p><p>Receipts, accounting and budget verdict are withheld until the artifact validates.</p><button className="btn btn--secondary" type="button" onClick={retry}>Retry recorded proof</button></div> : null}
        {state.status === 'ready' ? <div data-testid="recorded-proof-ready">
        <div className="proof-summary">
          <article><span className="proof-summary__number">04</span><div><small>BASE → UNICHAIN</small><h3>Session 4 closed</h3><p>The validated acknowledgement records covered claims and zero deficit. The separately linked operator report describes the paired zero-PnL case.</p></div><span className="status-pill"><i /> Paired</span></article>
          <div className="proof-continuity" aria-hidden="true"><span />Origin parent link<span /></div>
          <article><span className="proof-summary__number">05</span><div><small>REACTIVE → UNICHAIN</small><h3>Session 5 opened</h3><p>The next-open acknowledgement preserved escrow, claims and zero deficit. Parent lineage is origin/verifier evidence.</p></div><span className="status-pill"><i /> Open</span></article>
        </div>
        <details className="technical-disclosure">
          <summary><span>Inspect six receipts and accounting</span><small>382 seconds · 376s operator interval</small></summary>
          <div className="disclosure-content">
            <div className="measured-loop" data-testid="paired-scheduled-measurement">
              <ol className="lifecycle-list rail-route">
                {PAIRED_SCHEDULED_STEPS.map((step, index) => <li key={step.number} data-testid={`paired-scheduled-stage-${index + 1}`}><span className="lifecycle-number">{step.number}</span><div className="lifecycle-title"><h3>{step.title}</h3><p>{step.chain} · {step.detail}</p></div><strong className="lifecycle-delta">{step.delta}</strong><a href={explorerTransaction(step.role, step.hash)} target="_blank" rel="noreferrer noopener" aria-label={`${step.title} transaction`}><code>{compactHash(step.hash, 10, 6)}</code><Arrow /></a></li>)}
              </ol>
            </div>
            <div className="loop-note">
              <div><span>CLOSE-4 → OPEN-5</span><strong>382s</strong></div>
              <div><span>OPERATOR BUDGET</span><strong>600s</strong></div>
              <div><span>BUDGET RESULT</span><strong>PASS</strong></div>
              <p>The 382s / 600s observation is operator-inclusive: its +376s middle interval is operator work, with measured deltas +0s, +3s, +376s, +0s and +3s. Seconds come from independent chain block headers; end-to-end p50 and SLA claims remain outside this record. Acceptance is safe-only: safe=true and finalized=false; these are post-run RPC observations, not a runtime contract finality gate.</p>
            </div>
            <p className="evidence-source-note">Separate operator pairing/accounting report: <a href="./evidence/pair-4-result.json" target="_blank" rel="noreferrer noopener">pair-4-result.json ↗</a> · <a href="./evidence/execution-report.md" target="_blank" rel="noreferrer noopener">execution report ↗</a>. The six forward receipts do not independently validate these order/pairing facts.</p>
            <div className="proof-strip">
              <div><strong>PAIRED</strong><span>session 4 · round 7 · paired(slot) = true</span></div>
              <div><strong>50e18 / 50e18</strong><span>long / short claims · fee 0</span></div>
              <div><strong>100e18 / 0</strong><span>accounted escrow / outstanding deficit</span></div>
            </div>
            <div className="session-receipts">
              <div className="console-heading"><span>SESSION 4 / ROUND 7 / ORDERS INCLUDED BEFORE CUTOFF</span><strong>CUTOFF 1795598548</strong></div>
              <div className="receipt-link-grid" data-testid="paired-scheduled-orders">
                {PAIRED_ORDERS.map((order, index) => <a key={order.hash} data-testid={index === 0 ? 'paired-order-long' : 'paired-order-short'} href={explorerTransaction('destination', order.hash)} target="_blank" rel="noreferrer noopener"><span>{order.label}</span><small>Unichain Sepolia · nonce 2 · block timestamp {order.timestamp}</small><code>{compactHash(order.hash, 10, 6)} ↗</code></a>)}
              </div>
            </div>
            <AckReturnEvidence loop={state.loop} />
          </div>
        </details>
        </div> : null}
      </div>
    </section>
  );
}


const tx = (label: string, role: PublicSession['receipts'][number]['role'], hash: string, blockNumber?: string): PublicSession['receipts'][number] => ({ label, role, hash, blockNumber });

const SESSIONS: PublicSession[] = [
  {
    id: '1', label: 'Session 1', status: 'CLOSED UNPAIRED', title: 'Closed unpaired.',
    copy: 'The cutoff passed with no submitted orders. The session closed at basis with zero deficit.',
    facts: [['Outcome', 'TIMEOUT_CLOSED_UNPAIRED'], ['Orders', '0 submitted'], ['Long / short claims', '100e18 / 100e18'], ['Accounted escrow', '200e18'], ['Outstanding deficit', '0']],
    note: 'The historical close-1/open-2 route remains separate from the accepted close-4/open-5 paired scheduled proof.',
    receipts: [
      tx('Open origin', 'origin', '0x65288c7b5090b1e8e0baa4c4846d5c1e85647a47382c558cdc0b7a9498edab2c'),
      tx('Open Reactive request', 'reactive', '0xb243ba50fcf9e97347660117b655f77f74cd389b20536cd3c3468e725472c364'),
      tx('Open destination ACK', 'destination', '0x923400f51da543912cb1a12200e5266d3c12e9ed0e2e6351bc01bed7d41c03dd'),
      tx('Open Lasna ACK', 'reactive', '0x46541f6c15cda2a6edd078b72952f4ac5cde28a101ec00b0099d3409e4bfb880'),
      tx('Scheduled close origin', 'origin', OBSERVED_LOOP.events.close.origin.txHash, OBSERVED_LOOP.events.close.origin.blockNumber),
      tx('Close Reactive request', 'reactive', OBSERVED_LOOP.events.close.reactive.txHash, OBSERVED_LOOP.events.close.reactive.blockNumber),
      tx('Close destination ACK', 'destination', OBSERVED_LOOP.events.close.callback.txHash, OBSERVED_LOOP.events.close.callback.blockNumber),
      tx('Close Lasna ACK', 'reactive', '0x7cf9ca99969816d7b67544b5b91b9cac3dc50f6b52ba61a598aa66e15d099457'),
    ],
  },
  {
    id: '2', label: 'Session 2', status: 'COVERED', title: 'Insolvency paused the loop.',
    copy: 'A valid unscheduled close at 205 left a 5e18 outstanding deficit. The book entered PAUSED_INSOLVENT; coverage and withdrawal followed.',
    facts: [['Phase at close', 'PAUSED_INSOLVENT'], ['Long claim', '205e18'], ['Short claim', '0'], ['Accounted escrow', '200e18'], ['Outstanding deficit', '5e18']],
    note: 'Early close, not a scheduled cutoff. The deficit was subsequently covered and the long claim withdrawn.',
    receipts: [
      tx('Open origin', 'origin', OBSERVED_LOOP.events.open.origin.txHash, OBSERVED_LOOP.events.open.origin.blockNumber),
      tx('Open Reactive request', 'reactive', OBSERVED_LOOP.events.open.reactive.txHash, OBSERVED_LOOP.events.open.reactive.blockNumber),
      tx('Open destination ACK', 'destination', OBSERVED_LOOP.events.open.callback.txHash, OBSERVED_LOOP.events.open.callback.blockNumber),
      tx('Open Lasna ACK', 'reactive', '0x48ee220fc88a521ccced2936881c52ddd4ff63491e1ef64630bb35c9e18df1fb'),
      tx('Long order', 'destination', '0xf2dcaca98228164369ee97db64a9d71e3a70ef5302fed70be247e18b01ff2f80'),
      tx('Short order', 'destination', '0xcf180859b1a17b4689b8f2f5bf6ed5650ac16c8657994b1e501630007ec9c18e'),
      tx('Early close origin', 'origin', '0x4a06e7cbaa2188cd9c85d6b361c12263ec615d4e8a61e611a1d8a8943ca6c33a'),
      tx('Close Reactive request', 'reactive', '0x9ede88e3f1118ee7363f8ec65c85645e819d7bd6b1f2647e6192c48d0b67562a'),
      tx('Close destination ACK', 'destination', '0x7a6fd46d16012458f189d3d8018f85c2c09442cb5e5ee05db3750cfc1a6934fa'),
      tx('Close Lasna ACK', 'reactive', '0x04dce90eaf6b239d05c8488b649378f3e779c8223cee7dc59dc976af4652850b'),
      tx('Cover 5e18 deficit', 'destination', '0x86d02fde5b01df63e33f6393c7d941dd1170a94a3421a305231811feee34f1c4'),
      tx('Withdraw 205e18 long claim', 'destination', '0x4e07ac66ff4082664e0d85fb9c610d0e58899571f950efe15651c688cce0837f'),
    ],
  },
  {
    id: '3', label: 'Session 3', status: 'CLOSED UNPAIRED', title: 'Closed unpaired at its scheduled cutoff.',
    copy: 'After fresh margin and the explicit owner-gated resume, historical session 3 closed unpaired at scheduled cutoff/effective time 1795464725. Close 3 used reason 1 in round 6; session 4 followed separately.',
    facts: [['Phase at close', 'CLOSED_UNPAIRED'], ['Close round', '6'], ['Cutoff / effective time', '1795464725'], ['Long / short claims', '50e18 / 50e18'], ['Outstanding deficit', '0']],
    note: 'This is historical, not a current ACTIVE session. Open 3 began at basis 205e18 after deficit coverage; scheduled close 3 later completed unpaired.',
    receipts: [
      tx('Long fresh-margin deposit', 'destination', '0x9414670e11dba721a71d6d82c8085f8708ac18657c9db5971fdb31aa43d1288d'),
      tx('Short fresh-margin deposit', 'destination', '0xb2e15e58d93f79d767625d238542630aefb92d892789ec6da1931e048a7521c3'),
      tx('Open origin', 'origin', '0x220cfde08dab3ae7ef25a7a245c162c3b59656c786bca6cdc9c5efaf8a50bedf'),
      tx('Resume after coverage', 'reactive', '0x2046ac6391260817297bba0811fff5204b6f656b87497745c586008b532733f0'),
      tx('Open destination ACK', 'destination', '0x8b4f8315212e9f48ea53778643657772291dda7084d5c0a344628c374d909b39'),
      tx('Open Lasna ACK', 'reactive', '0x5effc0592e080c88080d3bb44ce21ecb8e93a71042ff6b1252928dfd85d6f9ff'),
      tx('Scheduled close-3 origin', 'origin', '0x171976ce3d8b19f0ab22174572ae3da6a31997893cba59d3009bc031c796fbfa'),
      tx('Close-3 Reactive request', 'reactive', '0xcf6d045b90f882724e8a413d01c42aeb6efa674c0b062acc56ed0b57daea3f8e'),
      tx('Close-3 destination ACK', 'destination', '0x315faaf2e947d9272ee2c49640809234f63c98f1808d6a5adbd8115a431a9bff'),
    ],
  },
  {
    id: '4', label: 'Session 4', status: 'CLOSED PAIRED', title: 'Session 4 paired before cutoff.',
    copy: 'Long and short 1e18 orders paired in session 4 / round 7 before cutoff 1795598548. Scheduled close 4 then used reason 1 in round 8 and acknowledged 50e18 claims to each party with zero deficit.',
    facts: [['Close outcome', 'CLOSED_PAIRED'], ['Close round / reason', '8 / 1'], ['Cutoff', '1795598548'], ['Long / short claims', '50e18 / 50e18'], ['Accounted escrow', '100e18'], ['Fee / deficit', '0 / 0']],
    note: 'Both order receipts succeeded strictly before the cutoff and paired(slot) returned true. The origin open-5 record names close-4 as parent; the verifier checks equality.',
    receipts: [
      tx('Open-4 origin', 'origin', '0xc0dc8aa1aaa11b0e9e559d54b5e726409f39760ca9b44934858488e4a0ccb4d2'),
      tx('Open-4 Reactive request', 'reactive', '0xd85a7e97a5e5a383189d069558f59befd652711567870709e71bdb41cad7dd85'),
      tx('Open-4 destination ACK', 'destination', '0x1d4f89a5d16cff9d78d244ee411f8445db0f7f7fa984efef129a3561dca0f3d2'),
      tx('Long order · side 0 · 1e18', 'destination', PAIRED_ORDERS[0].hash),
      tx('Short order · side 1 · 1e18', 'destination', PAIRED_ORDERS[1].hash),
      tx('Scheduled close-4 origin', 'origin', PAIRED_SCHEDULED_STEPS[0].hash, PAIRED_SCHEDULED_STEPS[0].blockNumber),
      tx('Close-4 Reactive request', 'reactive', PAIRED_SCHEDULED_STEPS[1].hash, PAIRED_SCHEDULED_STEPS[1].blockNumber),
      tx('Close-4 destination ACK', 'destination', PAIRED_SCHEDULED_STEPS[2].hash, PAIRED_SCHEDULED_STEPS[2].blockNumber),
    ],
  },
  {
    id: '5', label: 'Session 5', status: 'OPEN ACKNOWLEDGED', title: 'Open-5 followed the acknowledged close.',
    copy: 'The origin open-5 / round-9 record names close-4’s digest as parent; the evidence verifier checks that link. Its destination acknowledgement preserved 50e18 / 50e18 claims, 100e18 accounted escrow, zero fee and zero outstanding deficit.',
    facts: [['Acknowledgement', 'SESSION 5 / ROUND 9'], ['Long / short claims', '50e18 / 50e18'], ['Accounted escrow', '100e18'], ['Fee claim', '0'], ['Outstanding deficit', '0']],
    note: 'This is an acknowledged open, not a finalized claim. The accepted observation required safe checks and measured 382 seconds against its separate 600-second budget.',
    receipts: [
      tx('Open-5 origin', 'origin', PAIRED_SCHEDULED_STEPS[3].hash, PAIRED_SCHEDULED_STEPS[3].blockNumber),
      tx('Open-5 Reactive request', 'reactive', PAIRED_SCHEDULED_STEPS[4].hash, PAIRED_SCHEDULED_STEPS[4].blockNumber),
      tx('Open-5 destination ACK', 'destination', PAIRED_SCHEDULED_STEPS[5].hash, PAIRED_SCHEDULED_STEPS[5].blockNumber),
    ],
  },
];

function Sessions() {
  const { state } = useRecordedEvidence();
  const [selected, setSelected] = useState(3);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const session = SESSIONS[selected];
  const select = (index: number) => {
    setSelected(index);
    tabs.current[index]?.focus();
  };
  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % SESSIONS.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + SESSIONS.length) % SESSIONS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = SESSIONS.length - 1;
    if (next === null) return;
    event.preventDefault();
    select(next);
  };
  return (
    <div className="session-explorer">
      <div className="session-tabs" role="tablist" aria-label="Select a public session">
        {SESSIONS.map((item, index) => <button type="button" role="tab" id={`session-tab-${item.id}`} aria-selected={selected === index} aria-controls="session-panel" tabIndex={selected === index ? 0 : -1} key={item.id} ref={(node) => { tabs.current[index] = node; }} className={selected === index ? 'is-selected' : ''} onClick={() => setSelected(index)} onKeyDown={(event) => onTabKeyDown(event, index)}><span>{item.label}</span><small>{state.status === 'ready' ? item.status : 'Evidence pending'}</small></button>)}
      </div>
      <div className="session-panel" role="tabpanel" id="session-panel" aria-labelledby={`session-tab-${session.id}`}>
        {state.status === 'ready' ? <article className="session-detail" aria-live="polite">
          <div className="session-detail__copy"><span className="session-status">SESSION {session.id} / {session.status}</span><h3>{session.title}</h3><p>{session.copy}</p></div>
          <p className="evidence-source-note">Operator report history, not a fresh RPC reading. <a href="./docs/public-testnet-20261123.md">Read historical session sources ↗</a></p>
        </article> : null}
        <RecordedPublicEvidencePanel session={session} />
      </div>
    </div>
  );
}

function Evidence() {
  return (
    <section className="section evidence-section" id="evidence">
      <div className="wrap">
        <SectionHead index="03" eyebrow="SESSION HISTORY" title="Five sessions. Five distinct outcomes." lead="Select a session to understand what happened. Open its evidence only when you want the underlying receipts and accounting." />
        <Sessions />
        <Rail />
      </div>
    </section>
  );
}

function OrderSection() {
  return (
    <details className="technical-disclosure developer-disclosure" id="order-lab">
      <summary><span>Build an order payload</span><small>Local EIP-712 tool · no wallet required</small></summary>
      <div className="disclosure-content">
        <p className="disclosure-intro">Edit the fields and copy the typed data locally. This tool does not sign, submit, or execute a transaction.</p>
        <OrderLab />
        <div className="order-notes">
          <p>The deployed book requires a positive limit price no greater than MAX_PRICE.</p>
          <p>Long limits must meet or exceed the active entry basis; short limits must stay at or below it.</p>
          <p>A valid payload still needs the correct active session, round, cutoff, unused nonce, party margin and party signature.</p>
        </div>
      </div>
    </details>
  );
}

const RULES = [
  { number: '01', title: 'Schedule the order cutoff', copy: 'EIP-712 binds chain, book, instrument, party, session, round and expiry. Session 1 closed scheduled and unpaired; session 2 closed early with deficit; session 4 paired before its scheduled cutoff and crossed into acknowledged open 5.', tag: 'SCHEDULED CUTOFF' },
  { number: '02', title: 'Bound the Reactive callback', copy: `Reactive requests name the destination and provider gas limit: ${OBSERVED_LOOP.events.close.reactive.request.callbackGasLimit} for close-1 and ${OBSERVED_LOOP.events.open.reactive.request.callbackGasLimit} for open-2. A request receipt precedes acknowledgement; the two records have distinct roles.`, tag: 'PROVIDER-BOUNDED CALLBACK' },
  { number: '03', title: 'Enforce the settlement transition', copy: 'The destination acknowledgement carries claims, escrow and outstanding deficit. Reactive gates on the prior close acknowledgement. The origin records the parent digest; Unichain checks session, round, basis, solvency and margin. Replay creates no new economic transition.', tag: 'ACKNOWLEDGED SETTLEMENT' },
];

const HOW_IT_WORKS = [
  { number: '01', title: 'Commit the reference event', copy: 'An authorized reporter publishes the session event on Base Sepolia. The fixture is explicit; no live exchange feed is implied.' },
  { number: '02', title: 'Request, then acknowledge', copy: 'Reactive observes the event and requests a callback. Unichain settles the book and emits a separate acknowledgement.' },
  { number: '03', title: 'Gate the next open', copy: 'The coordinator waits for the close acknowledgement. Unichain enforces the next session and round, prior close price, solvency and margin. Missing or disputed evidence withholds the handoff.' },
];

function Protocol() {
  return (
    <section className="section protocol-section" id="protocol">
      <div className="wrap">
        <SectionHead eyebrow="UNDER THE HOOD" title="Different chains. One ordered handoff." lead="A destination clock cannot observe an unscheduled reference event on Base. Reactive supplies event-driven coordination; the destination contract still enforces callback authentication and economic state." />
        <div className="how-grid">{HOW_IT_WORKS.map((rule) => <article key={rule.number}><span>{rule.number}</span><h3>{rule.title}</h3><p>{rule.copy}</p></article>)}</div>
        <div className="developer-tools">
          <OrderSection />
          <details className="technical-disclosure developer-disclosure">
            <summary><span>Inspect the contract interface</span><small>Rules, lifecycle, and accounting</small></summary>
            <div className="disclosure-content">
              <div className="protocol-layout">
                <div className="protocol-code"><div className="code-head"><span>DESTINATION / SESSIONBOOK</span><span>SOLIDITY</span></div><code><span>submitOrder(</span><strong>Order o, bytes signature</strong><span>) → orderHash</span></code><div className="protocol-distinctions"><p><span>SCHEDULED CUTOFF</span>Expiry + session + round</p><p><span>PROVIDER CALLBACK</span>Gas limit + destination ACK</p></div><div className="invariant"><span>ACCOUNTING INVARIANT</span><strong>claims = accountedEscrow<br />+ outstandingDeficit</strong></div></div>
                <div className="protocol-rules">{RULES.map((rule) => <article key={rule.number}><span>{rule.number}</span><div><small>{rule.tag}</small><h3>{rule.title}</h3><p>{rule.copy}</p></div></article>)}</div>
              </div>
              <Lifecycle />
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}

function Lifecycle() {
  return (
    <div className="lifecycle-section" id="lifecycle" aria-label="Signed intent to acknowledged settlement">
      <SectionHead level={3} eyebrow="INTENT → ACKNOWLEDGEMENT" title="Settlement lifecycle from signed intent to enforcement." lead="The signed order declares its boundary. The destination acknowledgement records the economic transition. Origin-record parent equality is checked by the evidence verifier, not by the destination callback." />
      <div className="settlement-states">
        <article className="intent-state">
          <span className="state-label">01 / SIGNED INTENT</span>
          <h3>An order names every boundary.</h3>
          <p>Chain, verifying contract, instrument, party, session, round, size, limit, nonce and expiry stay inside the EIP-712 payload.</p>
          <dl><div><dt>Domain chain</dt><dd>1301</dd></div><div><dt>Verifying contract</dt><dd><code>{compactHash(CONTRACTS.book)}</code></dd></div><div><dt>Execution</dt><dd>Signature required</dd></div></dl>
        </article>
        <div className="state-transition" aria-hidden="true"><span>REACTIVE CALLBACK</span><b>→</b></div>
        <article className="enforced-state">
          <span className="state-label">02 / ACKNOWLEDGED + ENFORCED</span>
          <h3>Open-5 follows close-4.</h3>
          <p>The destination acknowledgement records accounting beyond the callback request. The origin open-5 record names close-4 as its parent; the verifier checks equality. Unichain does not receive the parent bytes.</p>
          <dl><div><dt>Long / short claims</dt><dd>50e18 / 50e18</dd></div><div><dt>Accounted escrow</dt><dd>100e18</dd></div><div><dt>Outstanding deficit</dt><dd>0</dd></div><div><dt>Origin parent · verifier checked</dt><dd><code>{compactHash('0x624eac377eebe180ac24023798ac4fa398f56944c270f2485a345e39e3c19cd7')}</code></dd></div></dl>
          <a className="state-proof" href={explorerTransaction('destination', PAIRED_SCHEDULED_STEPS[5].hash)} target="_blank" rel="noreferrer noopener">Inspect open-5 destination ACK <Arrow /></a>
        </article>
      </div>
    </div>
  );
}

function Deployments() {
  return (
    <section className="section deployments-section" id="deployments">
      <div className="wrap">
        <SectionHead index="04" eyebrow="PUBLIC NETWORKS" title="Three networks. Clear boundaries." lead="Every claim links to a public explorer. Production deployment, asset bridging, and latency promises remain outside scope." />
        <div className="deployment-records">
          {NETWORKS.map((network, index) => <article key={network.chain} data-testid={`public-deployment-${network.role}`}><span className="deployment-index">0{index + 1}</span><small>{network.job}</small><h3>{network.chain}</h3><p>{network.contract}</p><a className="text-link" href={explorerAddress(network.role, network.address)} target="_blank" rel="noreferrer noopener">View contract <span aria-hidden="true">↗</span></a></article>)}
        </div>
        <div className="scope-facts"><span>Authorized fixture · no live oracle</span><span>Safe, not finalized</span><span>No latency SLA</span></div>
        <details className="technical-disclosure">
          <summary><span>Contract addresses and execution readings</span><small>Deployments, chain IDs, and gas</small></summary>
          <div className="disclosure-content deployment-details">
            <div className="deployment-addresses">{NETWORKS.map((network) => <article key={network.chain}><h3>{network.contract}</h3><p>{network.chain} · chain ID {network.id}</p><dl><div><dt>Address</dt><dd><a href={explorerAddress(network.role, network.address)} target="_blank" rel="noreferrer noopener"><code>{network.address}</code> ↗</a></dd></div><div><dt>Deployment transaction</dt><dd><a href={explorerTransaction(network.role, DEPLOYMENT_TRANSACTIONS[network.role])} target="_blank" rel="noreferrer noopener"><code>{compactHash(DEPLOYMENT_TRANSACTIONS[network.role], 14, 10)}</code> ↗</a></dd></div></dl></article>)}</div>
            <aside className="gas-panel"><span>REACT EXECUTION / 23 NOV 2026</span><h3>React execution under the configured cap.</h3><div className="gas-reading"><strong>451,468</strong><span>maximum observed gas · 23 Nov 2026</span></div><div className="gas-track" role="meter" aria-label="Maximum observed React gas" aria-valuemin={0} aria-valuemax={900000} aria-valuenow={451468} aria-valuetext="451,468 of 900,000 gas cap"><i /></div><div className="gas-cap"><span>0</span><span>900,000 gas cap</span></div><p>Open 3’s 120,355-gas resume-only transaction excludes origin-event processing, which occurred separately.</p></aside>
          </div>
        </details>
        <Limits />
      </div>
    </section>
  );
}

const LIMITS = [
  'Three distinct paths are public: session 1 scheduled unpaired; session 2 unscheduled early close with a 5e18 deficit; session 4 paired scheduled cutoff followed by acknowledged open 5.',
  'Session 3 required the explicit owner-gated resume path after deficit coverage. A second close acknowledgement did not release it automatically.',
  'No live exchange, Chainlink or issuer feed is integrated. The deployment remains a public testnet explorer; production perpetuals and asset bridging are outside scope.',
  'Public RPC latest reads occasionally lagged exact receipt blocks. Accounting claims were checked at receipt blocks when necessary.',
  'The close-4/open-5 acceptance required safe observations with finalized confirmation outside scope; no finalized claim is made for that proof.',
  'Scheduled cutoffs reject late orders locally. Unscheduled reference closes have an unavoidable delivery window before the destination learns of them.',
  'Origin records commit parent lineage and the evidence verifier checks it. Destination callbacks do not carry parent digests; Unichain checks session, round, basis, solvency and margin.',
  'MockUSD and all native balances are testnet-only and have no production value.',
  'Timing comes from independent chain block headers; SLA claims remain outside the record. Historical close-1/open-2 missed its 120-second budget; separate close-4/open-5 passed at 382 seconds against 600 seconds.',
];

function Limits() {
  return (
    <details className="technical-disclosure limits-disclosure" id="limits">
      <summary><span>Read all claim limits</span><small>Scope and evidence qualifications</small></summary>
      <div className="disclosure-content limits-content">
        <ol className="limits-list">{LIMITS.map((limit, index) => <li key={limit}><span>{String(index + 1).padStart(2, '0')}</span><p>{limit}</p></li>)}</ol>
        <aside className="documentation-cta"><span>PUBLIC TESTNET / 23 NOV 2026</span><h3>Public replay documentation.</h3><p>Deployments, correlated transactions, exact accounting, gas observations and claim limits remain attached to the public record.</p><a className="btn btn--secondary" href="./docs/public-testnet-20261123.md" target="_blank" rel="noreferrer noopener">Read public testnet documentation <Arrow /></a></aside>
      </div>
    </details>
  );
}

function Footer() {
  return (
    <footer className="footer closing">
      <div className="wrap">
        <div className="footer-top"><a href="#top" className="footer-brand"><Brand /></a><p>Cross-chain settlement,<br />with evidence attached.</p><a className="btn btn--primary" href="#demo">Replay the recorded run <Arrow /></a></div>
        <div className="footer-columns">
          <div><h3>Explore</h3><a href="#demo">Guided replay</a><a href="#protocol">How it works</a><a href="#evidence">Sessions</a><a href="#order-lab">Order builder</a><a href="#deployments">Networks</a></div>
          <div><h3>Evidence</h3><a href="#limits">Claim limits</a><a href="./docs/public-testnet-20261123.md" target="_blank" rel="noreferrer noopener">Documentation ↗</a><a href="./evidence/public-testnet.json" target="_blank" rel="noreferrer noopener">Evidence JSON ↗</a></div>
        </div>
        <div className="footer-bottom"><span>AFTERHOURS · BUILT ON REACTIVE</span><p>Public testnet evidence only. No production or latency promises.</p></div>
      </div>
    </footer>
  );
}

export default function App() {
  return <><a className="skip-link" href="#main-content">Skip to content</a><Header /><RecordedEvidenceProvider><main id="main-content" tabIndex={-1}><Hero /><RecordedReplay /><PairedScheduledProof /><FailureLab /><Protocol /><Evidence /><Deployments /></main></RecordedEvidenceProvider><Footer /></>;
}
