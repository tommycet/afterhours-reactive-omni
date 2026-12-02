# AFTERHOURS implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers executing-plans or subagent-driven-development after plan approval. Use test-driven development and conventional commits.

**Goal:** Ship an acknowledgement-gated, replay-safe cross-chain session-settlement boundary with a conserved one-pair book, a complete collateralized reopen, live Lasna evidence, and an executable adversarial console.

**Architecture:** Base Sepolia supplies explicitly simulated authorized session records; Reactive Lasna orders origin evidence and destination acknowledgements; Unichain Sepolia holds the economic book. Contract-generated traces power both local attacks and public read-only evidence.

**Tech stack:** Solidity, Foundry, current Omni Solidity interfaces, OpenZeppelin, Node/TypeScript, viem, React/Vite, Vitest, Playwright, Slither, Echidna, public faucets/RPCs.

**Specification:** `selection/after-hours.md` is the governing feature and behavior spec. Read it before implementing or validating any task.

**Scope test:** Only one fixed matched pair and test collateral. No generalized AMM, price oracle, bridge, insurance product, AI layer, or production margin claim.

---

## 1. Freeze units, transitions, and conservation

**Files**

- `docs/protocol.md`
- `docs/acceptance.md`
- `src/shared/AfterhoursTypes.sol` (new after Task 1)
- `test/SessionMath.t.sol` (Task 2)

**Work**

- Specify raw quote units, position-size units, `PRICE_SCALE`, signed rounding, equal/opposite position accounting, and UTC session bounds. Signed order size may never silently round to zero.
- Fix the uint/uint64 bounds used by `mulDiv`; a nonzero signed order must not become zero due to type conversion.
- Specify fee accounting: holding charge, when nonzero, increases a recorded fee claim rather than disappearing through rounding or burning an unaccounted asset.
- Define canonical `SessionRecord`, `CoveredTransition`, `OpenTransition`, `Order`, `Pair`, `Acknowledgement`, and provenance fields. Define one `instrumentKey` covering the reference venue, market ID, issuer/wrapper ID where applicable, underlying identifier, and settlement-asset ID. The UI ticker is display-only and not an identity.
- Define keys as a domain over Reactive chain/subscriber, origin chain/emitter, each callback chain/book, `instrumentKey`, epoch/session, phase, round, economic parameters, and byte-identical payload digest. Two wrappers behind one ticker must never share transition reach.
- Define admission states separately: `ACTIVE`, `CUTOFF`, `CLOSED`, `PAUSED_INSOLVENT`, `DISPUTED`, `DIVERGED`.
- Record every acceptance vector from the spec in `docs/acceptance.md` with its concrete test location.

**Test before implementation**

- A golden `100 + 100 → 0 + 205` settlement with `D=5`.
- Partial cover `2`, then `3`: claims remain `205`, accounted backing becomes `202/205`, deficit becomes `3/0`, the zero-equity party gains no credit.
- Equal-and-opposite PnL fuzzing cannot manufacture claim value through asymmetric rounding.

**Gate**

- Both invariants `sumClaims == accountedEscrow + outstandingDeficit` and `actualTokenBalance >= accountedEscrow` hold for all valid operations.
- A reviewer can calculate each golden result from the markdown alone.

Commit: `docs: freeze session settlement invariants`.

---

## 2. Repository and local execution scaffold

**Files**

- `foundry.toml`
- `package.json`
- `tsconfig.json`
- `.gitignore`
- `.env.example`
- `remappings.txt`
- `harness/config.ts`
- `Makefile`

**Work**

- Pin Foundry and Omni library versions in source, not in uncommitted local setup. Use Solidity 0.8.x with optimizer settings recorded.
- Include `node_modules`, `.env`, local broadcast secrets, evidence caches with private RPC credentials, and build products in `.gitignore` before creating any environment file.
- `.env.example` names public RPC URLs, deployer/alice/bob keys for local-only use, callback limits, gas limits, and faucet/reserve budgets.
- Provide `anvil` profiles for origin/coordinator/destination roles without pretending they emulate Omni delivery/finality.
- One command runs unit/local integration; a separate command runs live proof so CI cannot accidentally spend testnet reserves.

**Verification**

```sh
forge --version
bun --version || node --version
make test-local
```

Commit: `build: scaffold reproducible protocol workspace`.

---

## 3. Implement the reference-session fixture honestly

**Files**

