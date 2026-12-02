# Operator failure runbook

All commands below are reads or local reproductions. Do not put private keys, RPC bearer tokens, or faucet credentials in fixtures, traces, shell history, or committed configuration. Public-chain execution has finality and spending requirements described separately in `docs/deployment.md` and `docs/finality.md`; this runbook supplies no deployment evidence.

## Ledger is paused with a deficit

Symptom: `phase() == PAUSED_INSOLVENT`; margin withdrawal reverts `OutstandingDeficit`; fee withdrawal reverts `InsufficientClaim` while deficit is nonzero.

1. Read `longClaim`, `shortClaim`, `feeClaim`, `totalClaims`, `accountedEscrow`, `outstandingDeficit`, and actual `collateral.balanceOf(book)`. Confirm `totalClaims == accountedEscrow + outstandingDeficit` and stop if it does not.
2. Do not "repair" claims by replaying open/close callbacks, depositing to the winner, or editing a trace. Replays are expected no-ops; cover is an independent payer-funded token transfer.
3. Fund the payer and approve exactly the intended amount. Call `coverDeficit(amount)`, where `0 < amount <= outstandingDeficit`. Partial cover is valid; zero or excess cover reverts `ExcessCoverage`.
4. Verify that all three claims are unchanged, escrow and book token balance rose by the transferred amount, and deficit fell by the same amount. Only zero deficit changes `PAUSED_INSOLVENT` to `CLOSED`.
5. Reproduce locally with `forge test --offline --match-test test_PairedCloseDeficitCoverAndReplay -vvv`.
6. In the current source, ensure the next-open record and prior close ACK are journaled, then repair
   debt and margin. Retain the exact-close `EconomicReadiness` event and verify Reactive accepts its
   latest unconflicted mask-15 revision. Joining those three facts requests the first open once,
   without an owner call. Neither `resumeOpenAfterCoverage(sessionId)` nor generic open
   `retryCallback(transitionKey)` bypasses readiness or conflicts. Both preserve the original payload
   and share an eight-total-request cap; later readiness does not automatically retransmit.
7. Check the actual destination ACK. A stale ready observation can race withdrawal or cutoff expiry;
   an emitted request is not an active session. Historical positive-deficit close ACKs remain positive
   after coverage and cannot substitute for readiness. The November public deployment used the older
   owner-assisted path; it does not prove this extension. See [recovery semantics](recovery-mechanism.md)
   and [completion verification](../evidence/completion/verification.md).

## A valid callback is rejected

- `NotCallbackProxy`: the caller is not the immutable configured proxy. Check the actual caller and deployed config; do not route around the check with an EOA signature.
- `NotCoordinator`: the receiver argument differs from the bound coordinator. Confirm coordinator binding before building a new envelope.
- `InvalidDigest`: recompute all digest/key fields. Chain ID, book, coordinator, origin chain, origin emitter, instrument and the complete payload all matter. Never replace origin provenance with the current sender.
- `InvalidSession`, `InvalidCutoff`, `FutureEvidence`, or `InvalidTransition`: inspect current session/round, basis, cutoff and close reason together. A scheduled close cannot carry a pre-cutoff effective time; an unscheduled close cannot carry one at/after cutoff. Next open must be later than the prior close and must be deficit-free with both minimum margins available.
- `TransitionConflict`: the same semantic action arrived under a different key. Halt automated retries and compare both full payloads and origin evidence; retrying the same key is safe, substituting a new key is not a recovery procedure.

For a duplicate key with identical payload, expect `Acknowledgement.replayed == true` and no ledger, token-balance, session/round, basis, cutoff or last-transition change. Exercise this with `--match-test Replay` inside `test/invariant/SessionBookInvariants.t.sol` through the Foundry command shown in `docs/reproducibility.md`.

## An order is rejected

Read current `phase`, `orderCutoff`, `currentSession`, `currentRound`, `entryBasis` and both minimum claims. Require the exact fixed party as `msg.sender`; long signs only `SIDE_LONG`, short only `SIDE_SHORT`. Verify `block.chainid`, book, canonical instrument, exact position size, nonce, cutoff expiry and EIP-712 signature. Long limits are at least basis; short limits are at most basis and both must be positive and within `MAX_PRICE`. `PairAlreadyFilled` means that side's slot is occupied; do not increment the round locally to evict it. `NonceUsed` needs a fresh nonce, not a replay of a previously accepted order.

At cutoff, freeze only when `block.timestamp >= orderCutoff`. An unpaired recorded order is tombstoned and only its fixed party can recover up to `unmatchedRecoverable(slot, party)`, still subject to zero deficit. A valid pair remains intact for close.

## Token transfer or claim withdrawal fails

Check owner, balance and allowance of the actual collateral payer. `TokenDeltaMismatch` means the received amount differed from the requested amount; do not weaken the balance-delta check for a fee-on-transfer token. `InsufficientClaim` means amount zero, a claim below amount, or the fee recipient withdrawing while deficit is nonzero. `InvalidPhase` is separate from insufficiency: ordinary margin withdrawal requires `CLOSED` or `UNOPENED`, except bounded cutoff recovery; fees cannot be withdrawn while `ACTIVE` or `CUTOFF`.

After every successful recovery compare pre/post claim, escrow and token balances. A console status or a transaction-shaped trace is not confirmation. If `B < accountedEscrow`, stop withdrawals and treat the ledger as underbacked even if an RPC read still succeeds.

## Owner declares divergence or evidence sources disagree

`declareDiverged(nonzeroHash)` is a deployer safety halt, not a settlement or cover operation. Stop normal open/close automation, retain both conflicting payloads and transaction/log provenance, and follow the recovery/finality runbooks. Do not force phase back through an accounting call. Accounting invariants in this directory intentionally do not model that escape path or chain reorganization.

After independent RPC receipts proving the conflict are retained, the deployer may explicitly
`safeCloseAfterDivergence()`. This aborts the epoch at its existing claims and performs no settlement
reversal. It is not a new close acknowledgement: if the original close was unacknowledged, the
coordinator still cannot open a later epoch. Do not override the source journal, mint an ACK, or
silently swap the winning close. Reproduction: `forge test --offline --match-path
test/integration/DivergenceSafeClose.t.sol`.

For an already complete pair after cutoff, both withdrawals must fail while settlement is pending.
Only an unpaired slot may use cutoff recovery. Reproduce with
`forge test --offline --match-path test/integration/PairedCutoffWithdrawal.t.sol`.

For local diagnosis, run the full Foundry suite plus focused Echidna and Slither commands in `docs/reproducibility.md`. Browser E2E needs an installed Playwright Chromium/browser runtime and the configured web server. RPC-backed reads need an operator-supplied endpoint; public writes additionally need a funded signer and chain-appropriate gas. Faucets, if used for a separate live rehearsal, are external network services and must never be represented as existing execution evidence.
