Current recorded version: [2:34 narrated walkthrough](https://afterhours-omni.surge.sh/demo/). Its approved script, exact capture timing and reproduction commands are in [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md). The older live-presentation notes below remain reference material.

# AFTERHOURS — two-minute demo

## Presenter setup

Use the production build (`bun run build`, then `bun run preview`), starting at `#top`. The published site and old recorded MP4 are separate artifacts: this workspace UI update does not publish or replace either one.

Before presenting, load `#demo` and `#failure-lab`. The public replay validates its canonical evidence; the separate failure lab verifies the Solidity trace bundle’s source, byte length and SHA-256 before parsing. A rejected artifact must show an error, not a substitute walkthrough. Lab controls only select recorded checkpoints; they do not run new transactions.

Keep the close acknowledgement explorer receipt ready in another tab. No wallet, key, signature or new transaction is needed. All assets are testnet-only.

## 0:00–0:15 — Name the failure

“Sending a close request does not mean the trading book has settled. If the next round starts too soon, its balances and trading basis can be wrong. AFTERHOURS makes the next round wait for a confirmed close, cleared deficit and enough margin.”

“This is a one-pair public-testnet prototype with an authorized reference fixture, not a live exchange feed.”

## 0:15–0:45 — Show an early open being held

Open **Failure lab**, choose **Next open arrives too soon**, and move through the recorded actions.
Stop at the early session-2 open evidence: the destination remains in session 1.
Advance through the close acknowledgement and then the actual next-open callback: only then does session 2 become active.

“These are checkpoints exported by the real Solidity tests, not balances calculated by a browser animation. An incoming event, a callback request and a successful settlement are different facts.”

## 0:45–1:15 — Show why acknowledgement alone is not enough

Choose **Only part of the debt is paid**. Jump to the blocked withdrawal, then move to the coverage actions.
“The close leaves five units unpaid. Paying three leaves two. Even paying all five does not reopen the next round: short margin must be restored. This recording preserves its explicit owner-request step; a request is still separate from destination activation.”

Open **Why wait for readiness?** for the current-source extension: the original ACK stays historical;
an exact-close readiness revision joins the close ACK and next-open record to schedule the first
request automatically. Owner resume and open retry cannot bypass readiness. Use the linked mechanism
document and completion evidence for its local tests, not the old public receipts.

Keep the accounting panel visible:

```text
longClaim + shortClaim + feeClaim = accountedEscrow + outstandingDeficit
```

“The winner’s claim is not invented or erased to make the numbers look solvent. The debt stays explicit. This is the financial-session rule we are demonstrating, not a new messaging primitive.”

## 1:15–1:40 — Connect the tests to public execution

Open **Inspect six receipts and accounting**. Show the close-4 acknowledgement and the open-5 acknowledgement.

“The separate public route has six real transactions across Base Sepolia, Reactive Lasna and Unichain Sepolia. The requests are not the acknowledgements. Its settled book has 50 MockUSD per side, 100 escrow and no deficit.”

“The origin records the exact parent close, and the evidence verifier checks that link. The destination checks session, round, prior-close basis, solvency and margin; it does not compare parent-digest bytes.”

## 1:40–2:00 — State the contribution and limits

“IBC and existing settlement projects already use acknowledgements; Tidewater already uses readiness triggers. We compose immutable close history with separate current readiness and a bounded next-session request. A durable keeper could implement the workflow; Reactive hosts its journal on-chain.”

“The public loop was 382 seconds, including 376 seconds of operator work. That is not a speed advantage. Its destination acknowledgements were safe, not finalized, at the post-run observation. We do not claim production readiness or validated adoption.”

For questions, use the remaining lab cases: failed margin callbacks, contradictory closes and duplicate old closes. Scheduled cutoffs are local; an unscheduled external close still has a delivery window.

The local order builder is optional follow-up: it constructs/copies EIP-712 typed data only and does not sign, submit or execute.

## Receipt reference

| Stage | Chain | Transaction |
|---|---|---|
| Close 4 origin | Base Sepolia | `0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8` |
| Close request | Reactive Lasna | `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5` |
| Close acknowledgement | Unichain Sepolia | `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73` |
| Open 5 origin | Base Sepolia | `0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8` |
| Open request | Reactive Lasna | `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b` |
| Open acknowledgement | Unichain Sepolia | `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334` |

Canonical evidence: `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json` and `execution-report.md` beside it. The browser validates an operator-provided artifact; it does not query current RPC, authenticate the publisher cryptographically, or infer finality.

The historical close-1/open-2 route remains separate: 898s against a 120s budget, failed. Do not swap that budget with the accepted close-4/open-5 route’s 600s envelope.
## Updated local video artifact

The local recorder produces `web/public/demo/afterhours-demo-updated.mp4` and `evidence/demo/recording-manifest-updated.json`, preserving the earlier published MP4. It is a captioned still-frame walkthrough of the real production UI, without audio or new transactions. The timeline includes early-open held/released and partial-debt/margin/recovery checkpoints from the separate Solidity failure lab, all four public replay stages and the validated ACK-return disclosure. The timing/finality explanation has its own frame. This is not a screen recording of new chain execution.

Reproduce after review:

```sh
bun run build
node web/scripts/record-demo.mjs --keep-frames
```

Order inclusion/pairing claims come from the separately linked operator pairing result/execution report; do not call them independently verified by the six-receipt envelope. ACK-return supplement validation checks a pinned raw artifact hash and exact canonical callback/event correlation. Neither browser validation authenticates the publisher or refreshes RPC observations.

Current source/test semantics: [recovery mechanism](docs/recovery-mechanism.md). Fresh release checks: [completion verification](evidence/completion/verification.md). The updated recording remains local until its actual public bytes are verified.
