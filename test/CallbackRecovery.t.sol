// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursFixture } from "./helpers/AfterhoursFixture.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { SessionContinuityReactive } from "../src/reactive/SessionContinuityReactive.sol";

contract CallbackRecoveryTest is AfterhoursFixture {
    function testRetryUsesOnlyStoredPayloadAndStopsAtLimitAndAck() public {
        IReactive.LogRecord memory openEvidence;
        (openEvidence,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(1);
        bytes memory storedPayload = coordinator.callbackPayload(openKey);
        uint256 callbacksBefore = system.callbackCount();

        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        assertEq(callbacksBefore, 1);

        vm.chainId(REACTIVE_CHAIN);
        vm.prank(intruder);
        vm.expectRevert(SessionContinuityReactive.Unauthorized.selector);
        coordinator.retryCallback(openKey);

        for (uint8 ordinal = 1; ordinal < 8; ++ordinal) {
            vm.chainId(REACTIVE_CHAIN);
            coordinator.retryCallback(openKey);
            assertEq(coordinator.journalOf(openKey).callbackRequests, ordinal + 1);
            assertEq(coordinator.callbackPayload(openKey), storedPayload);
            assertEq(coordinator.openForSession(1), openKey);
            assertEq(system.callbackCount(), callbacksBefore + ordinal);
            assertFalse(coordinator.journalOf(openKey).acknowledged);
        }

        assertEq(coordinator.journalOf(openKey).callbackRequests, 8);
        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.retryCallback(openKey);
        assertEq(coordinator.callbackPayload(openKey), storedPayload);
        assertEq(system.callbackCount(), callbacksBefore + 7);

        IReactive.LogRecord memory openAck = _deliverOpen(openKey);
        _feed(openAck);
        assertTrue(coordinator.journalOf(openKey).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(book.currentSession(), 1);

        vm.chainId(REACTIVE_CHAIN);
        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.retryCallback(openKey);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(system.callbackCount(), callbacksBefore + 7);
    }

    function testEquivalentOpenCallbackReplayHasNoSecondEffect() public {
        (bytes32 openKey,) = _openSessionOne();
        assertTrue(book.processed(openKey));
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        uint256 callbacksBefore = system.callbackCount();
        bytes32 originalAckTxHash = coordinator.journalOf(openKey).ackTxHash;

        IReactive.LogRecord memory replayAck = _deliverOpen(openKey);
        assertTrue(_ackData(replayAck).replayed);
        assertEq(_ackData(replayAck).longClaim, MARGIN);
        assertEq(_ackData(replayAck).shortClaim, MARGIN);
        assertEq(_ackData(replayAck).feeClaim, 0);
        assertEq(_ackData(replayAck).accountedEscrow, 2 * MARGIN);
        assertEq(_ackData(replayAck).outstandingDeficit, 0);

        _feed(replayAck);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        assertEq(coordinator.journalOf(openKey).ackTxHash, originalAckTxHash);
        assertTrue(originalAckTxHash != bytes32(replayAck.txHash));
        assertFalse(coordinator.journalOf(openKey).replayed);
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(book.currentSession(), 1);
        assertEq(book.currentRound(), 1);
        assertEq(book.entryBasis(), 100e18);
        assertEq(book.orderCutoff(), CUTOFF_1);
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        book.assertAccounting();
    }
}
