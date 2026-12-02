// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { SessionMath } from "../../src/destination/SessionMath.sol";
import { MockUSD } from "../../src/destination/MockUSD.sol";

/// @dev Public struct getters return their members as a tuple; this interface
///      decodes the identical ABI payload as one struct for field access.
interface ISessionBookRecords {
    function orderRecords(bytes32 orderHash) external view returns (SessionBook.OrderRecord memory record);
}

/// @notice Shared, fuzzable setup for the real `SessionBook`/`SessionMath`.
/// @dev The harness itself is deployer, callbackProxy and coordinator, because
///      `onOpen`/`onClose` authenticate both roles and a digest/transition key.
///      Party addresses come from signable local keys, never from literals.
abstract contract AccountingBase is Test {
    uint256 internal constant POSITION = 1e18;
    uint256 internal constant MIN_MARGIN = 5e18;
    uint256 internal constant HOLDING_FEE = 1e17;
    uint256 internal constant MAX_DEPOSIT = 250e18;
    uint256 internal constant ORIGIN_CHAIN_ID = 84532;
    uint256 internal constant REACTIVE_CHAIN_ID = 5_318_007;
    uint256 internal constant T0 = 1_700_000_000;

    MockUSD internal usd;
    SessionBook internal book;
    address internal longParty;
    address internal shortParty;
    address internal attacker;
    address internal feeRecipient;
    uint256 internal pkLong;
    uint256 internal pkShort;
    uint256 internal pkAttacker;

    uint256 internal nextLongNonce;
    uint256 internal nextShortNonce;
    uint256 internal lastCloseEffectiveAt;
    bytes32 internal lastOpenKey;
    bytes internal lastOpenEnvelope;
    bool internal hasOpen;
    bytes32 internal lastCloseKey;
    bytes internal lastCloseEnvelope;
    bool internal hasClose;

    mapping(bytes32 => uint256) internal settledSlots;

    uint256 internal successfulOpens;
    uint256 internal successfulCloses;
    uint256 internal successfulSettlements;
    uint256 internal successfulCovers;
    uint256 internal successfulReplays;
    bool internal reachedDeficit;

    bool internal withdrewWhileDeficit;
    bool internal withdrewFeesWhileDeficit;
    bool internal withdrawalMismatch;
    bool internal coverCreditedClaim;
    bool internal coverAccountingMismatch;
    bool internal coverZeroAccepted;
    bool internal coverOverflowAccepted;
    bool internal outsiderOrderAccepted;
    bool internal forgedOrderAccepted;
    bool internal forgedCallbackAccepted;
    bool internal wrongCoordinatorAccepted;
    bool internal outsiderWithdrawalAccepted;
    bool internal outsiderDepositAccepted;
    bool internal wrongSideAccepted;
    bool internal corruptOrderAccepted;
    bool internal validOrderRejected;
    bool internal wrongPartyOrderAccepted;
    bool internal settlementWithoutPair;
    bool internal settlementMismatch;
    bool internal doubleSettlement;
    bool internal replayChangedState;
    bool internal replayReverted;
    bool internal ackMarkerMissing;
    bool internal pairShapeBroken;
    bool internal openStateMismatch;
    bool internal openInDeficitAccepted;
    bool internal freezeMismatch;

    struct BookState {
        uint256 longClaim;
        uint256 shortClaim;
        uint256 feeClaim;
        uint256 escrow;
        uint256 deficit;
        uint8 phase;
        uint64 session;
        uint64 round;
        uint256 basis;
        uint256 cutoff;
    }

    function setUp() public virtual {
        (longParty, pkLong) = makeAddrAndKey("sessionbook-long");
        (shortParty, pkShort) = makeAddrAndKey("sessionbook-short");
        (attacker, pkAttacker) = makeAddrAndKey("sessionbook-attacker");
        feeRecipient = makeAddr("sessionbook-fee-recipient");
        vm.warp(T0);

        bytes32 instrumentKey = AfterhoursTypes.instrumentHash(
            AfterhoursTypes.InstrumentKey({
                venue: keccak256("NYSE_REFERENCE_FIXTURE"),
                marketId: keccak256("AAPL_REFERENCE"),
                issuerOrWrapperId: keccak256("ISSUER_ONE"),
                underlyingId: keccak256("ISIN_US0378331005"),
                settlementAssetId: keccak256("MOCK_USD_18")
            })
        );

        usd = new MockUSD("Afterhours USD", "aUSD");
        book = new SessionBook(
            SessionBook.Config({
                deployer: address(this),
                callbackProxy: address(this),
                collateral: address(usd),
                longParty: longParty,
                shortParty: shortParty,
                feeRecipient: feeRecipient,
                instrumentKey: instrumentKey,
                reactiveChainId: REACTIVE_CHAIN_ID,
                originChainId: ORIGIN_CHAIN_ID,
                originEmitter: makeAddr("reference-emitter"),
                positionSize: POSITION,
                minSessionMargin: MIN_MARGIN,
                holdingFeePerParty: HOLDING_FEE
            })
        );
        book.bindCoordinator(address(this));

        usd.mint(address(this), 5_000_000e18);
        usd.mint(longParty, 1_000_000e18);
        usd.mint(shortParty, 1_000_000e18);
        usd.approve(address(book), type(uint256).max);
        vm.prank(longParty);
        usd.approve(address(book), type(uint256).max);
        vm.prank(shortParty);
        usd.approve(address(book), type(uint256).max);

        book.depositMarginFor(longParty, 100e18);
        book.depositMarginFor(shortParty, 100e18);
    }

    function _snapshot() internal view returns (BookState memory s) {
        s.longClaim = book.longClaim();
        s.shortClaim = book.shortClaim();
        s.feeClaim = book.feeClaim();
        s.escrow = book.accountedEscrow();
        s.deficit = book.outstandingDeficit();
        s.phase = uint8(book.phase());
        s.session = book.currentSession();
        s.round = book.currentRound();
        s.basis = book.entryBasis();
        s.cutoff = book.orderCutoff();
    }

    function _envelope(AfterhoursTypes.Payload memory p)
        internal
        view
        returns (bytes32 key, bytes memory encoded)
    {
        bytes32 digest =
            AfterhoursTypes.payloadDigest(block.chainid, address(book), address(this), p);
        key = AfterhoursTypes.transitionKey(
            book.reactiveChainId(),
            address(this),
            book.originChainId(),
            book.originEmitter(),
            block.chainid,
            address(book),
            digest
        );
        encoded = abi.encode(
            AfterhoursTypes.CallbackEnvelope({transitionKey: key, digest: digest, payload: p})
        );
    }

    function _checkMarkers(AfterhoursTypes.Payload memory p, bytes32 key) internal {
        bytes32 action = AfterhoursTypes.actionKey(
            book.originChainId(), book.originEmitter(), block.chainid, address(book), p
        );
        if (book.consumedActions(action) != key || !book.processed(key)) {
            ackMarkerMissing = true;
        }
    }

    function _open(int256 price, uint256 effectiveAt, uint256 cutoff) internal returns (bool ok) {
        if (book.currentSession() != 0) price = book.lastClosePrice();
        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: book.instrumentKey(),
            sessionId: book.currentSession() + 1,
            roundId: book.currentRound() + 1,
            actionKind: AfterhoursTypes.ACTION_OPEN,
            price: price,
            basis: price,
            effectiveAt: effectiveAt,
            orderCutoff: cutoff,
            closeReason: 0
        });
        (bytes32 key, bytes memory encoded) = _envelope(p);
        BookState memory before = _snapshot();

        try book.onOpen(address(this), encoded) {
            ok = true;
            successfulOpens++;
            lastOpenKey = key;
            lastOpenEnvelope = encoded;
            hasOpen = true;
            if (
                book.phase() != AfterhoursTypes.Phase.ACTIVE ||
                book.currentSession() != p.sessionId || book.currentRound() != p.roundId ||
                book.entryBasis() != uint256(price) || book.orderCutoff() != cutoff ||
                book.longClaim() != before.longClaim || book.shortClaim() != before.shortClaim ||
                book.feeClaim() != before.feeClaim || book.accountedEscrow() != before.escrow
            ) openStateMismatch = true;
            _checkMarkers(p, key);
        } catch {}
    }

    function _close(int256 price, uint8 reason, uint256 effectiveAt) internal returns (bool ok) {
        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: book.instrumentKey(),
            sessionId: book.currentSession(),
            roundId: book.currentRound() + 1,
            actionKind: AfterhoursTypes.ACTION_CLOSE,
            price: price,
            basis: int256(book.entryBasis()),
            effectiveAt: effectiveAt,
            orderCutoff: book.orderCutoff(),
            closeReason: reason
        });
        (bytes32 key, bytes memory encoded) = _envelope(p);
        BookState memory before = _snapshot();
        bytes32 slot = AfterhoursTypes.orderSlot(p.sessionId, before.round);
        bool wasPaired = book.paired(slot);

        try book.onClose(address(this), encoded) {
            ok = true;
            successfulCloses++;
            lastCloseKey = key;
            lastCloseEnvelope = encoded;
            hasClose = true;
            lastCloseEffectiveAt = effectiveAt;
            BookState memory afterState = _snapshot();
            if (
                afterState.session != p.sessionId || afterState.round != p.roundId ||
                afterState.escrow != before.escrow
            ) settlementMismatch = true;
            _checkMarkers(p, key);

            if (!wasPaired) {
                if (
                    afterState.longClaim != before.longClaim ||
                    afterState.shortClaim != before.shortClaim ||
                    afterState.feeClaim != before.feeClaim || afterState.deficit != 0 ||
                    afterState.phase != uint8(AfterhoursTypes.Phase.CLOSED)
                ) settlementWithoutPair = true;
            } else {
                SessionMath.CloseResult memory r = SessionMath.applyClose(
                    before.longClaim,
                    before.shortClaim,
                    int256(book.positionSize()),
                    int256(before.basis),
                    price,
                    book.holdingFeePerParty(),
                    before.feeClaim,
                    before.escrow
                );
                uint8 expectedPhase = uint8(
                    r.deficit == 0
                        ? AfterhoursTypes.Phase.CLOSED
                        : AfterhoursTypes.Phase.PAUSED_INSOLVENT
                );
                if (
                    afterState.longClaim != r.longClaim || afterState.shortClaim != r.shortClaim ||
                    afterState.feeClaim != r.feeClaim || afterState.deficit != r.deficit ||
                    afterState.phase != expectedPhase
                ) settlementMismatch = true;
                successfulSettlements++;
                settledSlots[slot]++;
                if (settledSlots[slot] > 1) doubleSettlement = true;
                if (afterState.deficit != 0) reachedDeficit = true;
            }
        } catch {}
    }

    function _makeOrder(address party, uint8 side, int256 limitPrice, uint256 nonce)
        internal
        view
        returns (AfterhoursTypes.Order memory o)
    {
        o = AfterhoursTypes.Order({
            chainId: block.chainid,
            book: address(book),
            party: party,
            instrumentKey: book.instrumentKey(),
            sessionId: book.currentSession(),
            roundId: book.currentRound(),
            size: int256(book.positionSize()),
            side: side,
            limitPrice: limitPrice,
            nonce: nonce,
            expiry: book.orderCutoff()
        });
    }

    function _signOrder(AfterhoursTypes.Order memory o, uint256 priv)
        internal
        view
        returns (bytes32 digest, bytes memory signature)
    {
        digest = book.hashOrder(o);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(priv, digest);
        signature = abi.encodePacked(r, s, v);
    }

    function _pairCheck(bytes32 slot) internal {
        if (!book.paired(slot)) return;
        bytes32 dLong = book.pairOrders(keccak256(abi.encode(slot, AfterhoursTypes.SIDE_LONG)));
        bytes32 dShort = book.pairOrders(keccak256(abi.encode(slot, AfterhoursTypes.SIDE_SHORT)));
        if (dLong == bytes32(0) || dShort == bytes32(0) || dLong == dShort) {
            pairShapeBroken = true;
            return;
        }
        SessionBook.OrderRecord memory l =
            ISessionBookRecords(address(book)).orderRecords(dLong);
        SessionBook.OrderRecord memory s =
            ISessionBookRecords(address(book)).orderRecords(dShort);
        int256 requiredSize = int256(book.positionSize());
        if (
            !l.exists || !s.exists ||
            l.party != book.longParty() || s.party != book.shortParty() ||
            l.side != AfterhoursTypes.SIDE_LONG || s.side != AfterhoursTypes.SIDE_SHORT ||
            l.size != requiredSize || s.size != requiredSize ||
            l.sessionId != s.sessionId || l.roundId != s.roundId ||
            l.expiry != s.expiry
        ) pairShapeBroken = true;
    }
}
