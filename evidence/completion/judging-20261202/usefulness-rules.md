# AFTERHOURS — usefulness and official track-fit audit

Research/fetch date: **December 2, 2026 (UTC)**. Read-only project audit; only this report and source captures under `usefulness-sources/` were written. No source changes, contacts, submissions, publication, account writes, transactions or new deployments. This report uses Matt Pocock's primary-source research workflow and agent-reach's documented web reader/GitHub CLI paths. The parent delegated the background research task; no additional agent was needed.

## Verdict

**AFTERHOURS demonstrates a useful engineering invariant, but exact-product demand and the strongest Every Second Counts argument remain unproved.** The beneficiary supported by the implementation is a protocol engineer integrating a cross-chain session-based book. That engineer can inspect which settlement actually happened, distinguish it from today's financial readiness, and avoid requesting an unsafe next opening. Historical public transactions support an earlier working Base → Reactive → Unichain route; current immutable-receipt/readiness behavior is supported by local source/tests and published source material, not the old deployment. [L1–L5]

Keep **Every Second Counts** as the selected track unless the owner makes a separate decision. The required chains and historical event/react/callback execution are present in the retained evidence. The public measurement is **382 seconds for the complete close-to-reopen route, including 376 seconds of operator work**. The separate 3-second close and 3-second open legs cannot become a claimed 6-second full handoff. This evidence establishes a working route and honest measurement, not the application-specific advantage of Omni latency. [L2; R2–R4]

This is a criterion-by-criterion audit, not predicted scoring or winning odds. An external adopter, interview, revenue or production deployment is **not an explicit entry requirement** in the fetched rules. Their absence limits how persuasively the project answers the judged question about real users; it does not automatically disqualify a prototype. [R1–R3]

## Fresh official requirements and status

The fetched DoraHacks detail page lists Execution, Integration, Usefulness and Craft, equally weighted 1–5. Entries without observable reactive transactions and triggered callbacks are not scored further. The **December 2** Reactive update adds two checks before scoring: the repository must be public, event-built and contain a working reactive contract; every submitted address and transaction hash is checked on-chain. Submission closes **December 5, 2026 at 20:00 UTC**. [R1, R3]

| Rule / criterion | What is supported today | What is not fully established |
|---|---|---|
| Execution gate: real reactive transactions and destination callbacks | The retained accepted report links exact origin, automatic Lasna request and destination acknowledgement hashes for close 4 and open 5; two additional ACK-return receipts are separately documented. | This audit did not requery those chain receipts. Current recovery-extension behavior must not be represented as behavior of those older deployed addresses. Live reserve sufficiency and unattended operation are unproved. [L1–L3] |
| Integration: meaningful Reactive work | Local coordinator code filters evidence, tracks state, joins acknowledgements/readiness, rejects stale/conflicting evidence and requests callbacks. Destination authenticates proxy and injected coordinator and applies financial checks. Removing Reactive requires another durable coordinator; it is central to this architecture. | A keeper can maintain the same journal. No measured simplicity, cost, reliability or speed superiority over that alternative follows merely from putting it on-chain. Official docs independently confirm event-driven `react()` and destination callback semantics. [L3–L5; R4–R6] |
| Usefulness: problem real users have | Concrete engineering problem: a request is not a completed settlement; historical deficit and current readiness differ; debt clearance alone need not restore margin. Local tests make those failure states inspectable. | No reviewed evidence identifies an external fixed-session operator's incident, adoption, integration request or willingness to test this exact mechanism. Adjacent demand is not exact-product validation. [L3–L6] |
| Craft: readable code, working demo, followable docs | Three-role architecture, source-linked failure traces, reproducible commands, retained test outputs, public MIT source and an approximately154-second narrated video are present. | This audit did not rerun tests, decode the recording, inspect all UI frames or independently certify every public byte. Contradictory older release notes need a small status cleanup. [L1, L5, L7; R10] |
| Every Second Counts: working prototype on Base/Unichain with full-loop timing and reason it needs Omni | Historical testnet route uses Base Sepolia, Lasna and Unichain Sepolia. Method and operator interval are disclosed. | The measured handoff is dominated by operator work. No predeclared user-relevant reaction window, repeated unattended recovery trials or controlled comparison establishes why Omni's faster response changes the useful outcome. [L2; R2–R3] |
| Public open-source repo | GitHub API freshly returned `private:false`, public repository URL and MIT license. Latest observed public commit: `5b2a0d5c799669a35d7a3bf2207f02f2fb1a7f91` on December2. | Public creation/commit dates alone do not prove all submission work was built during the event, nor certify correspondence to deployed November bytecode. Keep source/deployment provenance explicit. [R10] |
| Submission package and under-three-minute video | Repository, deployment addresses, full-loop hashes and video link are supplied in `SUBMISSION.md`. Local published-verification reports exist. | No DoraHacks Build/submission has been created according to the inspected record, deliberately deferred by the owner. That owner step remains required before the deadline. [L1, L7; R1, R3] |
| Chain/timer constraints | Selected route uses Lasna and supported testnets; origin and destination source use timestamps for relevant time checks. | Dora tracks text permits Reactive mainnet/Lasna, while organizer launch prose says this track runs on Lasna. The existing Lasna route satisfies both; no resolution or network change is necessary. [L4–L5; R2, R4, R7] |

