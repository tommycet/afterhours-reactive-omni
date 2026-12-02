# Independent final correctness and claim review — 2026-12-02

## Verdict

Spec compliance: contract/readiness and guided-evidence behavior PASS by source review; artifact semantic validation and archive reproduction NEED TWO FIXES below. Quality: current-source contribution is reviewable and narrowly described; release acceptance remains conditional on these corrections and the parent's pending export/browser/video checks. No P0/P1 contract regression found in this bounded review. Do not interpret this as a full security audit or public deployment certificate.

The parent explicitly instructed DO NOT SUBMIT DoraHacks. This review made no public writes, submissions, contract transactions, source changes, or subagent calls. Only this report was written.

## Findings

### R1 — P2: reject economically impossible InsufficientMargin records

Path: `tools/run-recovery-budget.mjs:69` (fault-state validation, through line 76).

Counterexample executed against the existing `.scratch/completion-20261202/budget-green.log`, without rerunning Forge: set `minMargin` to string `0` in every ready/final/before/after snapshot and call `parseRecoveryBudget`. Result: originalRuns=9, impossibleZeroMarginRunsAccepted=9. Every fault still claims `InsufficientMargin`, despite long claim 205e18 and short claim 49e18 both satisfying that alleged zero minimum. This cannot occur in `SessionBook.onOpen` at line 332. The parser enforces syntactic numeric types and equal minimums but never verifies the failed margin predicate, so semantically contradictory artifacts pass its advertised acceptance gate.

Required correction: validate the fault minimum and actual insufficient-side comparison (for this exact fixture, minimum 50e18 and short 49e18), plus a negative mutation case. Parent accepted and assigned this fix at review time.

### R2 — P2: support experiment reproduction from the exported archive

Paths: `tools/run-recovery-budget.mjs:114`; `tools/prepare-release.py:23` and `:53`.

Counterexample by source inspection: export the package outside any Git working tree, extract it, install pinned dependencies, and run its documented budget-artifact generator. The exporter excludes `.git` and writes `SOURCE-MANIFEST.json`, but the runner unconditionally invokes `git rev-parse HEAD` and `git status --porcelain` while assembling provenance. It throws after successful Forge execution rather than producing the JSON artifact. The exported source manifest is never consulted. This defeats clean-archive reproduction of the new evidence artifact.

Required correction: represent archive provenance truthfully when no source Git metadata exists, ideally bound to SOURCE-MANIFEST.json; do not accidentally use a containing unrelated repository's HEAD. Parent accepted and assigned a correction and clean-archive reproduction check.

## Checked behaviors

- First-execution receipts persist claims, fees, escrow and deficit. Authenticated replay returns the original result; it does not overwrite economic history or regress newest-close pointers (`SessionBook.sol:243`, `:310`, `:595`).
- Positive-deficit scheduling joins acknowledged exact prior close, authorized next-open record, and exact close-bound mask-15 readiness. First request requires round close+1 and matching close price. Six join orders wait until the third fact; stale/equal-conflicting/foreign readiness handling is explicit (`SessionContinuityReactive.sol:348`, `:480`, `:535`; `ReadinessRecovery.t.sol`).
- Owner resume and generic retry cannot spend requests pre-ready. Generic retries reject global/journal conflict. Request cap remains eight total including initial; payload/debt/gas configuration is preserved (`SessionContinuityReactive.sol:596`, `:628`, `:655`).
- Successful open/new-epoch deposit do not emit a revocation for an older close. A lost open ACK can therefore be recovered by authenticated replay under the retained readiness; accepted replay runs before live phase/cutoff checks. A pre-execution withdrawal still fails live destination margin validation. Readiness is not a financial lock.
- Guided recovery requires authorized canonical fixture identity, passing assertions, ordered seven economic checkpoints, exact action/selector for request mode, expected chains, and nonzero matching transition/digest/ordinal for requested versus accepted delivery (`web/src/lib/recoveryProof.ts`). Missing/mismatched request-delivery evidence withholds the guide. The UI describes local recordings separately from historical public transactions.
- Gas test states a conservative local proxy model: a 500k outer frame with a 100k reserve, cooled accessed book/token slots, paired positive-deficit close, open and replay. Docs do not generalize this to live proxy billing or network delivery.
- Canonical mechanism/operator docs preserve historical deployment versus current-source proof boundaries, immutable positive-deficit history, exact identity, live destination checks, original cutoff, no automatic in-flight retry, no guaranteed transport redelivery, no universal novelty/demand/keeper-latency claim. Organizer answers reserve personal facts for the owner and say no submission occurred.
- Exporter uses an explicit source-tree allowlist; does not export root wallet/session/research dumps; refuses symlink files and resolved file escapes. Parent owns the actual exported artifact and secret/content inspection.