- `src/origin/ReferenceSession.sol`
- `src/origin/SessionTypes.sol`
- `test/ReferenceSession.t.sol`
- `script/SetOriginScenarios.s.sol`

**Work**

- Add authorized `submitClose` and `submitOpen` transactions that commit one complete `instrumentKey`, monotonic `sessionId/round`, UTC `orderCutoff`, positive bounded close/open/basis values in raw units, and a digest tying each session to the previous accepted record.
- Emit an origin action log with complete economic parameters and source provenance. The subscription identifies the authorized fixture transaction, not a generic transaction-submitted event.
- Add authorized `recoverSession(recordDigest)`. It requires an already committed digest, re-emits the complete stored byte-identical payload in a distinct recovery action, and never advances or overwrites session state. This is the live missing-delivery recovery path.
- Reject zero/far-future/out-of-order records, malformed parent hashes, changed `instrumentKey`/venue/issuer/wrapper/settlement-asset substitution, new duplicate semantic submissions, and unauthorized reporters before overwriting journal state. Separate these rejected new submissions from recovery re-emission.
- Verify that a recovery transaction has distinct origin evidence identity but the same semantic transition key downstream.

**Tests**

- Happy close/open, wrong reporter, zero price, future/out-of-order times, bad parent, same ticker but changed issuer/wrapper, changed settlement asset or venue, replayed record, and huge numeric values.
- Explicit unscheduled early close separate from scheduled cutoff.

Commit: `feat: add verifiable reference-session fixture`.

---

## 4. Implement conserved book accounting

**Files**

- `src/destination/SessionBook.sol`
- `src/destination/SessionMath.sol`
- `src/destination/MockUSD.sol`
- `test/SessionBook.t.sol`
- `test/SessionMath.t.sol`
- `test/invariant/AccountingInvariant.t.sol`

**Work**

- Use minimal ERC-20 test collateral with transfer-only mint/transfer mechanics; reject fee-on-transfer/rebasing tokens.
- Track accounted escrow, each party's signed provisional equity, nonnegative recorded claims, fee liability, outstanding deficit, and total coverage separately. Direct ERC-20 donations are not accounted or silently spendable.
- Settlement atomically changes nonnegative claims, fee claim if configured, deficit, epoch, and admission status. It never invokes a second user-settlement loop.
- `coverDeficit(bytes32 closeKey, uint256 amount)` requires `0 < amount <= outstandingDeficit`, increases accounted escrow, and reduces deficit; it **never increases any user's claim**. Reject excess.
- `depositMargin` creates the depositor's explicit claim and backing.
- All claims withdraw only at outstanding deficit zero. Both parties can withdraw excess or all after close, but open then requires fresh minimum session margin.
- Add deadline checks independently of callbacks. Add signed, EIP-712 `Order` validation for chain, book, complete `instrumentKey`, session, exact size, side-bound limit, nonce, expiry, and signature. Matching demands opposite exact sizes on the same instrument. At cutoff, tombstone a half-formed old epoch, reject late counter-signatures, and release only its unmatched net claim without a holding charge; cancellation cannot remove its evidence history.
- Use pull-based claims, explicit authorization, reentrancy protection, and checked transfers.

**Tests**

- Exact fee/holding arithmetic in raw units and conservation for fee/no-fee cases.
- Partial/multi-payer/excess coverage, accrued fee withdrawal, direct token donation.
- Withdraw/replenish/reopen failure and success.
- Third-party, stale epoch/nonce/signature, wrong bound, same-side, duplicate order rejection.
- Admission stops at `orderCutoff` before any callback arrives. A half-formed pair at cutoff is tombstoned: late matching cannot fund it and the first signer can recover its exact remaining claim atomically. Test repeated cancellation, direct-donation exclusion, and a late opposing signature with an old nonce.

**Gate**

```sh
forge test --match-path 'test/Session*.t.sol'
forge test --match-path test/invariant/AccountingInvariant.t.sol
```

Commit: `feat: conserve collateral across session settlement`.

---

## 5. Implement idempotent Reactive sequencing

**Files**

- `src/reactive/SessionContinuityReactive.sol`
- `src/reactive/OmniTypes.sol` only if existing upstream ABI lacks the required types
- `test/SessionContinuityReactive.t.sol`
- `test/helpers/MockReactive.sol`

**Work**

