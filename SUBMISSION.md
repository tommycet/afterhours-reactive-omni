# AFTERHOURS

**AFTERHOURS prevents the next cross-chain derivatives session from opening until the prior session's settlement has been acknowledged and accounted for on the destination chain.**

## Project name

AFTERHOURS

## One-line summary

Settle the old round before opening the next: AFTERHOURS waits for the destination book’s close acknowledgement, blocks unpaid deficit, and requires enough margin to reopen.

## Selected track

**Every Second Counts**

## Live application

**Hosted technical demo (read-only historical testnet evidence):** https://afterhours-omni.surge.sh/

The static application exposes the accepted evidence, all five sessions and the local EIP-712 payload builder; it does not submit transactions or request keys.

## Enforcement boundary clarification

The origin record commits its exact parent; the evidence verifier checks open-parent/close-record equality. The historical deployed route gates the next callback on the prior close ACK and zero deficit; current local positive-deficit recovery additionally uses separate exact-close readiness. Unichain independently enforces ordered session/round, prior-close price, solvency and margin; its callback does **not** carry or compare the origin parent digest. This is not a destination cryptographic parent-proof claim.

Scheduled cutoffs reject late orders locally; an unscheduled external close has a delivery window. Safe observations are post-run report acceptance, not a runtime finality gate. The 382s route includes 376s of operator work and does not demonstrate latency superiority over a keeper. The accepted pair has zero PnL and fee; the historical deficit case remains separate. Read `docs/judge-readiness.md` for unresolved publication and evaluation gaps.

## Problem

For protocol engineers evaluating this workflow, the [integrator guide](docs/integrator-guide.md)
maps the existing interfaces, adaptation points, funding assumptions and reproducible failure tests.

A session boundary on one chain can leave a derivatives book on another chain accepting stale orders or opening a new epoch before the previous close has been accounted for. A local timestamp cannot observe an issuer-driven event elsewhere, while a conventional event watcher must operate its own durable request/acknowledgement journal. The required invariant is stronger than delivering a callback: the old session must stop at its committed cutoff, its position must settle, and the next session must carry the acknowledged close lineage before its basis and orders become active.

## Solution

AFTERHOURS is an **authorized, one-pair public-testnet fixture** spanning Base Sepolia, Reactive Lasna, and Unichain Sepolia. `ReferenceSession` commits the instrument identity and emits complete open/close evidence. `SessionContinuityReactive` validates and deduplicates that evidence, derives its payload digest and stable transition key, and requests bounded destination callbacks. `SessionBook` freezes admission at cutoff, atomically settles the matched pair or tombstones an unmatched half-pair, conserves collateral, and emits the canonical acknowledgement. The coordinator marks a transition acknowledged only from that destination event; a callback request is never treated as delivery. The accepted open-5 payload names close 4's record digest as its exact parent, and the destination finishes active at session 5 / round 9 with zero deficit.

The prototype also implements EIP-712 orders, anti-replay nonces and rollover margins, fixed-session holding-fee accounting, deficit coverage, half-pair recovery, source recovery with fresh evidence identity, and terminal conflict/divergence handling. The reference reporter is authorized fixture infrastructure, not a live exchange, market-hours feed, or tokenized-equity oracle.

The current local source adds immutable settlement receipts and close-bound economic-readiness recovery.
The original close acknowledgement preserves its settlement-time deficit even after repayment. A separate
versioned destination event records debt and margin readiness for that exact close. Reactive joins the
close ACK, next-open record and ready revision to schedule one initial request; neither owner resume nor
generic open retry bypasses readiness. The destination still rechecks live phase, debt, margin and cutoff.
This is a bounded application composition, not a new acknowledgement or generic readiness primitive.
These extensions are **local source evidence**, not behavior established by the older public transactions
below. Reproduction and current results: [recovery semantics](docs/recovery-mechanism.md) and
[completion verification](evidence/completion/verification.md).

## Bounded contribution and prior art

