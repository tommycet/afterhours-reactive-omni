# Iteration 9 — novelty and demand assessment

**Research date:** 2026-11-24. Repository/page contents are observations of those sources; performance, attack-test and pain statements are source-reported unless independently observed. Conclusions are inference.

## Decision

- **Universal novelty: NOT ESTABLISHED.** This bounded scan found no implementation of the full AFTERHOURS conjunction, but that is not proof none exists. Generic claims to novel cross-chain acknowledgement, paired settlement, session-close settlement, collateral handoff, finality evidence or replayable explorers are contradicted by prior art.
- **Product-market demand: UNVALIDATED.** Builders describe adjacent settlement, race, callback and operating-cost pains. No reviewed source shows an external operator requesting, purchasing, integrating or adopting the exact fixed-session derivative close/ACK/deficit/reopen product.
- **Recommended wedge:** preserve the conserved economic session transition, not a generic bridge, lending rescue, latency demo or explorer.

The conjunction assessed is: **authorized reference close and immutable cutoff → conserved two-party derivative claims/fees/escrow/deficit → actual destination economic effects and application ACK → deficit zero plus fresh margin → parent-linked next open**, with late-order/replay evidence. An ACK or delivered callback alone does not establish it.

## Closest eight comparables

| Comparable and date | Overlap | Material difference |
|---|---|---|
| **Pact**, https://github.com/PhiBao/pact — created **2026-11-17T04:00:58Z** | Two parties escrow assets on Base/Unichain; Lasna commits both legs and releases only after both report committed; documents recovery and non-atomic destination releases. | Two-leg swap, not fixed-session derivatives; no conserved close accounting, deficit coverage, fresh margin or parent-linked reopen. Strong prior art against generic “paired ACK-gated settlement” novelty. |
| **Bell (Zephyr)**, launch https://x.com/zephyr_ov/status/2123408417783996762 — **2026-11-19**; https://github.com/CryptoZephyr/bell | Matches opposite ETH/USDC orders across Base/Unichain; Lasna Cron referee requests callbacks on both chains and waits for result events. | Swap rounds, not derivative session settlement; no old-session claim conservation, deficit/margin gate or next-basis lineage. Builder describes two-step callback/result settlement as difficult. |
| **Snapsettle**, https://github.com/MeghVyas3132/snapsettle — created **2026-11-16T00:22:49Z** | ERC-7683 escrow, solver fill, terms/deadline checks, on-sight/30s/300s finality tiers, confirmation before repayment, live-loop/replay evidence. | One intent and solver inventory rather than a matched two-party session; confirmation delay is not economic ACK, deficit handoff or close/reopen. |
| **Clearline**, launch https://x.com/clearline_usdc/status/2122929454779379764 — **2026-11-18**; rescue https://x.com/clearline_usdc/status/2123297878642716850 — **2026-11-19** | Cross-chain collateral state produces an economic effect: USDC on Unichain repays a Morpho loan on Base. Source reports health factor 1.29→1.45 in about two seconds. | One-shot collateral/loan rescue, not paired derivative close/reopen; no two-party conserved settlement or ACK-gated next session. Figures are source-reported testnet results. |
| **Lien**, https://dorahacks.io/build/51332 and https://github.com/KartikManral092006/Lien — Dora displayed **“Updated 4 days ago”** on **2026-11-24** | Reactive ledger coordinates Base collateral and Unichain credit; two-phase withdrawal lowers credit/snapshots debt before collateral release. Source reports 30 simultaneous withdraw/borrow race attempts. | Continuous lending, not fixed-session derivatives; no conserved close, session deficit settlement, fresh-margin gate or next-open lineage. Attack results are source-reported. |
| **IBC ICS-004**, https://github.com/cosmos/ibc/blob/main/spec/core/ics-004-channel-and-packet-semantics/README.md — **older baseline**, created **2019-03-07**, modified **2019-08-25** | Exactly-once/order semantics; `writeAcknowledgement` is an execution receipt/RPC response and application logic must execute atomically with it. | Generic transport acknowledgement, not proof of derivative balances, collateral readiness or a financial session transition. ACK semantics are established prior art. |
| **Reactive economy/callback inspection**, https://dev.reactive.network/economy — no visible date; accessed **2026-11-24** | `getCallbacks` correlates a Reactive hash with destination transaction/error; empty means no record yet. Documents balance/reserve/debt and “any debt blocks execution.” | Transport/fee debt is not application deficit settlement; callback records do not supply session lineage, conserved claims, collateral readiness or economic ACK. |
| **LayerZero Scan**, https://docs.layerzero.network/v2/tools/layerzeroscan/overview and https://docs.layerzero.network/v2/developers/evm/tooling/layerzeroscan — older documentation baseline; accessed **2026-11-24** | Deep links and source/verification/destination statuses including inflight, delivered, failed, confirming and payload stored. | General message explorer, not application accounting. Delivered/finalized transport status cannot substitute for post-effect ACK, zero deficit or fresh margin. |

### Saturation and adjacent near-misses