The December 2 organizer post praises dozens of live loops, percentiles and polling-keeper comparisons in other entries. Treat these as examples of persuasive evidence, **not newly invented mandatory trial counts or benchmarks**. The hard checklist asks for measured full-loop latency and its method. [R3]

## Who benefits, and from what

**Primary beneficiary — a protocol/integration engineer building a session-based derivative settlement system.** The job is to close the previous session, keep its financial result auditable, and activate a new basis only after destination state permits it. The operational failure is mistaking a sent message, a repeated old receipt or a paid debt for permission to open. Inference from the inspected code and tests: the strongest utility is explicit transition correctness and repair coordination, not a retail trading experience. [L3–L5]

**Secondary beneficiary — the two fixed counterparties and the book operator.** Their claims, fees, escrow and deficit stay inspectable; reopening stays blocked if the prior close is disputed or minimum margin is missing. This is fixture-level protection. The project does not establish real customer funds saved, live trading gains, general matching, a production oracle, liquidation or portfolio risk management. [L2–L5]

**A judge or engineer can use the evidence explorer now.** It links the old public route and exposes Solidity-generated failure traces. That is reproducibility and evaluation utility. A website session, explorer view or clean test run is not a real derivative-venue user or evidence of financial demand. [L5, L7]

The official Reactive Robinhood-integration article supplies an **adjacent sponsor-described problem**: tokenized markets and underlying markets can run on different schedules, while bots/on-call operations carry automation work. Its examples concern stale feeds, ranges and risk limits. It neither requests AFTERHOURS's exact fixed-session handoff nor establishes its demand; no volume/adoption numbers in that article are adopted here. The separate Reactive Circuit article even names epoch-close settlement among existing reactive integrations, so broad claims that cross-chain/session settlement itself is unprecedented would overreach. Those articles are context, not additional buildathon rules. [R8–R9]

## Demonstrated mechanism versus unresolved utility claims

| Claim | Evidence level | Correct boundary |
|---|---|---|
| Old close and new open can traverse the three testnets | Retained November execution report and receipts. | Genuine historical fixture route; accepted pair had zero PnL and zero fees. Not a new live recovery run. [L2] |
| Settlement receipts preserve their original financial result after repair | Current source and `ReceiptSemantics.t.sol`, especially `testCloseReplayAfterCoverageKeepsOriginalEconomicResult`. | A settled 5 MockUSD deficit remains5 in the old receipt after current debt reaches0. Local test evidence, not old public behavior. [L3–L5] |
| Debt clearance alone does not permit reopen | Current readiness test demonstrates partial repayment, cleared deficit with missing short margin, then ready mask15. | Current readiness is a later observation tied to the exact close. It does not lock funds or guarantee callback success. [L3–L5] |
| ACK + authorized next-open + exact-close readiness can release one request | All six arrival permutations and pre-ready request-budget checks are present in `ReadinessRecovery.t.sol`. | Scheduling correctness under tested interleavings. Public delivery, finality, automatic retransmission and transport liveness remain separate. [L3–L5] |
| Faster coordination helps users | Plausible hypothesis: reduce avoidable closed/idle time or react to unscheduled events sooner. | No measured user-loss curve or useful deadline establishes the gain. Scheduled late-order refusal already occurs locally by timestamp; faster callbacks are not what enforce that scheduled cutoff. An unscheduled external close still has a delivery window. [L1–L5] |
| Exact parent continuity is destination-enforced | Not supported as worded. | Origin commits parent; verifier checks equality; Reactive uses previous-close ACK. Unichain validates session/round, price, solvency and margin, not the origin parent digest. [L1, L4–L5] |
| High speed / safe / ready means finality | Not supported. | Cross-chain header times are coarse observations; the recorded Unichain ACKs were safe, not finalized, at that observation. Readiness can become stale after withdrawal. Reactive chain finality does not finalize origin/destination chains. [L2–L5; R4–R7] |

