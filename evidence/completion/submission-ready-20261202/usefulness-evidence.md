# Usefulness evidence — December 2, 2026

**Result:** a protocol-engineer integration guide now identifies a concrete job, working interfaces, adaptation costs and a locally reproducible failure/recovery sequence. This improves inspectability and practical reuse. It does not validate customer demand, adoption or the necessity of Omni latency.

Scope: read-only research against first-party material, using the delegated research skill and agent-reach's documented Jina HTTP reader / GitHub API route. Only `docs/integrator-guide.md` and files under this scratch directory were written. No interviews, contact, forms, posts, transaction signing or deployments were performed by this task.

## External problem evidence (separate from AFTERHOURS evidence)

| Primary source and captured location | Supported finding | Boundary |
|---|---|---|
| [Chainlink defensive programmable-token-transfer tutorial](https://docs.chain.link/ccip/evm/tutorials/application-developers/programmable-token-transfers-defensive); [capture](usefulness-sources/chainlink-defensive.txt), lines 213–240 and 281–302 | The official receiver example captures an application failure, records the failed message, retains tokens and exposes owner recovery. Its recovery marks a message resolved before transferring tokens. | A documented engineering failure mode, not an observed customer incident. `retryFailedMessage` in this example recovers tokens; it does not establish a universal retry/settlement protocol. AFTERHOURS does not use CCIP. |
| [Reactive economy documentation](https://dev.reactive.network/economy); [capture](usefulness-sources/reactive-economy.txt), lines 10–38, 79, 154–175 | Execution has separate balance/reserves/debt state. Outstanding execution debt stops service; failed calls can still consume funding. | Establishes an actual platform operating constraint. It supports monitoring and bounded requests, not measured AFTERHOURS savings. Execution debt is different from SessionBook collateral deficit. |
| [IBC ICS-004](https://github.com/cosmos/ibc/blob/main/spec/core/ics-004-channel-and-packet-semantics/README.md); [capture](usefulness-sources/ibc-acknowledgements.md), lines 708–735, 976–1021 and 1023–1111 (“Packet flow & handling”, “Writing acknowledgements”, “Processing acknowledgements”) | Acknowledgement is established protocol machinery; application logic determines economic state changes, and acknowledgement data/packet identity are distinct from sending. | Prior art and engineering context only. Does not validate this session-based product or prove Reactive's delivery/finality semantics equal IBC's. |

Inference from these sources: an engineer composing a financial action across chains must distinguish transport progress, application outcome and repair/funding state. AFTERHOURS makes one bounded instance of that distinction testable. There is no independently reviewed integrator request, interview, production incident specific to AFTERHOURS, trial commitment, adoption or willingness-to-pay evidence in this task. Generic cross-chain documentation cannot fill that gap.

## Current project evidence

[The integrator guide](../../../docs/integrator-guide.md) links the actual origin, coordinator, book, shared payload and signing fixture. The useful local sequence is a 5 MockUSD deficit → partial cover → zero debt with short margin missing → margin repair → initial Reactive open request → successful destination open. It names the authorized reporter, fixed counterparties, token/math assumptions and one-time bindings that an engineer must replace or review.

Fresh verification at `2026-12-02T20:36:31Z`:

```sh
forge test --match-contract 'ReadinessRecoveryTest|ReceiptSemanticsTest|RecoveryBudgetBoundaryTest' -vv
node --test tools/recovery-budget.test.mjs
```

- [Local contract log](usefulness-sources/local-reproduction.log): **28 passed, zero failed/skipped** (14 readiness, 5 receipt semantics, 9 request-budget boundaries).
- [Parser log](usefulness-sources/recovery-budget-parser.log): **20 passed, zero failed**.
- [Working-tree source identity](usefulness-sources/local-source-identity.json): SHA-256 for the inspected contract, test and build files. HEAD alone does not identify this dirty working tree.

This proves only the stated fixture behavior. The local system/proxy model does not prove public callback delivery, automatic retransmission, market correctness, production solvency or latency advantage. The old public deployment establishes the earlier route; the newer extension remains locally evidenced for this guide. The parent owns any separate public-run experiment and its claims.

## Source-line map for review

- `src/origin/ReferenceSession.sol`: fixture/authority comment at line 9, reporter restriction and `submitOpen` at lines 64–104, `submitClose` at lines 107–140.
- `src/destination/SessionBook.sol`: configuration at lines 17–31; proxy/coordinator guards and live open checks at lines 310–345; funding at lines 412–468; readiness at lines 504–525; cached historical receipt at lines 595–625.
- `src/reactive/SessionContinuityReactive.sol`: destination binding/subscriptions at lines 196–224; initial open request gate at lines 348–370; versioned exact-close readiness at lines 480–541; owner recovery at lines 628–683.
- `test/integration/ReadinessRecovery.t.sol`: positive-deficit sequence at lines 128–163; six permutations at lines 165–170; withdrawal race at lines 223–259; conflicting readiness at lines 261–280.
- `test/integration/ReceiptSemantics.t.sol`: preserved historical close outcome at lines 51–61; replay arriving before the original ACK at lines 63–78.

No marketing traction, consumer demand proxy or imaginary user count was added. Remaining usefulness evidence is an actual protocol engineer trying this adaptation and reporting a concrete fit or blocker; this task did not solicit that feedback.