Cross-chain messages, acknowledgements, EIP-712 orders and multi-step settlement are not individually novel.
[IBC](https://github.com/cosmos/ibc/blob/main/spec/core/ics-004-channel-and-packet-semantics/README.md),
[Pact](https://github.com/PhiBao/pact) and [Bell](https://github.com/CryptoZephyr/bell) bound those claims.
The contribution here is their application to a conserved financial-session handoff: a real close result,
zero outstanding deficit and fresh margin must precede the next session’s basis. A durable keeper could
implement the same journal; Reactive provides its on-chain event-driven coordination, not a demonstrated speed advantage.

The local frontend makes that claim inspectable with a five-case failure lab: early next-open,
partial deficit coverage, insufficient margin, conflicting close and replay. Each control navigates actual
Solidity-generated checkpoints with exact balances, rejected actions and source-test provenance.
The browser verifies bundle source, byte count and SHA-256 before parsing. It does not simulate settlement
or turn a button press into a chain acknowledgement. Local failure traces remain distinct from the public six-receipt route.
Universal novelty and external demand remain unestablished; see [the prior-art assessment](research/iteration-9/novelty-demand.md).


## Why Reactive does real work

Reactive is the cross-chain coordinator, not a decorative relayer. The deployed Lasna contract subscribes to the exact origin emitter, topic, and instrument fingerprint; checks evidence and replay identity; derives the transition digest/key; and requests callbacks only inside `react()`. Its journal distinguishes requested, acknowledged, conflicted, and replayed facts. On Unichain, `SessionBook` authenticates both the callback proxy and the Reactive-injected coordinator before changing economic state.

The accepted public loop contains two automatic Lasna request transactions: close 4 used request ordinal 1 and 600,000 callback gas, and open 5 used request ordinal 1 and 350,000 callback gas. Their corresponding Unichain transactions contain exact, non-replayed acknowledgement events. Thus Reactive performs the automatic origin-event reaction and callback request for both legs, while destination acknowledgement—not request emission—gates the continuity journal. See the [accepted execution report](evidence/live/20261125/paired-cutoff/execution-report.md) and [deployment manifest](config/deployments.20261123.json).

## Accepted full-loop measurement

The accepted observation is the paired scheduled close of session 4 into acknowledged session 5. Position size was `1e18`, basis was `205e18`, and minimum margin was `50e18` per party. Both orders were included strictly before the scheduled cutoff; close 4 used reason `1`.

| Interval | Observed time | Operator work included |
|---|---:|---|
| Close 4 Base Sepolia → close request on Reactive Lasna | 0s | No |
| Close request on Lasna → close acknowledgement on Unichain | 3s | No |
| Close acknowledgement → open 5 origin on Base Sepolia | 376s | **Yes** |
| Open 5 Base Sepolia → open request on Reactive Lasna | 0s | No |
| Open request on Lasna → open acknowledgement on Unichain | 3s | No |
| **Complete close 4 → acknowledged open 5 loop** | **382s** | **Includes 376s of operator work** |

The **382-second** observation passed the explicit **600-second local rehearsal envelope**. That envelope accommodated manual reopen work beyond the default 120-second cutoff; it is not a protocol performance target. These are independent-chain block-header observations at one-second granularity, not a synchronized end-to-end percentile or latency measurement.

Both destination acknowledgements were non-replays. Final accounting was active session 5 / round 9: long claim `50e18`, short claim `50e18`, fee `0`, accounted escrow `100e18`, book collateral `100e18`, and outstanding deficit `0`; `assertAccounting()` passed. The safe gate passed for all six receipts. Both Unichain acknowledgements were **safe but not finalized** at observation: `safe.observed=true`, `finalized.observed=false`. Destination acknowledgement is an included event, not a bridge-issued finality proof.

Sources: [execution report](evidence/live/20261125/paired-cutoff/execution-report.md), [measured JSON](evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json), and [final accounting artifact](evidence/live/20261125/paired-cutoff/accounting-final.json).

## Judging criteria

### Execution

AFTERHOURS is deployed and exercised across three public testnets, with an accepted six-receipt close-4/open-5 loop rather than only a local simulation. The evidence correlates exact transition and payload digests across origin, Reactive requests, and destination acknowledgements; verifies scheduled cutoff behavior and exact parent lineage; and reconciles claims to escrow with zero deficit. The implementation includes the origin fixture, Reactive coordinator, destination book, collateral token, canonical event-interleaving harness, and read-only evidence console. Reproduction starts with `make deps && make test-local`; the public receipts and accounting artifacts are linked below. **Evidence:** [accepted report](evidence/live/20261125/paired-cutoff/execution-report.md), [README architecture and implementation inventory](README.md#architecture), and [deployment manifest](config/deployments.20261123.json).

### Integration

Reactive hosts the stateful cross-chain coordination that an off-chain service would otherwise operate, including automatic reaction at both transitions. `SessionContinuityReactive` filters the exact Base origin fingerprint, validates/deduplicates evidence, derives stable transition identity, and emits callback requests from `react()`; the two Lasna receipts are verifiable automatic request transactions, not relayer-authored acknowledgements. Unichain authenticates the callback proxy plus injected coordinator, and only its acknowledgement events advance the coordinator journal to acknowledged. Close and open use separately bounded callback gas values of 600,000 and 350,000. **Evidence:** [close request](https://lasna.reactscan.net/tx/0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5), [close acknowledgement](https://sepolia.uniscan.xyz/tx/0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73), [open request](https://lasna.reactscan.net/tx/0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b), and [open acknowledgement](https://sepolia.uniscan.xyz/tx/0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334).

### Usefulness

The concrete usefulness is session correctness: preventing the next derivatives session from opening behind a missing or disputed close acknowledgement. At the boundary, the book stops stale admission, settles a complete pair without a user loop, recovers unmatched half-pairs, accounts for deficits, and makes replay idempotent. Exact parent continuity connects the next session to the settled close instead of merely restarting with a new timestamp. This addresses a real cross-chain ordering and accounting failure mode, but the evidence is deliberately limited to an authorized one-pair testnet fixture; it does not establish product adoption or desirable market demand. **Evidence:** [problem and architecture](README.md#ten-second-thesis), [accepted accounting](evidence/live/20261125/paired-cutoff/execution-report.md#accounting-and-confidence), and [historical deficit/refusal distinctions](README.md#historical-2026-11-23-structural-loop).

### Craft

The design separates evidence request, delivery, acknowledgement, and finality instead of collapsing them into a success boolean. Solidity conservation rules, EIP-712 domain separation, nonces, rollover margins, exact instrument identity, replay/conflict policy, and callback authentication make the state transitions explicit and testable. Canonical local interleavings drive the same contracts rather than a second JavaScript settlement model. The read-only React/Vite console exposes raw evidence and verifies the trace manifest's source identity, exact byte length, and SHA-256 before parsing; its local order lab constructs EIP-712 typed data but does not sign or submit. Direct explorer links, retained receipts, measured JSON/CSV, and local commands make the result inspectable. **Evidence:** [implementation and console boundaries](README.md#what-is-implemented), [execution report](evidence/live/20261125/paired-cutoff/execution-report.md), and [demo script](DEMO_SCRIPT.md).

The frontend combines a responsive public-evidence explorer with a separate recorded failure/recovery lab, five public sessions, exact receipts/accounting, local EIP-712 construction and accessible navigation. The lab does not submit transactions. Historical hosted checks do not certify this local update; publication and refreshed video remain separate release steps.

## Deployed addresses

Current manifest: [`config/deployments.20261123.json`](config/deployments.20261123.json).

| Role | Chain | Contract address | Deployment transaction |
|---|---|---|---|
| `ReferenceSession` — origin | Base Sepolia (`84532`) | [`0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0`](https://sepolia.basescan.org/address/0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0) | [`0xb1a8a37aba72e58528e78f20b8e28cf5ac168cb56f195d90c6f3965775c31d15`](https://sepolia.basescan.org/tx/0xb1a8a37aba72e58528e78f20b8e28cf5ac168cb56f195d90c6f3965775c31d15) |
| `SessionContinuityReactive` — coordinator | Reactive Lasna (`5318007`) | [`0x47ba1994186C66E5Dc291E0078e40a658baAa875`](https://lasna.reactscan.net/address/0x47ba1994186C66E5Dc291E0078e40a658baAa875) | [`0xd1af0ed15e40e5cbabed9c9b652e9e7743a264223d1e7cfc91fdd3ed0224074c`](https://lasna.reactscan.net/tx/0xd1af0ed15e40e5cbabed9c9b652e9e7743a264223d1e7cfc91fdd3ed0224074c) |
| `SessionBook` — destination | Unichain Sepolia (`1301`) | [`0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5`](https://sepolia.uniscan.xyz/address/0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5) | [`0xd585926f6e81774db035ae45ac493f9ca168f8f66d71d2576393f7f4ff03618f`](https://sepolia.uniscan.xyz/tx/0xd585926f6e81774db035ae45ac493f9ca168f8f66d71d2576393f7f4ff03618f) |
| `MockUSD` — test collateral | Unichain Sepolia (`1301`) | [`0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d`](https://sepolia.uniscan.xyz/address/0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d) | [`0x2bec24d44640e437ae449c40fdd7b2fc022921ad8bb8a1b96cb12021e4f7494c`](https://sepolia.uniscan.xyz/tx/0x2bec24d44640e437ae449c40fdd7b2fc022921ad8bb8a1b96cb12021e4f7494c) |

## Six accepted origin-to-callback transactions

| Step | Lifecycle stage | Chain | Exact accepted transaction |
|---:|---|---|---|
| 1 | Scheduled close 4, round 8, reason 1 | Base Sepolia | [`0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8`](https://sepolia.basescan.org/tx/0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8) |
| 2 | Close 4 automatic callback request, ordinal 1 | Reactive Lasna | [`0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5`](https://lasna.reactscan.net/tx/0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5) |
| 3 | Close 4 destination acknowledgement; paired settlement | Unichain Sepolia | [`0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73`](https://sepolia.uniscan.xyz/tx/0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73) |
| 4 | Open 5, round 9; parent digest equals close-4 record digest | Base Sepolia | [`0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8`](https://sepolia.basescan.org/tx/0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8) |
| 5 | Open 5 automatic callback request, ordinal 1 | Reactive Lasna | [`0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b`](https://lasna.reactscan.net/tx/0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b) |
| 6 | Open 5 destination acknowledgement; active with zero deficit | Unichain Sepolia | [`0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334`](https://sepolia.uniscan.xyz/tx/0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334) |

The six canonical receipts exclude the two order transactions, preparatory close-3/open-4 transitions, and acknowledgement-reconciliation transactions; those artifacts remain separately retained in the evidence directory.

## Honest limitations and claim boundaries

- This is an **authorized one-pair testnet fixture**, not a live market integration. It is not production-ready and is not a production perpetual, margin system, liquidation engine, oracle, or asset bridge.
- The full loop took **382s, including 376s of operator work**. The **600s local rehearsal envelope** is not a protocol target. No one-second guarantee, end-to-end percentile, latency SLA, or production performance claim is made.
- Acceptance required safe observations, not finality. Both Unichain acknowledgements were **safe, not finalized**, at observation; no finalized claim is made.
- The measured run recorded zero provider debt, but the Lasna coordinator reserve was zero afterward. Further automatic Reactive callbacks require a new reserve top-up. The Unichain callback reserve remained positive.
- The Lasna raw deployment receipt omitted `effectiveGasPrice`; the retained evidence preserves it as `null` rather than inventing a value.
- Public testnet execution and conserved accounting do not prove adoption, demand, or production readiness. No adoption claim is made.
- Manifest verification establishes bundle/manifest consistency, not publisher authenticity. The browser validates configured evidence without re-querying RPC or inferring finality.

## Local run and verification

From the repository root:

```sh
make deps
make test-local
```

`make deps` pins the vendored OpenZeppelin, forge-std, and Reactive Omni dependencies. `make test-local` runs the Foundry build and suite, canonical event-interleaving harness, and receipt-correlation/timing tests without a private key, faucet, or testnet RPC.

Run the read-only evidence console:

```sh
bun install
make ui
bun run trace-server
```

In another terminal from the repository root:

```sh
bun run dev
```

Open `http://127.0.0.1:5173`. For a static production build, run `bun run build`. The local harness has fixed scenario IDs and no keys, signing, arbitrary shell input, or testnet writes. Full commands and targeted gates are in [README.md](README.md#local-verification).

## Demo and video narration

- **Public narrated demo:** https://afterhours-omni.surge.sh/demo/ — **154.246 seconds**, 1920×1080 H.264 at 30 fps with AAC speech, captions and a transcript. Direct MP4: https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4. See the [recording manifest](evidence/demo/recording-manifest-narrated.json).
- **Approved script and capture:** [`VIDEO_SCRIPT.md`](VIDEO_SCRIPT.md). A continuous production-app recording follows the missing debt, partial payment, cleared debt, restored funds, opening request and accepted opening. The measured neural voice sets the cursor, click and scroll timing. Narration is AI-generated.
- **Evidence scope:** The recovery controls show saved local contract-test outcomes. The public six-transaction route shows the earlier November deployment, with a 382-second operator-inclusive observation containing 376 seconds of manual work. The video makes both distinctions explicit.
- **Reproduction and checks:** [`web/scripts/record-narrated-demo.mjs`](web/scripts/record-narrated-demo.mjs), [`render-narrated-demo.py`](web/scripts/render-narrated-demo.py), and [`verify-narrated-demo.py`](web/scripts/verify-narrated-demo.py). Full decode, frame/state checks, word-window audio checks and exact published bytes are retained in `evidence/completion/narrated-demo-20261202/`. The former silent still-frame video remains separately available as `afterhours-demo-updated.mp4`.

## External-links checklist

Public source, the hosted explorer and the narrated video are available. **DoraHacks Build creation and submission are intentionally deferred at the owner’s request.**

- [x] **Public source URL — AVAILABLE.** https://github.com/tommycet/afterhours-reactive-omni
- [x] **Public demo video URL — AVAILABLE / REQUIRED.** https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4 is the **154.246-second** narrated cut; the watch page is https://afterhours-omni.surge.sh/demo/.
- [ ] **DoraHacks BUIDL URL — OWNER STEP.** No Build or submission created. Prepared organizer answers are in `docs/organizer-answers.md`.
- [x] **Hosted application URL — AVAILABLE.** https://afterhours-omni.surge.sh/ is the verified independent production deployment. Surge is the current persistent host; earlier temporary Vercel evidence is historical.
