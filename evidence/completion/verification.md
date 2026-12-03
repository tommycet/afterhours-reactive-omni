# AFTERHOURS verification — December 2, 2026

This is the earlier completion record, not a blanket verification of subsequent changes. Its
`source-hashes.json` still matches 20 of 22 current inputs; `App.tsx` and `styles.css` changed later.
The approved narrated recording separately pins those current frontend inputs. Preserve the old
hashes/logs and use [the fresh judging audit](../../docs/judging-audit-2026-12-02.md) for current
source identity, commands, public-link status and the current 154.246-second MP4.

Current local source implements immutable settlement receipts and close-bound economic readiness.
The retained November public transactions describe the earlier deployed source. They are not evidence
that these extensions were deployed. No DoraHacks Build or submission was created by this continuation.

## Results

| Check | Result | Retained evidence |
|---|---|---|
| Solidity unit, fuzz and invariant suites | 94 passed, 0 failed | [Forge output](forge-tests.txt) |
| Canonical Solidity event interleavings | All 9 scenarios passed | `fixtures/golden-traces.json` |
| Experiment parser, including semantic rejection and Git-free provenance | 20 passed, 0 failed | `tools/recovery-budget.test.mjs` |
| Receipt correlation and timing | 14 passed, 0 failed | `tools/correlation.test.mjs`, `tools/timing.test.mjs` |
| Deployment-capture validation | 11 passed, 0 failed | `bun test tools/capture-deployment.test.mjs` |
| UI units | 144 passed, 0 failed | [UI output](ui-tests.txt) |
| TypeScript | Passed | [Typecheck output](typecheck.txt) |
| Production build | Passed | [Build output](build.txt) |
| Chromium production browser tests | 13 passed, 0 failed | [Browser output](browser-tests.txt) |
| Rendered desktop/mobile | Zero horizontal overflow at 1440, 768, 390 and 320 pixels; no page errors | [Measurements](frontend-measurements.json), `hero-*.png`, `recovery-*.png` |
| Narrated demo | 154.03 seconds; 1920×1080 H.264/AAC; continuous app capture, captions and full decode | `evidence/demo/recording-manifest-narrated.json`, `narrated-demo-20261202/` |
| Clean source export | 94 Forge tests, all 9 harness scenarios, 14 timing/correlation tests, 144 UI tests, typecheck and build passed | `clean-export-*.txt` |
| Earlier public assets and captioned video | Historical snapshot check only; does not establish publication of the later narrated MP4 or frontend | [Dated public verification](public-release.json) |
| Independent correctness/claim review | Both concrete review findings corrected; no additional blocker found | [Review and scoped re-review](review.md) |

Source identity for this earlier check is retained in [source-hashes.json](source-hashes.json).
Later checks have their own snapshot linked from the current judging audit. Git HEAD alone is
insufficient: the original working checkout contained inherited uncommitted changes.

## What changed and what the experiment proves

Replaying a settlement preserves its original claims, escrow and deficit. A historical close cannot
rewind the newest-close pointer. Coverage and margin repair publish separate, versioned readiness
bound to the exact close. Close ACK, next-open evidence and an unconflicted ready revision must all
join before the first positive-deficit recovery request. Owner resume and generic open retry cannot
spend a request before readiness. A successful open cannot publish a new revision for the old close.

[The nine-run experiment](recovery-budget.json) and its [raw Forge log](recovery-budget.json.forge.log)
first reject eight pre-ready owner attempts without growing the callback counter. It then measures
0–8 **withdrawal-after-ready delivery failures** against the current source. Zero through seven
failed deliveries leave room for a fresh request after repair. Eight exhaust the total request cap;
the same stored payload still succeeds in the local configured-proxy redelivery control. This does
not establish transport redelivery, automatic retry, permanent irrecoverability or public liveness.

The parser rejects contradictory outcomes, missing rows, mutated payload identity, wrong selectors,
unbacked collateral and an impossible `InsufficientMargin` result with zero required margin.
Source hashes are mandatory before and after execution; archive runs explicitly record unavailable
Git metadata instead of inventing a commit.

## Gas scope

The cold-storage local proxy model reserves 100,000 from a 500,000 outer gas frame and uses normal
call forwarding. Measured outer-call consumption was 295,955 for open, 362,957 for paired
positive-deficit close, and 59,149 for replay. [Gas output](gas-model.txt) records the test.
This is an explicit local model, not a certification of public proxy billing parameters or live delivery.

## Reproduce

```sh
make deps
bun install --frozen-lockfile
make test-local
node --test tools/recovery-budget.test.mjs
bun test tools/capture-deployment.test.mjs
bun run typecheck
bun run test
bun run build
bun run test:e2e
node tools/run-recovery-budget.mjs /tmp/afterhours-fresh-budget.json
node web/scripts/record-demo.mjs
```

The experiment refuses to overwrite an existing result or raw-log path. Use a fresh output path.
`tools/prepare-release.py` exports source and retained evidence without sessions, wallets, caches or
unrelated research dumps. Dependency commits are pinned by `Makefile` and JavaScript packages by
`bun.lock`. Published-source and clean-export verification are recorded in the release handoff.

## Submission preparation

[Organizer answers](../../docs/organizer-answers.md) contain the actual deployment addresses,
full-loop transaction hashes, timing method and engineering answer. Personal history and discovery
source remain owner inputs. The existing public loop measured 382 seconds including 376 seconds
of operator work; local readiness results do not replace that public timing record.
