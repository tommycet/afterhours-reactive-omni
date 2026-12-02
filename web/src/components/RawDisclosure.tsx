import { artifactFileName, downloadJson } from '../lib/raw';
import type { Trace } from '../api/traces';
import { CopyButton } from './CopyButton';

export function RawDisclosure({
  title,
  description,
  json,
  fileName,
  testId,
  open = false,
}: {
  title: string;
  description: string;
  json: string;
  fileName: string;
  testId: string;
  open?: boolean;
}) {
  return (
    <details className="raw-disclosure" data-testid={testId} open={open}>
      <summary>
        <span>{title}</span>
        <span className="raw-summary-hint">expand exact JSON</span>
      </summary>
      <div className="raw-body">
        <p className="raw-description">{description}</p>
        <div className="raw-actions">
          <CopyButton text={json} label="Copy JSON" className="button button-ghost button-small" />
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => downloadJson(fileName, json)}
          >
            Download JSON
          </button>
        </div>
        <pre className="raw-json" tabIndex={0} aria-label={`${title}: raw JSON`}>
          {json}
        </pre>
      </div>
    </details>
  );
}

export function TraceRawDisclosure({ trace, json }: { trace: Trace; json: string }) {
  return (
    <RawDisclosure
      title="Raw trace JSON"
      description="Exact checked-in artifact, including provenance fields, snapshots, steps and assertions. Nothing is recomputed for display."
      json={json}
      fileName={artifactFileName(trace)}
      testId={`raw-trace-${trace.scenario.id}`}
    />
  );
}
