# AFTERHOURS — judge readiness and bounded answers

Review date: December 2, 2026. This is an internal objection/evidence ledger, not actual judge feedback or predicted scoring. It adapts the evidence-first issue mapping from Jurio0304/Rebuttal-Skills: claim → objection → support → gap → smallest action. The complete independent audit is retained at `/root/.hermes/cache/scratch/afterhours-judge-audit.md` on the build host.

## Corrected in the current frontend/demo

| Objection | Evidence and current treatment |
|---|---|
| The compact diagram puts settlement on Base or makes a callback carry an acknowledgement. | The overview now places publishing on Base, requests on Reactive, settlement/ACK on Unichain and the ACK return at Reactive. The replay explicitly distinguishes request from delivery. |
| Parent lineage sounds destination-enforced. | The origin commits the parent and the verifier checks equality. Reactive gates on the prior destination ACK; current-source positive-deficit recovery additionally requires separate exact-close readiness. Unichain checks session, round, prior-close price, solvency and margin, not origin parent bytes. Source: `AfterhoursTypes.Payload`, `SessionContinuityReactive._tryRequestOpen`, `SessionBook.onOpen`, and `tools/measure.mjs`. |
| A rejected artifact still leaves a green hard-coded proof. | Replay and accepted proof share an evidence acceptance state. Failure withholds receipt rows, accounting and the budget verdict. The tampered-artifact browser test covers all three, not only session receipts. |
| The demo sells a six-minute loop as latency performance. | The primary label says 382s observation including 376s operator interval. The 600s PASS is only a rehearsal envelope. No p50/p95, SLA or keeper-superiority claim is supported. |
| A financial or live trading product is implied. | First-screen copy identifies the read-only explorer and authorized reference fixture. The order builder constructs local EIP-712 data only. One pair, MockUSD, no live feed or wallet submission. |
| Safe sounds like contract-enforced finality. | The demo identifies post-run RPC-safe observations, not a runtime finality gate; the destination ACKs were not finalized at observation. |
| A flat financial example is presented as rich economics. | The accepted scheduled pair is identified as zero-PnL/zero-fee; the earlier deficit case is distinct and remains inspectable. |
| The pitch opens with hashes instead of a job/failure. | The overview explains the session handoff first, then a manually paced four-stage recorded walkthrough, then receipts and technical disclosures. |
| The contribution sounds like generic cross-chain automation. | The pitch now distinguishes established messaging/ACK prior art from the bounded close → economic ACK → zero deficit → fresh margin → next-open workflow. IBC, Pact and Bell are named comparisons, not claims of universal novelty. |
| The frontend only displays receipts. | A separate static failure lab navigates five Solidity-generated cases, showing exact checkpoints, blocked actions, accounting and test provenance. It does not simulate settlement or imply a new chain transaction. |

## Current-source recovery extension

The local source now separates immutable settlement receipts from versioned exact-close economic
readiness. A historical positive-deficit ACK remains unchanged after repayment. Close ACK, next-open
record and unconflicted mask-15 readiness join to schedule one initial request; owner resume and
open retry cannot bypass that gate. The destination still checks actual economic state and cutoff.
Readiness revisions do not guarantee automatic retransmission, delivery or finality. See
[mechanism and source references](recovery-mechanism.md) and
[current completion verification](../evidence/completion/verification.md).

The November public receipts and deployed addresses establish the earlier protocol. They do not
establish public execution of the extensions, even after the source and static website are published.
The contribution is the tested financial-session composition, with IBC/Pact/Bell/Tidewater as prior
art; demand and a measured Omni-specific latency advantage remain unestablished.

## Remaining gates — not solved by UI polish

