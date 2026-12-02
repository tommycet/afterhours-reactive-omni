# SessionBaton Implementation Plan

> **Archived exploratory plan — do not execute.** Superseded after independent review by `2026-11-20-afterhours.md`, which corrects deficit double-counting, callback-loss admission, collateral readiness, and acknowledgement provenance. The replacement governs.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Reactive session-transition primitive that stops stale-epoch orders and settles exact matched-pair collateral when a reference session closes, then opens the next epoch only after the matching reference open and destination acknowledgement.

**Architecture:** A prototype reference emitter on Base Sepolia publishes authenticated close/open/recovery logs; a `SessionBatonReactive` contract on Lasna journals them under exact subscription fingerprints, buffers early opens, and requests consequential callbacks; `SessionBook` on Unichain Sepolia executes close/freeze/settle and open/new-basis transitions with dual sender authentication, idempotent transition keys, and acknowledgement events that gate the next Reactive decision.

**Tech Stack:** Solidity 0.8.29, Foundry, Reactive Omni (`AbstractReactive`, `requestCallbackV_1_0`), existing Omni destination callback base, OpenZeppelin `mulDiv`, ERC-20 test token, single read-only HTML file.

**Spec:** `selection/confirmed.md` (confirmed and grilled SessionBaton concept; include this file in every implementing worker's context).

## Global Constraints

- Toolchain: Solidity `0.8.29` + Foundry only; no other framework, no Cron anywhere in core logic.
- Chains: origin Base Sepolia `84532`, Reactive Lasna `5318007`, destination Unichain Sepolia `1301`.
- One matched pair only: signed sizes `+N` and `-N`, `N > 0`; single `bytes32 marketId` per book.
- Rate `r`: immutable WAD per hour, `0 < r <= 1e15`, set only at deployment; `0` or negative reverts in constructors, never in `react()`.
- Math: `elapsedSeconds = closedAt - openedAt`; `holdingWad = Math.mulDiv(N * closePrice, r * elapsedSeconds, 3600 * 1e18)`. Both grouped factors and the exact product fit under the bounds; this performs exactly one final floor division with OpenZeppelin's full-precision `mulDiv`.
- Bounds: `MAX_DURATION_SECONDS = 86_400`, `MAX_RATE_WAD = 1e15`, `MAX_PRICE = 1e24`, `MAX_SIZE = 1e24`. At these bounds, the full numerator is below `2^256`; check the final product before division.
- Escrow is a real 18-decimal test ERC-20; no fee-on-transfer tokens.
- Reactive entry points guarded by `onlySystem`; subscription filters use equality only on `chainId`/emitter/`topic0`–`topic3`, no wildcards.
- Destination callbacks: requested payload's first argument is `address(0)`; handler enforces `onlyServiceProvider` (Omni proxy) and `onlyCallbackSender` (injected Reactive address).
- `evidenceKey = hash(originChainId, emitter, topic0, originTxHash, logIndex)`; `transitionKey = hash(originChainId, emitter, destBook, marketId, sessionId, callbackKind)`; `payloadHash = keccak256(abi.encode(destChainId, destBook, transitionKey, economic arguments excluding placeholder and payloadHash))`. The destination derives and checks the same hash; the callback encoded with that hash cannot itself be the hashed preimage.
- `getCallbacks` output is inspection evidence only; no callback request is an acknowledgement — only `SessionCloseSettled`/`SessionOpenApplied`/`DeficitCovered` are.
- No private keys in files, no production oracle or production-deployment claims, no fabricated results or timings.

## Review Focus

1. Underfunded close reserve leaves destination unfrozen — expected: stale `submitOrder(oldSessionId)` still rejected or state explicitly `CLOSE_PENDING`, never silently active. Test in Task 4 (`test_closeEpoch_underfundedReserve_rejectsStaleOrders`).
2. Bounds/overflow near `MAX_PRICE`/`MAX_SIZE`/`MAX_DURATION_SECONDS` — expected: exact floor result, no revert, no precision collapse. Test in Task 1 (`test_holdingWad_maxBounds_exact`, fuzz `test_holdingWad_conservesPair`).
3. Open delivered before close acknowledgement at destination — expected: visible revert, zero state change, safe closed book. Test in Task 4 (`test_openEpoch_beforeCloseAck_reverts`).
4. `solvent=false` close acknowledgement — expected: no open requested; `DeficitCovered` unblocks exactly that branch. Test in Task 3 (`test insolventAck_deficitCovered_requestsOpen`).
5. Withdrawal or second debit in `PAUSED_INSOLVENT` — expected: revert; coverage only via `coverDeficit`. Test in Task 4 (`test_withdraw_whileInsolvent_reverts`).

## Project Structure

```
src/shared/SessionTypes.sol      enums, structs, evidenceKey/transitionKey, bounds
src/shared/FundingMath.sol       holdingWad + pair settlement (pure)
src/origin/ReferenceSession.sol  Base Sepolia prototype emitter + recovery re-emits
src/reactive/SessionBatonReactive.sol  Lasna journal, subscriptions, decisions, callbacks
src/destination/SessionBook.sol Unichain book: escrow, close/open, solvency, acks
test/shared/  test/origin/  test/reactive/  test/destination/  test/integration/
script/Deploy.s.sol  script/CaptureEvidence.s.sol  script/Measure.s.sol
evidence/     ui/index.html      README.md
```

---

### Task 1: Shared Types, Keys, and Funding Math

**Files:**
- Create: `src/shared/SessionTypes.sol`
- Create: `src/shared/FundingMath.sol`
- Test: `test/shared/FundingMath.t.sol`

**Interfaces:**
- Consumes: nothing.
- Produces: `enum CallbackKind { CLOSE, OPEN }`; `enum TransitionState { UNREQUESTED, REQUESTED, ACKNOWLEDGED, QUARANTINED }`; `enum EpochPhase { NONE, ACTIVE, CLOSE_PENDING, CLOSED, PAUSED_INSOLVENT }`; `struct SessionClose { uint64 sessionId; uint80 roundId; uint256 referencePrice; uint64 openedAt; uint64 closedAt; }`; `struct SessionOpen { uint64 sessionId; uint80 roundId; uint256 referencePrice; uint64 openedAt; uint80 previousCloseRoundId; }`; `function evidenceKey(uint256 originChainId, address emitter, bytes32 topic0, uint256 originTxHash, uint256 logIndex) pure returns (bytes32)`; `function transitionKey(bytes32 domain, bytes32 marketId, uint64 sessionId, CallbackKind kind) pure returns (bytes32)`; `function holdingWad(uint256 n, uint256 closePrice, uint256 rateWadPerHour, uint64 openedAt, uint64 closedAt) pure returns (uint256)`; `function settlePair(uint256 collateralLong, uint256 collateralShort, uint256 n, uint256 entryBasis, uint256 closePrice, uint256 holding, out uint256 outLong, out uint256 outShort, out uint256 deficit) pure`.

- [ ] **Step 1: Write the failing tests**

```solidity
function test_holdingWad_exactFormula() public pure {
    // n=1e18, price=105, r=1e15, elapsed=3600s -> 1.05e17
    assertEq(FundingMath.holdingWad(1e18, 105, 1e15, 1000, 4600), 105000000000000000);
}
function test_holdingWad_zeroElapsedAndZeroPrice() public pure {
    assertEq(FundingMath.holdingWad(1e18, 105, 1e15, 1000, 1000), 0);
    assertEq(FundingMath.holdingWad(1e18, 0, 1e15, 1000, 4600), 0);
}
function test_holdingWad_subUnitRoundsDownOnce() public pure {
    assertEq(FundingMath.holdingWad(1, 1, 1, 1000, 4600), 0);
}
function test_keys_differAndAreStable() public pure {
    assertTrue(SessionTypes.evidenceKey(84532, address(1), bytes32(0), 11, 2)
        != SessionTypes.transitionKey(bytes32("m"), 7, CallbackKind.CLOSE));
}
function test_settlePair_conservesAndDeficitsExact() public pure {
    // long +5e18 mark PnL - 1e18 holding -> 104e18; short 96e18
    (uint256 a, uint256 b, uint256 d) = FundingMath.settlePair(100e18,100e18,1e18,100,105,1e18);
    assertEq(d,0); assertEq(a,104e18); assertEq(b,96e18); assertEq(a+b+d,200e18);
}
function test_settlePair_insolvent_retainsExactDeficit() public pure {
    // long loses 5e18 PnL plus 1e18 holding; positive short equity is a claim until deficit is covered
    (uint256 a,uint256 b,uint256 d) = FundingMath.settlePair(1e18,199e18,1e18,105,100,1e18);
    assertEq(a,0); assertEq(b,205e18); assertEq(d,5e18); assertEq(a+b-d,200e18);
}
function test_holdingWad_maxBounds_exact() public pure {
    assertEq(FundingMath.holdingWad(1e24,1e24,1e15,0,86_400),24_000e42);
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/shared/FundingMath.t.sol -v`
Expected: FAIL with "Source not found" / `FundingMath` undefined.

- [ ] **Step 3: Implement the pure library**

Define the enums, structs, bounds constants, and both key functions using `abi.encode(...)`; `domain = keccak256(abi.encode(originChainId, emitter, destBook))`. In `FundingMath.holdingWad`, reject `closedAt < openedAt`, elapsed > bound, rate outside bounds, price > bound, and `n == 0 || n > MAX_SIZE`. Compute `elapsed = closedAt - openedAt`, then exactly `Math.mulDiv(n * closePrice, rateWadPerHour * elapsed, 3600 * 1e18)`. `settlePair` computes signed price delta `n * (int256(closePrice) - int256(entryBasis))`, long adjustment `priceDelta - int256(holding)`, and short adjustment `-priceDelta + int256(holding)`. Apply both adjustments, clamp only negative equity to zero, and return its exact magnitude as `deficit` with the losing side's identity encoded by the caller; do not cap positive accounting equity. The profitable party's claim becomes fully withdrawable only after real ERC-20 deficit coverage. Conservation is `outLong + outShort - deficit = initial deposits`; after coverage it is `collateral = deposits + coveredDeficit`. Never mint tokens or erase liabilities.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/shared/FundingMath.t.sol -v`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/shared test/shared && git commit -m "feat: shared session types, keys, and funding math"
```

### Task 2: Origin `ReferenceSession` Emitter

**Files:**
- Create: `src/origin/ReferenceSession.sol`
- Test: `test/origin/ReferenceSession.t.sol`

**Interfaces:**
- Consumes: nothing yet (events defined here are consumed by Task 3's topic constants).
- Produces: events `SessionOpened(bytes32 indexed marketId, uint64 indexed sessionId, uint80 indexed roundId, uint256 referencePrice, uint64 openedAt, uint80 previousCloseRoundId)`; `SessionClosed(bytes32 indexed marketId, uint64 indexed sessionId, uint80 indexed roundId, uint256 referencePrice, uint64 openedAt, uint64 closedAt)`; `CloseRecoveryRequested(bytes32 indexed marketId, uint64 indexed sessionId, uint80 indexed roundId)`; `OpenRecoveryRequested(bytes32 indexed marketId, uint64 indexed sessionId, uint80 indexed roundId)`; `function openSession(bytes32 marketId, uint64 sessionId, uint80 roundId, uint256 referencePrice, uint64 openedAt, uint80 previousCloseRoundId) external`; `function closeSession(bytes32 marketId, uint64 sessionId, uint80 roundId, uint256 referencePrice, uint64 closedAt) external`; `function requestCloseRecovery(bytes32 marketId, uint64 sessionId, uint80 roundId) external`; `function requestOpenRecovery(bytes32 marketId, uint64 sessionId, uint80 roundId) external`; `function rateWadPerHour() view returns (uint256)`.

- [ ] **Step 1: Write the failing test**

```solidity
function test_closeSession_emitsExactSessionClosed() public {
    origin.openSession(M, 7, 900, 100, 1000, 899);
    vm.expectEmit(true, true, true, false, address(origin));
    emit ReferenceSession.SessionClosed(M, 7, 901, 105, 1000, 4600);
    origin.closeSession(M, 7, 901, 105, 4600);
}
function test_unauthorizedReporter_reverts() public {
    vm.expectRevert("NOT_REPORTER");
    origin.openSession(M, 7, 900, 100, 1000, 899);
}
function test_recovery_reemitsOnlyStoredRecord() public {
    origin.openSession(M, 7, 900, 100, 1000, 899);
    vm.expectEmit(true, true, true, false, address(origin));
    emit ReferenceSession.OpenRecoveryRequested(M, 7, 900);
    origin.requestOpenRecovery(M, 7, 900);
}
function test_constructor_rejectsNonPositiveRate() public {
    vm.expectRevert("RATE");
    new ReferenceSession(address(0), 0);
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/origin/ReferenceSession.t.sol -v`
Expected: FAIL with "DeclarationNotFound" for `ReferenceSession`.

- [ ] **Step 3: Implement `ReferenceSession` in `src/origin/ReferenceSession.sol`**

Constructor `(address reporter_, int256 rateWadPerHour_)` reverts `"RATE"` unless `0 < rateWadPerHour_ <= int256(MAX_RATE_WAD)`, stores `uint256 public immutable rateWadPerHour`. `onlyReporter` guards `openSession` and `closeSession`; recovery is permissionless. Store opens/closes by `keccak256(marketId, sessionId)`. Validate open: strictly increasing first/next session, `roundId`, price `0 < price <= MAX_PRICE`, nonzero `openedAt`, and a matching stored parent close except for the initial round `0`. Close requires the stored open, strictly later `closedAt`, duration <= `MAX_DURATION_SECONDS`, and `roundId >` open round. Recovery re-emits only stored identifiers; never prices or rates.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/origin/ReferenceSession.t.sol -v`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/origin test/origin && git commit -m "feat: reference session origin emitter with recovery re-emit"
```

### Task 3: Reactive Journal on Lasna

**Files:**
- Create: `src/reactive/SessionBatonReactive.sol`
- Test: `test/reactive/SessionBatonReactive.t.sol`

**Interfaces:**
- Consumes: Task 1 keys/enums/`holdingWad`; Task 2's four event signatures as `topic0` constants.
- Produces: `struct Journal { uint64 committedSession; uint80 committedRound; EpochPhase phase; bool quarantined; SessionClose lastClose; SessionOpen lastOpen; bool pendingOpenValid; SessionOpen pendingOpen; }`; `struct Transition { TransitionState state; bytes32 payloadHash; }`; constructor configuration immutable rate, `originEmitter_`, `originChainId_`, `destChainId_`, `destBook_`, `pairSizeN_`; `function react(LogRecord calldata log) external override` with `onlySystem`; `mapping(bytes32 => Journal) journals`; `mapping(bytes32 => Transition[2]) transitions`; `mapping(bytes32 => bool) evidenceSeen`; `mapping(bytes32 => string) rejectionReasons`. External `getCallbacks` is inspection-only tooling, not called by `react()`.

- [ ] **Step 1: Write the failing test**

```solidity
function test_earlyOpen_buffersUntilCloseAck() public {
    emitOrigin(sessionOpenedLog(M, 8, 901, 106, 2000, 900)); // session 8 open first
    reactive.react(log);
    assertFalse(callbackRequested(transitionKey(M, 8, CallbackKind.OPEN)));
    emitOrigin(sessionClosedLog(M, 7, 900, 105, 1000, 4600));
    reactive.react(log);
    assertTrue(callbackRequested(transitionKey(M, 7, CallbackKind.CLOSE)));
    assertFalse(callbackRequested(transitionKey(M, 8, CallbackKind.OPEN))); // still buffered
}
function test_wrongOriginChain_ignored() public { /* chainId 1, address(0xdead): state unchanged, no request */ }
function test_exactTransportReplay_returns() public { /* same (chain,emitter,txHash,logIndex,topic): second react() emits nothing */ }
function test_conflictingPayload_quarantines() public { /* new close log, same transitionKey, different price: journal.quarantined, no request */ }
function test_insolventAck_deficitCovered_requestsOpen() public { /* close ack solvent=false -> no open; then DeficitCovered log -> open requested */ }
```

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/reactive/SessionBatonReactive.t.sol -v`
Expected: FAIL with "DeclarationNotFound" for `SessionBatonReactive`.

- [ ] **Step 3: Implement `SessionBatonReactive` in `src/reactive/SessionBatonReactive.sol`**

Extend `AbstractReactive` and `AbstractPayer`. Constructor validates rate and configures five equality-only subscriptions: origin close/open and destination `SessionCloseSettled`/`SessionOpenApplied`/`DeficitCovered`. In `react()`, first check exact `chainId`/`contractAddress`/`topic0`; recompute `evidenceKey` and return on duplicates. Origin close validates current session, monotonic round, price, interval and accepted parent; then compute holding, store `CLOSE_PENDING`, derive `tk`, `payloadHash` from the Global Constraints tuple, form `payload = abi.encodeCall(SessionBook.closeEpoch, (address(0), marketId, sessionId, roundId, closePrice, closedAt, holding, tk, payloadHash))`, and request via `SYSTEM.requestCallbackV_1_0({chainId:1301, recipient:destBook_, gasLimit:500_000, payload:payload})`. Buffer only a compatible already-observed next open while a close is pending; ordinary opens require an acknowledged parent close. Ack/authenticate indexed keys and non-indexed `payloadHash`; a solvent close ack requests a buffered compatible open, an insolvent ack waits for matching `DeficitCovered`, and `SessionOpenApplied` alone commits the next active session. Conflicting transition payloads set `QUARANTINED`; wrong/unknown session, zero price, invalid times and nonmonotonic rounds store a rejection reason and request nothing. Recovery records use the stored transition and exact payload, without recomputing settled economics.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/reactive/SessionBatonReactive.t.sol -v`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/reactive test/reactive && git commit -m "feat: reactive session journal with buffered open and ack gating"
```

### Task 4: Destination `SessionBook`

**Files:**
- Create: `src/destination/SessionBook.sol`
- Test: `test/destination/SessionBook.t.sol`

**Interfaces:**
- Consumes: Task 1 enums; Task 3's payload encodings and `transitionKey`; existing Omni callback base.
- Produces: `submitOrder(bytes32,uint64,int256)`, `closeEpoch(address,bytes32,uint64,uint80,uint256,uint64,uint256,bytes32,bytes32)`, `openEpoch(address,bytes32,uint64,uint80,uint80,uint256,bytes32,bytes32)`, both callback-only with `onlyServiceProvider` and `onlyCallbackSender(reactivePlaceholder)`; `coverDeficit(bytes32,uint256)`; `withdraw(uint256)`; `collateralOf(address)`; `struct Book { EpochPhase phase; uint64 sessionId; uint80 roundId; uint256 basis; uint64 openedAt; uint256 uncoveredDeficit; address deficitParty; }`; exact three acknowledgement events from the spec; `longParty`/`shortParty` and immutable `pairSizeN`, `rateWadPerHour`.

- [ ] **Step 1: Write the failing test**

```solidity
function test_closeEpoch_settlesAndRejectsStaleOrders() public {
    book.submitOrder(M, 7, +1e18); book.submitOrder(M, 7, -1e18);
    vm.prank(omniProxy);
    book.closeEpoch(address(0), M, 7, 901, 105, 4600, holding, tk, ph);
    vm.expectRevert("STALE_SESSION");
    book.submitOrder(M, 7, +1e18);
    assertEq(book.collateralOf(longAddr) + book.collateralOf(shortAddr) - book.uncoveredDeficit(),200e18);
}
function test_openEpoch_beforeCloseAck_reverts() public {
    vm.prank(omniProxy);
    vm.expectRevert("PARENT_NOT_CLOSED");
    book.openEpoch(address(0), M, 8, 901, 900, 106, tkOpen, phOpen);
}
function test_wrongCallbackSender_reverts() public {
    vm.prank(omniProxy);
    vm.expectRevert("NOT_CALLBACK_SENDER");
    book.closeEpoch(address(0xbad), M, 7, 901, 105, 4600, holding, tk, ph);
}
function test_conflictingTransition_reverts() public { /* same tk, different price or hash: "CONFLICT" */ }
function test_repeatedIdenticalTransition_reemitsAckOnly() public { /* no second PnL/holding transfer */ }
function test_withdraw_whileInsolvent_reverts() public { /* block withdraw/open until actual coverDeficit clears exact liability */ }
```

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/destination/SessionBook.t.sol -v`
Expected: FAIL with "DeclarationNotFound" for `SessionBook`.

- [ ] **Step 3: Implement `SessionBook` in `src/destination/SessionBook.sol`**

Extend `AbstractCallback(proxy, expectedReactiveAddress)`; decorate every callback with both official modifiers. In requested payloads placeholder = `address(0)`; in tests mimic the proxy by passing expected Reactive address. A first order reserves one party and escrows collateral; the second opposite order with absolute size exactly `N` completes the fixed pair; no replacement, oversized, same-direction or third-party order is accepted. Active-phase withdrawal is disallowed; only fully settled, solvent collateral is withdrawable. `closeEpoch` binds `originChainId/emitter/destBook` in `tk`, independently recomputes holding from stored `openedAt`, validates the caller-supplied `payloadHash` against the same canonical encoding, rejects price > MAX_PRICE or duration > bound, and returns `PAYLOAD_MISMATCH` or `CONFLICT` before state changes. Settle once; repeated identical callbacks only repeat the ack. If insolvent, preserve the exact losing party and liability. `coverDeficit` requires `phase == PAUSED_INSOLVENT`, pulls only `min(amount, uncoveredDeficit)` ERC-20 from `msg.sender` into the deficit party's collateral, decreases liability, and at zero sets `CLOSED` and emits `DeficitCovered` using the stored close tk/hash. `openEpoch` requires `CLOSED`, exact parent round, next session, positive bounded price and zero deficit; it resets `basis/openedAt/sessionId/roundId` with the same matched pair, then emits `SessionOpenApplied`. `withdraw` requires `CLOSED` (not `ACTIVE` or `CLOSE_PENDING`) and sufficient collateral; test-token escrow remains inside the book.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/destination/SessionBook.t.sol -v`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/destination test/destination && git commit -m "feat: destination session book with solvency and ack events"
```

### Task 5: Deterministic Integration and Property Tests

**Files:**
- Create: `test/integration/SessionBatonFlow.t.sol`
- Test: `test/integration/SessionBatonInvariants.t.sol`

**Interfaces:**
- Consumes: Tasks 1–4 exactly as specified; the harness joins origin logs → `react()` → recorded callbacks → destination calls → destination ack logs → `react()` again.
- Produces: harness `function runCloseOpen(uint64 sessionId, uint80 roundId, uint256 closePrice, uint256 openPrice, uint64 elapsed) returns (bytes32 closeTk, bytes32 openTk)`; `function lastRequestedPayload(bytes32 tk) view returns (bytes memory)`.

- [ ] **Step 1: Write the failing tests**

```solidity
function test_closeOpen_fullLoop_conservesAndGates() public;
function test_wrongSourceLog_doesNotAdvanceState() public;
function test_nonmonotonicRound_rejectedRecordNoCallback() public;
function test_semanticDuplicateThroughNewLog_noSecondDebit() public; // recovery re-emits same tk/payload
function test_ackBeforeSchedule_openOnlyAfterCloseAckAndSolvent() public;
function test_callbackFailure_underfundedReserve_closePendingOnly() public; // depositTo() then recovery reissues same tk
function test_insolvent_closeThenCoverThenOpen() public;
function invariant_collateralMinusDeficitEqualsDepositsPlusCoveredDeficit() public;
function testFuzz_holdingBounds_noRevertWithinLimits(uint256 n, uint256 p, uint256 r, uint64 e) public;
```

Each test asserts one named behavior; expected failure is `FAILED` because `runCloseOpen` is undefined. The invariant checks actual ERC-20 backing plus cumulative deficit coverage minus remaining liabilities, and fuzz inputs are bounded before exact rational comparison.

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/integration -v`
Expected: FAIL with "DeclarationNotFound" for `runCloseOpen`.

- [ ] **Step 3: Implement the harness**

One `SessionBatonHarness` that owns instances of all three contracts, exposes `emitOrigin*` helpers that produce `LogRecord` values with exact `chainId`/`emitter`/`topics`/`txHash`/`logIndex`, drains requested callbacks into destination calls with `msg.sender = omniProxy`, and feeds destination acknowledgement logs back into `react()`. Deliveries are explicitly reordered by the tests (open before close, ack before schedule, duplicate log, conflicting payload, dropped close callback followed by `depositTo()` + origin recovery). No chain RPC calls: this task is fully local and deterministic.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/integration -v`
Expected: PASS (9 tests + 1 invariant).

- [ ] **Step 5: Commit**

```bash
git add test/integration && git commit -m "test: deterministic cross-chain state-machine integration suite"
```

### Task 6: Real Three-Chain Deployment and Full-Loop Evidence

**Files:**
- Create: `script/Deploy.s.sol`
- Create: `script/CaptureEvidence.s.sol`
- Create: `evidence/full-loop.json` (written only by the capture script)

**Interfaces:**
- Consumes: all contracts from Tasks 1–4; `rpcEnd`/`--sender` via environment variables supplied at run time.
- Produces: `function deployAll() external returns (address origin, address reactive, address book, address token)`; `function capture(bytes32 marketId) external` writing JSON fields `originCloseTx`, `reactiveCloseTx`, `destCloseTx`, `originOpenTx`, `reactiveOpenTx`, `destOpenTx`, `originEmitter`, `reactiveAddress`, `bookAddress`, `chainIds`.

- [ ] **Step 1: Write the failing test**

```bash
forge test --match-path test/integration/SessionBatonFlow.t.sol -vv
```
Expected: FAIL — harness asserts `capture()` exists via `vm.assume(address(capture) != address(0))` compiles only after `CaptureEvidence` is added (`DeclarationNotFound`).

- [ ] **Step 2: Run test to verify it fails**

Run: `forge build`
Expected: FAIL with "DeclarationNotFound" for `CaptureEvidence`.

- [ ] **Step 3: Implement both scripts**

`Deploy.s.sol` deploys `TestToken`, `ReferenceSession(reporter, rate)`, `SessionBatonReactive(rate, origin, 84532, 1301, bookPlaceholder, pairSizeN)`, `SessionBook(token, expectedReactive, omniProxy, rate, pairSizeN)`; log every address. `CaptureEvidence.s.sol` records the origin tx hash, then polls Reactive `getCallbacks` purely as inspection evidence (never as acknowledgement), waits for the destination `SessionCloseSettled`/`SessionOpenApplied` receipt by event log, and writes the six tx hashes plus addresses and chain ids to `evidence/full-loop.json`. The script must run the actual Base Sepolia → Lasna → Unichain Sepolia path for both close and open; if any of the six hashes is absent it reverts `"LOOP_INCOMPLETE"` and writes nothing.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge build && forge test --match-path test/integration -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add script evidence/full-loop.json && git commit -m "feat: deploy and capture real three-chain full-loop evidence"
```

### Task 7: Loop Measurement and Polling-Keeper Comparison

**Files:**
- Create: `script/Measure.s.sol`
- Create: `script/KeeperBaseline.s.sol`
- Create: `evidence/latency.csv` (header only until executed)

**Interfaces:**
- Consumes: Task 6's deployed addresses and capture format.
- Produces: `function measure(uint256 iterations) external` appending rows `loop,kind,originTxMs,reactiveTxMs,destTxMs,totalMs,status`; `function pollOnce(uint256 intervalSeconds) external returns (uint64 staleAcceptedWindowMs)`; CSV header `loop,kind,origin_inclusion_ms,reactive_exec_ms,destination_inclusion_ms,total_ms,status,originTx,reactiveTx,destTx`.

- [ ] **Step 1: Write the failing test**

```solidity
function test_measure_writesRowCountEqualsIterations() public {
    m.measure(2); assertEq(csvLineCount("evidence/latency.csv"), 1 + 2);
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/script -v`
Expected: FAIL with "DeclarationNotFound" for `Measure`.

- [ ] **Step 3: Implement `Measure` and `KeeperBaseline`**

`measure` performs at least 20 full loops for close and 20 for open, computing each span from block timestamps of the three recorded transactions (origin inclusion → Reactive execution → destination callback inclusion), writing rows as they complete and never inventing a value it did not observe; a loop that fails to reach its destination receipt is written with `status = FAILED` and empty destination hash. `KeeperBaseline` runs a naive 30-second polling loop under the same harness and records `staleAcceptedWindowMs`: the interval during which the keeper would still accept an order on the expired basis. No summary, mean, or comparison claim is written by either script.

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/script -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add script test/script evidence/latency.csv && git commit -m "feat: full-loop measurement and polling keeper baseline"
```

### Task 8: Read-Only Demo Screen

**Files:**
- Create: `ui/index.html`
- Test: `test/ui/UiFixture.t.sol` (asserts the JSON fixtures the page reads contain required keys)

**Interfaces:**
- Consumes: `evidence/full-loop.json`, `evidence/latency.csv`.
- Produces: a single static HTML file with inline CSS/JS fetching those two files; panels for accepted reference state, Reactive decision (`TransitionState` + `transitionKey`), destination `Book.phase`, funding conservation (`collateralLong + collateralShort + uncoveredDeficit` vs deposits), and clickable tx links for all six hashes.

- [ ] **Step 1: Write the failing test**

```solidity
function test_fixture_exposesAllFivePanels() public pure {
    string[5] memory keys = ["reference", "reactive", "destination", "conservation", "txLinks"];
    // assert every key present in evidence/full-loop.json schema
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `forge test --match-path test/ui -v`
Expected: FAIL — `evidence/full-loop.json` schema lacks `reactive`/`destination` keys.

- [ ] **Step 3: Implement the fixture schema and `ui/index.html`**

Extend `CaptureEvidence` output with the five key groups, then write `ui/index.html`: light-first palette, no dark/neon/purple default, no decorative charts, table-and-badge layout, five labeled panels in one screen, tx links per loop, read-only (no forms, no wallet connection, no writes).

- [ ] **Step 4: Run test to verify it passes**

Run: `forge test --match-path test/ui -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ui test/ui script && git commit -m "feat: single-screen read-only evidence view"
```

### Task 9: README, Demo Recording, and Submission Package

**Files:**
- Modify: `README.md`
- Create: `docs/demo-script.md`
- Create: `docs/selection-record.md`

**Interfaces:**
- Consumes: Tasks 6–8 artifacts (addresses, six tx hashes per loop, CSV, UI).
- Produces: README sections `Addresses`, `Full-loop evidence`, `How to run`, `Limitations`; `docs/demo-script.md` with a timed run sheet under 3 minutes; `docs/selection-record.md` naming the closest prior art and the differentiator.

- [ ] **Step 1: Write the failing test**

```bash
test -f README.md && grep -q "84532" README.md && grep -q "5318007" README.md && grep -q "1301" README.md && grep -q "Limitations" README.md
```
Expected: exit code 1 (sections and chain ids absent).

- [ ] **Step 2: Run test to verify it fails**

Run: the command above
Expected: FAIL (exit 1).

- [ ] **Step 3: Write the three documents**

README `Addresses` lists the three deployed contracts with chain ids `84532`, `5318007`, `1301`; `Full-loop evidence` links the six real hashes per loop from `evidence/full-loop.json` and the CSV row count; `How to run` gives `forge test` and the two scripts; `Limitations` states verbatim: prototype reference adapter (not Chainlink, not an exchange calendar, not a live feed), one matched pair, fixed non-negative WAD hourly holding charge plus mark-to-reference PnL, real test ERC-20 only, no liquidation, no production oracle, no production deployment, Reactive instant finality is not target-chain finality, no end-to-end SLA, empty `getCallbacks` proves nothing, no Cron. `docs/demo-script.md` runs: session 7 open and escrow → close at 105 with three tx hashes → old-session order rejected while next epoch absent → session 8 open at 106 → adversarial open-before-close/replay/conflict/recovery → reserve failure, `depositTo()`, recovery reissue → conservation and single-screen view, each step naming the artifact it must show, with no preclaimed outcome. `docs/selection-record.md` states Crypto.com session settlement, CME rollover, Hyperliquid/GMX funding, and Chainlink market-hours as closest prior art and names authenticated cross-reference sequencing with replay/order/recovery behavior as the difference; exact-product demand remains qualitative.

- [ ] **Step 4: Run test to verify it passes**

Run: the command from Step 1
Expected: PASS (exit 0).

- [ ] **Step 5: Commit**

```bash
git add README.md docs/demo-script.md docs/selection-record.md && git commit -m "docs: submission package with evidence and disclosed limitations"
```

---

## Self-Review Against the Spec

1. **Spec coverage:** origin events and recovery (Task 2); journal, buffering, replay, quarantine, rejection records, ack gating, `DeficitCovered` branch (Task 3); escrow, `submitOrder` staleness, `closeEpoch`/`openEpoch` signatures, dual authentication, `PAUSED_INSOLVENT`, `coverDeficit`, withdrawal gate (Task 4); fixed-rate formula, bounds, rounding, conservation (Task 1); open-before-close, semantic duplicate, nonmonotonic, callback failure, repeated recovery (Task 5); real three-chain hashes (Task 6); 20-loop measurement and 30-second keeper comparison (Task 7); one-screen craft (Task 8); submission gate and honesty claims (Task 9). No gap found.
2. **Step scan:** every step names one test, one command with expected output, one signature set, or one commit; no step carries a body the tests already determine.
3. **Type consistency corrected:** canonical transition/payload hashes now have acyclic preimages; five (not four) subscriptions are defined; rate is non-negative integer only after deployment validation; matched-pair deficit/conservation cases have exact assertions.
4. **Proportion:** nine tasks provide implementation/test decisions without Solidity bodies. Real deployment is an evidence task, not an existing achievement; no runtime or integration is claimed verified yet.
5. **Kill gate:** after local Tasks 1-5, require exact conservation, insolvency recovery, stale-order rejection and both close/open acknowledgement loops before spending time on UI or recording.