Readiness is a meaningful application improvement because it avoids rewriting history and keeps premature attempts from consuming a bounded callback budget. It is **not sufficient evidence for product demand, Omni necessity, automatic recovery success or production solvency**. The nine-run local budget experiment explicitly reaches the eight-request cap; configured-proxy redelivery control does not prove public-network redelivery. [L3, L5]

## Smallest actionable improvements

1. **Reconcile the release status in two existing docs.** `docs/judge-readiness.md` still calls public source a P0 gap and a former163-second updated recording, then later says publication completed; `SUBMISSION.md` retains an older sentence saying refreshed video/publication remain separate steps although its later checklist links the narrated154.03-second cut. Replace only those obsolete status statements. Public source is freshly confirmed by GitHub; Dora submission remains the actual deferred owner step. Do not add another feature or redesign. [L1, L7; R10]

2. **Use one plain-language utility claim, followed immediately by evidence scope.** Suggested wording:

   > AFTERHOURS helps protocol engineers keep a new trading session closed until the previous session is settled and the destination book is financially ready. The tested recovery mechanism preserves the old settlement receipt while separately tracking debt and margin repair. A three-testnet recording proves the earlier close/open route; the newer recovery mechanism is demonstrated by local contract tests. External demand and a speed advantage remain unvalidated.

   In the existing failure lab, lead with the saved partial-payment → debt-cleared-but-margin-missing → ready → requested → opened sequence. Those states already exist. Show which exact test and contract guard supports each state instead of adding imagined personas, interviews or savings. [L3–L5, L7]

3. **State the remaining speed hypothesis precisely.** The proposed useful outcome is less avoidable downtime after the exact close becomes financially ready, while keeping the same safety gates. Define the start/end of each measurement: origin-close inclusion → destination settlement; settlement/readiness event → actual next-open; origin-close → actual next-open including all waiting/operator intervals. Keep the existing382-second observation intact. Never relabel3+3 as the full session loop. A600-second rehearsal pass is not a meaningful user deadline. [L2–L3; R2–R3]

4. **If a separate live experiment is authorized, remove the manual confound before collecting more claims.** Prequeue the authorized next-open record before the required ACK/readiness arrives; declare a meaningful cutoff/budget and a single observer-clock method; keep raw receipts, request/ACK correlation, reserve checks, successful and failed attempts and a modest repeated trial set. A same-condition polling baseline can test the alternative but is not required by the checklist. The currently published readiness source would need a newly identified deployment/run to establish that extension publicly. These are recommendations only: no transaction, funding or deployment was performed in this audit. [L1–L5; R2–R6]

5. **Validate the exact user problem when the owner authorizes contact.** Ask one named protocol engineer/operator for a concrete close/reopen incident, existing workaround, acceptable blocked duration and willingness to run the exact failure sequence. Record what they actually say, including rejection of the premise. An organizer's use-case article, competing builder, star count or testnet callback cannot substitute. No interview is claimed or conducted here. [L6; R1, R8–R9]

6. **Retain the entry gate package and complete the deferred owner step separately.** Present verified public source, correct historical deployed addresses, origin/react/callback hashes, existing sub-three-minute demo and source/deployment boundaries. Before eventual submission, a final read-only link/hash check can catch drift. The owner must choose when to create/submit the DoraHacks Build; the audit does not change that decision. [L1, L7; R1–R3]

## Source ledger and access limits

All external sources below were fetched **2026-12-02 UTC**. Exact timestamps, response status and saved-response hashes are retained in `usefulness-sources/*.meta.json` and `source-index.json`. The Dora pages were re-fetched through agent-reach's documented Jina Reader; cache age at the reader's upstream is not exposed. The fresh December2 organizer update independently corroborates the relevant criteria and checklist.

