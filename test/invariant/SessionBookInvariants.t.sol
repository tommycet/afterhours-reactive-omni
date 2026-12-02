// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { StdInvariant } from "forge-std/StdInvariant.sol";
import { AccountingHandler } from "./AccountingHandler.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { SessionMath } from "../../src/destination/SessionMath.sol";

contract SessionBookInvariantsTest is AccountingHandler {
    function setUp() public override {
        super.setUp();
        bytes4[] memory selectors = new bytes4[](14);
        selectors[0] = this.depositLong.selector;
        selectors[1] = this.depositShort.selector;
        selectors[2] = this.orderProbe.selector;
        selectors[3] = this.withdrawMarginFuzz.selector;
        selectors[4] = this.withdrawFeesFuzz.selector;
        selectors[5] = this.coverFuzz.selector;
        selectors[6] = this.openSessionFuzz.selector;
        selectors[7] = this.orderProbe.selector;
        selectors[8] = this.freezeCutoffFuzz.selector;
        selectors[9] = this.closeSessionFuzz.selector;
        selectors[10] = this.replayLast.selector;
        selectors[11] = this.outsiderProbe.selector;
        selectors[12] = this.withdrawMarginFuzz.selector;
        selectors[13] = this.orderProbe.selector;
        targetSelector(StdInvariant.FuzzSelector({addr: address(this), selectors: selectors}));
        targetContract(address(this));
    }

    function _assertAccounting() internal view {
        assertEq(book.totalClaims(), book.accountedEscrow() + book.outstandingDeficit());
        assertGe(usd.balanceOf(address(book)), book.accountedEscrow());
        assertEq(
            book.totalClaims(),
            book.longClaim() + book.shortClaim() + book.feeClaim()
        );
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_conservationAndBacking() public {
        _assertAccounting();
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_deficitBlocksWithdrawals() public {
        assertFalse(withdrewWhileDeficit);
        assertFalse(withdrewFeesWhileDeficit);
        assertFalse(withdrawalMismatch);
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_coverOnlyReconstitutesEscrow() public {
        assertFalse(coverCreditedClaim);
        assertFalse(coverAccountingMismatch);
        assertFalse(coverZeroAccepted);
        assertFalse(coverOverflowAccepted);
        assertFalse(openInDeficitAccepted);
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_onlyFixedPartiesAndSignatures() public {
        assertFalse(wrongPartyOrderAccepted);
        assertFalse(wrongSideAccepted);
        assertFalse(corruptOrderAccepted);
        assertFalse(outsiderOrderAccepted);
        assertFalse(forgedOrderAccepted);
        assertFalse(validOrderRejected);
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_exactPairEconomicsOnly() public {
        assertFalse(pairShapeBroken);
        assertFalse(settlementWithoutPair);
        assertFalse(settlementMismatch);
        assertFalse(doubleSettlement);
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_replayIsIdempotent() public {
        assertFalse(replayChangedState);
        assertFalse(replayReverted);
        assertFalse(ackMarkerMissing);
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_callbacksAndPartySurfaceAreAuthorized() public {
        assertFalse(forgedCallbackAccepted);
        assertFalse(wrongCoordinatorAccepted);
        assertFalse(outsiderWithdrawalAccepted);
        assertFalse(outsiderDepositAccepted);
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 48
    function invariant_openAndFreezeStayConsistent() public {
        assertFalse(openStateMismatch);
        assertFalse(freezeMismatch);
    }

    function test_PairedCloseDeficitCoverAndReplay() public {
        assertTrue(_open(100e18, T0, T0 + 3600), "open accepted");
        this.orderProbe(true, 0, false, 0);
        this.orderProbe(false, 0, false, 0);
        assertFalse(validOrderRejected, "well formed pair submits");
        bytes32 slot = AfterhoursTypes.orderSlot(book.currentSession(), book.currentRound());
        assertTrue(book.paired(slot), "well formed opposite sides pair");

        vm.warp(T0 + 3600);
        assertTrue(_close(201e18, AfterhoursTypes.CLOSE_SCHEDULED, T0 + 3600), "close accepted");
        SessionMath.CloseResult memory expected = SessionMath.applyClose(
            100e18, 100e18, int256(POSITION), 100e18, 201e18, HOLDING_FEE, 0, 200e18
        );
        assertEq(expected.longClaim, 200.9e18);
        assertEq(expected.shortClaim, 0);
        assertEq(expected.feeClaim, 0.1e18);
        assertEq(expected.deficit, 1e18);
        assertEq(book.longClaim(), expected.longClaim);
        assertEq(book.shortClaim(), expected.shortClaim);
        assertEq(book.feeClaim(), expected.feeClaim);
        assertEq(book.outstandingDeficit(), expected.deficit);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        assertEq(successfulSettlements, 1);

        BookState memory beforeReplay = _snapshot();
        book.onClose(address(this), lastCloseEnvelope);
        assertTrue(_sameState(beforeReplay), "replay is a no-op");
        assertEq(book.lastCloseTransitionKey(), lastCloseKey);

        vm.prank(longParty);
        vm.expectRevert(SessionBook.OutstandingDeficit.selector);
        book.withdrawMargin(1);
        vm.prank(feeRecipient);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawFees(1);

        uint256 claims = book.totalClaims();
        book.coverDeficit(0.5e18);
        assertEq(book.outstandingDeficit(), 0.5e18);
        assertEq(book.accountedEscrow(), 200.5e18);
        assertEq(book.totalClaims(), claims, "cover never credits a party");
        assertEq(book.longClaim(), expected.longClaim);
        assertEq(book.shortClaim(), expected.shortClaim);
        assertEq(book.feeClaim(), expected.feeClaim);

        book.coverDeficit(0.5e18);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(book.accountedEscrow(), claims);
        assertEq(book.totalClaims(), claims);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        _assertAccounting();
    }

    function test_UnpairedCloseAndReplayConserveClaims() public {
        assertTrue(_open(100e18, T0, T0 + 3600), "first open");
        assertTrue(_close(80e18, AfterhoursTypes.CLOSE_UNSCHEDULED, T0 + 1), "early close");
        assertEq(book.longClaim(), 100e18);
        assertEq(book.shortClaim(), 100e18);
        assertEq(book.feeClaim(), 0);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(successfulSettlements, 0);

        uint256 session = book.currentSession();
        book.onClose(address(this), lastCloseEnvelope);
        assertEq(book.longClaim(), 100e18);
        assertEq(book.shortClaim(), 100e18);
        assertEq(book.currentSession(), session);

        assertEq(book.accountedEscrow(), 200e18);
        assertEq(usd.balanceOf(address(book)), 200e18);
        _assertAccounting();
    }

    function test_OutsidePartiesCannotReadAccountingSurfaceAsWrite() public {
        vm.prank(attacker);
        vm.expectRevert(SessionBook.Unauthorized.selector);
        book.depositMarginFor(attacker, 1);
        vm.prank(attacker);
        vm.expectRevert(SessionBook.Unauthorized.selector);
        book.withdrawMargin(1);
        vm.prank(attacker);
        vm.expectRevert(SessionBook.Unauthorized.selector);
        book.withdrawFees(1);
        _assertAccounting();
    }
}
