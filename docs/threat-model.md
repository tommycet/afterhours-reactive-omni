# AFTERHOURS threat model

## Protected accounting

The security object is the destination ledger, not a banner or a UI status. For long, short and fee claims `L`, `S`, `F`, escrow `E`, deficit `D`, and actual collateral balance `B`:

```
totalClaims = L + S + F = E + D
B >= E
```

Deposits move an exact collateral amount into both claims and escrow. Settlement changes claims only for the fixed opposite pair and current session economics. Cover increases `E` and `B` and decreases `D`; it never increases a party or fee claim. Margin and fee withdrawals require zero deficit, reduce exactly one claim and escrow, and transfer the same amount. Callback replay and unmatched-session close preserve claims and escrow. The invariant suite checks these deltas rather than merely asserting configuration constants.

## Trust boundaries and adversaries

- **Long/short:** only the configured addresses may submit their assigned side. The order binds chain ID, book, party, instrument, session, round, exact position size, direction, EIP-712 signed limit, nonce and cutoff. A wrong sender, wrong key, wrong side, reused order hash or context substitution must not create accounting or settlement.
- **Callback/proxy coordinator:** `callbackProxy` is the sole direct callback caller and the bound coordinator is part of every payload digest and transition key. Digest checks bind origin chain/emitter, destination chain/book and instrument. This is replay/integrity control, not independent proof that an origin event was final or even emitted: the configured reactive callback path is trusted for provenance.
- **Reactive ordering and reorganization:** one semantic action cannot move to a different transition key; a processed key is replayable without changing accounting. Origin event presence, ordering, finality and orphaned acknowledgements still require the coordinator/recovery controls and finality evidence outside this ledger invariant.
- **Payers and collateral:** anyone may cover a deficit; this is deliberate. `MockUSD` is a standard exact-delta ERC-20 locally, and `_transferIn` rejects fee-on-transfer/rebasing discrepancies. Direct token donations increase `B` but do not create claims. Reentrancy-sensitive token mutation paths use `ReentrancyGuard` and effects precede transfers.
- **Time and limits:** scheduled close requires evidence at/after cutoff; unscheduled close requires evidence before cutoff. Limits must be positive, bounded, and on the permitted side of entry basis. An operator cannot invent a future timestamp beyond the callback tolerance without rejection. Block timestamps remain consensus inputs, not wall-clock proof.
- **Fees and economic loss:** negative equity is floored at zero before collecting the bounded holding fee. Opposing equity can create a genuine uncovered deficit; accounting then exposes `D` instead of silently reducing a claim. The deficit lock prevents withdrawing already-insufficient backing.
- **Unmatched orders:** cutoff freezes an incomplete pair and records the affected party's recoverable claim. Only exact, same-slot opposite orders are paired. No order submission or callback replay may credit collateral by itself.

## Invariant test surfaces

`test/invariant/AccountingHandler.sol` drives a real `SessionBook` with derived signable parties and itself as deployer/proxy/coordinator. It fuzzes deposits, both withdrawal types, partial/full/excess cover, open, signed valid and corrupted orders, freeze, scheduled/unscheduled close, outsider attempts, and last-open/last-close replay. A paired close is checked against `SessionMath.applyClose`; exact claims, fees, deficit and state are compared rather than tautologically inferred from a constant.

`test/invariant/AccountingInvariant.sol` is dependency-free Echidna instrumentation over the same real contracts. It constructs signatures for two public, known local test keys from each live EIP-712 digest, so the production ECDSA and sender checks still execute. These keys have no value and are never deployment credentials.

## Remaining limits

These harnesses do not call `declareDiverged`, model EVM forks/reorgs, or prove origin-to-reactive observation. Those paths require the recovery/reorg suites and event evidence, not an accounting-only claim. They do not test arbitrary malicious ERC-20 implementations, reactive service compromise, private-key custody, or browser authenticity. Static analysis and fuzzing are bounded bug finders, not proofs of absence of defects. Local `MockSystem`, fixtures, traces and a browser console are not public finality or deployed evidence.
