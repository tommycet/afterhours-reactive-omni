# AFTERHOURS — Execution and Integration SPEC audit

**Verdict: the mandatory historical execution gate PASSES.** The evidence contains real Reactive transactions, actual destination callback receipts and acknowledgement return transactions. The coordinator performs persistent application work rather than simply forwarding a source event. **The new immutable-receipt/economic-readiness extension is locally verified but is not publicly execution-proven by those older receipts.**

Reviewed December 2, 2026, against local `HEAD 9802777b2359ce5cc20eea05e0814d27c5409ea3` plus the existing uncommitted `src/` and `test/` changes, including the new untracked integration tests. Baseline command: `git diff HEAD -- src test`; full output is retained in `execution-logs/baseline-src-test.diff`. This applies the code-review skill's SPEC axis with the supplied execution/integration rubric as specification. No Standards score, broad research, source changes, key/env/wallet reads, deployment, transaction submission, funding or publication was performed.

## Gate evidence freshly checked

Public endpoints came from `config/chains.json`: Base `https://sepolia.base.org`, Lasna `https://lasna-rpc.rnk.dev/`, Unichain `https://sepolia.unichain.org`. Read-only JSON-RPC `eth_getTransactionReceipt` was called for every transaction below. Every receipt returned `status=0x1`, the expected transaction/block identity, and exactly matching retained emitter/topic/data bytes. The four forward request/callback receipts were checked against `paired-scheduled-loop-measured.json`; the origin event bytes were checked against `base-close-4.json` / `base-open-5.json`; the return events were checked against `20261130/ack-return.json`.

| Step | Transaction | Fresh receipt block | Result |
|---|---|---:|---|
| Base close 4 | `0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8` | 63383438 | Receipt/log bytes match; block re-query HTTP 403 |
| Lasna close request | `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5` | 9206805 | Receipt/log/block match |
| Unichain close callback | `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73` | 68746131 | Receipt/log/block match |
| Base open 5 | `0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8` | 63385334 | Receipt/log bytes match; block re-query HTTP 403 |
| Lasna open request | `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b` | 9207160 | Receipt/log/block match |
| Unichain open callback | `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334` | 68746510 | Receipt/log/block match |
| Lasna close ACK return | `0x2339f13b99a8ed344bfbad92152b19e45b1858b2badc8d9ab6fb83da28a3371c` | 9206807 | Receipt/log/block match; exact callback reference |
| Lasna open ACK return | `0x2b56e7ebb42fe6131ce299058ad3dd6c5b55e7ef5b62f1f3aec6d6be6d75d4e3` | 9207162 | Receipt/log/block match; exact callback reference |

For all six Lasna/Unichain receipts, `eth_getBlockByNumber(receipt.blockNumber,false)` returned the matching block hash and included the exact transaction. Both Base block queries returned HTTP 403; fresh Base canonical-block verification is **unavailable**, not a detected mismatch. All eight receipt log sets had no removed logs. Raw queries/responses: `execution-logs/rpc-receipts.json`; block responses, individual checks and explicit Base limitations: `execution-logs/rpc-verification.json`.

The Lasna forward receipts have `refChainId=84532` and `refTx` equal to their exact Base origin transaction, and include both the system callback event and the coordinator's `CallbackRequested`. The Unichain transactions target configured callback proxy `0x775c9B990ADe401060B78D0e98684eEf8d2466C1`, with exact book ACK events from `0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5`. The return receipts have `refChainId=1301`, `refTx` equal to the exact Unichain callback transaction, and the recorded `AcknowledgementRecorded` event from coordinator `0x47ba1994186C66E5Dc291E0078e40a658baAa875`. This is materially stronger than a successful transaction to an unrelated contract.

These checks support the route in `evidence/live/20261125/paired-cutoff/execution-report.md:32–41` and the separately retained return hop in `README.md:213`. They do not establish current reserves, new live execution, speed superiority or finality.

## Stateful Reactive integration

The inspected implementation does application-specific persistent work:

- Exact origin subscriptions and destination ACK/readiness subscriptions: `src/reactive/SessionContinuityReactive.sol:186–222`; authenticated routing: `:226–249` and `:543–560`.
- Evidence deduplication, immutable payload/transition identity, journal creation and pending open storage: `:278–327`, `:388–449`.
- Open release requires the prior close ACK; close release requires the current open ACK: `:348–385`. Conflicts persist and stop the lineage: `:409–420`.
- ACK ingestion writes acknowledged state and source transaction/block/log provenance, persists historical deficit, and attempts the next dependent action: `:564–593`.
- Requests use the actual Reactive `requestCallbackV_1_0` API with stored payload and configured destination/gas: `:596–625`.
- Local recovery joins exact-close readiness with the old ACK and next open; rejects stale/equal-version conflicting observations; gates owner retry/resume and caps requests: `:480–540`, `:628–683`.

Destination execution separately validates proxy/coordinator, envelope and transition identity, phase, next session/round, prior-close price, live deficit and margins: `src/destination/SessionBook.sol:243–345`, `:527–577`. Immutable replay receipts are stored at `:595–624`; close-bound readiness is emitted at `:504–524`. The old deployed route and the newer local additions must remain separate when presenting this source.

