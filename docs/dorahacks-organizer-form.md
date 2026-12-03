# DoraHacks organizer form: Afterhours

Prepared answers only. No submission has been made.

## Build

Afterhours

## Track

Every Second Counts

This matches the existing project materials. The timing answer below includes the operator delay.

## Deployed contract addresses, and which network (Reactive mainnet or Lasna)?

The Reactive coordinator is deployed on Lasna testnet.

Base Sepolia (chain ID 84532)
ReferenceSession:
0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0

Reactive Lasna (chain ID 5318007)
SessionContinuityReactive:
0x47ba1994186C66E5Dc291E0078e40a658baAa875

Unichain Sepolia (chain ID 1301)
SessionBook:
0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5

Unichain Sepolia (chain ID 1301)
MockUSD test collateral:
0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d

These addresses identify the recorded public deployment. The newer immutable-receipt and debt/funding-readiness extensions are verified in the current local contract tests; the older public receipts do not demonstrate deployment of those extensions.

## Transaction hashes showing the full loop, from origin event to callback.

Session 4 close -> session 5 open:

1. Close origin, Base Sepolia:
0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8

2. Close request, Reactive Lasna:
0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5

3. Close callback/acknowledgement, Unichain Sepolia:
0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73

4. Open origin, Base Sepolia:
0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8

5. Open request, Reactive Lasna:
0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b

6. Open callback/acknowledgement, Unichain Sepolia:
0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334

Correlated receipts and accounting:
https://github.com/tommycet/afterhours-reactive-omni/blob/main/evidence/live/20261125/paired-cutoff/execution-report.md

## For Every Second Counts: what full-loop latency did you measure, and how?

The full cycle took 382 seconds, from the session 4 close instruction on Base Sepolia to the session 5 open acknowledgement on Unichain Sepolia. This includes 376 seconds of operator work between the close acknowledgement and publication of the next open instruction.

The close leg took 3 seconds; the open leg also took 3 seconds. These are separate segments within the 382-second cycle, not a measured 6-second full loop.

We correlated all six transaction receipts and used their block-header timestamps across Base Sepolia, Reactive Lasna and Unichain Sepolia, at one-second granularity. This was one run using independent chain clocks, not a synchronized benchmark or latency guarantee. The acknowledgements were observed safe, not finalized.

The report's 600-second threshold was a manual-rehearsal budget, not a protocol speed target.

## Was this your first time building with Reactive? Your first smart contract?

PENDING OWNER INPUT: Confirm whether this was your first Reactive project and whether it was your first smart contract project. No personal history has been inferred.

## What was the hardest part of building with Reactive?

The hardest part was keeping a callback request separate from a completed settlement. Messages can arrive twice or out of order, so sending a request cannot be the signal to open the next round.

Repayment adds another trap: the original receipt still needs to show the debt that existed when the round closed. The implementation keeps that receipt fixed and records current debt and funding in a separate update. The destination checks its own balances before reopening.

The current local tests cover different message arrival orders, duplicate and conflicting messages, and funds being withdrawn during recovery.

## How did you hear about the buildathon?

PENDING OWNER INPUT: Enter the actual website, community, person, or channel where you first heard about it.

## Evidence checked

Prepared from docs/organizer-answers.md and evidence/live/20261125/paired-cutoff/execution-report.md. Personal fields remain unfilled pending the user's answers.
