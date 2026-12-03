# AFTERHOURS Craft / Standards audit — 2026-12-02

Scope: current `/tmp/reactive-omni-buildathon`, HEAD `9802777` plus inherited working-tree and untracked implementation. Read the supplied code-review skill and applied its Standards axis only. Inspected `git diff HEAD --` for relevant contracts, harness, tools, frontend, tests, README and reproduction instructions, then current new modules. No root CONTRIBUTING.md or CODING_STANDARDS.md was found. Evidence boundaries in README and docs govern; Fowler smells are advisory. No publication, deployment, chain write, golden regeneration, or source edit performed.

## Standards findings

1. **P2 historical proof drift:** `evidence/completion/source-hashes.json:13–14` does not identify current `web/src/App.tsx` / `web/src/styles.css`, despite `evidence/completion/verification.md:26–27` promising exact source identity. Twenty other listed hashes match, including the contracts and golden traces. Current hashes are `e881291d405ca0f4ac42e987ab0b966d28d42c3b0b85cabc0855e8614554e5ea` and `7da31c8fb95679ac1e13fb0f5f45a2b207eea1ece76090e71e668e3af6c4d0ae`. Minimum fix: preserve this old proof, add a fresh dated audit snapshot and point current-source claims there. Do not relabel older logs as verification of later files. This is not a finding that the approved video drifted: the parent independently checked all 25 current recording/capture source hashes and reported that they still match its approved MP4.

2. **P1 public handoff claim:** `README.md:21`, `docs/release-handoff.md:5–6`, and `evidence/completion/verification.md:23` advertise the permanent demo/MP4 and HTTP-206 delivery. Parent-supplied current observations say those two permanent endpoints return 404, while root returns 200 and the temporary video tunnel works. This audit did not re-fetch them. Minimum fix: accurately label working temporary access and the permanent-host gap, or repair and independently reverify publication under separate authorization. Parent owns these files.

3. **P2 inherited reproduction defect:** `README.md:172–175` still says `git clone <this-repo>` followed by `cd reactive-omni-buildathon`. The placeholder is not executable shell syntax; substituting the linked public URL produces the default directory `afterhours-reactive-omni`, not the documented directory. Minimum fix: use `git clone https://github.com/tommycet/afterhours-reactive-omni.git reactive-omni-buildathon`. This block predates the current change.

4. **Low, judgement only — possible Duplicated Code:** `src/reactive/SessionContinuityReactive.sol:358–370,671–683` repeats the exact-next-round/price readiness test and the `REQUESTED` / pending-count / `_request` bookkeeping across automatic initial request and owner resume. This is not a demonstrated correctness defect. If touching this path again, extract only their shared request-commit bookkeeping or predicate while retaining the two entry points' different guards. No broad refactor warranted.

No new source correctness blocker found in reviewed hunks. Other smell heuristics did not justify actionable findings; tooling-enforced style issues were excluded.

## Fresh checks

All commands ran against the current working tree, without regenerating golden evidence. Toolchain: Bun 1.4.5; Node v26.13.0; Forge 1.10.0 (`083e22994195d6a7e3ad3104d0b57f478c9b9062`).

| Command | Exit | Exact result | Isolated retained log |
|---|---:|---|---|
| `bun run typecheck` | 0 | TypeScript passed | `craft-typecheck.log` |
| `bun run test` | 0 | 11 files; 144 passed, 0 failed | `craft-test.log` |
| `node --test tools/correlation.test.mjs tools/timing.test.mjs` | 0 | 14 passed, 0 failed, 0 skipped | `craft-correlation-timing.log` |
| `node --test tools/recovery-budget.test.mjs` | 0 | 20 passed, 0 failed, 0 skipped | `craft-recovery-budget.log` |
| `bun test tools/capture-deployment.test.mjs` | 0 | 11 passed, 0 failed; 32 assertions | `craft-capture-deployment.log` |

