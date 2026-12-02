// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursFixture } from "../helpers/AfterhoursFixture.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";

contract DivergenceSafeCloseTest is AfterhoursFixture {
    function testOperatorSafeCloseAbortsWithoutReversingOrResuming() public {
        _openSessionOne();
        _submitPairedOrders();
        bytes32 observedStateHash = keccak256("different destination receipt");
        book.declareDiverged(observedStateHash);
        assertTrue(book.divergentPayload(observedStateHash));
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.DIVERGED));

        AfterhoursTypes.Order memory late = _order(true);
        bytes memory signature = _signOrder(late, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.OrderNotActive.selector);
        book.submitOrder(late, signature);

        vm.prank(intruder);
        vm.expectRevert(SessionBook.NotDeployer.selector);
        book.safeCloseAfterDivergence();

        uint64 round = book.currentRound();
        book.safeCloseAfterDivergence();
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(book.currentRound(), round);
        assertEq(book.lastCloseTransitionKey(), bytes32(0));
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.feeClaim(), 0);
        assertEq(book.outstandingDeficit(), 0);
        vm.expectRevert(SessionBook.InvalidPhase.selector);
        book.safeCloseAfterDivergence();

        vm.prank(longParty);
        book.withdrawMargin(MARGIN);
        vm.prank(shortParty);
        book.withdrawMargin(MARGIN);
        assertEq(book.accountedEscrow(), 0);
        assertEq(usd.balanceOf(longParty), MARGIN);
        assertEq(usd.balanceOf(shortParty), MARGIN);
    }
}
