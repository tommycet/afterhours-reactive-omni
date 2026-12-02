// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AccountingBase, ISessionBookRecords } from "./AccountingBase.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";

/// @notice Fuzzed operations against the real contract under test.
/// @dev All expected-revert paths use try/catch: only successful violations set
///      ghost flags, so a random reversion is not a safety violation.
abstract contract AccountingHandler is AccountingBase {
    function depositLong(uint256 seed) external {
        _partyDeposit(seed, true);
    }

    function depositShort(uint256 seed) external {
        _partyDeposit(seed, false);
    }


    function _partyDeposit(uint256 seed, bool longSide) internal {
        uint256 amount = bound(seed, 1, MAX_DEPOSIT);
        address party = longSide ? longParty : shortParty;
        vm.prank(party);
        try book.depositMarginFor(party, amount) {
            book.assertAccounting();
        } catch {}
    }

    function withdrawMarginFuzz(uint256 seed, bool longSide) external {
        BookState memory before = _snapshot();
        uint256 claim = longSide ? before.longClaim : before.shortClaim;
        if (claim == 0) return;
        address party = longSide ? longParty : shortParty;
        uint256 amount = bound(seed, 1, claim);
        uint256 balanceBefore = usd.balanceOf(party);

        vm.prank(party);
        try book.withdrawMargin(amount) {
            _checkMarginalAccounting(before, amount, longSide, party, balanceBefore);
            if (before.deficit != 0) withdrewWhileDeficit = true;
        } catch {}
    }

    function _checkMarginalAccounting(
        BookState memory before,
        uint256 amount,
        bool longSide,
        address party,
        uint256 balanceBefore
    ) internal {
        BookState memory afterState = _snapshot();
        if (
            afterState.longClaim != before.longClaim - (longSide ? amount : 0) ||
            afterState.shortClaim != before.shortClaim - (longSide ? 0 : amount) ||
            afterState.feeClaim != before.feeClaim ||
            afterState.escrow != before.escrow - amount ||
            afterState.deficit != before.deficit ||
            usd.balanceOf(party) != balanceBefore + amount
        ) withdrawalMismatch = true;
    }

    function withdrawFeesFuzz(uint256 seed) external {
        uint256 claim = book.feeClaim();
        uint256 amount = claim == 0 ? 1 : bound(seed, 1, claim * 2);
        BookState memory before = _snapshot();
        uint256 balanceBefore = usd.balanceOf(feeRecipient);

        vm.prank(feeRecipient);
        try book.withdrawFees(amount) {
            if (before.deficit != 0) withdrewFeesWhileDeficit = true;
            if (
                book.feeClaim() != before.feeClaim - amount ||
                book.accountedEscrow() != before.escrow - amount ||
                usd.balanceOf(feeRecipient) != balanceBefore + amount
            ) withdrawalMismatch = true;
        } catch {}
    }

    function coverFuzz(uint256 seed) external {
        uint256 deficit = book.outstandingDeficit();
        if (deficit == 0) return;
        uint256 amount = bound(seed, 1, deficit);
        BookState memory before = _snapshot();
        uint256 bookBefore = usd.balanceOf(address(book));
        uint256 payerBefore = usd.balanceOf(address(this));

        try book.coverDeficit(amount) {
            successfulCovers++;
            BookState memory afterState = _snapshot();
            if (afterState.deficit != before.deficit - amount) coverAccountingMismatch = true;
            if (
                afterState.escrow != before.escrow + amount ||
                usd.balanceOf(address(book)) != bookBefore + amount ||
                usd.balanceOf(address(this)) != payerBefore - amount
            ) coverAccountingMismatch = true;
            if (
                afterState.longClaim != before.longClaim ||
                afterState.shortClaim != before.shortClaim ||
                afterState.feeClaim != before.feeClaim ||
                book.totalClaims() != before.longClaim + before.shortClaim + before.feeClaim
            ) coverCreditedClaim = true;
            if (afterState.deficit == 0 && afterState.phase != uint8(AfterhoursTypes.Phase.CLOSED)) {
                coverAccountingMismatch = true;
            }
        } catch {}

        try book.coverDeficit(0) {
            coverZeroAccepted = true;
        } catch {}
        if (before.deficit != type(uint256).max) {
            try book.coverDeficit(before.deficit + 1) {
                coverOverflowAccepted = true;
            } catch {}
        }
    }

    function openSessionFuzz(uint256 priceSeed, uint256 cutoffSeed) external {
        int256 price = int256(bound(priceSeed, 1e18, 300e18));
        AfterhoursTypes.Phase phase = book.phase();
        if (phase == AfterhoursTypes.Phase.PAUSED_INSOLVENT) {
            if (_open(price, block.timestamp, block.timestamp + 300)) {
                openInDeficitAccepted = true;
            }
            return;
        }
        if (phase != AfterhoursTypes.Phase.UNOPENED && phase != AfterhoursTypes.Phase.CLOSED) return;
        if (book.outstandingDeficit() != 0) return;
        if (book.longClaim() < MIN_MARGIN || book.shortClaim() < MIN_MARGIN) return;

        uint256 advance = lastCloseEffectiveAt + 1;
        if (block.timestamp < advance) vm.warp(advance);
        uint256 effectiveAt = block.timestamp;
        uint256 cutoff = effectiveAt - 1 + bound(cutoffSeed, 200, 3000);
        _open(price, effectiveAt, cutoff);
    }

    function orderProbe(bool longSide, uint8 corruptionSeed, bool wrongSide, uint256 limitSeed)
        external
    {
        if (book.phase() != AfterhoursTypes.Phase.ACTIVE) return;
        if (block.timestamp >= book.orderCutoff()) return;
        uint256 basis = book.entryBasis();
        if (basis == 0 || basis > 1e24) return;
        address party = longSide ? longParty : shortParty;
        uint8 side = longSide ? AfterhoursTypes.SIDE_LONG : AfterhoursTypes.SIDE_SHORT;
        bytes32 slot = AfterhoursTypes.orderSlot(book.currentSession(), book.currentRound());
        if (book.pairOrders(keccak256(abi.encode(slot, side))) != bytes32(0)) return;
        if ((longSide ? book.longClaim() : book.shortClaim()) < book.minSessionMargin()) return;

        int256 limitPrice;
        if (longSide) limitPrice = int256(basis) + int256(bound(limitSeed, 0, 200e18));
        else limitPrice = int256(basis) - int256(bound(limitSeed, 0, basis - 1));
        uint256 nonce = longSide ? ++nextLongNonce : ++nextShortNonce;
        AfterhoursTypes.Order memory o = _makeOrder(party, side, limitPrice, nonce);
        address signer = party;
        uint256 priv = longSide ? pkLong : pkShort;
        uint8 kind = uint8(bound(corruptionSeed, 0, 12));

        if (wrongSide) {
            o.side = longSide ? AfterhoursTypes.SIDE_SHORT : AfterhoursTypes.SIDE_LONG;
        }
        if (kind == 1) o.book = address(uint160(address(book)) ^ 1);
        else if (kind == 2) o.chainId = block.chainid + 1;
        else if (kind == 3) o.instrumentKey = bytes32(uint256(book.instrumentKey()) ^ 1);
        else if (kind == 4) o.sessionId += 1;
        else if (kind == 5) o.roundId += 1;
        else if (kind == 6) o.size += 1;
        else if (kind == 7) o.expiry += 1;
        else if (kind == 8) o.expiry = block.timestamp;
        else if (kind == 9) o.party = longSide ? shortParty : longParty;
        else if (kind == 10) {
            o.party = attacker;
            signer = attacker;
            priv = pkAttacker;
        } else if (kind == 11) priv = pkAttacker;
        else if (kind == 12) o.limitPrice = -1;

        bool valid = kind == 0 && !wrongSide;
        (bytes32 digest, bytes memory signature) = _signOrder(o, priv);
        BookState memory before = _snapshot();
        vm.prank(signer);
        try book.submitOrder(o, signature) returns (bytes32 written) {
            if (!valid) corruptOrderAccepted = true;
            if (kind == 10) outsiderOrderAccepted = true;
            if (kind == 11) forgedOrderAccepted = true;
            if (written != digest) corruptOrderAccepted = true;
            if (o.party != longParty && o.party != shortParty) {
                wrongPartyOrderAccepted = true;
            }
            if (
                (o.party == longParty && o.side != AfterhoursTypes.SIDE_LONG) ||
                (o.party == shortParty && o.side != AfterhoursTypes.SIDE_SHORT)
            ) wrongSideAccepted = true;
            SessionBook.OrderRecord memory rec =
                ISessionBookRecords(address(book)).orderRecords(digest);
            if (
                !rec.exists || rec.party != o.party || rec.side != o.side ||
                rec.size != int256(book.positionSize()) || rec.sessionId != o.sessionId ||
                rec.roundId != o.roundId || rec.nonce != o.nonce ||
                rec.limitPrice != o.limitPrice || !book.usedNonces(o.party, o.nonce)
            ) corruptOrderAccepted = true;
            BookState memory afterState = _snapshot();
            if (
                afterState.longClaim != before.longClaim ||
                afterState.shortClaim != before.shortClaim ||
                afterState.feeClaim != before.feeClaim ||
                afterState.escrow != before.escrow || afterState.deficit != before.deficit
            ) settlementWithoutPair = true;
            _pairCheck(slot);
        } catch {
            if (valid) validOrderRejected = true;
        }
    }

    function freezeCutoffFuzz() external {
        if (book.phase() != AfterhoursTypes.Phase.ACTIVE) return;
        bytes32 slot = AfterhoursTypes.orderSlot(book.currentSession(), book.currentRound());
        bytes32 dl = book.pairOrders(keccak256(abi.encode(slot, AfterhoursTypes.SIDE_LONG)));
        bytes32 ds = book.pairOrders(keccak256(abi.encode(slot, AfterhoursTypes.SIDE_SHORT)));
        bool wasPaired = book.paired(slot);
        if (block.timestamp < book.orderCutoff()) vm.warp(book.orderCutoff());
        try book.freezeCutoff() {
            if (book.phase() != AfterhoursTypes.Phase.CUTOFF || book.paired(slot) != wasPaired) {
                freezeMismatch = true;
            }
            if (!wasPaired && dl != ds) {
                bytes32 digest = dl != bytes32(0) ? dl : ds;
                SessionBook.OrderRecord memory rec =
                    ISessionBookRecords(address(book)).orderRecords(digest);
                uint256 claim = rec.party == longParty ? book.longClaim() : book.shortClaim();
                if (book.unmatchedRecoverable(slot, rec.party) != claim) freezeMismatch = true;
            }
        } catch {}
    }

    function closeSessionFuzz(uint256 priceSeed, uint8 reasonSeed) external {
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
        } else if (reasonSeed % 2 == 0) {
            vm.warp(cutoff);
            reason = AfterhoursTypes.CLOSE_SCHEDULED;
            effectiveAt = cutoff;
        } else {
            reason = AfterhoursTypes.CLOSE_UNSCHEDULED;
            effectiveAt = block.timestamp;
        }
        int256 price = int256(bound(priceSeed, 5e17, 600e18));
        _close(price, reason, effectiveAt);
    }

    function replayLast(bool closeAction) external {
        if (closeAction && hasClose) _replayClose();
        else if (hasOpen) _replayOpen();
        else if (hasClose) _replayClose();
    }

    function _replayClose() internal {
        BookState memory before = _snapshot();
        uint256 balanceBefore = usd.balanceOf(address(book));
        try book.onClose(address(this), lastCloseEnvelope) {
            successfulReplays++;
            if (!_sameState(before) || usd.balanceOf(address(book)) != balanceBefore) {
                replayChangedState = true;
            }
            if (book.lastCloseTransitionKey() != lastCloseKey) replayChangedState = true;
        } catch {
            replayReverted = true;
        }
    }

    function _replayOpen() internal {
        BookState memory before = _snapshot();
        uint256 balanceBefore = usd.balanceOf(address(book));
        try book.onOpen(address(this), lastOpenEnvelope) {
            successfulReplays++;
            if (!_sameState(before) || usd.balanceOf(address(book)) != balanceBefore) {
                replayChangedState = true;
            }
            if (book.lastOpenTransitionKey() != lastOpenKey) replayChangedState = true;
        } catch {
            replayReverted = true;
        }
    }

    function _sameState(BookState memory before) internal view returns (bool) {
        BookState memory a = _snapshot();
        return a.longClaim == before.longClaim && a.shortClaim == before.shortClaim &&
            a.feeClaim == before.feeClaim && a.escrow == before.escrow &&
            a.deficit == before.deficit && a.phase == before.phase &&
            a.session == before.session && a.round == before.round &&
            a.basis == before.basis && a.cutoff == before.cutoff;
    }

    function outsiderProbe() external {
        bytes memory encoded = hasOpen ? lastOpenEnvelope : lastCloseEnvelope;
        vm.prank(attacker);
        try book.onOpen(address(this), encoded) {
            forgedCallbackAccepted = true;
        } catch {}
        try book.onOpen(address(0), encoded) {
            wrongCoordinatorAccepted = true;
        } catch {}
        vm.prank(attacker);
        try book.withdrawMargin(1) {
            outsiderWithdrawalAccepted = true;
        } catch {}
        vm.prank(attacker);
        try book.withdrawFees(1) {
            outsiderWithdrawalAccepted = true;
        } catch {}
        vm.prank(attacker);
        try book.depositMarginFor(attacker, 1) {
            outsiderDepositAccepted = true;
        } catch {}

        if (book.phase() != AfterhoursTypes.Phase.ACTIVE) return;
        if (block.timestamp >= book.orderCutoff()) return;
        AfterhoursTypes.Order memory own = _makeOrder(
            attacker, AfterhoursTypes.SIDE_LONG, int256(book.entryBasis()), type(uint256).max - 1
        );
        (, bytes memory outsiderSig) = _signOrder(own, pkAttacker);
        vm.prank(attacker);
        try book.submitOrder(own, outsiderSig) {
            outsiderOrderAccepted = true;
        } catch {}

        AfterhoursTypes.Order memory forged = _makeOrder(
            longParty, AfterhoursTypes.SIDE_LONG, int256(book.entryBasis()), type(uint256).max - 2
        );
        (, bytes memory forgedSig) = _signOrder(forged, pkAttacker);
        vm.prank(longParty);
        try book.submitOrder(forged, forgedSig) {
            forgedOrderAccepted = true;
        } catch {}
    }
}
