import { useMemo, useState } from 'react';
import { CONTRACTS } from '../protocol';

const ORDER_TYPES = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  Order: [
    { name: 'chainId', type: 'uint256' },
    { name: 'book', type: 'address' },
    { name: 'party', type: 'address' },
    { name: 'instrumentKey', type: 'bytes32' },
    { name: 'sessionId', type: 'uint64' },
    { name: 'roundId', type: 'uint64' },
    { name: 'size', type: 'int256' },
    { name: 'side', type: 'uint8' },
    { name: 'limitPrice', type: 'int256' },
    { name: 'nonce', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
  ],
} as const;

const PARTIES = {
  long: '0x076f908462543ff08840293115f4FBC6B5Eb6956',
  short: '0x011Bedb42f9dE966cdC192aDB516456a8Fe9fa20',
} as const;

type Side = keyof typeof PARTIES;
type Fields = {
  party: string;
  sessionId: string;
  roundId: string;
  size: string;
  limitPrice: string;
  nonce: string;
  expiry: string;
};

const INITIAL_FIELDS: Fields = {
  party: PARTIES.long,
  sessionId: '2',
  roundId: '3',
  size: '1000000000000000000',
  limitPrice: '100000000000000000000',
  nonce: '1',
  expiry: '1795462972',
};

const FIELD_LABELS: Record<keyof Fields, string> = {
  party: 'Party address',
  sessionId: 'Session ID',
  roundId: 'Round ID',
  size: 'Position size · raw integer',
  limitPrice: 'Limit price · raw integer',
  nonce: 'Nonce',
  expiry: 'Expiry · Unix seconds',
};

export function OrderLab() {
  const [side, setSide] = useState<Side>('long');
  const [fields, setFields] = useState<Fields>(INITIAL_FIELDS);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  const payload = useMemo(() => ({
    types: ORDER_TYPES,
    primaryType: 'Order',
    domain: {
      name: 'AFTERHOURS_BOOK',
      version: '1',
      chainId: '1301',
      verifyingContract: CONTRACTS.book,
    },
    message: {
      chainId: '1301',
      book: CONTRACTS.book,
      party: fields.party,
      instrumentKey: CONTRACTS.instrumentKey,
      sessionId: fields.sessionId,
      roundId: fields.roundId,
      size: fields.size,
      side: side === 'long' ? '0' : '1',
      limitPrice: fields.limitPrice,
      nonce: fields.nonce,
      expiry: fields.expiry,
    },
  }), [fields, side]);

  const serialized = JSON.stringify(payload, null, 2);

  function chooseSide(next: Side) {
    setSide(next);
    setFields((current) => ({ ...current, party: PARTIES[next] }));
    setCopyState('idle');
  }

  function updateField(name: keyof Fields, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
    setCopyState('idle');
  }

  function reset() {
    setSide('long');
    setFields(INITIAL_FIELDS);
    setCopyState('idle');
  }

  async function copyPayload() {
    try {
      await navigator.clipboard.writeText(serialized);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  }

  return (
    <div className="order-lab-shell">
      <form className="order-controls" onSubmit={(event) => event.preventDefault()}>
        <fieldset className="side-picker">
          <legend>Order side</legend>
          <div className="side-options">
            <button type="button" className={side === 'long' ? 'is-selected' : ''} aria-pressed={side === 'long'} onClick={() => chooseSide('long')}>
              <span>Long</span><small>Side 0</small>
            </button>
            <button type="button" className={side === 'short' ? 'is-selected' : ''} aria-pressed={side === 'short'} onClick={() => chooseSide('short')}>
              <span>Short</span><small>Side 1</small>
            </button>
          </div>
        </fieldset>

        <div className="order-fields">
          {(Object.keys(FIELD_LABELS) as (keyof Fields)[]).map((name) => (
            <label key={name} className={name === 'party' ? 'field field--wide' : 'field'}>
              <span>{FIELD_LABELS[name]}</span>
              <input
                value={fields[name]}
                onChange={(event) => updateField(name, event.target.value)}
                spellCheck={false}
                inputMode={name === 'party' ? 'text' : 'decimal'}
                aria-label={FIELD_LABELS[name]}
              />
            </label>
          ))}
        </div>

        <div className="order-actions">
          <button className="btn btn--primary" type="button" onClick={copyPayload}>
            {copyState === 'copied' ? 'Copied payload' : 'Copy EIP-712 payload'}
          </button>
          <button className="text-button" type="button" onClick={reset}>Reset order fields</button>
        </div>
        <p className="copy-status" aria-live="polite">
          {copyState === 'copied'
            ? 'EIP-712 payload copied to the local clipboard. No signature is generated and no transaction is sent.'
            : copyState === 'error'
              ? 'Copy failed. Select the JSON and copy it manually. No signature is generated and no transaction is sent.'
              : 'Builder only. No signature is generated and no transaction is sent.'}
        </p>
      </form>

      <div className="payload-panel">
        <div className="payload-head">
          <span>EIP-712 / PRIMARY TYPE: ORDER</span>
          <span className="payload-dot">LOCAL</span>
        </div>
        <pre tabIndex={0} aria-label="EIP-712 unsigned-order payload"><code>{serialized}</code></pre>
        <div className="payload-domain">
          <span>AFTERHOURS_BOOK</span>
          <span>VERSION 1</span>
          <span>CHAIN 1301</span>
        </div>
      </div>
    </div>
  );
}
