# Execution and settlement evidence

AFTERHOURS separates four observations. A request or a successful transaction at one network does not imply any later observation.

| Stage | Canonical observation | What it does not prove |
|---|---|---|
| Origin observed | Successful Base Sepolia `SessionAction` receipt and its exact journal appearance | That Lasna received or reacted to it |
| Reactive decision | Exact Lasna `CallbackRequested`, correlated to the signed record and destination | That Unichain accepted a callback or changed balances |
| Destination acknowledged | Successful Unichain receipt and exact `Acknowledgement` | Public-network finality or another session's authorization |
| Reconciled | Exact transition key/payload plus local accounting reads reconciled to the acknowledged claims | Market solvency, liquidation safety, or production readiness |

The acknowledge path is authoritative for accounting. It returns long, short, fee, escrow backing and deficit rather than crediting every long or filling every order. `eventGapWei` is an observability field: local reference arithmetic minus event-observed collateral. A negative gap indicates a fee-transfer shortfall; both signs fail strict reconciliation. It is not collateral rescue.

Delivery and playback are separate checks:

- An equal, authorized transition may be replayed without a second economic transfer. In the current source, its acknowledgement repeats the immutable first-execution balances and deficit, even after later coverage or sessions. A replay acknowledgement is not a new settlement or fresh readiness.
- A new payload cannot replace an existing transition. An incompatible appearance is retained as disputed bookkeeping; it is not a valid acknowledgement and cannot advance another session.
- `onOpen` cannot advance a past session or past cutoff. It binds the next round, actual previous close price, and accepted close acknowledgement.
- A deficit can withhold the next open even after close acknowledgement. In the current source, the exact close ACK, next-open record and an unconflicted close-bound mask-15 `EconomicReadiness` revision join to schedule one initial request after coverage and sufficient margin. Owner resume and generic open retry cannot bypass that readiness gate. Later revisions do not automatically retransmit an in-flight request; delivery, current economic validity and cutoff remain destination checks.
- `DIVERGED` never advances the ordinary path. The trusted deployer may choose `safeCloseAfterDivergence()` at current claims; it does not manufacture a reversal, acknowledgement, or next open.

`logIndex`, transaction/block numbers and hashes, and source provenance locate events. No contract can access arbitrary EVM blockchain history or declare a public chain finalized from a log index. Receipt membership and finality are different properties.

The UI labels block-depth information as observation confidence, not settlement finality. `--require-safe` and `--require-finalized` in the live measurement tool enforce RPC-reported confidence gates and fail if that evidence is unavailable. Neither gate was used for the 2026-11-23 accepted public structural report, so that artifact establishes no safe/finalized claim. The separate 2026-11-25 measured safe observation is recorded below.

The local EVM tests and `MockSystem` show calldata execution and transition behavior, not public Reactive delivery. Separately, `evidence/live/public-loop.json` verifies six public receipts and exact destination acknowledgements for one close → next-open sequence. Its `STRUCTURAL_ONLY` mode was required because independent chain block-header clocks produced a negative cross-chain delta; all latency and budget fields are `null`. First-open Reactive gas was observed at `395945`, below the `900000` cap, but one observation is not a worst-case guarantee. Missing acknowledgements or callbacks still fail closed and are never converted into success.

The deployed coordinator has a one-time destination binding and immutable per-action gas settings. It retains persisted journal facts and bounded request/retry metadata. The destination separately restricts accepted settlement to its authenticated Reactive callback proxy and one registered coordinator. Neither UI data nor an operator's JSON assertion is authority to move collateral.

## 2026-11-25 measured safe observation

This public deployment predates the immutable-receipt/readiness extensions. Their local verification
and execution-time limitations are documented in [current recovery](recovery-mechanism.md) and
[completion verification](../evidence/completion/verification.md); the receipts below are not proof
of those extensions.

The accepted session-4 → session-5 report, [`paired-scheduled-loop-measured.json`](../evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json), has `acceptedObservation=true`, `structuralOnly=false`, `requiredSafe=true`, and `requiredFinalized=false`. Its safe gate passed for all six receipts, and both Unichain acknowledgement observations reported `safe.observed=true`.

The exact close acknowledgement was Unichain transaction `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73`; the exact open acknowledgement was `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334`. These successful destination `Acknowledgement` events are distinct from the Lasna `CallbackRequested` transactions `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5` (close) and `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b` (open): a request proves neither destination acceptance nor accounting.

Both Unichain acknowledgements had `finalized.observed=false` at the observation. The safe observation is therefore not a finalized claim or a bridge-issued finality proof. The `382s` total, including the `376s` operator interval, passed the explicit `600s` rehearsal budget, but all durations came from independent-chain block headers at one-second granularity; they are not an end-to-end percentile, synchronized-clock measurement, or latency SLA.
