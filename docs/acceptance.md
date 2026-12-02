# Acceptance map

All vectors operate on the canonical Solidity contracts. Status is what `forge test` proves, not what the design promises. `AUTHORIZED_FIXTURE` labels origin evidence; `LOCAL_ANVIL` is not public testnet delivery or finality. Public-chain evidence is separately gated in `evidence/README.md`.

| Vector | Canonical executable coverage | Expected evidence |
|---|---|---|
| Golden `100 + 100 → 0 + 205`, deficit 5 | `test/SessionMath.t.sol::testGoldenDeficit`, `test/SessionBook.t.sol::testCloseWithDeficitAndCoverage` | Long 205, short 0, backing 200, deficit 5 |
| Partial cover 2, then 3 | `test/SessionBook.t.sol::testCloseWithDeficitAndCoverage` | Claims 205, backing 200→202→205, deficit 5→3→0 |
| Fee conservation | `test/SessionMath.t.sol::testFeeClaimIsConserved`, `test/SessionBook.t.sol::testFeeClaimIsWithdrawableAfterCoverage` | Holding charge is a recorded fee claim |
| Replay/invalid proxy/sender/digest | `test/SessionBook.t.sol::testCallbackGuardsAndReplay` | One economic effect; bad authorization or digest reverts |
| Wrong wrapper/venue/asset | `test/SessionBook.t.sol::testInstrumentSubstitutionRejected`, `test/ReferenceSession.t.sol::testDifferentInstrumentIsRejectedByBook` | No accounting effect |
| Scheduled order cutoff | `test/SessionBook.t.sol::testOrderCutoffBlocksLateOrder` | Late order reverts without origin callback |
| Half-pair expiry | `test/SessionBook.t.sol::testFreezeCutoffTombstonesExactUnmatchedRecovery`, `test/SessionBook.t.sol::testScheduledHalfPairClosesWithoutDebit` | Tombstone + exact remaining withdrawal; no charge |
| Paired-cutoff withdrawal exploit | `test/integration/PairedCutoffWithdrawal.t.sol::testPairedCutoffCannotWithdrawCommittedMargin` | Both complete-pair withdrawals revert; exact matched claims settle and survive replay |
| Stale open / previous close lineage | `test/integration/SequencingHardening.t.sol::testDelayedOpenCannotActivateExpiredSession`, `testCloseBindsNextOpenToNextRound`, `testCloseBindsNextOpenToLastPrice` | Cutoff, round and prior-close-price checks cannot be bypassed |
| Insolvent close then coverage | `test/integration/SequencingHardening.t.sol::testInsolventCloseWithholdsOpenUntilExplicitResume` | No insolvent callback; owner resumes same open after cover and fresh margin |
| Destination divergence safe-close | `test/integration/DivergenceSafeClose.t.sol::testOperatorSafeCloseAbortsWithoutReversingOrResuming` | Principal abort, no reversal, fabricated ACK or automatic next open |
| Early close | `test/ReferenceSession.t.sol::testUnscheduledEarlyClose` | Early boundary differs from scheduled expiry |
| Early open | `test/SessionContinuityReactive.t.sol::testEarlyOpenWithheldUntilCloseAck` | Stored, no callback until close ack |
| Duplicate/conflicting evidence | `test/SessionContinuityReactive.t.sol::testEquivalentOriginRecoveryDoesNotDuplicateCallback`, `test/SessionContinuityReactive.t.sol::testConflictBeforeAckDisputesWithoutAdvancingNextOpen`, `test/SessionContinuityReactive.t.sol::testConflictAfterAckRetainsEffectButWithholdsNextOpen` | Requested, acknowledged and disputed remain distinct |
| Cross-book replay | `test/integration/Interleavings.t.sol::testCrossBookReplayCannotSettleTwice` | Same key and effect domain, never two settlements |
| Margin restoration | `test/SessionBook.t.sol::testUnderMarginedOpenRetry` | Under-margin callback fails; deposit fixes only readiness |
| Finality disclosure | `test/SessionContinuityReactive.t.sol::testAckRetainsSourceProvenance` | Log provenance, not a fabricated finalized label |
| Full adversarial interleaving | `test/integration/Interleavings.t.sol`, `harness/run.ts --all --seed 0xA17E` | JSON traces and deterministic assertions |
| Public three-network execution | `tools/measure.mjs`, `evidence/live-loop.json` | Accepted Base → Lasna callback → Unichain transactions, or explicit live-unverified status |
| Canonical trace manifest integrity | `web/tests/trace-manifest-integrity.test.ts`, `web/src/api/traces.ts::loadTraceLibrary` | Exact source, byte count and SHA-256 verified before JSON parsing; missing/malformed/mismatched manifests or unavailable Web Crypto return no traces |
| Tampered-manifest error recovery | `web/tests/demo.spec.ts::tampered manifest fails closed and keyboard retry restores exact evidence` | Visible alert and readable retry control; keyboard retry restores canonical evidence after interception ends |