## SPEC findings and smallest corrections

### E/I-1 — Public execution evidence does not cover the new recovery extension (material evidence gap; not failure of historical gate)

**Requirement:** actual Reactive transactions and triggered destination callbacks must back the claimed integration. `README.md:58–65` describes automatic readiness release and immutable old-deficit history, but `README.md:10–13`, `docs/recovery-mechanism.md:7–11` and `docs/judge-readiness.md:30–33` correctly disclose that the November receipts establish only the earlier protocol. The changed paths at `SessionBook.sol:595–624` and `SessionContinuityReactive.sol:480–540` have no corresponding retained public extension run.

**Effect:** the project earns historical execution credit; it cannot use that same history to assert that readiness-triggered recovery or immutable replay accounting ran publicly. A strong local implementation is not that missing network observation.

**Smallest correction now:** preserve the existing deployed-versus-local disclosure in every submission/demo claim; no source rewrite is required. To close the evidence gap later requires a separately authorized deployment/run, a source/bytecode pin, and one retained exact positive-deficit close ACK → partial cover → full cover while under-margin → top-up/readiness → one Reactive open request → destination callback/ACK → return-ACK route, including blocked attempts and exact request ordinals. This audit did not perform that action.

### E/I-2 — Local transport/gas tests establish a fixture model, not public transport behavior (bounded validation limit)

`test/helpers/AfterhoursFixture.sol:82–85` etches `MockSystem`; `src/mocks/MockSystem.sol:13–25` makes subscription a no-op, stores callback parameters and reports zero debt. `_feed` and callback helpers explicitly impersonate the system/proxy (`test/helpers/AfterhoursFixture.sol:251–275`). These tests execute the real accounting/journal contracts but cannot independently establish real subscription delivery, asynchronous transport, debt behavior or live gas feasibility for the extension. `docs/recovery-mechanism.md:78–81` already makes this distinction.

**Smallest correction:** keep this test scope explicit. If closing E/I-1 later, include successful real subscription/readiness receipt correlation and callback bytes; do not relabel local gas/request-budget results as public delivery proof. No mock replacement or extra network action is required for the current local claims.

No additional correctness defect in the inspected local change was established under this focused SPEC review. This is not a full security audit.

## Exact local verification

Executed from `/tmp/reactive-omni-buildathon` with isolated build/cache/log output:

```sh
forge test --offline --match-contract '(SessionContinuityReactiveTest|SessionBookTest|AfterhoursLifecycleTest|CallbackRecoveryTest|ReadinessRecoveryTest|ReceiptSemanticsTest|RecoveryBudgetBoundaryTest|SequencingHardeningTest)' --out .scratch/judging-20261202/execution-logs/out --cache-path .scratch/judging-20261202/execution-logs/cache -vv > .scratch/judging-20261202/execution-logs/forge-scoped.log 2>&1
```

**Exit 0.** Solc 0.8.29 compiled 65 files successfully in 54.40 seconds. Result: **62 passed, 0 failed, 0 skipped across 8 suites**: lifecycle 4; callback recovery 2; readiness recovery 14; receipt semantics 5; recovery-budget boundary 9; sequencing hardening 6; book 15; coordinator 7. Log: `execution-logs/forge-scoped.log`. Source SHA-256 pins: `execution-logs/source-sha256.json`.

The passing cases include all six ACK/open/readiness arrival permutations (`ReadinessRecovery.t.sol:165–197`), partial/full coverage and margin-only release (`:128–162`), newer not-ready and equal-version conflict handling (`:200–280`), forged readiness (`:301`), immutable replay receipts (`ReceiptSemantics.t.sol:51–105`), and the eight-request boundary (`RecoveryBudgetBoundary.t.sol:94–175`). They support local correctness without upgrading the public evidence claim.

**Execution assessment:** working historical three-chain route with successful fresh receipt checks and substantial local failure coverage; newer recovery remains local-only. **Integration assessment:** Reactive hosts a genuine stateful request/ACK/readiness journal with independent destination enforcement; the distinguishing extension lacks its own public round-trip evidence. No usefulness, adoption, funding, finality or latency score is inferred here.

## Focused Base follow-up — 2026-12-02T20:22:52.692777+00:00

The earlier official-provider HTTP 403 limitation is now closed for the two requested historical blocks using **PublicNode** (`https://base-sepolia-rpc.publicnode.com`; provider documentation: `https://www.publicnode.com/`). A fresh `eth_chainId` returned `0x14a34` (**84532**). `eth_getBlockByNumber` returned the exact retained/fresh receipt block hashes for Base close-4 block **63383438** and open-5 block **63385334**, and each block's transaction list contains the exact expected origin transaction. Both Base canonical-block checks therefore **PASS** through this alternative provider.

`eth_getCode(ReferenceSession, latest)` also returned **nonempty code**, 3759 bytes, at `0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0`. This establishes current code presence only; it establishes neither source/bytecode equality nor finality. The earlier official-provider failures remain retained accurately. Full requests/responses and provider/chain identity are in `execution-logs/base-followup.json`. No other checks were repeated.
