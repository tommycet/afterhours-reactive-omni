# AFTERHOURS: final judging audit

Audit date: December 2, 2026 (UTC).

**The historical implementation meets the mandatory execution gate and has substantial Reactive integration. Overall competitive readiness remains partial.** The current code and demo pass fresh checks, but the newest recovery mechanism has no corresponding public execution run, permanent narrated-video hosting is missing, and exact-product demand is unvalidated. These are distinct gaps; passing tests does not close them.

This is an evidence assessment, not an organizer score, a security certification or a prediction of winning.

## The four criteria

| Criterion | Assessment | Evidence and boundary |
|---|---|---|
| Execution: reactive transactions and triggered callbacks | **Pass for the recorded deployment** | All six forward receipts and both return acknowledgements were freshly fetched with successful status and matching recorded event bytes. The historical route is real. It does not prove deployment of the newer local recovery logic. |
| Integration: Reactive does meaningful work | **Pass, with version scope** | The coordinator maintains request/acknowledgement state, sequences sessions, checks evidence identity, handles duplicates/conflicts and bounds requests. Current source also joins close-specific readiness with the original settlement and next-open records. The destination independently enforces its financial checks. |
| Usefulness: a problem real users have | **Plausible engineering value; demand unvalidated** | A protocol engineer can inspect which settlement happened and why the next round is blocked. Partial repayment and missing funds are concrete failure cases. No external operator interview, integration commitment or adoption of this exact mechanism was established. That is a scoring weakness, not an explicit automatic entry disqualification. |
| Craft: code, demo and followable documentation | **Local checks pass; release still partial** | Fresh contracts, UI, browser, clean-clone and video checks pass. The public site works but serves an older bundle; the permanent narrated-video URLs return 404. The approved MP4 works through the temporary tunnel. Local instructions and release claims were corrected in this audit. |

