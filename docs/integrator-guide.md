# Integrating the AFTERHOURS reference workflow

**For a protocol engineer evaluating acknowledgement-dependent session rollover.** Use this example to reproduce a close that leaves a deficit, repair debt and margin separately, and verify that only the destination can activate the next session. The deliverable is a tested reference workflow for one instrument and two fixed counterparties; integration requires adapting the source contracts.

## Reproduce the mechanism first

From the repository root, with the pinned Foundry dependencies installed as described in the [README](../README.md#local-verification), run:

```sh
forge test --match-contract 'ReadinessRecoveryTest|ReceiptSemanticsTest|RecoveryBudgetBoundaryTest' -vv
node --test tools/recovery-budget.test.mjs
```

Verified on December 2, 2026 with Foundry 1.10.0, Solidity 0.8.29, Bun 1.4.5 and Node 26.13.0: **28 Solidity tests and 20 parser tests passed**. These commands run locally without transaction signing or RPC credentials. The fixture switches chain IDs and uses a mocked Reactive system; it does not exercise public transport. Rerun against your checkout; broader repository checks are recorded in [completion verification](../evidence/completion/verification.md).

Start with `testReadinessJoinReleasesPositiveDeficitOpenWithoutOwner` in [ReadinessRecovery.t.sol](../test/integration/ReadinessRecovery.t.sol). The fixture has 100 MockUSD on each side, one unit of exposure and a 50 MockUSD minimum margin. A close at 205 from a 100 entry leaves a 205 long claim, zero short claim and a 5 deficit. Covering 3 leaves debt outstanding; covering the remaining 2 clears debt but still does not provide short margin. Depositing 50 for the short side makes readiness mask 15. Once Reactive also has the close ACK and authorized next-open record, it emits the first open request. A successful destination callback then makes session 2 active. Payment and margin repair remain explicit funding actions.

Read the adjacent tests for all six arrival permutations, stale observations, equal-version conflict, a withdrawal after readiness, forged evidence and pre-ready owner attempts. [ReceiptSemantics.t.sol](../test/integration/ReceiptSemantics.t.sol) checks that replay preserves historical balances. [RecoveryBudgetBoundary.t.sol](../test/integration/RecoveryBudgetBoundary.t.sol) exercises zero through eight failed delivery attempts under its local proxy model.

## Three contracts, separate responsibilities

| Existing interface | What an integrator supplies or observes |
|---|---|
| [ReferenceSession](../src/origin/ReferenceSession.sol): `submitOpen(uint64,int256,uint256,uint256)`, `submitClose(uint64,int256,uint256,uint256,uint8)` | An authorized reporter supplies session prices and times. `SessionAction` commits the complete payload and origin parent. `recoverSession(bytes32)` re-emits a committed record; it does not create a new economic action. |
| [SessionContinuityReactive](../src/reactive/SessionContinuityReactive.sol): `react(IReactive.LogRecord)` | The configured system delivers origin events and destination ACK/readiness events. The coordinator checks the configured sources and instrument, journals transitions and requests `onOpen`/`onClose`. Application callers do not invoke `react()` directly. |
| [SessionBook](../src/destination/SessionBook.sol): `onOpen(address,bytes)`, `onClose(address,bytes)` | The configured callback proxy calls these, with the injected coordinator identity and encoded `AfterhoursTypes.CallbackEnvelope`. Do not use them as a public order-entry API. The book verifies identity, digest, ordering and live financial state. |
| `depositMarginFor(address,uint256)`, `depositMargin(uint256)`, `coverDeficit(uint256)` | Collateral is approved to the book before transfer. Coverage reduces outstanding deficit without crediting either party's margin; deposits credit a party's claim. `Acknowledgement` retains the original transition result; `EconomicReadiness` reports later close-bound observations. |
| `submitOrder(AfterhoursTypes.Order,bytes)`; `hashOrder(AfterhoursTypes.Order)` | The two configured counterparties supply EIP-712 orders for the active session/round, fixed size and correct chain/book/instrument. Use [AfterhoursTypes](../src/shared/AfterhoursTypes.sol) and [the signing fixture](../test/helpers/AfterhoursFixture.sol), to construct the existing format. |

In the positive-deficit path, the join requires the exact prior close ACK, the authorized next open and an unconflicted ready observation bound to that close's digest/session/round. Mask bits mean: `1` no deficit, `2` enough long margin, `4` enough short margin, `8` still closed at that close; only `15` is ready. A zero-deficit close follows the ordinary ACK path; the destination still checks both margins.

## Minimum adaptation points

1. **Origin authority and instrument.** Replace the reference reporter with your chosen source of authorized prices/session events. Define all five `InstrumentKey` fields: venue, market, issuer/wrapper, underlying and settlement asset. The supplied reporter is a fixture, not an issuer attestation or price oracle. Changing event/envelope shapes requires updating the shared types, subscriptions and consumers together.
2. **Book economics and units.** Set `SessionBook.Config` collateral, fixed parties, fee recipient, fixed position size and minimum margin. Review [SessionMath](../src/destination/SessionMath.sol) against your accounting. Price/size math uses `1e18`; token transfers use raw amounts and require the exact received delta. The 18-decimal MockUSD fixture does not establish compatibility with a six-decimal, rebasing or fee-on-transfer token. Multi-user matching, liquidation and portfolio margin require additional design and tests.
3. **Chain identities and one-time binding.** Configure origin emitter, instrument, destination and canonical Reactive system in the coordinator; configure origin identity, Reactive chain and callback proxy in the book. The book deployer calls `bindCoordinator(address)` once; the coordinator owner calls `configureDestination(address,uint64,uint64)` once. The latter subscribes to book ACK/readiness events. Existing scripts under [script/](../script/) target Base Sepolia, Lasna and Unichain Sepolia; inspect [DeployConfig](../script/DeployConfig.sol) before adapting a route.
4. **Delivery budget and operations.** Set callback gas limits and the coordinator's maximum Reactive debt. Observe `CallbackRequested`, destination `Acknowledgement`, `EconomicReadiness` and execution failures separately. Owner `retryCallback(bytes32)` and `resumeOpenAfterCoverage(uint64)` are explicit bounded recovery interfaces. They cannot bypass readiness/conflict checks; the limit is eight total requests per transition, including the initial request. A readiness update does not retransmit an already requested callback or extend its cutoff. Previously authorized payload delivery is a separate transport concern.

## Assumptions and limits to preserve

A ready observation is not a collateral lock. After it, a withdrawal can make the pending open fail with `InsufficientMargin`; the book rechecks real funds and the original cutoff when the callback executes. Replay does not replace an old positive-deficit receipt with repaired balances. Conflicting same-version readiness blocks recovery for that record. Origin parent commitment and off-chain evidence verification are separate from the destination checks: the destination envelope does not carry parent-digest bytes. See [the mechanism description](recovery-mechanism.md) and [finality boundaries](finality.md).

Keep **application collateral** separate from **transport fee funding**. `coverDeficit` repairs book solvency; it does not pay Reactive execution fees. Reactive's [economy documentation](https://dev.reactive.network/economy) distinguishes contract balance, system/proxy reserves and execution debt, and documents that debt can halt service and failed execution remains billable. This is an operating assumption, not evidence of measured fee savings.

The [November public execution report](../evidence/live/20261125/paired-cutoff/execution-report.md) establishes the earlier close/open route. The immutable-receipt/readiness extension described here is supported by the local tests above; those older transactions do not prove it ran publicly. This guide makes no adoption, production-readiness or latency-advantage claim. Exact-product demand remains unvalidated.
