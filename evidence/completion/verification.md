# Verification and evidence

This index links retained executions and their reproduction commands. The local test results below
were recorded on December 2, 2026 against their captured source. They are dated observations, not a
claim that every later documentation change reran the application or deployed new contracts.

The current immutable-receipt/readiness mechanism is locally tested. The November public receipts
prove the earlier deployed close/open route; they do not prove deployment of the recovery extension.
See [recovery semantics](../../docs/recovery-mechanism.md) and the
[integrator guide](../../docs/integrator-guide.md).

## Retained checks

| Check | Recorded result | Evidence |
|---|---|---|
| Solidity unit, fuzz and invariant suites | 94 passed, 0 failed | [Forge log](judging-20261202/forge-full.log) |
| Canonical Solidity event interleavings | All 9 scenarios passed | [Protocol log](judging-20261202/clean-protocol.log), [trace bundle](../../fixtures/golden-traces.json) |
| Recovery-budget parser | 20 passed, 0 failed | [Parser log](submission-ready-20261202/usefulness-sources/recovery-budget-parser.log) |
| Receipt correlation and timing | 14 passed, 0 failed | [Tool log](correlation-tests.txt) |
| Deployment-capture validation | 11 passed, 0 failed | [Capture log](capture-tests.txt) |
| Frontend unit tests | 144 passed, 0 failed | [Unit log](judging-20261202/clean-unit.log) |
| TypeScript and production build | Passed | [Typecheck log](judging-20261202/craft-typecheck.log), [build log](judging-20261202/production-build.log) |
| Hosted Chromium browser tests | 13 passed, 0 failed | [Browser log](submission-ready-20261202/public-browser-tests.log) |
| Rendered desktop and phone views | No horizontal overflow at tested widths | [Measurements](frontend-measurements.json), [visual checks](judging-20261202/visual-qa.json) |
| Narrated demo | 154.246 seconds, 1920×1080 H.264/AAC, captions and full decode | [Recording manifest](../demo/recording-manifest-narrated.json), [decode log](judging-20261202/video-decode.log) |
| Hosted media and entry files | Public downloads matched the recorded release | [Byte verification](submission-ready-20261202/permanent-public-verification.json), [video playback](submission-ready-20261202/permanent-playback.json) |

The [source snapshot](judging-20261202/source-snapshot.json) and
[clean-clone checks](judging-20261202/clean-clone-checks.json) retain the identity and scope of those
runs. Historical snapshots may name internal notes removed from the current tree; the corresponding
versions remain in Git history. [SOURCE-MANIFEST.json](../../SOURCE-MANIFEST.json) describes the
current exported files. Matching a manifest establishes byte consistency, not publisher authenticity.

## Reproduce locally

Follow the [README setup](../../README.md#local-verification), then run from the repository root:

```sh
make deps
bun install --frozen-lockfile
make test-local
node --test tools/recovery-budget.test.mjs
bun test tools/capture-deployment.test.mjs
bun run typecheck
bun run test
bun run build
bun run test:e2e:install
bun run test:e2e
```

For a fresh nine-run recovery-budget artifact:

```sh
node tools/run-recovery-budget.mjs /tmp/afterhours-fresh-budget.json
```

Choose a new output path: the runner refuses to overwrite an existing result or raw-log file.
The [reproducibility guide](../../docs/reproducibility.md) covers focused tests, toolchain details,
and optional analysis. [The acceptance map](../../docs/acceptance.md) links requirements to tests.

## What the recovery experiment proves

[The nine-run artifact](recovery-budget.json) and [raw Forge log](recovery-budget.json.forge.log)
exercise zero through eight withdrawal-after-ready delivery failures. Pre-ready owner attempts
cannot consume requests. Zero through seven failed deliveries leave room for a fresh request after
repair. Eight exhaust the request cap; the stored payload still succeeds in the local configured-proxy
redelivery control. This is a local model, not proof of public transport redelivery or public liveness.

The [gas log](gas-model.txt) records a cold-storage local proxy model with a 500,000 outer gas frame
and 100,000 reserve. Its measurements are not certified public proxy billing parameters.

## Public execution

The [November 25 execution report](../live/20261125/paired-cutoff/execution-report.md) correlates six
forward transactions. The [ACK-return supplement](../live/20261130/ack-return.md) retains the two
returning Lasna acknowledgements. The full recorded cycle took **382 seconds including 376 seconds
of operator work**; the separate 3-second close and open legs do not establish a six-second full loop.
Independent chain clocks and safe observations do not establish finality or a latency guarantee.

A new public recovery experiment requires a fresh current-source deployment, explicit funding and
signing, and a recovery-aware verifier. See the [deployment guide](../../docs/deployment.md) and the
[recorded read-only recovery preflight](submission-ready-20261202/recovery-preflight.md). No new
public recovery execution is claimed by the local tests or this documentation cleanup.