The official [December 2 organizer update](https://blog.reactive.network/reactive-omni-buildathon-last-push-before-the-finish-line/) states that submissions close **December 5, 2026 at 20:00 UTC**, public repositories are checked, and submitted addresses/hashes are verified on-chain before scoring. The [event page](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail) and track text were retrieved through Jina Reader after direct DoraHacks access returned a human-verification response. First-party organizer material corroborated the criteria. Source captures and exact references are in the [independent rules/usefulness report](../evidence/completion/judging-20261202/usefulness-rules.md).

## Execution evidence

The [independent Execution/Integration report](../evidence/completion/judging-20261202/execution-integration.md) retains the exact eight transactions, RPC endpoints and source locations. [Raw receipt reads](../evidence/completion/judging-20261202/execution-logs/rpc-receipts.json) and [per-check results](../evidence/completion/judging-20261202/execution-logs/rpc-verification.json) are retained separately.

- The two Lasna request receipts identify the exact Base origin transactions and contain the system callback event plus the coordinator's request event.
- The two Unichain callback receipts target the configured proxy and contain the expected book acknowledgement events.
- The two Lasna return receipts identify those exact Unichain callbacks and contain the journal acknowledgement events.
- Initial official-RPC checks independently matched canonical block hashes and transaction membership for all six Lasna/Unichain receipts. Base's official endpoint rejected block queries, so a bounded follow-up used PublicNode after verifying chain ID 84532. Both Base block hashes and expected transaction inclusions matched. All eight historical receipts therefore have successful receipt/event and canonical-block observations. The original HTTP 403 responses remain retained; [the follow-up](../evidence/completion/judging-20261202/execution-logs/base-followup.json) records how that access gap was closed.

The [runtime-code probe](../evidence/completion/judging-20261202/deployed-code-checks.json) confirmed the Lasna/Unichain chain IDs and nonempty code at the coordinator, book and MockUSD addresses. The PublicNode follow-up also verified Base's chain ID and 3,759 bytes of code at ReferenceSession, resolving the initial official-provider rejection. Code existence alone does not establish current-source/bytecode correspondence, adequate reserves, finality or unattended operation.

No new deployment, funds transfer, reserve top-up, public transaction or finality assertion was made in this audit.

## Every Second Counts

Retain the existing track unless the owner makes a separate choice. The entry supplies the required historical route and measured method, but the performance argument is its weakest technical presentation point:

- The measured full close-to-reopen cycle is **382 seconds**, including **376 seconds of operator work**.
- The close and open legs each have a separate 3-second block-timestamp observation. They do not establish a measured 6-second full cycle.
- The result comes from one run using independent chain clocks at one-second granularity. It is not a synchronized percentile benchmark, a latency guarantee or a keeper comparison.
- The 600-second threshold is a manual-rehearsal budget, not a user requirement or protocol speed target.

The next meaningful experiment would pin the latest source/deployed bytecode, predeclare a user-relevant timing hypothesis, prequeue the exact next-open record, and retain a complete public positive-deficit recovery round trip. Record the original close, partial/full coverage, funds repair, readiness revisions, automatic request, destination acceptance and return acknowledgement. Use one observer clock in addition to block timestamps, repeat bounded trials, and retain failures and operator intervals. Local proxy tests cannot substitute for this public observation.

That experiment needs its own deployment/funding authorization and verified reserves; it was not performed as part of this review.

## Fresh verification

The first scope below is the current working source. The clean-clone scope is the independently published snapshot; they must not be conflated.

| Check | Observed result | Retained evidence |
|---|---|---|
| `forge test --offline` | 94 passed, 0 failed; 16 suites | [Log](../evidence/completion/judging-20261202/forge-full.log) |
| Independent focused contract suites | 62 passed, 0 failed; subset of contract coverage | [Log](../evidence/completion/judging-20261202/execution-logs/forge-scoped.log) |
| `bun run typecheck` | Exit 0 | [Log](../evidence/completion/judging-20261202/craft-typecheck.log) |
| `bun run test` | 144 passed, 0 failed; 11 files | [Log](../evidence/completion/judging-20261202/craft-test.log) |
| Receipt correlation/timing and recovery parser | 34 passed, 0 failed (14 + 20) | [Log](../evidence/completion/judging-20261202/node-tools.log) |
| Deployment-capture validation | 11 passed, 0 failed | [Log](../evidence/completion/judging-20261202/craft-capture-deployment.log) |
| `bun run build` | Exit 0 | [Log](../evidence/completion/judging-20261202/production-build.log) |
| `bun run test:e2e` | 13 passed, 0 failed | [Log](../evidence/completion/judging-20261202/browser-tests.log) |
| Anonymous public clone | All 443 source-manifest hashes matched before reproduction; dependencies, frozen install, 94 contract tests, 9 generated traces, 14 tool tests, 144 UI tests, typecheck and build passed | [Commands/results](../evidence/completion/judging-20261202/clean-clone-checks.json) |
| Rendered layout | No horizontal overflow or JavaScript page errors at local widths 1440, 768, 390 and 320; public site checked at 1440 and 390 | [Measurements](../evidence/completion/judging-20261202/visual-qa.json) |
| Approved narrated MP4 | 154.246 seconds, 1920×1080 H.264/AAC; full decode and 11 encoded scene checks passed | [QA log](../evidence/completion/judging-20261202/video-qa.log) |
| Encoded narration | All 288 supplied word windows have signal; no clipped samples; peak -1.42 dBFS | [Audio checks](../evidence/demo/narrated/audio-word-checks.json) |
| Video delivery | Full public download matches approved SHA-256; byte ranges return 206; local and public-tunnel seek/playback verified in Chromium | [Public checks](../evidence/completion/judging-20261202/public-checks.json), [playback checks](../evidence/completion/judging-20261202/playback-qa.json) |
| Organizer field limits | Transaction answer 832 characters; latency answer 843, including internal line breaks | [Copy-ready form](dorahacks-organizer-form.md) |

The audio check establishes encoded signal levels and clock coverage. It is not independent speech recognition or evidence that a voice is indistinguishable from a human. No Slither/Echidna campaign or external security audit is claimed.

The desktop/phone heroes, watch page and decoded scene contact sheet were visually inspected after capture. The browser tests exercise failure states, tampered evidence, keyboard navigation, reduced motion, diagram behavior and the distinction between readiness, a request and destination activation.

## Standards and SPEC review, kept separate

The reviews used applicable Matt Pocock skills pinned to revision `fe3b143d813e0d9f0b22531e4e4c5f239745d643` from [mattpocock/skills](https://github.com/mattpocock/skills/tree/fe3b143d813e0d9f0b22531e4e4c5f239745d643). Primary-source research ran independently. The two review axes used current source at local HEAD `9802777` plus the inherited working tree, rather than an empty three-dot diff. No new behavioral testing seam or speculative contract refactor was introduced.

**Standards:** the [independent report](../evidence/completion/judging-20261202/craft-standards.md) found three actionable documentation/provenance defects and one advisory duplicated-bookkeeping smell. The local corrections replace nonworking demo links, repair the clone command/directory, distinguish historical source hashes from the fresh snapshot, and correct video metadata. The duplication is an accepted nonblocking judgement call; its two entry points have different guards. No demonstrated contract defect justified changing them.

**SPEC:** the [independent report](../evidence/completion/judging-20261202/execution-integration.md) found the public recovery-extension evidence gap and the bounded nature of local transport/gas fixtures. Existing scope disclosures are retained. Neither evidence gap is reclassified as a solved deployment task. No additional local correctness defect was established in that focused review.

## Corrections and remaining release work

Corrected locally:

1. README clone instructions now specify both the real public URL and the documented directory; UI setup uses the frozen lockfile.
2. README and organizer/release documents use the working temporary video URL and explicitly identify the permanent-host gap.
3. Narrated-video duration, byte count and SHA-256 now match the approved file and recording manifest. The earlier handoff values did not.
4. Earlier completion logs and hashes are preserved as historical evidence. This audit has its own [source snapshot](../evidence/completion/judging-20261202/source-snapshot.json).
5. The organizer-form file now contains the already checked 832/843-character answers.

The public source clone is commit `5b2a0d5c799669a35d7a3bf2207f02f2fb1a7f91`. Its core book/coordinator sources match the local contracts, but its frontend differs and the narrated MP4 is absent. The hosted site's application bundle also differs from the current local build. [Public checks](../evidence/completion/judging-20261202/public-checks.json) returned 200 for the site and repository, and 404 for both permanent narrated-demo endpoints. Fixing local files does not publish them.

The temporary video link depends on the existing tunnel and server remaining up. Permanent publication of the verified frontend/video and corrected public documentation is the smallest release task still needed. A fresh latest-contract recovery run and genuine feedback from a potential protocol integrator would strengthen the two remaining evidence weaknesses. No interview or adoption claim should be invented.

The owner reports Afterhours is available in the Build selector. The audit did not verify a final submitted-entry URL or complete the owner's personal-history/discovery answers, and did not submit the entry.