## Evidence and limits

Read the completion plan, contract/UI/docs reports and final-review package; inspected current source/tests/docs/exporter rather than trusting report claims alone. Parent supplied prior fresh results: Forge 94, harness 9, parser 18, UI 141. No suites rerun here. Only the isolated parser mutation above was executed. Browser/pixel/video/release execution is concurrent parent work and is not certified by this report. Completion verification artifact was pending during this review. The two accepted findings require narrow re-review after correction; this report's hashes identify the pre-correction reviewed state.

Base Git HEAD: `9802777b2359ce5cc20eea05e0814d27c5409ea3`; dirty working tree is the review target.

## Reviewed source SHA-256

- `src/destination/SessionBook.sol`: `7debff347a3996a4b1658372a93b2074c49d1e81dee2ac3c2bc48429af758b9e`
- `src/reactive/SessionContinuityReactive.sol`: `8ddede03b32ffd06fc13733fd101d5be1768f6621f91b12ce217efb4fe081e3c`
- `src/shared/AfterhoursTypes.sol`: `be24e40d602f8c96c648415d9a8267af246212fae49bb7c6943738835f7f0e2c`
- `test/integration/ReadinessRecovery.t.sol`: `c880ab9daea891f17894675276cee609ae9a8d6a428e86e49352189437b67595`
- `test/integration/ReceiptSemantics.t.sol`: `8cc6114a3858f8a3d3a53273c59f10196429eb481c50a7bd742b395b0f392424`
- `test/integration/RecoveryBudgetBoundary.t.sol`: `e71f054909b9c65f92364478f640f73d5b9cc6501b3a5d5446a7bc0fe55ccd36`
- `tools/run-recovery-budget.mjs`: `162302d9e5e495acab6f6affe74d47fa7958f9b47050de376562be1508a00bfd`
- `tools/prepare-release.py`: `a08e7a1927381d97e053016137ad08187291a8a709dc7de2d1229b3f36198507`
- `web/src/lib/recoveryProof.ts`: `0ad3b28453642ace247300e2c0c6ed83c423a7e814607c745029c82a1f23ee6a`
- `web/src/components/FailureLab.tsx`: `0902bb7f90e2ef4dc95a0d9842f88c40594bf1c6b21837980c5b32287aa4be3c`
- `docs/recovery-mechanism.md`: `98d29bd0b4d0470a10ddb824b8cef7f9886733a56d2d65453aca7982c362fde7`
- `docs/organizer-answers.md`: `08eb6a9ed85fbabd7a81cbcf15a447af944128b447fbecf69acdff7e86d34760`
- `fixtures/golden-traces.json`: `b38869b2e212450c7e193da3b8b4bcab38e706d1cf1ab7a5639fb62f18e59274`

## Scoped correction re-review — R1/R2

**R1 ADDRESSED. R2 ADDRESSED. No new high-confidence breakage found in these fixes.** The two release blockers identified above are closed by the reviewed changes. Overall source-review verdict is PASS within the original bounded scope; the parent's release execution remains a separate gate.

- R1: `tools/run-recovery-budget.mjs:51` now requires the actual 50e18 fixture minimum; line 71 independently requires the failed short claim to be strictly below the minimum. Fault snapshots must retain that same minimum, and final state retains the ready minimum. The added zero-minimum mutation test covers the original contradiction. Replayed the original isolated mutation using the existing Forge log: original nine rows accepted; mutated rows rejected with `wrong ready state`. No Forge/test suite rerun.
- R2: `readGitMetadata` at line 86 now returns `gitHead:null`, `dirty:null`, `gitMetadata:UNAVAILABLE` for absent/failing Git metadata. It verifies the Git top-level path equals the source root, preventing accidental attribution to a containing unrelated repository. Direct read-only probes returned UNAVAILABLE for `/tmp` and for the checkout's nested `tools` directory, and AVAILABLE with the real HEAD for the actual checkout. Line 128 uses that optional metadata while retaining mandatory before/after content hashes and mandatory successful Forge execution/parser acceptance/version capture; those errors were not made optional. The new archive-directory test covers absence of Git metadata. Parent owns the complete no-Git archive reproduction run.

Inspected the appended contracts report and the saved covering test log: `parser-review-green.log` records 20 tests, 20 passed, 0 failed. This is the worker's execution evidence, not a suite rerun by this reviewer. Parent reports browser 12/12 and completed 156-second video encoding/decoding; these were not independently checked in this scoped correction review.

Corrected source SHA-256:

- `tools/run-recovery-budget.mjs`: `162302d9e5e495acab6f6affe74d47fa7958f9b47050de376562be1508a00bfd`
- `tools/recovery-budget.test.mjs`: `f91e3e250e6e8de833b344587f79409088a4187430e602b314e82265e8023bca`
