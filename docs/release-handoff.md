# AFTERHOURS release handoff — December 2, 2026

- Source: https://github.com/tommycet/afterhours-reactive-omni
- Application: https://afterhours-omni.surge.sh/
- Updated demo: https://afterhours-omni.surge.sh/demo/afterhours-demo-updated.mp4
- Verification and source hashes: [completion evidence](../evidence/completion/verification.md)
- Prepared organizer responses: [organizer answers](organizer-answers.md)

The updated demo is 163 seconds, 1280×720 H.264. Its complete decode passed, and the published
1,998,822 bytes match SHA-256 `189ed847e8a3ebd33e871fc162a93bec08b1376c37f9e2689369ad08fba3b0d0`.
The application, static trace manifest, trace bundle, mechanism document and video were fetched
back from Surge and compared byte for byte. Video range requests return HTTP 206.

The overview now has an original interactive engineering drawing with five reversible stages.
It distinguishes fixed historical receipts, changing debt/margin, readiness delivery, callback
request and destination acceptance. It is explicitly illustrative, with separate links to the
verified local recordings. Desktop, phone, keyboard and reduced-motion behavior were checked.

The clean source export passed 94 Solidity tests, all nine canonical interleaving scenarios,
14 receipt-correlation/timing tests, 144 frontend tests, TypeScript and the production build.
The production browser suite passed all 13 cases. Parser validation passed 20 tests and deployment
capture validation passed 11. The independent source review's two concrete findings were fixed
and re-reviewed. Retained output records the scope of each check; this is not an external audit.

The public repository exports the current source and retained evidence. `SOURCE-MANIFEST.json`
records every exported input's hash. Wallets, local sessions, dependency checkouts, caches and
unrelated research dumps are excluded. `make deps` and `bun install --frozen-lockfile` restore
the pinned dependencies. The original development checkout and its inherited history are preserved.
The manual self-hosted workflow is retained as `docs/ci/local-verification.yml.example`; the GitHub
credential has no workflow-publication scope, so no hosted workflow or CI badge is implied.

## Before the owner submits

No DoraHacks Build was created or submitted. Complete the personal organizer responses truthfully:
first Reactive/contract experience, actual smart-contract experience, team arrangement and discovery
source. Select the track deliberately; the existing materials target Every Second Counts.

The current public receipts prove the historical deployment. They do not prove deployment of the
latest immutable-receipt/readiness mechanism. The strongest next evidence is a funded fresh public
run of those contracts with a complete origin → request → callback → ACK-return record and an
operator-free latency measurement. The recorded 382-second historical loop includes 376 seconds
of operator work and must not be advertised as a six-second full loop.

A read-only reserve preflight did not meet the configured minimum reserves. No top-up or new chain
deployment was performed in this continuation. The project also has no validated user-demand study;
passing code checks alone does not establish usefulness or a winning probability.