| Ref | Primary source URL | Capture / purpose |
|---|---|---|
| R1 | https://dorahacks.io/hackathon/reactive-omni-buildathon/detail | `dora-detail-jina.txt`; criterion wording, submission requirements and ground rules. Direct official HTTP capture returned405 Human Verification. |
| R2 | https://dorahacks.io/hackathon/reactive-omni-buildathon/tracks | `dora-tracks-jina.txt`; selected track's working-prototype and full-loop latency requirements. Direct HTTP405. |
| R3 | https://blog.reactive.network/reactive-omni-buildathon-last-push-before-the-finish-line/ | `organizer-last-push.{html,txt}`; published Dec2; latest checklist, deadline and automatic checks; official HTTP200. |
| R4 | https://dev.reactive.network/reactive-contracts | `reactive-contracts.{html,txt}`; subscriptions, `react()`, callback requests and source authentication; HTTP200. |
| R5 | https://dev.reactive.network/callback-contracts | `callback-contracts.{html,txt}`; callback proxy, injected sender and destination authentication; HTTP200. |
| R6 | https://dev.reactive.network/economy | `economy.{html,txt}`; reserves/debt/callback execution scope; HTTP200. |
| R7 | https://dev.reactive.network/origins-and-destinations and https://dev.reactive.network/reactive-mainnet | `networks` and `mainnet` captures; chain/network constraints, both HTTP200. |
| R8 | https://blog.reactive.network/reactivexrobinhood/ | `reactive-robinhood.{html,txt}`; sponsor-described adjacent market-hours/automation pain; HTTP200. |
| R9 | https://blog.reactive.network/reactive-circuit-incentive-program-for-working-integrations/ | `reactive-circuit.{html,txt}`; adjacent integration philosophy and existing epoch-close example; HTTP200. |
| R10 | https://api.github.com/repos/tommycet/afterhours-reactive-omni ; https://api.github.com/repos/tommycet/afterhours-reactive-omni/license ; https://api.github.com/repos/tommycet/afterhours-reactive-omni/commits?per_page=3 | `public-source*.json`; agent-reach documented `gh api` read-only path; all succeeded. Public human URL: https://github.com/tommycet/afterhours-reactive-omni . |
| R11 | https://blog.reactive.network/reactive-omni-buildathon-thirty-days-to-find-out-what-one-second-buys/ | `organizer-blog.{html,txt}`; Nov4 launch article, corroboration and Lasna-track wording; HTTP200. |

Local primary evidence inspected on December2:

- **L1:** `docs/judge-readiness.md`, including unresolved gates, corrected scope and later publication update.
- **L2:** `evidence/live/20261125/paired-cutoff/execution-report.md`, plus its references in `SUBMISSION.md`; report reviewed, not all RPC receipts freshly reverified here.
- **L3:** `docs/recovery-mechanism.md`.
- **L4:** `src/destination/SessionBook.sol` (`onClose`, `onOpen`, local cutoff/order admission), `src/reactive/SessionContinuityReactive.sol` (`_tryRequestOpen`, readiness state), `src/origin/ReferenceSession.sol` (timestamp checks).
- **L5:** `test/integration/ReadinessRecovery.t.sol`, `ReceiptSemantics.t.sol`, `RecoveryBudgetBoundary.t.sol`; `evidence/completion/verification.md`. Retained test assertions/results reviewed; tests not rerun in this read-only audit.
- **L6:** `research/iteration-9/novelty-demand.md`, read before online research. Its statement that paired scheduled settlement was unproved is superseded by the later accepted November25 report; its broad novelty/demand caveats remain relevant, not independent fresh market research.
- **L7:** `SUBMISSION.md`, `evidence/completion/public-release.json`, `evidence/demo/recording-manifest-narrated.json` and `LICENSE`. Recording manifest capture duration and stated encoded video duration differ slightly but are both well below180seconds; no exact new media measurement is asserted here.

Native web opened the Reactive docs successfully but could not access the two Dora URLs; saved in `native-web-attempt.txt`. Jina returned the actual event/tracks text with200, not the human-verification text. `agent-reach check-update` was attempted as the skill instructs; this installed CLI rejects that subcommand (`BAD_INPUT`), saved in `agent-reach-check-update.txt`. No updater, browser bypass, social scraping or write endpoint was used. This focused audit does not claim exhaustive competitor discovery or proof that no external demand exists anywhere.
