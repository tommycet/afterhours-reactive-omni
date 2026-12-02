import type { HarnessExecution, Trace } from '../api/traces';
import { definitionFor, isScenarioId, type ScenarioId } from '../lib/scenarios';
import { formatRaw } from '../lib/format';
import { deriveOutcome } from '../lib/outcome';
import { ProvenanceBadge } from './Provenance';

export function ScenarioCard({
  trace,
  selected,
  execution,
  running,
  apiEnabled,
  localRuntime,
  onSelect,
  onRun,
}: {
  trace: Trace;
  selected: boolean;
  execution: HarnessExecution | null;
  running: boolean;
  apiEnabled: boolean;
  localRuntime: boolean;
  onSelect: (id: ScenarioId) => void;
  onRun: (id: ScenarioId) => void;
}) {
  const id = trace.scenario.id;
  const validId = isScenarioId(id) ? id : null;
  const definition = validId ? definitionFor(validId) : undefined;
  const outcome = deriveOutcome(trace);
  const deficit = formatRaw(trace.final.outstandingDeficit);
  const acknowledgementCount = outcome.stages.acknowledged.count;

  return (
    <article className={`scenario-card ${selected ? 'scenario-selected' : ''}`} data-testid={`scenario-${id}`}>
      <button
        type="button"
        className="scenario-select"
        aria-pressed={selected}
        onClick={() => {
          if (validId) onSelect(validId);
        }}
      >
        <span className="scenario-card-top">
          <span className="scenario-path">{definition ? definition.path : 'guard'}</span>
          <span className="scenario-phase">{trace.final.phase}</span>
        </span>
        <span className="scenario-id">{id}</span>
        <strong className="scenario-question">{definition ? definition.label : trace.scenario.title}</strong>
        <span className="scenario-narrative">{trace.scenario.narrative}</span>
        <span className="scenario-facts">
          <span>deficit {deficit}</span>
          <span>{acknowledgementCount} ack</span>
          <span>{outcome.tone}</span>
        </span>
        <code className="scenario-canonical-source">
          {trace.canonical.testPath}::{trace.canonical.testFunction}
        </code>
      </button>
      <div className="scenario-footer">
        <ProvenanceBadge provenance={trace.scenario.provenance} />
        {localRuntime ? (
          apiEnabled ? (
            <button
              type="button"
              className="scenario-run"
              disabled={!validId || running}
              onClick={() => {
                if (validId) onRun(validId);
              }}
            >
              {running ? 'Running...' : 'Run local'}
            </button>
          ) : (
            <span className="scenario-run-off">API offline</span>
          )
        ) : null}
        {execution ? <span className="scenario-exit">exit {execution.exitCode}</span> : null}
      </div>
    </article>
  );
}