- Pin the actual current Omni Solidity interfaces, callback library, action mappings, event topics, and RC sender identity. Do not invent a parallel wire format. Prefer installed upstream types over local aliases.
- Subscribe to origin actions and destination close/open/coverage acknowledgements. Include Real-origin contract filtering and correct topic positions.
- Derive `Transition` payload digests with canonical Solidity encoding. Both origin and destination derive an identical digest; the destination validates expected subscriber, exact proxy/sender, callback chain, and callback address.
- Maintain the semantic transition key with stored phase and digest. Operation kind and destination identity are key-domain fields: `closeKey != openKey` even with identical numeric session IDs, and equivalent value tuples cannot replay through another book. Same semantic evidence returns/joins progress; conflicting data creates terminal `DISPUTED` advancement.
- `close()` computes no untrusted final claim; it supplies the close/basis/cutoff evidence, books the strict execution budget, and requests one atomically settlement callback.
- `open()` requests only when close acknowledgement is recorded and economic payload is identical to the active pending intent. A destination under-margin revert is yet another pending readiness outcome, not a false success.
- Reordered duplicate `SessionOpened` records cannot create a second semantic transition. An explicit missing-delivery recovery may retry the exact original request; only destination idempotency guarantees at-most-once economics.
- Journal requested and acknowledged effects independently. Acknowledge writes must still be recorded after terminal dispute; no automatic advance follows.
- Use explicit per-event evidence key for recovery, but byte-identical economic payload/transition key and same destination callback.
- Bound sync/copy compute to Omni's configured block limit (currently documented at 900k) and set explicit callback/debt gas limits instead of relying on defaults.

**Tests**

- Unknown keys/senders/digests, same ticker with a different issuer/wrapper or market, cross-settlement-asset substitution; repeated evidence; early open; pending open queue saturation; close ack then open; callback request generation; no duplicate callback for equivalent evidence.
- Callback A issued, conflict B arrives, A lands: `DISPUTED`, A effect acknowledged, no open.
- No `getCallbacks()` escape hatch or manual source-event bypass remains in the requested-flow path.

Commit: `feat: sequence session callbacks with acknowledgements`.

---

## 6. Add explicit recovery and finality semantics

**Files**

- `src/reactive/SessionRecovery.sol` (library or integrated coordinator module)
- `src/reactive/AcknowledgementJournal.sol`
- `test/CallbackRecovery.t.sol`
- `test/DestinationReorg.t.sol`
- `docs/finality.md`

**Work**

- Destination events supply their transition key and state; Reactive's journal uses delivered Omni `LogRecord` fields for emitter, transaction hash, source block hash/number, and log index. Destination RPC block labels (`latest`, `safe`, `finalized` where provided) are separate confidence observations, not fabricated on-chain facts. A destination contract cannot invent its current transaction hash/block hash/log index. An ack is not labeled finalized merely because Lasna is final.
- Declare a destination confirmation/safe-close policy; if an error/receipt/canonical digest disagrees, set `DIVERGED`, freeze new transitions, and require explicit operator reconciliation. Never deliver an invented reverse economics operation.
- Distinguish Lasna REACT reserve/gas limits from destination callback reserve/gas limits. Refill only the needed reserve; then let a fresh origin recovery record reuse the original transition.
- Refill destination reserve first, then Lasna debt; assert none of these actions double execution.
- Where the installed Anvil version supports a real reorg RPC, test orphaned acknowledgements; otherwise record the concrete tool limit and do not claim a reorg test passed by deleting local state.
- No automatic dispute-resume is allowed. Terminal dispute blocks advancement and leaves acknowledged finance visible for manual migration/recovery; do not manufacture a contradictory origin request.

**Tests**

- `anvil_reorg` orphaning close/open acknowledgements, duplicate real receipt, contradictory source provenance, early/late divergence.
- Underfunded scheduled cutoff, missing callback, two-stage reserve recovery, repeat recovery, unscheduled stale-admission window.

Commit: `feat: make callback recovery and divergence explicit`.

---

## 7. Prove canonical behavior under a real event interleaving harness

**Files**

- `harness/run.ts`
- `harness/events.ts`
- `harness/scenarios.ts`
- `harness/reference-model.ts`
- `fixtures/golden-traces.json`
- `test/integration/Interleavings.t.sol`

**Work**