Also reviewed Across’ fill-then-repayment lifecycle (https://legacy.docs.across.to/guides/concepts/intent-lifecycle), Yellow Nitrolite’s signed states (https://docs.yellow.org/nitrolite/protocol/enforcement-and-settlement/), Till (https://github.com/bck-stack/till, created 2026-11-21), Ledgerlock (https://github.com/edycutjong/ledgerlock, created 2026-11-13), pallavi240303/Bell’s tokenized-stock liquidation cover (https://github.com/pallavi240303/Bell, created 2026-11-05), rayaanr/BELL’s fresh-open batch settlement (https://github.com/rayaanr/BELL, created 2026-09-20), SESSION’s bell prints/receipts (https://github.com/iamdflame/session-protocol, created 2026-09-20), and Afterbell’s same-chain NEAR stock perps (https://github.com/DavidNzube101/afterbell, created 2026-11-02). “Market sessions,” “cross-chain ledger,” “signed ACK” and “settlement evidence” are separately saturated claims.

## Builder and demand signals — adjacent pain, not validation

| Source | Concrete source-reported signal | What it does **not** establish |
|---|---|---|
| **Pact**, 2026-11-17 | Describes a reachable reference-swap sequence where one leg completes, another callback fails, and refund can leave inconsistent outcomes. | No request for fixed-session derivatives or external users. |
| **Bell/Zephyr**, launch 2026-11-19; builder mirror observed 2026-11-24 | Describes bridge-then-swap as two fees/two waits and callback-request/result coordination as the hardest implementation part. | Builder effort and stated UX pain are not adoption or willingness to pay. The newer mirror post’s exact original permalink/date was unavailable. |
| **Clearline**, 2026-11-19; debt-cost mirror observed 2026-11-24 | Reports a testnet health-factor rescue and Rescue guard debt from reacting to every ETH/USD update; reports optimization **5.3→0.31 REACT/day**. | Does not validate session settlement demand; rescue and fee optimization are different problems. Relative-time mirror post has no exact permalink/date. |
| **Lien**, observed 2026-11-24 | Identifies a withdraw/borrow race and reports 30 attack tests with zero dual successes/insolvent outcomes. | Source-reported tests are not independent security verification or demand for close/reopen sessions. |
| **Snapsettle**, created 2026-11-16 | Solver supplies destination inventory and must pass terms/deadline/finality checks before escrow repayment. | A concrete solver workflow, not demand for conserved derivative-session rollover. |

No likes, stars, hackathon claims or latency slogans were counted as demand. Required future validation would be a named external operator with a concrete failed close/reopen, unreconciled deficit or blocked-collateral incident who agrees to test the exact lifecycle; none was found.

## Assumptions, bounded wedge and dilution

Do **not** assume operators need fixed-session derivatives across chains, prefer application ACK, or will pay for deficit-before-reopen. Testnet builders do not establish users. Live issuer/exchange authority, production oracle/perps/liquidation/margin-risk readiness, asset bridging, universal one-second latency and paired scheduled-cutoff settlement remain unproven. Public proof covers paired unscheduled close and unpaired scheduled close; paired scheduled cutoff remains unproved.

**Strongest differentiator:** one immutable parent/child session lineage binding the exact old-session cutoff and conserved post-settlement balances to observed destination effects, economic ACK, zero deficit and fresh margin before the next basis activates. Evidence must distinguish request, destination inclusion/finality, application ACK and accounting, and expose blocked reopen, late orders and replay.

**Diluting features:** generic bridge/swap/intent solver/AMM; lending liquidation/health-factor rescue; trading bots, vaults or AI advice; latency leaderboards and universal finality badges; generic transaction explorer; unauthenticated Chainlink/issuer/tokenized-equity claims; broad multi-asset pools/portfolio margin; production-readiness language. Each competes with established products and obscures the economic invariant.

## Corrected acknowledgement/finality boundary

The independent destination observation in `research/iteration-9/finality-required-observation.json` records a **finalized destination observation for accepted close-1/open-2**. This supersedes any blanket statement that no finalized observation exists. It remains a bounded observation for that accepted transition—not a universal safe/finalized ACK guarantee and not an end-to-end one-second guarantee. **ACK alone is insufficient:** destination inclusion or finality must still be joined to application post-effects, conserved claims/escrow/deficit and fresh-margin checks. Replay and late-order fixtures remain authorized-fixture evidence; other public receipts remain structural evidence within their stated scope.

## Coverage and access limits

Inspected the 43 root `submissions.json` summaries, indexed newer Dora submissions, current GitHub repositories and official Reactive, IBC, LayerZero, Across and Yellow documentation; searched exact acknowledgement/close/reopen/deficit/session combinations and broader tokenized-stock/session competitors. Repository creation dates are metadata, not first-publication proof; Dora relative dates are reproduced rather than converted. Search excerpts and mirrors were used where direct page fetches returned no content; this was not an exhaustive source-code audit. The conclusion is **“no exact conjunction found in reviewed sources,” never “universally novel.”** Raw evidence is preserved in `research/iteration-9/web-raw/novelty-demand-transcript.jsonl`.
