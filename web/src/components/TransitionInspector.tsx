import { useState } from 'react';
import type { Snapshot, Trace } from '../api/traces';
import { chainLabel, confidenceCells, formatRaw, formatTimestamp, shortChainId, statusLabel } from '../lib/format';
import { CanonicalSource } from './Provenance';
import { CopyButton } from './CopyButton';
import { RawDisclosure } from './RawDisclosure';

type InspectorTab = 'steps' | 'assertions' | 'raw';

const SNAPSHOT_FIELDS: Array<{ key: keyof Snapshot; label: string }> = [
  { key: 'phase', label: 'Phase' },
  { key: 'currentSession', label: 'Session' },
  { key: 'currentRound', label: 'Round' },
  { key: 'orderCutoff', label: 'Order cutoff' },
  { key: 'entryBasis', label: 'Entry basis' },
  { key: 'longClaim', label: 'Long claim' },
  { key: 'shortClaim', label: 'Short claim' },
  { key: 'feeClaim', label: 'Fee claim' },
  { key: 'accountedEscrow', label: 'Accounted escrow' },
  { key: 'outstandingDeficit', label: 'Outstanding deficit' },
  { key: 'tokenBalance', label: 'Token balance' },
  { key: 'nextLongMarginReady', label: 'Long margin ready' },
  { key: 'nextShortMarginReady', label: 'Short margin ready' },
];

function snapshotValue(snapshot: Snapshot | null, key: keyof Snapshot): string | null {
  if (!snapshot) return null;
  const value = snapshot[key];
  if (typeof value === 'boolean') return value.toString();
  if (key === 'orderCutoff') return formatTimestamp(value);
  if (key === 'phase') return value;
  return formatRaw(value);
}

function SnapshotColumns({ before, after }: { before: Snapshot | null; after: Snapshot | null }) {
  return (
    <div className="snapshot-comparison">
      <div className="snapshot-head">
        <span>Snapshot</span>
        <span>Before</span>
        <span>After</span>
      </div>
      {SNAPSHOT_FIELDS.map(({ key, label }) => {
        const beforeValue = snapshotValue(before, key);
        const afterValue = snapshotValue(after, key);
        const changed = beforeValue !== afterValue;
        return (
          <div key={key} className={`snapshot-row ${changed ? 'snapshot-changed' : ''}`}>
            <span>{label}</span>
            <code>{beforeValue ?? 'not supplied'}</code>
            <code>{afterValue ?? 'not supplied'}</code>
          </div>
        );
      })}
    </div>
  );
}