- Drive canonical contracts via the available mechanism-level reactive test entry point. Do not write a second JS protocol expected to simulate the UI.
- Reference model only predicts independent expected invariants/results; execution events must be fed into the same Solidity contracts as production.
- Generate deterministic property traces for duplicates, out-of-order records, invalid senders, high price bounds, callbacks unavailable, reserve restoration, half-pair expiry/collateral recovery, collateral changes, close/open identity collision attempts, and cross-book replay. Save inputs plus outputs plus pass/fail assertions.
- Fail on any second `settlePair`, multiple `openEpoch`, balance-breaking operation, wrong payload, or no ack for a mutation.
- Differential-test claim arithmetic across every generated transition.

**Gate**

```sh
forge test --match-path test/integration/Interleavings.t.sol
node harness/run.ts --all --seed 0xA17E
```

Every generated trace names its canonical contract test; deliberately changing its expected balance causes a test failure.

Commit: `test: exercise canonical settlement under adversarial traces`.

---

## 8. Deploy and prove the three-network execution

**Files**

- `script/DeployBase.s.sol`
- `script/DeployReactive.s.sol`
- `script/DeployUnichain.s.sol`
- `config/chains.json`
- `config/deployments.json`
- `tools/fund-check.ts`
- `docs/deployment.md`

**Work**

- Deploy Base Sepolia (`84532`), Unichain Sepolia (`1301`), Reactive Lasna (`5318007`). Use current documented chain/proxy addresses only after a source check.
- Resolve the callback proxy/authorization for Unichain against the pinned Omni deployment documentation. No guessed `0x...06`, placeholder, or zero address.
- Run local checks and fund check first, then one happy close/open as the live go/no-go before expansion.
- Use a dedicated low-value test wallet. No private key in frontend, scripts committed to git, console output, screenshots, or docs.
- Record deployments, verified source commit, faucet origins, transaction links, reserve values, and precise fee spends.

**Gate**

One observed origin action causes Lasna `react()` and a successful destination callback; accepted balances and acks reconcile byte-identically with deployment configuration. No active loop merely represents an observed event as completed execution.

**Execution reality**

This is the indispensable hackathon Execution gate. Until real accepted transactions exist, the project is a designed prototype and is not scoreable as a completed build.

Commit: `deploy: publish reproducible three-network proof`.

---

## 9. Measure the actual deadline, including honest baselines

**Files**

- `tools/measure.mjs`
- `tools/baselines/websocket-keeper.ts`
- `tools/keeper-baseline.ts`
- `evidence/live-loop.json`
- `evidence/measurements.csv`
- `evidence/README.md`

**Work**

- Measure `t0` origin log timestamp, `t_react`, callback request, callback inclusion `t_end`, and ack observation separately. Base now produces blocks around 200ms, so no `t_end-t0` general second-label claim without observed timestamps.
- Measure admission/finality protections from cutoff to actual destination callback. Record unresolved windows and failures rather than hiding them.
- Include the equal-validation event-listening keeper and scheduled cutoff baseline on the same source events. If websocket keeper wins, report why Reactive remains: on-chain journal/ack coordination without operator infra.
- Generate plots only if requested; raw CSV and small UI series are sufficient.
- Target 20 close and 20 open attempts, including rejected/replayed cases. Run extensive fuzzing locally; live failures consume reserves.

**Gate**

Every reported result has raw hashes, block numbers/timestamps, transaction provenance, and a labeled fixture/live provenance. An absent callback never becomes success because there are no item IDs.

Commit: `test: publish reproducible latency and failure evidence`.

---

## 10. Backend-less public explorer plus local canonical attack console

**Files**

- `web/index.html`
- `web/src/App.tsx`
- `web/src/components/Topology.tsx`
- `web/src/components/SessionBelt.tsx`
- `web/src/components/TransitionInspector.tsx`
- `web/src/components/AdversarialConsole.tsx`
- `web/src/api/traces.ts`
- `tools/trace-server.ts`
- `web/src/styles.css`
- `web/tests/demo.spec.ts`

**Work**

