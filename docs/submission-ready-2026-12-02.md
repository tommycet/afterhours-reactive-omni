# AFTERHOURS submission readiness — December 2, finalized December 3, 2026

## Release state

The current frontend and approved narrated demo are permanently published. Independent public downloads match the local release, all 13 browser cases pass against the hosted site, and Chromium can seek and play the video on desktop and phone viewports. The temporary tunnel is no longer the submission link.

| Item | Link / status |
|---|---|
| Application | https://afterhours-omni.surge.sh/ |
| Narrated watch page | https://afterhours-omni.surge.sh/demo/ |
| Direct video for DoraHacks | https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4 |
| Public source | https://github.com/tommycet/afterhours-reactive-omni — reviewed commit `263878882fb61b0b7ef662c9c6254aa33a57e592` published and anonymously verified December 3 |
| Integrator guide | [Existing interfaces, adaptation points and reproducible tests](integrator-guide.md) |
| Build-form copy | [Prepared values and permanent video link](dorahacks-build-form.md) |
| Organizer-form copy | [Deployment/transaction/timing answers within field limits](dorahacks-organizer-form.md) |

The approved video is **154.246 seconds**, 1920×1080 H.264/AAC, 10,254,390 bytes. SHA-256: `fe5da0d7771318eb0521f7bd9de5bd4ef1236bb2a582e68c2a2c6c64f0e3668a`. Captions, poster and transcript are also publicly delivered. Narration is disclosed as AI-generated.

Delivery evidence: [public byte verification](../evidence/completion/submission-ready-20261202/permanent-public-verification.json), [13 hosted browser tests](../evidence/completion/submission-ready-20261202/public-browser-tests.log), and [desktop/phone video seeking and playback](../evidence/completion/submission-ready-20261202/permanent-playback.json).

## What the entry can substantiate

The recorded November deployment satisfies the historical execution requirement: the six forward receipts and two returning acknowledgements were freshly verified, including exact events and canonical blocks. The coordinator performs real persistent sequencing and acknowledgement work. The [earlier judging audit](judging-audit-2026-12-02.md) retains the complete method and scope.

Current immutable settlement receipts and close-bound debt/margin readiness are covered by source and local tests. The older public transactions do not prove these extensions were deployed. The video and integrator guide preserve that distinction.

The existing full-loop measurement remains **382 seconds including 376 seconds of operator work**. The separate 3-second close and open legs are not a measured 6-second full cycle. This release does not invent a faster observation, a percentile benchmark or a new finality claim.

The intended user is a protocol engineer evaluating a session-based financial workflow across chains. The guide walks through the actual 5-token shortfall, partial repayment, debt clearance, missing short margin, readiness request and destination acceptance. First-party protocol material supports the general delivery/funding/recovery concerns; it does not establish AFTERHOURS adoption or demand. No external interview or user feedback was fabricated.

## Fresh recovery-run preparation and remaining dependency

A current-source public preflight was completed without sending a transaction. It confirms that the old contracts lack the new readiness interfaces and that a fresh deployment and separate positive-deficit evidence verification are needed. Historical callback-gas settings must not simply be copied into a new deployment. See [the source-exact preflight](../evidence/completion/submission-ready-20261202/recovery-preflight.md).

The observed Lasna signer has 0.023956899994039569 test REACT, while the current coordinator creation estimate is 0.3747968 before configuration and reserves. Official faucet research found a feasible funding route from the project's observed Base Sepolia balance: a 0.02 test-ETH request would yield 2 lREACT at the observed rate, subject to actual successful transport. [The funding procedure and live limits](../evidence/completion/submission-ready-20261202/faucet-options.md) distinguish read-only simulations from real payout.

**The next live write is blocked on a configured project signer.** The current environment has no usable noninteractive Foundry signing configuration for the existing primary/short accounts. No faucet request, deployment, funding transaction or new public recovery result has been generated. The owner was asked to configure signing locally; raw private keys and passwords are not needed in the submission packet or chat.

For the intended new recovery experiment, the old zero-deficit `measure.mjs` acceptance path must remain unchanged. A separate or explicitly versioned verifier needs to preserve the immutable positive-deficit ACK and correlate repair/readiness events with the next request and accepted destination callback. Until both execution and verification are complete, the entry uses the honestly scoped historical public route and the locally tested recovery demonstration.

## Verification scope

- The prior current-source audit passed 94 contract tests, 144 frontend tests, 13 local-production browser tests, 34 receipt/timing/parser tests, 11 capture tests, typecheck and build. Its exact source snapshot and logs are retained; this release does not relabel them as a new deployment.
- This continuation passed all 13 tests against the actual permanently hosted application, verified all same-origin entry/CSS/JS/video/caption/transcript bytes, HTTP 206 ranges, and desktop/phone video playback.
- The integrator-guide checks freshly passed 28 focused Solidity tests and 20 parser tests without changing the contract sources.
- Organizer transaction and latency answers independently fit their limits at 832 and 843 characters, including line breaks.

No runtime contract or frontend logic was changed in this release; publication, documentation, evidence packaging and the integrator guide were updated. The reviewed source commit was pushed and independently downloaded without authentication on December 3. All 599 source-manifest entries matched; see the [publication receipt](../evidence/completion/submission-ready-20261202/source-publication.json). This status record and the final review reports are subsequent release metadata.

## Final independent review

The same pinned Matt Pocock code-review skill was applied in two independent axes against the prior public commit. Standards: **zero outstanding findings** after restoring the cited evidence and guide link. SPEC: **zero outstanding findings** after those corrections and the video-duration correction. These reviews cover the release source and documentation; they do not certify new on-chain recovery execution.

Retained reports: [Standards](../evidence/completion/submission-ready-20261202/final-standards-review.md), [SPEC](../evidence/completion/submission-ready-20261202/final-spec-review.md), and [packet checks](../evidence/completion/submission-ready-20261202/final-packet-checks.json). The permanent app, watch page and MP4 [still responded HTTP 200 on December 3](../evidence/completion/submission-ready-20261202/permanent-link-recheck.json).

## Owner's final form steps

Use Afterhours and the existing Every Second Counts track choice. Paste the prepared technical answers and the permanent video URL above. Personal Reactive/smart-contract experience, discovery source, actual team membership and contact details must come from the owner. No final DoraHacks submit action or submitted-entry confirmation has been performed by this agent.

The official deadline is **December 5, 2026 at 20:00 UTC**. The earlier audit records the first-party requirements and access limitations. Meeting the evidence gate does not guarantee an organizer score or a win.
