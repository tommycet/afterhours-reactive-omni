# AFTERHOURS architecture

AFTERHOURS is a one-pair, fixed-session derivatives ledger whose lifecycle is driven
by an externally observed reference session. The demo is deliberately narrower than a
production perpetual: one long/short pair, one fixed holding fee per session, test
collateral, and no price oracle, liquidation engine, or market-hours authority.

## Networks and authority

| Role | Target network / local chain id | Canonical function |
|---|---|---|
| Origin | Base Sepolia `84532` | Authorized prototype reporter commits an immutable open/close record, emits the complete economic tuple, and can replay that same record for missing-delivery recovery. |
| Coordination | Reactive Lasna `5318007` | Subscribes to the exact origin emitter/topic/instrument, joins close then open, creates stable transitions, and requests destination callbacks. No destination transaction means no completion claim. |
| Destination | Unichain Sepolia `1301` | Authenticates the callback proxy and injected coordinator, books matching orders, freezes admission at cutoff, settles complete pairs, tombstones unmatched pairs, and emits acknowledgements. |

The reporter is an authorized fixture, not Chainlink, an exchange calendar, or a
tokenized-equity feed. The reporter may choose truthful test records; it cannot
rewrite a record after commitment. Destination and callback delivery are untrusted
transport assumptions; the acknowledgement loop is how Reactive learns that its
request became a destination effect.

## Transition flow

```mermaid
sequenceDiagram
    participant R as Authorized reference fixture
    participant O as ReferenceSession (Base Sepolia)
    participant V as Reactive coordinator (Lasna)
    participant B as SessionBook (Unichain Sepolia)
    R->>O: submitOpen / submitClose(complete payload)
    O-->>V: SessionAction(round, price, basis, cutoff, digest, evidence, parent)
    V->>V: validate source, digest, monotonic round, unique evidence
    V->>V: persist transitionKey + exact callback envelope
    V->>B: requestCallback(onOpen | onClose, transition, digest, payload)
    B->>B: verify proxy, injected coordinator, action, digest, epoch
    B->>B: settle | tombstone half-pair | record deficit
    B-->>V: Acknowledgement(transition, digest, action, balances, deficit)
    V->>V: mark transition ACKNOWLEDGED, request close, or request next session open
```

The destination applies `close` before `open` for a session. Open-before-close at the
origin cannot advance the destination: the coordinator buffers the incompatible open appearance,
and the destination itself rejects a session or phase that has not settled.
For every session after the first, `onOpen` requires the next round and a basis equal to the
accepted close price. Its cutoff must still be in the future. The coordinator additionally withholds
a next-session request when the accepted close acknowledgement carries a nonzero deficit until a
separate unconflicted readiness revision establishes current debt and margin readiness for that exact
close. The ACK retains its historical deficit; it is never rewritten by coverage.

## Transition identity

- `instrumentKey` commits to venue, market ID, issuer/wrapper ID, underlying ID, and settlement-asset ID.
  The ticker is display-only and never a domain separator.
- `evidenceKey = keccak(EVIDENCE_DOMAIN, chainId, emitter, blockHash, txHash, logIndex)` identifies one
  observed log. The same transaction/log replay is an observable no-op and cannot create a second economic transition.
- `packed = abi.encode(payload)` is the economic transition identity; `payloadDigest` is its byte commitment.
- `transitionKey` binds the reactive contract and chain, origin chain and emitter, destination chain and
  book, and the payload digest. A callback cannot be replayed into another book, chain, or action.
- `actionKey(action, payload)` binds origin emitter, origin chain, destination chain, destination book,
  instrument, action kind, session, and round. A conflicting byte tuple for an already-selected action
  becomes terminal `DISPUTED`. The coordinator never auto-resumes after dispute or delivery gap.

## Destination book

`SessionBook` has `UNOPENED → ACTIVE → CUTOFF/PAUSED_INSOLVENT → CLOSED`, with `DISPUTED` and `DIVERGED`
as terminal operational states. A close callback settles the complete pair (no user loop):

- long and short claims move by the two mark-to-reference PnLs;
- the configured fixed holding fee is accounted according to `SessionMath.applyClose`; it is not
  an elapsed-time funding formula;
- uncovered deficit is recorded without clamped equity and blocks claims;
- `coverDeficit` only reduces deficit and never increases claims;
- an open can advance the epoch only when both claims meet the fresh-session minimum margin.

At cutoff, a half-formed pair is tombstoned. A late opposing order cannot fill it. The unmatched party's
exact remaining claim is recoverable; the other collateral and any direct donation are excluded. Repeated
cancellation and over-pull do not release extra funds. This is the one-pair property, not a claim of a
generalized AMM or indefinite refusal-of-fill guarantee.
A complete pair is never released as "unmatched" recovery during the callback delay. This prevents
the losing side from withdrawing its committed margin before settlement. A cutoff-only withdrawal
requires a genuinely unpaired slot and a remaining recovery allowance.

Every callback is validated against the configured callback proxy and coordinator, the expected action,
the stored action key, the destination chain, and the current session/round window. Envelopes are processed
at most once; an identical replay returns an acknowledgement without changing balances. A conflicting
envelope for an already-consumed action reverts. Acknowledgement events carry the transition, payload digest, action, and
first-execution claims/backing so the coordinator journal can be reconciled without trusting UI text.
The current source caches this receipt atomically; replay returns the original result even after
later deposits or coverage and cannot regress the latest-close pointer.

## Coverage recovery and divergence abort

Coverage is an independent payer-funded token transfer, not a close acknowledgement. Current source
emits `EconomicReadiness(instrument, closeKey, closeDigest, session, round, version, gateMask)` for
the exact settled close. The mask records zero debt (1), long minimum margin (2), short minimum
margin (4), and still CLOSED at that close (8). Only an unconflicted mask 15 can release positive-
deficit recovery. Lower revisions cannot regress observations; conflicting equal revisions block it.

Reactive joins the exact prior close ACK, authorized next-open record and readiness revision in any
arrival order to request the first open once. Later revisions do not automatically retransmit an
in-flight callback. Owner `resumeOpenAfterCoverage(sessionId)` and generic open
`retryCallback(transitionKey)` obey the same readiness/conflict gate; neither can spend a request
before repair. The eight-total-request budget, original callback bytes and debt/gas limits remain.
The destination independently rechecks live phase, session/round, prior-close price, debt, margin and
cutoff. Readiness is neither a lock nor an execution/finality guarantee.

These extensions are local source behavior; the linked November public deployment predates them.
See [recovery mechanism](../recovery-mechanism.md) and
[completion verification](../../evidence/completion/verification.md).

The deployer can declare a provenance conflict as `DIVERGED`. Neither order admission nor an ordinary
callback advances that state. `safeCloseAfterDivergence()` is a separate deployer decision that aborts
the epoch at existing claims without manufacturing a PnL reversal or a close acknowledgement. It does
not reopen the next session by itself. `lastCloseAckProof` is the accepted close payload digest—not
the destination block or log provenance, which is retained by the Reactive journal.

## Prototype limitations

- One matched long/short pair and one configured fixed holding fee per session.
- Collateral is a standard ERC-20 test token; fee-on-transfer/rebasing/hook assets are out of scope.
- No bridge, liquidation, liquidation auction, risk engine, production oracle, or market-hours feed.
- Reactive consensus finality is not destination-chain finality or latency SLA.
- The destination must fund callback gas; a callback request is not delivery.
- The local MockSystem proves canonical contract paths and replay behavior, not public delivery.
- Live three-network deployment requires funded keys, RPCs, and an explicit execution manifest.
  Local tests are never presented as a public deployment.