Logs are under `.scratch/judging-20261202/`. The recovery parser tests internally execute the nine real `RecoveryBudgetBoundaryTest` Forge cases and assert their process exit before testing semantic mutations. Their rejection tests cover missing/duplicate experiment rows, wrong ordinals/selectors, changed payload identity, unsupported outcomes, unbacked collateral, consumed pre-ready request budget, and Git-free archives. Frontend tests meaningfully reject route drift, unavailable/tampered manifests, wrong-chain recovery checkpoints, and request/delivery binding changes; this is stronger than snapshot-only coverage. Tests emitted Node's localStorage experimental warning but passed. Golden-trace SHA-256 remained `b38869b2e212450c7e193da3b8b4bcab38e706d1cf1ab7a5639fb62f18e59274`.

## Reproduction and limits

`Makefile:6–12` pins the three vendored Git commits; installed copies exactly match. `bun.lock` exists and docs prescribe a frozen install. `foundry.toml` pins solc 0.8.29, Cancun, optimizer and via-IR. These are coherent restore instructions once the clone command is corrected; they still require the tools installed and initial dependency/compiler downloads or a populated cache.

No new empty-directory clone/install/build or whole Forge suite was run in this read-only delegated scope. Retained clean-export logs claim 94 Forge tests / 9 scenarios / 144 UI tests, but are historical observations of their own snapshot, not newly executed evidence from this audit. `make test-local` executes the harness, which writes golden fixtures; it was deliberately not rerun. `bun run test` selects only frontend tests, so the separate tool commands above are necessary and were run. Browser/visual checks, network publication checks and full build belong to the parent/other reviewers. Slither and Echidna are absent here; no analyzer/campaign success is claimed. Public November receipts remain evidence for older deployed contracts, not current readiness deployment.

Standards tally: two current release-evidence defects, one inherited reproduction defect, one advisory duplicate-code smell. Spec axis: delegated elsewhere, not reviewed here.

## Final bounded re-review disposition — 2026-12-02

**PASS for factual local handoff; no remaining blocker found in the corrected claims. Release remains explicitly partial.** Re-read the corrected README, release handoff, judge-readiness ledger, organizer answers/form, historical completion record, final judging audit and their cited artifacts. This re-review did not rerun tests, rebuild, regenerate evidence, publish or edit source.

- Prior findings 1–3 are resolved as documentation/provenance defects: historical hashes remain historical; current source has a separate dated snapshot; the clone command/directory and frozen install are executable; permanent-demo 404s and temporary-tunnel dependence are disclosed. Actual permanent hosting and latest frontend publication are still open release work, not falsely marked complete. The advisory contract duplication remains nonblocking.
- Independently recomputed all **120** SHA-256 entries in `evidence/completion/judging-20261202/source-snapshot.json`: **120 matched, 0 missing, 0 changed**. Checked **59 Markdown local links** across the seven reviewed documents: **0 missing targets**.
- Independently counted form answers after trimming only their outer blank lines: transaction answer **832** characters; latency answer **843**, with internal line breaks included. Both are below 1,000.
- Retained fresh logs substantiate the final audit's scoped counts: current Forge **94/0 across 16 suites**, browser **13/0**, tools **34/0**; clean-clone Forge **94/0**, correlation/timing **14/0**, UI **144/0 across 11 files**. `clean-clone-checks.json` records all six restore/reproduction commands exiting 0 and all **443** published-manifest entries matching before reproduction. These are artifact inspections, not additional independent executions in this re-review.
- The manifest, audio checks, public-download record and playback record agree on the approved MP4 hash `fe5da0d7771318eb0521f7bd9de5bd4ef1236bb2a582e68c2a2c6c64f0e3668a`; delivery artifact records **10,254,390 bytes**, **206** range response, and both local/public-tunnel seek/playback success. **154.246 seconds** is a consistent rounded duration. The audio claim stays correctly limited to **288** supplied word windows with signal and no clipping, not speech recognition.
- The final audit separates current local checks, the published clone, older deployed-contract evidence, public site's older bundle and temporary video delivery. The curated Execution report's appended PublicNode follow-up explicitly closes its earlier Base HTTP-403 limitation; no new deployment, funds movement, finality proof, latest-mechanism public execution or submission is claimed.

The parent may carry this final disposition into the curated report copy. Do not overwrite the dated original findings or portray this PASS as completed permanent publication or proof of product demand.
