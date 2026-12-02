import type { Trace, TraceLibrary } from '../api/traces';

export function traceJson(trace: Trace): string {
  return JSON.stringify(trace, null, 2);
}

export function libraryJson(library: TraceLibrary): string {
  return JSON.stringify(
    {
      source: library.sourceLabel,
      url: library.sourceUrl,
      manifest: library.manifest,
      traces: library.traces,
    },
    null,
    2,
  );
}

export function artifactFileName(trace: Trace): string {
  const id = trace.scenario.id.replace(/[^a-zA-Z0-9._-]+/g, '-');
  return `afterhours-${id || 'trace'}.json`;
}

export function downloadJson(fileName: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