- **Landing/story:** one sentence, live state, close/replay first interaction; fixture provenance is immediately visible. The Outcome Passport exposes `observed/requested/acknowledged/reconciled`, unresolved/disputed alternatives, actual claims/deficit, and block-confidence observations without calling them settlement finality.
- **Topology:** always-visible flow, colored only by state, with separate cutoff, callback delivery, ack, and divergence phases.
- **Canonical readout:** before/after balances, deficit, next margins, transition key/payload hash, callback request and destination tx/ack provenance, all with a raw JSON option.
- **Local attack mode:** include scheduled expiry and recovery of a half-formed pair. A localhost-only Node HTTP server exposes a fixed POST `/api/scenarios/:id` for a whitelist of deterministic harness scenarios. It cannot accept arbitrary shell commands, paths, private keys, or network transaction submissions. `spawn` uses argument arrays and fixed fixture IDs.
- **Public mode:** hosted static bundle consumes pre-generated immutable harness traces plus read-only live RPC evidence. No private key, backend, database, polling state mutation, or wallet trick turns a public button into fake success.
- **Storyboard:** selected market-clock cartridge (scheduled close, holiday reopen, half-pair expiry, early halt, gap reopen, insolvency) → coordinator → destination. Show a same-event equal-validation keeper comparison without guaranteed-winner labels, visible two-stage funding recovery, and clear error/next-step copy. Every cartridge is labeled `AUTHORIZED_FIXTURE`.
- Verify real production bundle and actual UI interaction through Playwright screenshots; no injected browser state.

**Gate**

A first input closes the fixture session. Replay changes no economics. Partial-pair expiry atomically cancels and recovers only unmatched net collateral. Underfunded admission is honest, partial coverage changes balances exactly as tested, and under-margined open reverts until replenishment. Every trace button identifies its actual canonical artifact; wrong expectations fail its source test.

Commit: `feat: prove settlement through executable attack console`.

---

## 11. Production-quality guardrails without production claims

- `.github/workflows/ci.yml`
- `slither.config.json`
- `echidna.yaml`
- `docs/threat-model.md`
- `docs/operator-runbook.md`
- `docs/reproducibility.md`

**Work**

- Run deterministic local Foundry, invariant, harness, UI-unit, build, lint/typecheck, Slither, and Echidna checks under local free tooling. No live faucet/keys in CI.
- Explicit checks for access control, replay domains, unsafe signed arithmetic, phantom payables, callback bounds, reserve budgets, event uniqueness, immutable gas config, log retention bounds, and ignored failures.
- Runbook covers low REACT, debt, destination callback funding, faucet/RPC outage, fixture invalidity, divergence, terminal dispute, and migration, each with observable symptoms and a safe command.
- README links official submission criteria and the exact evidence that supports each claim.

**Gate**

```sh
forge test
slither .
echidna . --contract AccountingInvariant --config echidna.yaml
npm run typecheck
npm run test
npm run build
```

Resolve all unexpectedly failing checks or openly record a finding that blocks shipping. Never suppress a finding to make CI green.

Commit: `test: harden protocol and recovery tooling`.

---

## 12. Submission acceptance and reproducibility proof

**Files**

- `README.md`
- `DEMO_SCRIPT.md`
- `VIDEO_SCRIPT.md`
- `submission.json`
- `perf.json`

**Work**

- Explain the product in ten seconds. Do not call fixtures live tokenized equities.
- Show first 30 seconds: close → destination settlement → replay rejection. Then show under-margin reopen and real test-token repair.
- A clean clone and one command rebuild local proof. Scoped public CI has green runs and no testnet secret requirement.
- Record full replay plus live-source evidence with OBS and FFmpeg where live testnets are stable; maintain executable proof as the main artifact rather than relying on video.
- List exact free-stack ledger, chain/contract addresses, commit, measurements, known limitations, and reproducibility command.

**Definition of done**

- Origin event → Lasna ordering → destination atomic settlement with receipt.
- Replay cannot double-settle. Early open cannot bypass close ack. Conflict cannot trigger unattended reopen.
- `sumClaims == accountedEscrow + outstandingDeficit`, actual token balance ≥ accounted escrow, and all withdrawals remain blocked until deficit resolved.
- Open requires both explicit next margins, regardless of previous deficit coverage.
- Scheduled admission freezes independently of callback arrival.
- Destination acknowledgement provenance/finality caveats are visible; divergence safe-closes rather than fabricating a reversal.
- Every UI attack executes/can replay same canonical contract path; no UI-only expected state.
- All three addresses live or the product is explicitly not submitted as deployed.
- Reproduction environment and every tool cost $0 under free/testnet tiers; faucet/RPC availability is reported rather than guaranteed.

Commit: `docs: publish execution evidence and submission`.

---

## Execution method

Use **subagent-driven development** to retain fresh contract/harness/UI reviewers at each phase, because destination accounting, wire-level subscriptions, finality evidence, and the attack console depend on shared interfaces where silent misinterpretation is expensive. Do not parallelize contracts until Tasks 1–5 freeze the canonical types. The main executor integrates all edits and runs full verification, not individual subagent claims.
