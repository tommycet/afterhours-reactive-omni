// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { SessionMath } from "../../src/destination/SessionMath.sol";
import { MockUSD } from "../../src/destination/MockUSD.sol";

interface IEchidnaBookRecords {
    function orderRecords(bytes32 orderHash) external view returns (SessionBook.OrderRecord memory record);
}

/// @title Dependency-free Echidna target for the real SessionBook/SessionMath.
/// @dev No cheatcodes or mocked book logic. The two known test keys use nonce k=1,
///      so a signature is computed from each live EIP-712 digest; the contract's
///      normal ECDSA verifier and every authorization check still execute.
contract AccountingInvariant {
    uint256 private constant POSITION = 1e18;
    uint256 private constant MIN_MARGIN = 5e18;
    uint256 private constant HOLDING_FEE = 1e17;
    uint256 private constant GX = 0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798;
    uint256 private constant GY = 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8;
    uint256 private constant G2X = 0xC6047F9441ED7D6D3045406E95C07CD85C778E4B8CEF3CA7ABAC09B95C709EE5;
    uint256 private constant G2Y = 0x1AE168FEA63DC339A3C58419466CEAEEF7F632653266D0E1236431A950CFE52A;
    uint256 private constant SECP256K1_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
    address private constant ATTACKER = address(0x10000);

    MockUSD public immutable usd;
    SessionBook public immutable book;
    address public immutable longParty;
    address public immutable shortParty;
    uint256 private longNonce;
    uint256 private shortNonce;
    uint256 private lastCloseAt;
    bytes private lastOpenEnvelope;
    bytes private lastCloseEnvelope;
    bool private hasOpen;
    bool private hasClose;
    mapping(bytes32 => bool) private settled;

    bool internal withdrewWhileDeficit;
    bool internal feesWhileDeficit;
    bool internal withdrawalMismatch;
    bool internal coverCreditedClaim;
    bool internal coverMismatch;
    bool internal coverZeroAccepted;
    bool internal coverOverflowAccepted;
    bool internal outsiderAccepted;
    bool internal wrongSideAccepted;
    bool internal corruptOrderAccepted;
    bool internal forgedOrderAccepted;
    bool internal validOrderRejected;
    bool internal forgedCallbackAccepted;
    bool internal wrongCoordinatorAccepted;
    bool internal settlementWithoutPair;
    bool internal settlementMismatch;
    bool internal doubleSettlement;
    bool internal pairShapeBroken;
    bool internal replayChangedState;
    bool internal replayReverted;
    bool internal openMismatch;
    bool internal freezeMismatch;
    bool internal ackMarkerMissing;

    uint256 public successfulOpens;
    uint256 public successfulCloses;
    uint256 public successfulSettlements;
    uint256 public successfulCovers;
    uint256 public successfulReplays;
    bool public reachedDeficit;

    struct State {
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

    constructor() {
        longParty = _addressFromPoint(GX, GY);
        shortParty = _addressFromPoint(G2X, G2Y);
        usd = new MockUSD("Echidna USD", "eUSD");
        book = new SessionBook(
            SessionBook.Config({
                deployer: address(this),
                callbackProxy: address(this),
                collateral: address(usd),
                longParty: longParty,
                shortParty: shortParty,
                feeRecipient: address(this),
                instrumentKey: keccak256("ECHIDNA_INSTRUMENT"),
                reactiveChainId: 5_318_007,
                originChainId: 84532,
                originEmitter: address(0x10001),
                positionSize: POSITION,
                minSessionMargin: MIN_MARGIN,
                holdingFeePerParty: HOLDING_FEE
            })
        );
        book.bindCoordinator(address(this));
        usd.mint(address(this), 1_000_000e18);
        usd.approve(address(book), type(uint256).max);
        book.depositMarginFor(longParty, 100e18);
        book.depositMarginFor(shortParty, 100e18);
    }

    function _addressFromPoint(uint256 x, uint256 y) private pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(x, y)))));
    }

    function _snapshot() private view returns (State memory s) {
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

    function _same(State memory a, State memory b) private pure returns (bool) {
        return a.longClaim == b.longClaim && a.shortClaim == b.shortClaim &&
            a.feeClaim == b.feeClaim && a.escrow == b.escrow && a.deficit == b.deficit &&
            a.phase == b.phase && a.session == b.session && a.round == b.round &&
            a.basis == b.basis && a.cutoff == b.cutoff;
    }

    function _envelope(AfterhoursTypes.Payload memory p)
        private
        view
        returns (bytes32 key, bytes memory encoded)
    {
        bytes32 digest =
            AfterhoursTypes.payloadDigest(block.chainid, address(book), address(this), p);
        key = AfterhoursTypes.transitionKey(
            book.reactiveChainId(), address(this), book.originChainId(), book.originEmitter(),
            block.chainid, address(book), digest
        );
        encoded = abi.encode(
            AfterhoursTypes.CallbackEnvelope({transitionKey: key, digest: digest, payload: p})
        );
    }

    function _markers(AfterhoursTypes.Payload memory p, bytes32 key) private {
        bytes32 action = AfterhoursTypes.actionKey(
            book.originChainId(), book.originEmitter(), block.chainid, address(book), p
        );
        if (book.consumedActions(action) != key || !book.processed(key)) ackMarkerMissing = true;
    }

    function openSession(uint256 priceSeed, uint256 cutoffSeed) external {
        AfterhoursTypes.Phase phase = book.phase();
        if (phase != AfterhoursTypes.Phase.UNOPENED && phase != AfterhoursTypes.Phase.CLOSED) return;
        if (book.outstandingDeficit() != 0) return;
        if (book.longClaim() < MIN_MARGIN || book.shortClaim() < MIN_MARGIN) return;
        if (lastCloseAt != 0 && block.timestamp <= lastCloseAt) return;
        uint256 effectiveAt = block.timestamp;
        uint256 cutoff = effectiveAt + 200 + cutoffSeed % 2801;
        int256 price = book.currentSession() == 0
            ? int256(1e18 + priceSeed % (300e18))
            : book.lastClosePrice();
        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: book.instrumentKey(), sessionId: book.currentSession() + 1,
            roundId: book.currentRound() + 1, actionKind: AfterhoursTypes.ACTION_OPEN,
            price: price, basis: price, effectiveAt: effectiveAt, orderCutoff: cutoff, closeReason: 0
        });
        (bytes32 key, bytes memory encoded) = _envelope(p);
        State memory before = _snapshot();
        try book.onOpen(address(this), encoded) {
            successfulOpens++;
            lastOpenEnvelope = encoded;
            hasOpen = true;
            State memory afterState = _snapshot();
            if (
                afterState.phase != uint8(AfterhoursTypes.Phase.ACTIVE) ||
                afterState.session != p.sessionId || afterState.round != p.roundId ||
                afterState.basis != uint256(price) || afterState.cutoff != cutoff ||
                afterState.longClaim != before.longClaim || afterState.shortClaim != before.shortClaim ||
                afterState.feeClaim != before.feeClaim || afterState.escrow != before.escrow
            ) openMismatch = true;
            _markers(p, key);
        } catch {}
    }

    function _sign(bytes32 digest, uint256 privateKey) private pure returns (bytes memory) {
        uint256 r = GX;
        uint256 s = addmod(uint256(digest), mulmod(GX, privateKey, SECP256K1_N), SECP256K1_N);
        uint8 v = 27;
        if (s > SECP256K1_N / 2) {
            s = SECP256K1_N - s;
            v = 28;
        }
        return abi.encodePacked(bytes32(r), bytes32(s), v);
    }

    function _order(address party, uint8 side, int256 limitPrice, uint256 nonce)
        private
        view
        returns (AfterhoursTypes.Order memory o)
    {
        o = AfterhoursTypes.Order({
            chainId: block.chainid, book: address(book), party: party,
            instrumentKey: book.instrumentKey(), sessionId: book.currentSession(),
            roundId: book.currentRound(), size: int256(POSITION), side: side,
            limitPrice: limitPrice, nonce: nonce, expiry: book.orderCutoff()
        });
    }

    function submitLong(uint256 limitSeed) external {
        _validOrder(true, limitSeed);
    }

    function submitShort(uint256 limitSeed) external {
        _validOrder(false, limitSeed);
    }

    function _validOrder(bool longSide, uint256 limitSeed) private {
        address party = longSide ? longParty : shortParty;
        if (msg.sender != party) return;
        if (book.phase() != AfterhoursTypes.Phase.ACTIVE || block.timestamp >= book.orderCutoff()) return;
        uint256 basis = book.entryBasis();
        if (basis == 0) return;
        uint8 side = longSide ? AfterhoursTypes.SIDE_LONG : AfterhoursTypes.SIDE_SHORT;
        bytes32 slot = AfterhoursTypes.orderSlot(book.currentSession(), book.currentRound());
        if (book.pairOrders(keccak256(abi.encode(slot, side))) != bytes32(0)) return;
        int256 limitPrice;
        if (longSide) limitPrice = int256(basis) + int256(limitSeed % (200e18 + 1));
        else limitPrice = int256(basis) - int256(limitSeed % basis);
        uint256 nonce = longSide ? ++longNonce : ++shortNonce;
        AfterhoursTypes.Order memory o = _order(party, side, limitPrice, nonce);
        bytes memory sig = _sign(book.hashOrder(o), longSide ? 1 : 2);
        try book.submitOrder(o, sig) {
            if (!book.usedNonces(party, nonce)) corruptOrderAccepted = true;
            _pairCheck(slot);
        } catch {
            validOrderRejected = true;
        }
    }

    function orderAttack(bool outsider, bool forged, bool wrongSide, uint8 kindSeed) external {
        if (book.phase() != AfterhoursTypes.Phase.ACTIVE || block.timestamp >= book.orderCutoff()) return;
        address party = outsider ? ATTACKER : longParty;
        address requiredSender = forged ? longParty : party;
        if (msg.sender != requiredSender) return;
        uint256 basis = book.entryBasis();
        if (basis == 0) return;
        uint8 side = wrongSide ? AfterhoursTypes.SIDE_SHORT : AfterhoursTypes.SIDE_LONG;
        AfterhoursTypes.Order memory o = _order(party, side, int256(basis), type(uint256).max - kindSeed);
        uint8 kind = kindSeed % 10;
        if (kind == 0) o.chainId = block.chainid + 1;
        else if (kind == 1) o.book = address(uint160(address(book)) ^ 1);
        else if (kind == 2) o.chainId = block.chainid + 1;
        else if (kind == 3) o.instrumentKey = bytes32(uint256(book.instrumentKey()) ^ 1);
        else if (kind == 4) o.sessionId++;
        else if (kind == 5) o.roundId++;
        else if (kind == 6) o.size++;
        else if (kind == 7) o.expiry++;
        else if (kind == 8) o.expiry = block.timestamp;
        else if (kind == 9) o.limitPrice = -1;
        uint256 key = forged ? 2 : 1;
        bytes memory sig = _sign(book.hashOrder(o), key);
        try book.submitOrder(o, sig) {
            corruptOrderAccepted = true;
            if (outsider) outsiderAccepted = true;
            if (forged) forgedOrderAccepted = true;
            if (wrongSide) wrongSideAccepted = true;
        } catch {}
    }

    function _pairCheck(bytes32 slot) private {
        if (!book.paired(slot)) return;
        bytes32 dl = book.pairOrders(keccak256(abi.encode(slot, AfterhoursTypes.SIDE_LONG)));
        bytes32 ds = book.pairOrders(keccak256(abi.encode(slot, AfterhoursTypes.SIDE_SHORT)));
        if (dl == bytes32(0) || ds == bytes32(0) || dl == ds) {
            pairShapeBroken = true;
            return;
        }
        SessionBook.OrderRecord memory l = IEchidnaBookRecords(address(book)).orderRecords(dl);
        SessionBook.OrderRecord memory s = IEchidnaBookRecords(address(book)).orderRecords(ds);
        if (
            !l.exists || !s.exists || l.party != longParty || s.party != shortParty ||
            l.side != AfterhoursTypes.SIDE_LONG || s.side != AfterhoursTypes.SIDE_SHORT ||
            l.size != int256(POSITION) || s.size != int256(POSITION) ||
            l.sessionId != s.sessionId || l.roundId != s.roundId || l.expiry != s.expiry
        ) pairShapeBroken = true;
    }

    function closeSession(uint256 priceSeed, uint8 reasonSeed) external {
        AfterhoursTypes.Phase phase = book.phase();
        if (phase != AfterhoursTypes.Phase.ACTIVE && phase != AfterhoursTypes.Phase.CUTOFF) return;
        if (book.currentSession() == 0) return;
        uint256 cutoff = book.orderCutoff();
        uint8 reason;
        uint256 effectiveAt;
        if (block.timestamp >= cutoff) {
            if (reasonSeed % 2 == 0) {
                reason = AfterhoursTypes.CLOSE_SCHEDULED;
                effectiveAt = block.timestamp;
            } else {
                if (cutoff < 2) return;
                reason = AfterhoursTypes.CLOSE_UNSCHEDULED;
                effectiveAt = cutoff - 1;
            }
        } else {
            if (reasonSeed % 2 == 0) return;
            reason = AfterhoursTypes.CLOSE_UNSCHEDULED;
            effectiveAt = block.timestamp;
        }
        int256 price = int256(5e17 + priceSeed % (5_500e18 + 1));
        State memory before = _snapshot();
        bytes32 slot = AfterhoursTypes.orderSlot(before.session, before.round);
        bool wasPaired = book.paired(slot);
        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: book.instrumentKey(), sessionId: before.session,
            roundId: before.round + 1, actionKind: AfterhoursTypes.ACTION_CLOSE,
            price: price, basis: int256(before.basis), effectiveAt: effectiveAt,
            orderCutoff: cutoff, closeReason: reason
        });
        (bytes32 key, bytes memory encoded) = _envelope(p);
        try book.onClose(address(this), encoded) {
            successfulCloses++;
            lastCloseEnvelope = encoded;
            hasClose = true;
            lastCloseAt = effectiveAt;
            State memory afterState = _snapshot();
            _markers(p, key);
            if (afterState.session != p.sessionId || afterState.round != p.roundId || afterState.escrow != before.escrow) {
                settlementMismatch = true;
            }
            if (!wasPaired) {
                if (
                    afterState.longClaim != before.longClaim || afterState.shortClaim != before.shortClaim ||
                    afterState.feeClaim != before.feeClaim || afterState.deficit != 0 ||
                    afterState.phase != uint8(AfterhoursTypes.Phase.CLOSED)
                ) settlementWithoutPair = true;
            } else {
                SessionMath.CloseResult memory r = SessionMath.applyClose(
                    before.longClaim, before.shortClaim, int256(POSITION), int256(before.basis),
                    price, HOLDING_FEE, before.feeClaim, before.escrow
                );
                if (
                    afterState.longClaim != r.longClaim || afterState.shortClaim != r.shortClaim ||
                    afterState.feeClaim != r.feeClaim || afterState.deficit != r.deficit
                ) settlementMismatch = true;
                successfulSettlements++;
                if (settled[slot]) doubleSettlement = true;
                settled[slot] = true;
                if (r.deficit != 0) reachedDeficit = true;
            }
        } catch {}
    }

    function freezeCutoff() external {
        if (book.phase() != AfterhoursTypes.Phase.ACTIVE || block.timestamp < book.orderCutoff()) return;
        State memory before = _snapshot();
        try book.freezeCutoff() {
            State memory afterState = _snapshot();
            if (
                afterState.phase != uint8(AfterhoursTypes.Phase.CUTOFF) ||
                afterState.longClaim != before.longClaim || afterState.shortClaim != before.shortClaim ||
                afterState.feeClaim != before.feeClaim || afterState.escrow != before.escrow
            ) freezeMismatch = true;
        } catch {}
    }

    function coverDeficit(uint256 amountSeed) external {
        uint256 deficit = book.outstandingDeficit();
        if (deficit == 0) return;
        uint256 amount = 1 + amountSeed % deficit;
        State memory before = _snapshot();
        uint256 payerBefore = usd.balanceOf(address(this));
        try book.coverDeficit(amount) {
            successfulCovers++;
            State memory afterState = _snapshot();
            if (
                afterState.deficit != deficit - amount || afterState.escrow != before.escrow + amount ||
                usd.balanceOf(address(this)) != payerBefore - amount
            ) coverMismatch = true;
            if (
                afterState.longClaim != before.longClaim || afterState.shortClaim != before.shortClaim ||
                afterState.feeClaim != before.feeClaim || book.totalClaims() != before.escrow + before.deficit
            ) coverCreditedClaim = true;
        } catch {}
        try book.coverDeficit(0) {
            coverZeroAccepted = true;
        } catch {}
        if (deficit != type(uint256).max) {
            try book.coverDeficit(deficit + 1) {
                coverOverflowAccepted = true;
            } catch {}
        }
    }

    function withdrawMargin(bool longSide, uint256 amountSeed) external {
        address party = longSide ? longParty : shortParty;
        if (msg.sender != party) return;
        uint256 claim = longSide ? book.longClaim() : book.shortClaim();
        if (claim == 0) return;
        uint256 amount = 1 + amountSeed % claim;
        State memory before = _snapshot();
        uint256 balanceBefore = usd.balanceOf(party);
        try book.withdrawMargin(amount) {
            if (before.deficit != 0) withdrewWhileDeficit = true;
            State memory afterState = _snapshot();
            if (
                afterState.longClaim != before.longClaim - (longSide ? amount : 0) ||
                afterState.shortClaim != before.shortClaim - (longSide ? 0 : amount) ||
                afterState.feeClaim != before.feeClaim || afterState.escrow != before.escrow - amount ||
                usd.balanceOf(party) != balanceBefore + amount
            ) withdrawalMismatch = true;
        } catch {}
    }

    function withdrawFees(uint256 amountSeed) external {
        uint256 claim = book.feeClaim();
        if (claim == 0) return;
        uint256 amount = 1 + amountSeed % claim;
        State memory before = _snapshot();
        uint256 balanceBefore = usd.balanceOf(address(this));
        try book.withdrawFees(amount) {
            if (before.deficit != 0) feesWhileDeficit = true;
            if (book.feeClaim() != claim - amount || book.accountedEscrow() != before.escrow - amount ||
                usd.balanceOf(address(this)) != balanceBefore + amount) withdrawalMismatch = true;
        } catch {}
    }

    function replayLast(bool closeAction) external {
        if (closeAction && hasClose) _replay(true);
        else if (hasOpen) _replay(false);
        else if (hasClose) _replay(true);
    }

    function _replay(bool closeAction) private {
        State memory before = _snapshot();
        uint256 balanceBefore = usd.balanceOf(address(book));
        bytes32 keyBefore = closeAction ? book.lastCloseTransitionKey() : book.lastOpenTransitionKey();
        bytes memory encoded = closeAction ? lastCloseEnvelope : lastOpenEnvelope;
        if (closeAction) {
            try book.onClose(address(this), encoded) {
                _afterReplay(before, balanceBefore, keyBefore, true);
            } catch { replayReverted = true; }
        } else {
            try book.onOpen(address(this), encoded) {
                _afterReplay(before, balanceBefore, keyBefore, false);
            } catch { replayReverted = true; }
        }
    }

    function _afterReplay(State memory before, uint256 balanceBefore, bytes32 keyBefore, bool closeAction) private {
        successfulReplays++;
        bytes32 keyAfter = closeAction ? book.lastCloseTransitionKey() : book.lastOpenTransitionKey();
        if (!_same(_snapshot(), before) || usd.balanceOf(address(book)) != balanceBefore || keyAfter != keyBefore) {
            replayChangedState = true;
        }
    }

    function outsiderProbe() external {
        if (msg.sender != ATTACKER) return;
        try book.withdrawMargin(1) { outsiderAccepted = true; } catch {}
        try book.withdrawFees(1) { outsiderAccepted = true; } catch {}
        try book.depositMarginFor(ATTACKER, 1) { outsiderAccepted = true; } catch {}
        bytes memory encoded = hasOpen ? lastOpenEnvelope : lastCloseEnvelope;
        try book.onOpen(address(this), encoded) { forgedCallbackAccepted = true; } catch {}
    }

    function wrongCoordinatorProbe() external {
        bytes memory encoded = hasOpen ? lastOpenEnvelope : lastCloseEnvelope;
        try book.onOpen(address(0), encoded) { wrongCoordinatorAccepted = true; } catch {}
    }

    function echidna_conservation() external view returns (bool) {
        return book.totalClaims() == book.accountedEscrow() + book.outstandingDeficit();
    }

    function echidna_backing() external view returns (bool) {
        return usd.balanceOf(address(book)) >= book.accountedEscrow();
    }

    function echidna_claim_components() external view returns (bool) {
        return book.totalClaims() == book.longClaim() + book.shortClaim() + book.feeClaim();
    }

    function echidna_deficit_blocks_withdrawals() external view returns (bool) {
        return !withdrewWhileDeficit && !feesWhileDeficit && !withdrawalMismatch;
    }

    function echidna_cover_credits_no_claims() external view returns (bool) {
        return !coverCreditedClaim && !coverMismatch && !coverZeroAccepted && !coverOverflowAccepted;
    }

    function echidna_fixed_opposite_parties() external view returns (bool) {
        return !outsiderAccepted && !wrongSideAccepted && !pairShapeBroken;
    }

    function echidna_order_validation() external view returns (bool) {
        return !corruptOrderAccepted && !forgedOrderAccepted && !validOrderRejected;
    }

    function echidna_exact_pair_settlement() external view returns (bool) {
        return !settlementWithoutPair && !settlementMismatch && !doubleSettlement;
    }

    function echidna_replay_idempotent() external view returns (bool) {
        return !replayChangedState && !replayReverted && !ackMarkerMissing;
    }

    function echidna_authorized_callbacks() external view returns (bool) {
        return !forgedCallbackAccepted && !wrongCoordinatorAccepted;
    }

    function echidna_transition_accounting() external view returns (bool) {
        return !openMismatch && !freezeMismatch;
    }
}
