# AFTERHOURS release handoff — December 2, 2026

- Source: https://github.com/tommycet/afterhours-reactive-omni
- Application: https://afterhours-omni.surge.sh/
- Narrated watch page: https://afterhours-omni.surge.sh/demo/
- Permanent MP4: https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4
- Permanent delivery: published and independently byte-verified December 2; video ranges return HTTP 206.
- Verification and source hashes: [completion evidence](../evidence/completion/verification.md)
- Earlier judging audit: [fresh results and release gaps](judging-audit-2026-12-02.md)
- Latest submission readiness: [release status and owner inputs](submission-ready-2026-12-02.md)
- Integrator guide: [interfaces, adaptation and reproducible checks](integrator-guide.md)
- Prepared organizer responses: [organizer answers](organizer-answers.md)

The approved narrated demo is 154.246 seconds, 1920×1080 H.264 at 30 fps with AAC speech. It is a continuous production-app capture with measured speech cues, real cursor movement, scrolling and clicks. English captions are burned into the MP4 and provided as VTT/SRT; the local watch page also links a transcript. Narration is AI-generated with a generic voice.

The approved 10,254,390 bytes have SHA-256 `fe5da0d7771318eb0521f7bd9de5bd4ef1236bb2a582e68c2a2c6c64f0e3668a`, matching the recording manifest and verified permanent public download. Full decoding, decoded-frame comparisons, exact recovery-state checks and audio timing/levels are recorded in `evidence/completion/narrated-demo-20261202/`. This corrects the earlier handoff's mismatched duration, size and hash. The earlier 163-second silent still-frame cut is preserved separately.
The overview now has an original interactive engineering drawing with five reversible stages.
It distinguishes fixed historical receipts, changing debt/margin, readiness delivery, callback
request and destination acceptance. It is explicitly illustrative, with separate links to the
verified local recordings. Desktop, phone, keyboard and reduced-motion behavior were checked.

The clean source export passed 94 Solidity tests, all nine canonical interleaving scenarios,
14 receipt-correlation/timing tests, 144 frontend tests, TypeScript and the production build.
The production browser suite passed all 13 cases. Parser validation passed 20 tests and deployment
capture validation passed 11. The independent source review's two concrete findings were fixed
and re-reviewed. Retained output records the scope of each check; this is not an external audit.

The reviewed source release `263878882fb61b0b7ef662c9c6254aa33a57e592` was published on
December 3 and independently downloaded without authentication. All 599 entries in its
`SOURCE-MANIFEST.json` matched, including the current frontend, narrated media, integrator guide
and cited evidence. The publication receipt and final Standards/SPEC reviews are linked in the
latest submission-readiness record; those records are subsequent release metadata. Publication
of the source does not establish deployment of its newer recovery mechanism. Wallets, local sessions, dependency checkouts, caches and
unrelated research dumps are excluded. `make deps` and `bun install --frozen-lockfile` restore
the pinned dependencies. The original development checkout and its inherited history are preserved.
The manual self-hosted workflow is retained as `docs/ci/local-verification.yml.example`;
no hosted workflow run or CI badge is implied.

## Before the owner submits

No DoraHacks Build was created or submitted by this continuation. The owner reports that Afterhours
is available in the Build selector; no submitted-entry confirmation has been observed. Complete the personal organizer responses truthfully:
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

## Plain-language update

The overview, diagram, recovery examples, guided replay and past-round summaries now use everyday language. Exact contract actions and original records remain available in technical details. The 163-second recording was refreshed to match. See `evidence/completion/plain-language-20261202/` for the copy review, unchanged evidence hashes and frontend checks.