1. Publication — permanent frontend/video repaired. The current site, watch page, narrated MP4, captions and transcript are published and independently byte-verified; all 13 hosted browser cases pass. The reviewed source release at `263878882fb61b0b7ef662c9c6254aa33a57e592` was pushed December 3 and anonymously downloaded: all 599 manifest entries matched, including these frontend/media changes. Its receipt and final Standards/SPEC reviews are linked from [submission readiness](submission-ready-2026-12-02.md). The owner reports Afterhours in the Build selector, but no submitted-entry confirmation was verified.
2. P1 — Every Second Counts differentiation. Current timing proves a working recorded route, not Omni-specific latency necessity. A stronger experiment should predeclare budget, queue next-open before the ACK, record a single observer clock, repeat bounded trials, and retain failures. The new public recovery run has a source-exact read-only preflight and funding procedure, but awaits usable project signing configuration; no new transaction or faster result is claimed.
3. Resolved evidence gap — ACK-return receipts. A November 30 read-only public RPC query found the exact close-4 and open-5 `AcknowledgementRecorded` events on Lasna, with successful receipts at blocks 9206807 and 9207162. The parent independently re-fetched both receipts and matched status, block hash and event bytes. Retained at `evidence/live/20261130/ack-return.json` and linked separately in the proof disclosure. These two return receipts are not inserted into the six forward receipts or timing record. Historical `journalOf` state was not queried; no new finality/latency claim.
4. P2 — Unscheduled close window. The destination cannot reject orders based on an external event it has not learned of. A delayed-close/second-order test should expose the admission window. Local scheduled cutoff correctness is not proof that unscheduled stale admission is eliminated.
5. P2 — Trust and finality. One authorized reference reporter supplies the fixture input; several roles share an operator in this deployment. Post-run safe acceptance does not protect against independent-chain reorgs. Do not describe the fixture as independent market truth.
6. P2 — Liveness. Historical reserves/debt are dated observations, not proof of current funding or unattended operation. A new live run needs operator reserve preflight. No balance top-up was performed.
7. P2 — Usefulness. No validated demand, user study, production oracle adapter, general participant matching, liquidations or production derivatives venue was established. Describe protocol-engineer integration value, not adoption.
8. Release packaging — distinguish snapshots. Curated public source: https://github.com/tommycet/afterhours-reactive-omni. Current permanent frontend and 154.246-second narrated-video verification are retained in `evidence/completion/submission-ready-20261202/`. The [integrator guide](integrator-guide.md) explains the real protocol interfaces and limits. Earlier audit/source evidence remains separate; owner-confirmed submission and public execution of the latest recovery extension remain open.

## Short answers grounded in what exists

- Why Reactive? It hosts the stateful source/request/ACK coordination an off-chain service would otherwise operate. A keeper can implement persistence; that is not the distinction.
- What prevents early next-open? The coordinator checks the previous close is acknowledged and unconflicted; a positive historical ACK deficit additionally requires current exact-close readiness. Destination guards are separate.
- Is exact parent enforced on Unichain? No. Origin-record lineage plus verifier equality are distinct from Unichain session/round/basis/solvency/margin checks.
- Is this mocked? The market input is a disclosed authorized fixture; the retained public-testnet requests and destination effects are real transactions. Browser walkthrough controls do not send new ones.
- Is it finalized? The snapshot's destination ACKs were safe but not finalized. Safe was a post-run report acceptance condition.
- What is novel? The bounded composition of ACK-gated session handoff, conserved one-pair accounting and explicit failure/recovery states. Not cross-chain callbacks or EIP-712 individually.
- What can judges actually try? Select early-open, partial coverage, insufficient margin, conflicting close or replay, then step through recorded actions and inspect the unchanged or changed balances. A rejected bundle has no substitute success state.
- Does a correct accounting equation prove solvency? No. Claims can equal escrow plus a positive deficit. Solvency and margin readiness remain separate gates; covering the deficit alone need not restore margin.

## Organizer requirements checked November 30

The [official event page](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail) still lists equally weighted Execution, Integration, Usefulness and Craft, each scored 1–5. Observable reactive transactions and callbacks are the scoring gate. Public open-source code, deployed addresses, full-loop hashes and a demo under three minutes are required. The event runs November 5–December 5; Base timers must use timestamps, not block counts. The official page names the Reactive team as judges, with guests to be announced; no specific guest panel or predicted score is asserted.

The failure lab strengthens inspectability and explanation, not proof of demand or Omni-specific speed necessity. The selected Every Second Counts track still needs a stronger time-sensitive argument than a successful 382-second operator-inclusive route. Do not change tracks or claim a winning probability without a separate decision.


## Evidence pointers

- Accepted report: `evidence/live/20261125/paired-cutoff/execution-report.md`
- Measured artifact: `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json`
- ACK-return supplement: `evidence/live/20261130/ack-return.md` and `ack-return.json` beside it
- Historical comparison: `research/iteration-9/timing-observation.json`
- Shared browser validation/gating: `web/src/components/RecordedEvidence.tsx`
- Presenter script: `DEMO_SCRIPT.md`
- Automated browser checks: `web/tests/demo.spec.ts`

Independent audit freshly re-read four matching successful Lasna/Unichain receipts; Base public RPC returned 403, so both origin receipts were not freshly reverified there. No claim of a new all-six RPC replay follows from that audit. Official event criteria and eligibility must be checked against the organizer page again at submission time.
