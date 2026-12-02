# AFTERHOURS protocol boundary

AFTERHOURS is an authorized-fixture proof, not a production derivatives exchange, oracle, bridge, or final tokenized-equity feed.

## Units and identity

- `PRICE_SCALE = 1e18`; position size is scaled by the same factor. Raw quote prices are signed integer quote units per whole contract. A one-contract move from `100` to `205` gives PnL `+105` for the long and `-105` for the short.
- `InstrumentKey` is `keccak256(abi.encode(venue, marketId, issuerOrWrapperId, underlyingId, settlementAssetId))`. Ticker text is not identity. A book has exactly one immutable instrument, origin, coordinator, callback proxy, collateral token, participant pair, position size and minimum session margin.
- Orders are EIP-712 signed over chain ID, book, party, instrument, session, round, exact size, side, limit, nonce and expiry. A long limit is a maximum entry basis; a short limit is a minimum entry basis. Only the configured parties and opposite exact sizes can form a session pair.

## Canonical evidence and callback digests

An origin `SessionRecord` contains `Payload`, parent digest and record digest. The payload contains instrument, session, round, action kind, price, basis, effective UTC time, order cutoff and close reason. Close and open records cannot share a semantic action key. Semantic replay has a distinct evidence identity but the same economic digest.

`payloadDigest = keccak256(abi.encode(PAYLOAD_DOMAIN, destinationChainId, book, coordinator, payload))`.

`transitionKey = keccak256(abi.encode(TRANSITION_DOMAIN, reactiveChainId, coordinator, originChainId, originEmitter, destinationChainId, book, payloadDigest))`.

Both Reactive coordinator and destination independently derive these values. `actionKey` additionally commits to origin chain/emitter, destination chain/book, instrument, session, round and action kind. The destination recomputes the digest; it does not trust the coordinator's claims.

Callbacks call `onClose(address,bytes)` or `onOpen(address,bytes)`. The first ABI argument is an `address(0)` placeholder so Omni can inject the requesting Reactive contract. The destination checks both `msg.sender == callbackProxy` and the injected address. These signatures use Omni's current `requestCallbackV_1_0` configuration and `LogRecord` derivation.

## Accounting

The pair's provisional equity is each party's claim plus or minus the same signed PnL. `size * (close - basis) / PRICE_SCALE` is rounded toward zero using unsigned magnitudes; the short receives exact negation of long PnL, eliminating asymmetric rounding. A positive equity is clipped by its per-party holding charge `H`: the charge moves to `feeClaim`, never disappears or is burned. Negative equity gives that party a zero claim and an explicit deficit.

Invariant after every successful mutation:

`longClaim + shortClaim + feeClaim == accountedEscrow + outstandingDeficit`.

`collateral.balanceOf(book) >= accountedEscrow`.

`accountedEscrow` changes only through exact-delta token transfers. Direct donations remain unaccounted. Partial/full deficit coverage increases backing and decreases deficit without increasing any claim. All withdrawals are blocked while deficit is nonzero. Settlement is atomic per destination call; no untrusted final amounts or second settlement loop are accepted.

## Admission and continuation

`UNOPENED → ACTIVE → CUTOFF → CLOSED` is the normal session path; `PAUSED_INSOLVENT`, `DISPUTED` and `DIVERGED` are explicit alternatives. Once local `orderCutoff` passes, old-session order admission fails even before a callback arrives. If only one valid order exists, `freezeCutoff` tombstones that half-formed epoch. A late counter-signature cannot fund it. Withdrawal of the remaining signer’s claim is possible after the boundary; evidence history is retained.

Close computes PnL only from native basis and reference close. If no complete pair exists, no PnL or holding fee applies. Solvent close emits an acknowledgement. Reopening becomes possible only after that acknowledgement is delivered to Reactive, then through the open callback and successful on-chain margin/intent checks. Both claims must contain fresh minimum margin; deficit coverage alone is not margin. An under-margined open reverts and can be retried with the exact original request after replenishment.

## Recovery and confidence limits

Authorization alone does not promise delivery. Reactive and callback gas/debt are separate. Retry uses the already stored, undisputed callback payload. Destination idempotency guarantees at-most-once economics even if a callback is delivered again.

Reactive journals authorized evidence, callback request and acknowledgement independently. A conflicting payload marks the original transition disputed. A late acknowledgement still records actual effect but no unattended open advances. Destination acknowledgement is not finality: `LogRecord` provenance (emitter, transaction hash, source block hash/number and log index) is shown separately from `latest`, `safe`, or `finalized` RPC labels. Canonical-state disagreement is `DIVERGED` and requires operator reconciliation.
