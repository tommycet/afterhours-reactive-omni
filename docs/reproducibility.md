# Local reproducibility

## Scope and evidence status

These commands operate on the checked-out source and vendored Solidity dependencies. They require no RPC endpoint, faucet, private key, public-chain funds, browser, or deployed contract. CI in `.github/workflows/ci.yml` is manual-dispatch and self-hosted only, with no hosted runner, checkout/upload action, secret, deployment or spend step; it has not been presented as a remote or public run.

Current immutable-receipt/readiness semantics are in [recovery mechanism](recovery-mechanism.md).
Use [completion verification](../evidence/completion/verification.md) for current-source commands,
logs and source identity. The observations below are historical and do not certify the current tree.

Observed on this checkout on 2026-11-23:

- `make test-local` passed 66 Foundry tests, all nine canonical interleavings and 14 receipt-correlation/timing tool tests. The command log is `evidence/local/iteration-4-test-local.log`.
- Typecheck, 47 Vitest tests, four production Playwright tests and the production build passed. Their logs are `evidence/local/iteration-4-{typecheck,unit,e2e,build}.log`.
- Seven manifest regressions prove valid nine-trace acceptance and typed rejection of missing, malformed, wrong-source, wrong-byte-count and wrong-digest manifests, plus unavailable Web Crypto. Production Chromium observations and screenshot paths are recorded in `research/iteration-4-verification.md`.
- `slither` and `echidna` were not run in this iteration; no analyzer output or successful campaign is claimed. Their earlier installation status is retained below as historical context, not a current probe.

Record the exact toolchain before comparing findings:

```bash
export PATH="$HOME/.foundry/bin:$PATH"
forge --version
cast --version
slither --version
echidna --version
bun --version
```

## Foundry

```bash
cd /path/to/reactive-omni-buildathon
export PATH="$HOME/.foundry/bin:$PATH"

# Compile the focused suite without executing any test.
forge test --offline --match-path 'test/invariant/*.t.sol' --match-test '^$'

# Deterministic + randomized accounting properties (64 runs, depth 48 per property).
forge test --offline --match-path 'test/invariant/*.t.sol' -vvv

# Exact paired close, deficit lock, partial/full cover, and callback replay.
forge test --offline --match-path 'test/invariant/*.t.sol' \
  --match-test test_PairedCloseDeficitCoverAndReplay -vvv

# Unpaired close and replay preserve claims.
forge test --offline --match-path 'test/invariant/*.t.sol' \
  --match-test test_UnpairedCloseAndReplayConserveClaims -vvv

# Whole local suite, including work owned by the other implementation agents.
forge test --offline
```

`foundry.toml` pins `solc_version = "0.8.29"`, Cancun, `via_ir = true`, optimizer 200, and vendored dependency remappings. `--offline` prevents dependency/package resolution from turning the check into a network deployment rehearsal. The harness uses generated Foundry addresses and signable local test keys, not configured wallet or deployment addresses. A Foundry failure's seed/counterexample must be retained to reproduce the same schedule; changing runs, depth or Echidna's `testLimit` changes search effort, not the expected properties.

## Echidna

Install Echidna and its free Crytic Compile/solc prerequisites locally, with Foundry available as above, then run from repository root:

```bash
rm -rf .echidna-corpus        # optional: discard a prior local campaign
mkdir -p .echidna-corpus
echidna . --contract AccountingInvariant --config echidna.yaml
```

`echidna.yaml` selects property mode, 100-transaction sequences, 50,000 test cases, shrinking and coverage. Local senders consist of an adversary and the two known test parties. `AccountingInvariant` uses a test-only nonce-`k=1` ECDSA calculation for those known keys, then submits the resulting signatures to the actual `SessionBook` verifier; this is not an authentication bypass and is never suitable for deployment credentials. The corpus is generated local output, not proof of public execution. Repeat with the same Echidna version/configuration and retained corpus to compare a counterexample; removal of the corpus starts exploration over.

## Slither

Install the free `slither-analyzer` package and compatible solc locally, then run:

```bash
slither . --config-file slither.config.json
```

The configuration forces Foundry compilation, filters vendor/test/generated paths, excludes only naming and compiler-version detectors, and uses `fail_on: high`. Analyze reported findings in real source rather than deleting them from the filter. Static analysis has no RPC, secret or faucet requirement.

## UI/type checks when package files exist

The current `package.json` provides `typecheck`, `test`, `build`, and separate Playwright commands. After installing package dependencies locally:

```bash
bun install --frozen-lockfile  # registry access is needed only if dependencies are not cached
bun run typecheck
bun run test       # Vitest/jsdom run; not Playwright browser evidence
bun run build
```

The repository now includes `bun.lock`; use a frozen install for release reproduction. Provision
`node_modules` before web checks. Build starts `sync-traces` and `sync-evidence`; inspect the generated
inputs and do not mistake local Solidity traces for public-network receipts.

Current mechanism-focused checks, in addition to the full local suite:

```sh
forge test --match-path test/integration/ReceiptSemantics.t.sol -vv
forge test --match-path test/integration/ReadinessRecovery.t.sol -vv
forge test --match-path test/integration/RecoveryBudgetBoundary.t.sol -vv
node --test tools/recovery-budget.test.mjs
```

The generated budget artifact is `evidence/completion/recovery-budget.json`; reproduce it with the
exact output-path command in the completion verification record. Gas results are bounded by the
stated proxy/fixture model, not a public transport guarantee.

Playwright is a separate opt-in gate, not part of the default package `test` script:

```bash
bun run test:e2e:install   # downloads Chromium and may require host browser libraries
bun run test:e2e           # also needs the web server configured by web/playwright.config.ts
```

A headless browser does not provide RPC or on-chain evidence. A live deployment/finality proof has additional requirements: operator-supplied RPC access, a funded chain signer, gas, source and destination transaction/log verification, and independent finality evidence. Faucet use is an optional external service for such a separate rehearsal, never a prerequisite for these local gates and never recorded as deployment success. See `docs/deployment.md`, `docs/finality.md`, and `evidence/README.md` for those owners' procedures and evidence boundaries.
