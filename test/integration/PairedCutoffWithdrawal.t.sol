// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursFixture } from "../helpers/AfterhoursFixture.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";

contract PairedCutoffWithdrawalTest is AfterhoursFixture {
    function testPairedCutoffCannotWithdrawCommittedMargin() public {
        _openSessionOne();
        _submitPairedOrders();
        vm.warp(CUTOFF_1);
        book.freezeCutoff();

        bytes32 slot = AfterhoursTypes.orderSlot(1, 1);
        assertTrue(book.paired(slot));
        assertEq(book.unmatchedRecoverable(slot, longParty), 0);
        assertEq(book.unmatchedRecoverable(slot, shortParty), 0);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CUTOFF));

        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidPhase.selector);
        book.withdrawMargin(1);
        vm.prank(shortParty);
        vm.expectRevert(SessionBook.InvalidPhase.selector);
        book.withdrawMargin(1);
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.accountedEscrow(), 2 * MARGIN);

        _closeSessionOne(105e18);
        assertEq(book.longClaim(), 105e18);
        assertEq(book.shortClaim(), 95e18);
        assertEq(book.outstandingDeficit(), 0);

        vm.prank(longParty);
        book.withdrawMargin(105e18);
        vm.prank(shortParty);
        book.withdrawMargin(95e18);
        assertEq(book.accountedEscrow(), 0);
        book.assertAccounting();
    }
}
