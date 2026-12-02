import { useEffect, useState } from 'react';
import { copyText } from '../lib/raw';

type CopyState = 'idle' | 'copied' | 'failed';

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  className = 'copy-button',
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [state, setState] = useState<CopyState>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timeout = window.setTimeout(() => setState('idle'), 1800);
    return () => window.clearTimeout(timeout);
  }, [state]);

  async function handleCopy() {
    setState((await copyText(text)) ? 'copied' : 'failed');
  }

  return (
    <button type="button" className={className} onClick={handleCopy} aria-live="polite">
      {state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy failed' : label}
    </button>
  );
}
