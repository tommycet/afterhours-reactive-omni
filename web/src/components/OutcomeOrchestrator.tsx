import type { HarnessExecution, LocalApiInfo, Trace } from '../api/traces';
import { API_PATH, isScenarioId, type ScenarioId } from '../lib/scenarios';

export type RunErrorInfo = {
  message: string;
  details: string[];
} | null;

export function OutcomeOrchestrator({
  trace,
  api,
  localRuntime,
  execution,
  running,
  runError,
  onRun,
}: {
  trace: Trace;
  api: LocalApiInfo | null;
  localRuntime: boolean;
  execution: HarnessExecution | null;
  running: boolean;
  runError: RunErrorInfo;
  onRun: (id: ScenarioId) => void;
}) {
  const scenarioId = trace.scenario.id;
  const validScenario = isScenarioId(scenarioId) ? scenarioId : null;
  return (
    <section className="orchestrator" aria-labelledby="execution-heading" id="execution">
      <div className="orchestrator-copy">
        <p className="kicker">Adversarial Console</p>
        <h2 id="execution-heading">Execute evidence, never state</h2>
        <p>
          The console asks the local trace server to re-run the same fixed Foundry scenario. It does not send the
          scenario, an account key, an RPC URL, a margin amount, or a close instruction.
        </p>
      </div>

      <div className="execution-policy" id="execution-policy">
        {!localRuntime ? (
          <>
            <p className="execution-mode" data-testid="execution-static">
              PUBLIC READ-ONLY
            </p>
            <p>
              This page is served outside loopback. No POST route is available to it, and this explorer will not fake
              a state mutation. The artifact below is exactly the checked-in harness output.
            </p>
            <p className="fine-print">
              To execute locally, run the trace server from the repository and open its localhost UI. Deployment does
              not imply callback delivery or settlement finality.
            </p>
          </>
        ) : api ? (
          <>
            <p className="execution-mode" data-testid="execution-local">
              LOCAL HOST · FIXED ALLOWLIST
            </p>
            <p className="fine-print">
              POST <code>{API_PATH}/{scenarioId}</code> · Bun <code>spawn</code> with argument arrays · no request body
            </p>
            <button
              type="button"
              className="button button-primary execution-run"
              disabled={running || !validScenario || !api.scenarios.includes(validScenario)}
              onClick={() => {
                if (validScenario) onRun(validScenario);
              }}
            >
              {running ? 'Executing fixed harness scenario...' : `Run ${scenarioId}`}
            </button>
            <p className="execution-allowlist">
              Allowlist v<code>{api.allowlistVersion}</code> · {api.scenarios.length} fixed scenarios
            </p>
          </>
        ) : (
          <>
            <p className="execution-mode" data-testid="execution-local">
              LOCAL HOST · API NOT DETECTED
            </p>
            <p>
              Local viewing is static until <code>GET /api/health</code> returns the fixed harness allowlist. Start
              <code> bun run tools/trace-server.ts</code> and serve this build through it; the explorer does not
              substitute a fake execution.
            </p>
            <p className="fine-print">
              The checked-in trace below remains inspectable and is never mutated to simulate a run.
            </p>
          </>
        )}
      </div>

      {runError ? (
        <div className="run-error" role="alert" data-testid="execution-error">
          <strong>Harness execution failed. No state was accepted or inferred.</strong>
          <p>{runError.message}</p>
          {runError.details.length > 0 ? (
            <details>
              <summary>Structured details</summary>
              <pre>{runError.details.join('\n')}</pre>
            </details>
          ) : null}
        </div>
      ) : null}

      {execution ? (
        <div className="execution-receipt" data-testid="execution-receipt">
          <p className="kicker">Last execution</p>
          <dl className="execution-grid">
            <div>
              <dt>Scenario</dt>
              <dd>{execution.scenario}</dd>
            </div>
            <div>
              <dt>Exit code</dt>
              <dd>{execution.exitCode}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{execution.durationMs} ms</dd>
            </div>
            <div>
              <dt>Started</dt>
              <dd>{execution.startedAt}</dd>
            </div>
            <div>
              <dt>Finished</dt>
              <dd>{execution.finishedAt}</dd>
            </div>
          </dl>
          <p className="execution-argv-label">argv actually spawned</p>
          <pre className="execution-argv">{execution.argv.join(' ')}</pre>
          <p className="fine-print">
            The trace above is the returned artifact. Exit zero means the harness assertions passed; it is not
            settlement finality.
          </p>
        </div>
      ) : null}
    </section>
  );
}
