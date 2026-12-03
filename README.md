# AFTERHOURS

**Settle the old round. Then open the next.**

AFTERHOURS is a Reactive Omni Buildathon prototype for builders of cross-chain trading books.
Sending a close request is not proof that the book settled. The next round waits for the
destination's acknowledgement; unpaid deficit and insufficient margin block reopening.
This is a one-pair, fixed-session ledger with an authorized reference fixture, not a live exchange feed.

**Current source:** immutable settlement receipts and close-bound economic-readiness recovery are local
extensions to the deployment linked below. The November public receipts demonstrate the earlier
close/open route; they do not demonstrate these extensions. See [current recovery](docs/recovery-mechanism.md)
and the [completion verification record](evidence/completion/verification.md) for reproducible checks.

## Submission quick links

- **Contracts:** [ReferenceSession](https://sepolia.basescan.org/address/0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0), [SessionContinuityReactive](https://lasna.reactscan.net/address/0x47ba1994186C66E5Dc291E0078e40a658baAa875), [SessionBook](https://sepolia.uniscan.xyz/address/0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5), and [MockUSD](https://sepolia.uniscan.xyz/address/0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d).
- **Accepted evidence:** [execution report](evidence/live/20261125/paired-cutoff/execution-report.md), [measured JSON](evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json), and [deployment manifest](config/deployments.20261123.json).
- **Source:** [https://github.com/tommycet/afterhours-reactive-omni](https://github.com/tommycet/afterhours-reactive-omni).
- **Live application:** [independent Surge production demo](https://afterhours-omni.surge.sh/).
- **Narrated demo:** [watch the 2:34 walkthrough](https://afterhours-omni.surge.sh/demo/) · [1080p MP4](https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4) · [transcript](evidence/demo/narrated/transcript.md) · [recording manifest](evidence/demo/recording-manifest-narrated.json).
- **For protocol integrators:** [who this helps, existing interfaces, adaptation points and local checks](docs/integrator-guide.md).
- **License:** [MIT License](LICENSE).

The current frontend, watch page, video, captions and transcript were published and independently
byte-verified on December 2. The narrated MP4 supports seeking and no longer depends on a tunnel.
See [submission readiness](docs/submission-ready-2026-12-02.md) for the release state and remaining
owner inputs; [the earlier judging audit](docs/judging-audit-2026-12-02.md) records the checks before
the permanent-hosting repair. The newer recovery mechanism still has local rather than public execution evidence.

| Step | Chain | Accepted transaction |
|---:|---|---|
| Close 4 origin | Base Sepolia | [`0x07a9…59c8`](https://sepolia.basescan.org/tx/0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8) |
| Close Reactive request | Reactive Lasna | [`0x7560…d8b5`](https://lasna.reactscan.net/tx/0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5) |
| Close acknowledgement | Unichain Sepolia | [`0x3e85…af73`](https://sepolia.uniscan.xyz/tx/0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73) |
| Open 5 origin | Base Sepolia | [`0x70c0…b8b8`](https://sepolia.basescan.org/tx/0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8) |
| Open Reactive request | Reactive Lasna | [`0x3134…f2b`](https://lasna.reactscan.net/tx/0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b) |
| Open acknowledgement | Unichain Sepolia | [`0x6b54…5334`](https://sepolia.uniscan.xyz/tx/0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334) |

## Ten-second thesis

At the reference session boundary, two state machines must change in order:

1. the old session's orders stop at a committed UTC cutoff and the matched pair settles;
2. only after the destination acknowledges that settlement may the next session's basis
   and orders become active.

A local timestamp cannot observe an unscheduled issuer event on another chain. A conventional event-watching service can implement a durable acknowledgement journal, but must operate that coordination itself. Reactive hosts the stateful cross-chain request/acknowledgement workflow on-chain. AFTERHOURS makes the
pair's money exact at the accepted boundary, makes replay idempotent, and refuses to open the
next epoch behind a missing or disputed close acknowledgement.

## What makes this more than a relayer

The contribution is a bounded application workflow, not a new messaging primitive:
**close → destination economic acknowledgement → zero deficit → fresh margin → next open**.
The contracts keep the accounting identity `longClaim + shortClaim + feeClaim = accountedEscrow + outstandingDeficit`
through settlement and recovery. Origin parent lineage is verified separately; the destination does not compare parent-digest bytes.

Generic acknowledgement is established prior art. [IBC](https://github.com/cosmos/ibc/blob/main/spec/core/ics-004-channel-and-packet-semantics/README.md)
defines application acknowledgements; [Pact](https://github.com/PhiBao/pact) and
[Bell](https://github.com/CryptoZephyr/bell) already coordinate multi-step settlement.
AFTERHOURS focuses on what permits the *next financial session*: settled claims, debt coverage and margin readiness.
A durable keeper could enforce the same workflow. Reactive hosts its event-driven journal on-chain; this is not proof of latency superiority or universal novelty.

The current recovery path joins three separate facts: the exact prior close acknowledgement, the
next-open record, and an unconflicted destination readiness revision bound to that close. A historical
positive-deficit ACK remains positive after coverage; replay cannot replace it with today's balances.
Readiness can schedule the first open request after repair without an owner call. Both owner resume
and generic open retry obey the same readiness gate, so premature calls cannot consume the recovery
budget. Destination checks still decide whether the callback may execute. Generic readiness triggers
already exist in [Tidewater](https://github.com/Jean-Regis-M/tidewater); the bounded contribution is
their composition with immutable financial close history, exact next-session identity and request limits.

### Try to break the handoff

Open `#failure-lab` in the local app. Pick a recorded Solidity test, move through its actions,
jump to a blocked action, and inspect balances before and after it:

| Case | Inspectable result |
|---|---|
| Next open arrives too soon | Session 2 does not open before the previous close acknowledgement. |
| Only part of the debt is paid | Covering 3 of 5 leaves 2 unpaid; full coverage alone still does not restore short margin or reopen. |
| Not enough margin | Authorized open callbacks revert with balances unchanged until exact top-ups and retry. |
| Two closes disagree | The journal stays disputed; replaying retries does not authorize the next session. |
| Same close arrives twice | The old close cannot settle again or roll session 2 backward; another book rejects its envelope. |

These controls replay integrity-verified `fixtures/golden-traces.json` snapshots from
`test/integration/Interleavings.t.sol`. They do not execute a trade, invent alternative balances,
or label local test traces as public transactions. Loading errors show no substitute successful state.


## Architecture

```text
Base Sepolia (origin fixture)          Reactive Lasna (coordinator)              Unichain Sepolia (book)
-----------------------------          ---------------------------              ---------------------
authorized reporter submits   ---->   exact emitter/topic/instrument    ---->    verify proxy + injected coordinator
immutable OPEN or CLOSE               joins CLOSE -> OPEN                         settle matched pair atomically
event with complete                  derives stable transition key                freeze cutoff / tombstone half pair
economic params                      requests destination callback                acknowledge action + balances
                                                                                          |
       trust boundary: one authorized reference reporter; no live market data claim       v
                                      journal is ACKNOWLEDGED only from destination event
```

- **Origin:** `ReferenceSession` commits one instrument identity (venue, market, issuer/wrapper,
  underlying, settlement asset) and emits a complete open/close payload. `recoverSession` re-emits
  a committed payload with fresh evidence identity and advances no state.
- **Reactive:** `SessionContinuityReactive` subscribes to the exact origin fingerprint, validates
  and deduplicates evidence, derives the payload digest and stable transition key, and requests a
  initial callback from `react()`; bounded owner transport recovery is separate. It tracks requested, acknowledged, conflicted, and replayed facts
  separately: a callback request is not delivery.
- **Recovery:** the destination emits versioned `EconomicReadiness` for the exact settled close.
  Reactive joins it with the immutable close ACK and buffered next open. Stale observations cannot
  regress the current version; conflicting observations block recovery. An initial ready join may
  request once; later repair does not automatically retransmit an in-flight callback.
- **Destination:** `SessionBook` authenticates the callback proxy and Reactive-injected coordinator,
  matches opposite orders for one fixed size, freezes admission at cutoff, settles a complete pair
  without a user loop, tombstones an unmatched half-pair, and emits a canonical acknowledgement for
  every delivered transition. No acknowledgement is invented at origin.
- **Console:** a read-only React/Vite evidence console follows origin → Reactive decision → callback
  request → destination acknowledgement, shows the accounting identity, and exposes only a fixed
  whitelist of canonical local attack scenarios. It cannot send a transaction or read a key.

## What is implemented

- Solidity 0.8.29 / Foundry contracts: origin fixture, conserved destination book, atomic matched-pair
  settlement, fixed-session holding fee, deficit coverage, half-pair recovery, EIP-712 orders,
  anti-replay nonces and rollover margins, Reactive-only callback coordination, and a terminal
  conflict/divergence policy.
- Foundry acceptance tests: golden conservation, over/partial coverage, deficit withdrawal blocking,
  fresh reopen margins, close/open ordering, source replay and recovery identity, wrong wrapper/asset
  and wrong chain paths, cancelled/over-pulled half-pair recovery, duplicate-destination replay,
  out-of-order advance rejection, and callback auth failures.
- Canonical local event interleavings that drive the same contracts and export deterministic traces
  (not a second JS settlement model).
- Vite/React evidence console over immutable traces, with source test/test-function labels and a
  raw JSON view. The canonical loader requires `traces/source.json` and verifies source identity,
  exact byte length and SHA-256 over the response bytes before parsing any trace.
  If Web Crypto is unavailable, loading fails closed with a typed HTTPS/loopback secure-context error.
- Modern static public-testnet explorer: accepted close-4/open-5 proof first, five keyboard-selectable
  sessions, exact correlated receipts/accounting, separate historical audit, public deployments and
  claim limits. Responsive navigation, visible focus, reduced motion, complete JSON overflow handling,
  social metadata and a local EIP-712 payload builder are included; no wallet, key, signing or submission
  behavior is exposed.
- A backend-less read-only local harness: fixed scenario IDs, no arbitrary shell input, no keys,
  no signing, no testnet writes.

## Enforcement boundaries and review readiness

- Origin records immutably commit their parent link; the evidence verifier checks the observed open-parent/close-record equality. The destination callback does **not** carry parent-digest bytes. Reactive requires the previous close acknowledgement and, when that immutable ACK records a deficit, a separate current readiness revision. Unichain independently checks ordered session/round, prior-close price, solvency, margin and cutoff.
- Scheduled cutoffs reject late orders locally. An unscheduled external close has a delivery window before the destination learns of it; no retroactive prevention claim is made.
- Safe is a post-run RPC observation used to accept the report, not a runtime contract finality gate. The main accepted financial example has zero PnL/fee; the historical deficit example is separate.
- The current workspace includes the public recorded replay and a separate five-case failure lab with scenario selection, checkpoint navigation, blocked-action jumps, exact accounting and Solidity source provenance. The hosted overview includes a five-stage interactive engineering drawing; its explanation is distinct from the verified failure recordings. The earlier 163-second captioned cut includes both; the current 154-second narrated video focuses on the actual recovery controls and public proof, with synchronized continuous navigation.
- Public source is linked above. DoraHacks Build creation and submission are intentionally left to the owner; no submission success is claimed. See `docs/judge-readiness.md` for the ranked evidence gaps and bounded answers.

## What is not claimed
- Manifest verification proves bundle/manifest consistency, not publisher authenticity; coordinated
  replacement of both files remains outside this check.

- Not production-ready. Public testnet deployment, the historical structural close → acknowledgement → next-open
  sequence, and the 2026-11-25 measured safe-gated paired scheduled session-4 → session-5 loop are verified,
  but this remains a one-pair prototype with an authorized reference fixture.
- Not a production perpetual, margin system, liquidation engine, oracle, or bridge.
- Not a live market-hours or tokenized-equity integration. The emitter says
  **AUTHORIZED FIXTURE / PROTOTYPE**; ticker display is not identity.
- Not an end-to-end one-second guarantee or latency SLA. The historical 2026-11-23 public report was
  `STRUCTURAL_ONLY`, with null duration and budget fields. The 2026-11-25 report measured independent-chain
  block-header observations, not a synchronized end-to-end percentile.
- Not a finalized claim. The 2026-11-25 measured report required safe observations, but both Unichain
  acknowledgements had `finalized.observed=false`. Destination acknowledgement is an included event, not a
  bridge-issued finality proof. Lasna's raw deployment receipt omitted `effectiveGasPrice`; the evidence preserves `null`.
- Not proof desirable market demand. The public evidence supports a problem area and a novel
  composition, not adoption for this exact product.

## Local verification

```sh
git clone https://github.com/tommycet/afterhours-reactive-omni.git reactive-omni-buildathon
cd reactive-omni-buildathon
make deps
make test-local
```

`make deps` pins the vendored OpenZeppelin, forge-std, and Reactive Omni copies referenced by
`remappings.txt`. `make test-local` runs `forge build`, the Foundry suite, the canonical
event-interleaving harness, and the receipt-correlation/timing tests; it does not require a private key,
faucet, or testnet RPC.

Targeted gates:

```sh
forge test --match-path 'test/AfterhoursLifecycle.t.sol'   # one-pair end-to-end flow
forge test --match-contract SessionBookTest               # destination auth/accounting/replay
forge test --match-contract SessionContinuityReactiveTest # sequencing/conflict/recovery
forge test --match-contract ReferenceSessionTest          # origin fixture
forge test --match-contract SessionMathTest               # arithmetic conservation
bun harness/run.ts --all --seed 0xA17E                    # canonical interleavings -> fixtures
node --test tools/correlation.test.mjs tools/timing.test.mjs # receipt identity + timing/key parity
bunx vitest run web/tests/trace-manifest-integrity.test.ts # exact-byte manifest acceptance/rejection
bunx playwright test -c web/playwright.config.ts -g "tampered manifest" # alert, contrast, keyboard retry
```

UI:

```sh
bun install --frozen-lockfile
make ui
bun run trace-server        # local read-only scenario server
bun run dev                 # Vite at http://127.0.0.1:5173
```

`bun run build` emits the static bundle. Public reads accept an RPC endpoint supplied by the user;
there is no bundled private endpoint and no hosted backend. `vercel.json` runs a frozen Bun install,
builds with `bun run build`, and publishes `web/dist`; evidence and trace JSON revalidate on request.
The optional fixed-scenario POST API is local-only and is not part of the Vercel deployment.

## Public testnet evidence

The separate [November 30 ACK-return supplement](evidence/live/20261130/ack-return.md) retains two successful Lasna `AcknowledgementRecorded` receipts for the accepted route: close-4 at block 9206807 and open-5 at block 9207162. Both reference the exact recorded Unichain callback. Raw requests/responses and receipts are in `evidence/live/20261130/ack-return.json`. These are two return-hop receipts in addition to—not replacements for—the six forward receipts below. No new timing or finality claim is made.

The current deployment manifest is `config/deployments.20261123.json`; the independently checked historical
46-receipt summary is `evidence/live/20261123/summary.json`. The accepted 2026-11-25 session-4 → session-5
report is [`evidence/live/20261125/paired-cutoff/execution-report.md`](evidence/live/20261125/paired-cutoff/execution-report.md),
with measured artifact [`paired-scheduled-loop-measured.json`](evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json).
The UI build copies the three deployment captures and the accepted `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json` into
`./evidence/public-testnet.json` without changing their envelope schema.

The browser rejects a structural artifact that supplies durations or budget verdicts. For measured
artifacts it requires all five canonical deltas, checks each against its event block-header timestamps,
and verifies the direct/summed loop total and inclusive budget verdict with `BigInt`. The pure
`tools/timing.mjs` generator emits the same canonical keys as `web/src/api/publicEvidence.ts`; their
regressions use the identical `2 + 3 + 30 + 2 + 4 = 41` timeline.

| Role | Chain | Contract | Deployment transaction |
|---|---|---|---|
| Origin | Base Sepolia `84532` | `0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0` | `0xb1a8a37aba72e58528e78f20b8e28cf5ac168cb56f195d90c6f3965775c31d15` |
| Reactive | Lasna `5318007` | `0x47ba1994186C66E5Dc291E0078e40a658baAa875` | `0xd1af0ed15e40e5cbabed9c9b652e9e7743a264223d1e7cfc91fdd3ed0224074c` |
| Destination | Unichain Sepolia `1301` | `0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5` | `0xd585926f6e81774db035ae45ac493f9ca168f8f66d71d2576393f7f4ff03618f` |

### Accepted 2026-11-25 measured paired scheduled loop

The matched session-4 pair was closed at its scheduled cutoff (reason `1`), and session 5 opened only after the
exact close acknowledgement. The measured artifact has `acceptedObservation=true`, `structuralOnly=false`,
`requiredSafe=true`, and `requiredFinalized=false`.

| Lifecycle stage | Exact transaction |
|---|---|
| Scheduled close origin, session 4 | `0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8` |
| Close Reactive request | `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5` |
| Close destination acknowledgement | `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73` |
| Next-open origin, session 5 | `0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8` |
| Next-open Reactive request | `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b` |
| Next-open destination acknowledgement | `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334` |

The safe gate passed for all six receipts; both Unichain acknowledgements were safe but not finalized at
observation. The full loop was `382s`, including `376s` of operator work, and passed the explicit `600s`
rehearsal budget. These independent-chain block-header observations do not establish a percentile, SLA, or
one-second end-to-end claim. Final accounting was session 5 / round 9 with zero deficit.

### Historical 2026-11-23 structural loop

| Lifecycle stage | Exact transaction |
|---|---|
| Scheduled close origin, session 1 | `0x03774b930b4d0deb4b156206c5fc7d3b0b1431f481f1c8bb99139f95080058da` |
| Close Reactive request | `0x438cf4fef953591a03565e2eb85c9ad5f250ee13387b505d985f6211aec05b4b` |
| Close destination acknowledgement | `0x483283eb885222c824010d910b6878087facd6ea4972a258e7b3fbedff4751bb` |
| Next-open origin, session 2 | `0x379b1b80c076baa77ff1053e3247bd3c66aab42033e3c43d7cec1a72a4d4f583` |
| Next-open Reactive request | `0x8788f93587e9f92f9777f2db795ffba1d8ad78e034206029e401fa7404a237cb` |
| Next-open destination acknowledgement | `0xaff240124bc91f87f590bdf4beb94b5f0cb2fbcaecfa9f2519edee880dd318c7` |

Both historical acknowledgements have `replayed=false` and `outstandingDeficit=0`. Session 1's scheduled close
was unpaired; session 2 later paired and used an unscheduled early close. Session 3 was active after explicit
deficit coverage and resume at the 2026-11-23 observation. These distinctions are recorded in the summary, not
hidden by the historical six-transaction timing pair.

The historical measured close/open legs were `0s + 3s` and `0s + 3s` at one-second block-header granularity.
The operator interval was `892s`, making the full loop `898s` and failing the historical illustrative `120s`
budget. Independent chain headers do not establish a percentile, SLA or one-second end-to-end claim.
The maximum observed React gas in the fresh summary is `451468`, below the `900000` cap.

Reproduce the historical session-1 → session-2 receipt, event, identity, reserve and acknowledgement checks without sending a write:

```sh
bun tools/measure.mjs --config config/deployments.20261123.json --chains config/chains.json \
  --close-origin-tx 0x03774b930b4d0deb4b156206c5fc7d3b0b1431f481f1c8bb99139f95080058da \
  --close-reactive-tx 0x438cf4fef953591a03565e2eb85c9ad5f250ee13387b505d985f6211aec05b4b \
  --close-callback-tx 0x483283eb885222c824010d910b6878087facd6ea4972a258e7b3fbedff4751bb \
  --open-origin-tx 0x379b1b80c076baa77ff1053e3247bd3c66aab42033e3c43d7cec1a72a4d4f583 \
  --open-reactive-tx 0x8788f93587e9f92f9777f2db795ffba1d8ad78e034206029e401fa7404a237cb \
  --open-callback-tx 0xaff240124bc91f87f590bdf4beb94b5f0cb2fbcaecfa9f2519edee880dd318c7 \
  --budget-seconds 120 --output research/iteration-9/timing-observation.json \
  --csv research/iteration-9/timing-observation.csv --overwrite
bun run build && bun run preview
```

To run the optional auxiliary on a non-default loopback port and proxy Vite scenario requests to it:

```sh
PORT=18787 bun run trace-server
AFTERHOURS_TRACE_URL=http://127.0.0.1:18787 bun run dev
```

The full funded operator procedure and recovery rules are in
[`docs/public-operator-runbook.md`](docs/public-operator-runbook.md); the fresh deployment narrative
and claim boundaries are in [`docs/public-testnet-20261123.md`](docs/public-testnet-20261123.md).

## Reference

- Reactive docs: <https://dev.reactive.network/>
- Origins/destinations and callback proxies:
  <https://dev.reactive.network/origins-and-destinations>
- Callback contracts: <https://dev.reactive.network/callback-contracts>
- Execution economy: <https://dev.reactive.network/economy>
- Reactive Omni library: <https://github.com/Reactive-Network/reactive-lib-omni>
- Buildathon page: <https://dorahacks.io/hackathon/reactive-omni-buildathon/build>

The selected concept and the seven interpretation rules are in `selection/after-hours.md`.
The compressed rationale and stress-test record are in `selection/confirmed.md`.
