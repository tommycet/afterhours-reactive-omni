# Why wait for readiness?

The close has settled. Its acknowledgement still says 5 MockUSD was unpaid. Later, the debt is paid,
but the short side still lacks margin. Replaying the close must preserve history; opening the next
session must wait for the repair. AFTERHOURS keeps those two kinds of evidence separate.

This document describes local source extensions to the November public deployment. Existing public
receipts establish the earlier close/open route. They do not establish public execution of the
immutable-receipt/readiness extensions. Exact commands, results and source identity are in
`evidence/completion/verification.md`; the current budget experiment is
`evidence/completion/recovery-budget.json` in the source release.

## Immutable receipt, current readiness

`Acknowledgement` records the result of one accepted open or close. `SessionBook` caches its claims,
escrow and deficit atomically with processing the transition. An authenticated replay returns that
same result, without settling twice or moving the newest-close pointer backward. A close that left
5 MockUSD unpaid therefore keeps a historical 5 MockUSD ACK after repayment.

`EconomicReadiness` records a later economic observation bound to the exact instrument, close key,
close payload digest, session and round. It has a nonzero monotonic version and a four-bit mask:

| Bit | Destination fact |
|---:|---|
| 1 | Outstanding deficit is zero. |
| 2 | Long claim meets the minimum session margin. |
| 4 | Short claim meets the minimum session margin. |
| 8 | The book is still CLOSED at that exact close. |

Only mask 15 is ready. Partial repayment can reduce debt without changing either party's claim. Full
repayment can clear debt while short margin remains insufficient. Readiness is scheduling evidence,
not a collateral lock, finality proof or guarantee of the state at callback execution.

## Three facts release one request

For an open whose prior immutable close ACK recorded a positive deficit, Reactive needs all three:

1. The exact prior close is acknowledged and unconflicted.
2. The authorized next-open record is present with the required next session, round and close price.
3. An authenticated, unconflicted mask-15 readiness revision names that exact close.

The facts may arrive in any order. Before the join, no open request is released; afterwards, the
initial request is made once. New readiness revisions do not automatically retransmit an in-flight
request. Lower versions do not replace newer observations. Equal-version conflicting evidence blocks
recovery permanently for that record. Foreign chain, emitter, instrument or close identity is rejected.

Owner `resumeOpenAfterCoverage(sessionId)` and generic open `retryCallback(transitionKey)` cannot
bypass readiness or conflict checks. Pre-ready attempts cannot consume the transition's request budget.
Explicit recovery retains the original callback bytes, debt limit and gas settings. The cap is eight
**total callback requests per transition**, including the initial request; readiness never resets it.

The destination remains authoritative at execution: it checks the configured proxy/coordinator,
transition identity, live phase, next session/round, prior-close price, deficit, minimum margins and
future cutoff. A withdrawal after a ready observation can still make delivery fail. Repair does not
extend the original cutoff. Neither a request nor readiness activates a session; only an accepted
destination open does. A zero-deficit close follows the ordinary acknowledgement path and does not
need positive-deficit recovery evidence.

## Source and reproduction

The mechanism lives in `src/destination/SessionBook.sol`,
`src/reactive/SessionContinuityReactive.sol` and `src/shared/AfterhoursTypes.sol`.
Acceptance cases are in `test/integration/ReadinessRecovery.t.sol`,
`test/integration/ReceiptSemantics.t.sol` and `test/integration/RecoveryBudgetBoundary.t.sol`.
The experiment runner/parser is `tools/run-recovery-budget.mjs`, with semantic rejection tests in
`tools/recovery-budget.test.mjs`.

From the repository root with the pinned Foundry dependencies and Bun packages installed:

```sh
make test-local
forge test --match-path test/integration/ReadinessRecovery.t.sol -vv
forge test --match-path test/integration/ReceiptSemantics.t.sol -vv
forge test --match-path test/integration/RecoveryBudgetBoundary.t.sol -vv
node --test tools/recovery-budget.test.mjs
```

Use the exact artifact-generation command in `evidence/completion/verification.md` for the current
budget experiment. Its parser must reject semantic contradictions as well as malformed input. Local
proxy/gas tests establish their stated fixture model, not Reactive transport delivery, a public-network
gas guarantee, automatic retry success or an end-to-end latency advantage.

## Bounded contribution

[IBC application ACKs](https://github.com/cosmos/ibc/blob/main/spec/core/ics-004-channel-and-packet-semantics/README.md),
[Pact](https://github.com/PhiBao/pact)/[Bell](https://github.com/CryptoZephyr/bell) settlement coordination
and [Tidewater](https://github.com/Jean-Regis-M/tidewater) readiness triggers are established building
blocks. AFTERHOURS composes immutable financial close accounting, separate revocable economic
readiness, exact next-session identity and bounded requests. Its failure cases make stale,
contradictory and premature recovery inspectable. They do not establish universal originality,
adoption or production suitability.
