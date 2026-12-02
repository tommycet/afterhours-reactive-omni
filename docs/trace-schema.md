# Canonical trace contract

Every executable attack trace is emitted by the canonical Solidity path, never authored as a UI-only expected result. JSON uses decimal strings for every integer amount, timestamp, gas value, block number and chain ID. Hash/address fields are lowercase `0x` strings where available; local deterministic fixtures may retain their exact emitted casing. Missing provenance is `null`, never fabricated.

```ts
type Trace = {
  schemaVersion: 1;
  scenario: {
    id: string;
    title: string;
    narrative: string;
    provenance: "AUTHORIZED_FIXTURE" | "LOCAL_ANVIL" | "PUBLIC_TESTNET";
  };
  canonical: {
    testPath: string;
    testFunction: string;
    seed: string;
  };
  initial: Snapshot;
  final: Snapshot;
  steps: Step[];
  assertions: Assertion[];
};

type Snapshot = {
  phase: "UNOPENED" | "ACTIVE" | "CUTOFF" | "CLOSED" | "PAUSED_INSOLVENT" | "DISPUTED" | "DIVERGED";
  currentSession: string;
  currentRound: string;
  orderCutoff: string;
  entryBasis: string;
  longClaim: string;
  shortClaim: string;
  feeClaim: string;
  accountedEscrow: string;
  outstandingDeficit: string;
  tokenBalance: string;
  nextLongMarginReady: boolean;
  nextShortMarginReady: boolean;
};

type Step = {
  id: string;
  label: string;
  action: string;
  status: "observed" | "requested" | "acknowledged" | "reconciled" | "unresolved" | "disputed";
  chain: "base-sepolia" | "reactive-lasna" | "unichain-sepolia" | "local-harness";
  transitionKey: string | null;
  payloadDigest: string | null;
  callbackRequestOrdinal: string | null;
  logRecord: {
    chainId: string;
    emitter: string;
    txHash: string;
    blockHash: string;
    blockNumber: string;
    logIndex: string;
  } | null;
  confidence: {
    latest: boolean;
    safe: boolean | null;
    finalized: boolean | null;
  } | null;
  before: Snapshot | null;
  after: Snapshot | null;
};

type Assertion = {
  expression: string;
  expected: string;
  observed: string;
  passed: boolean;
};
```

Required scenarios: `golden-settlement`, `scheduled-half-pair`, `early-open`, `conflicting-close`, `under-margined-reopen`, `partial-coverage`, `replay`, and `gap-reopen`. A trace may combine scenarios only when its canonical test executes that exact combined sequence. Every UI scenario card must name its source `canonical.testPath` and `canonical.testFunction`. Deliberately wrong expectations must fail the canonical producer, not merely a UI assertion.
