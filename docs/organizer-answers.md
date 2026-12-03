# Organizer answers — prepared, not submitted

Build: **AFTERHOURS**. No Build was created, selected or submitted by this continuation.
Source: https://github.com/tommycet/afterhours-reactive-omni.
Application: https://afterhours-omni.surge.sh/.
Video: https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4 (154.246 seconds; permanent public delivery verified).
Watch page with captions/transcript: https://afterhours-omni.surge.sh/demo/ . The full public MP4 matches the approved recording hash and supports HTTP 206 seeking.

## Deployed contract addresses, and which network?

The recorded deployment uses Reactive **Lasna testnet**, with Base Sepolia as origin and Unichain
Sepolia as destination:

- Base Sepolia (84532), ReferenceSession: `0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0`
- Reactive Lasna (5318007), SessionContinuityReactive: `0x47ba1994186C66E5Dc291E0078e40a658baAa875`
- Unichain Sepolia (1301), SessionBook: `0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5`
- Unichain Sepolia (1301), MockUSD: `0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d`

These addresses identify the historical public deployment. The immutable-receipt and economic-readiness
extensions are verified against current local Solidity source; these historical transactions are not
claimed as public execution of those extensions. Manifest: `config/deployments.20261123.json`.

## Transaction hashes showing the full loop, from origin event to callback

Accepted scheduled close 4 → open 5:

1. Base close origin: `0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8`
2. Lasna automatic close callback request: `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5`
3. Unichain close callback/acknowledgement: `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73`
4. Base next-open origin: `0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8`
5. Lasna automatic open callback request: `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b`
6. Unichain open callback/acknowledgement: `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334`

Explorer links and separately retained ACK-return receipts are in `SUBMISSION.md` and the application.

## For Every Second Counts: what full-loop latency did you measure, and how?

The recorded close-4 origin → open-5 destination acknowledgement interval was **382 seconds**,
including **376 seconds of operator work** between the close acknowledgement and the next-open
origin. The close origin → destination acknowledgement segment was 3 seconds, and the open
origin → destination acknowledgement segment was 3 seconds. These segments must not be presented
as a single 6-second observed full loop.

Measurements use the exact correlated public receipts and their independent-chain block-header
timestamps, at one-second granularity. The 600-second threshold was a declared manual-rehearsal
envelope, not a protocol latency target. One recorded trial does not establish p50/p95, a latency
SLA or a keeper comparison. Accepted ACKs were observed safe, not finalized.

Source: `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json` and
`evidence/live/20261125/paired-cutoff/execution-report.md`.

## Was this your first time building with Reactive? Your first smart contract?

**Owner input required.** Personal history cannot be inferred from the repository or AI-assisted work.

## What was the hardest part of building with Reactive?

Keeping source events, callback requests, actual destination effects and return acknowledgements
separate under replay and out-of-order delivery. The financial wrinkle is that a close acknowledgement
must preserve its original deficit even after coverage: changing history would make recovery depend
on which replay arrives first. The current source therefore joins that immutable close result with
a separate versioned, close-bound economic-readiness observation. It preserves request limits while
the destination independently rechecks live solvency, margin and cutoff before activation.

The current local tests cover all six orders of the close-ACK/open/readiness join, conflicting and
stale evidence, withdrawal races, historical receipt replay and bounded recovery requests.

## How did you hear about the buildathon?

**Owner input required.** Use the actual discovery source.

## Which track are you most interested in?

The existing project materials target **Every Second Counts**. Its current strongest evidence is
financial sequencing and recovery correctness. Before choosing that track, assess the disclosed
operator-inclusive timing against its low-latency emphasis. **Set It and Forget It** is the
alternative automation/usefulness track; choose it only if its personal-purpose brief matches your
actual use. No track selection was changed here. AI wrote code but is not part of the running
system, so **Reactive Meets AI** is not supported by the implementation.

## How much experience do you have with smart contracts?

**Owner input required.** Describe actual experience; passing tests do not establish personal tenure.

## Are you building solo, with a team, or looking for teammates?

**Owner input required.** Use the actual team arrangement; AI coding tools are not invented teammates.

## Before your later submission

Use real final URLs and the selected track, answer the personal-history fields, and keep the current
source/local-evidence versus historical-public-deployment distinction in the Build description.
No form was submitted and no organizer message was sent.