export function TransitionInspector({ trace, rawJson }: { trace: Trace; rawJson: string }) {
  const [tab, setTab] = useState<InspectorTab>('steps');

  return (
    <section className="section-container inspector" aria-labelledby="inspector-heading" id="inspector">
      <div className="section-header section-header-split">
        <div>
          <p className="kicker">03 / EVIDENCE, NOT FINALITY</p>
          <h2 id="inspector-heading">Transition Inspector</h2>
          <p className="section-lede">
            Every digest, ordinal, snapshot field, assertion and acknowledgement is read only from this canonical
            artifact. Null provenance stays null.
          </p>
        </div>
        <div className="canonical-source-block">
          <CanonicalSource testPath={trace.canonical.testPath} testFunction={trace.canonical.testFunction} seed={trace.canonical.seed} />
          <div className="canonical-path-copy">
            <CopyButton
              text={`${trace.canonical.testPath}::${trace.canonical.testFunction}`}
              label="Copy canonical source path"
              className="button button-small button-ghost"
            />
          </div>
        </div>
      </div>

      <div className="inspector-tabs" role="tablist" aria-label="Trace views">
        {([
          ['steps', `Transitions · ${trace.steps.length}`],
          ['assertions', `Assertions · ${trace.assertions.length}`],
          ['raw', 'Raw JSON'],
        ] as const).map(([id, label]) => (
          <button
            type="button"
            role="tab"
            key={id}
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className={`tab-button ${tab === id ? 'tab-active' : ''}`}
            onClick={() => setTab(id)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault();
                const order: InspectorTab[] = ['steps', 'assertions', 'raw'];
                const current = order.indexOf(tab);
                const next = event.key === 'ArrowRight' ? (current + 1) % 3 : (current + 2) % 3;
                setTab(order[next]!);
              }
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'steps' ? (
        <div role="tabpanel" id="panel-steps" aria-labelledby="tab-steps" className="inspector-panel">
          {trace.steps.length > 0 ? (
            <ol className="step-list" data-testid="transition-list">
              {trace.steps.map((step, index) => (
                <li key={step.id}>
                  <details className={`step-card status-card-${step.status}`} data-testid={`step-${index}`}>
                    <summary>
                      <span className="step-card-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="step-card-title">
                        <strong>{step.label}</strong>
                        <code>{step.id}</code>
                      </span>
                      <span className={`status-pill status-${step.status}`}>{statusLabel(step.status)}</span>
                      <span className="chain-pill">{chainLabel(step.chain)}</span>
                    </summary>
                    <div className="step-card-body">
                      <div className="step-cause">
                        <span className="field-label">Action</span>
                        <p>{step.action}</p>
                      </div>

                      <div className="digest-grid">
                        <div>
                          <span className="field-label">Transition key / digest</span>
                          {step.transitionKey ? (
                            <>
                              <code className="digest-value" data-testid={`transition-key-${index}`}>{step.transitionKey}</code>
                              <CopyButton text={step.transitionKey} className="button button-tiny button-ghost" />
                            </>
                          ) : (
                            <span className="null-value">not supplied</span>
                          )}
                        </div>
                        <div>
                          <span className="field-label">Payload digest</span>
                          {step.payloadDigest ? (
                            <>
                              <code className="digest-value" data-testid={`payload-digest-${index}`}>{step.payloadDigest}</code>
                              <CopyButton text={step.payloadDigest} className="button button-tiny button-ghost" />
                            </>
                          ) : (
                            <span className="null-value">not supplied</span>
                          )}
                        </div>
                        <div>
                          <span className="field-label">Callback request ordinal</span>
                          <code className="ordinal-value" data-testid={`callback-ordinal-${index}`}>
                            {step.callbackRequestOrdinal ?? 'not supplied'}
                          </code>
                        </div>
                      </div>

                      <div className="step-evidence-grid">
                        <div>
                          <h3>Before / after snapshot</h3>
                          <SnapshotColumns before={step.before} after={step.after} />
                        </div>
                        <div className="ack-record">
                          <h3>Omni LogRecord provenance</h3>
                          {step.logRecord ? (
                            <dl className="ack-log-grid" data-testid="step-log-record">
                              <div><dt>chainId</dt><dd>{shortChainId(step.logRecord.chainId)}</dd></div>
                              <div><dt>emitter</dt><dd>{step.logRecord.emitter}</dd></div>
                              <div><dt>txHash</dt><dd>{step.logRecord.txHash}</dd></div>
                              <div><dt>blockHash</dt><dd>{step.logRecord.blockHash}</dd></div>
                              <div><dt>blockNumber</dt><dd>{formatRaw(step.logRecord.blockNumber)}</dd></div>
                              <div><dt>logIndex</dt><dd>{formatRaw(step.logRecord.logIndex)}</dd></div>
                            </dl>
                          ) : (
                            <p className="null-record" data-testid="step-log-record">
                              Omni LogRecord not supplied. No chain id, emitter, transaction, block number or log index
                              is invented by the explorer.
                            </p>
                          )}
                          <h3>Block-confidence labels</h3>
                          <dl className="step-confidence">
                            {confidenceCells(step.confidence).map((cell) => (
                              <div key={cell.key} className={`confidence-cell confidence-${cell.state}`}>
                                <dt>{cell.key}</dt>
                                <dd data-state={cell.state}>{cell.text}</dd>
                              </div>
                            ))}
                          </dl>
                          <p className="confidence-note confidence-note-step">
                            `latest`, `safe`, and `finalized` are separate RPC observations. An acknowledgement is not
                            settlement finality; absent labels are not implied.
                          </p>
                        </div>
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          ) : (
            <div className="empty-steps">
              No transition steps were emitted; the inspector will not manufacture any.
            </div>
          )}
        </div>
      ) : null}

      {tab === 'assertions' ? (
        <div role="tabpanel" id="panel-assertions" aria-labelledby="tab-assertions" className="inspector-panel">
          <div className="assertion-summary">
            <span>{trace.assertions.filter((assertion) => assertion.passed).length} passing</span>
            <span>{trace.assertions.filter((assertion) => !assertion.passed).length} not passing</span>
          </div>
          {trace.assertions.length > 0 ? (
            <div className="table-scroll" data-testid="assertions-table">
              <table className="assertion-table">
                <caption>Canonical Foundry assertions from this exact trace</caption>
                <thead>
                  <tr><th scope="col">Expression</th><th scope="col">Expected</th><th scope="col">Observed</th><th scope="col">Result</th></tr>
                </thead>
                <tbody>
                  {trace.assertions.map((assertion, index) => (
                    <tr key={`${assertion.expression}-${index}`} className={assertion.passed ? 'assertion-passed' : 'assertion-failed'}>
                      <th scope="row"><code>{assertion.expression}</code></th>
                      <td>{assertion.expected}</td>
                      <td>{assertion.observed}</td>
                      <td><span className={`assertion-mark ${assertion.passed ? 'is-pass' : 'is-fail'}`}>{assertion.passed ? 'PASS' : 'NOT PASSING'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-steps">No assertions were emitted. Visible checks are not silently added.</p>
          )}
        </div>
      ) : null}

      {tab === 'raw' ? (
        <div role="tabpanel" id="panel-raw" aria-labelledby="tab-raw" className="inspector-panel" data-testid="raw-view">
          <RawDisclosure
            title="Raw trace JSON"
            description="Exact canonical JSON, including initial/final snapshots, all transition and payload digests, all assertions, null provenance, and confidence labels. It is not re-derived by the UI."
            json={rawJson}
            fileName={`${trace.scenario.id}.json`}
            testId="raw-disclosure"
            open
          />
        </div>
      ) : null}
    </section>
  );
}
