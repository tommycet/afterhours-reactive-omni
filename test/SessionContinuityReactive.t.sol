// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursFixture } from "./helpers/AfterhoursFixture.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { SessionContinuityReactive } from "../src/reactive/SessionContinuityReactive.sol";

contract SessionContinuityReactiveTest is AfterhoursFixture {
    function testEarlyOpenWithheldUntilCloseAck() public {
        _openSessionOne();
        _submitPairedOrders();

        IReactive.LogRecord memory closeEvidence;
        (closeEvidence,) = _submitClose(1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        require(closeKey != bytes32(0), "missing close");
        assertTrue(coordinator.journalOf(closeKey).requested);

        IReactive.LogRecord memory closeAck = _deliverClose(closeKey);
        assertFalse(coordinator.journalOf(closeKey).acknowledged);
        assertEq(coordinator.lastClosedSession(), 0);

        IReactive.LogRecord memory open2Evidence;
        (open2Evidence,) = _submitOpen(2, 100e18, OPEN_2, CUTOFF_2);
        uint256 callbacksBefore = system.callbackCount();
        _feed(open2Evidence);
        bytes32 open2Key = coordinator.openForSession(2);
        require(open2Key != bytes32(0), "missing pending open");

        assertFalse(coordinator.journalOf(open2Key).requested);
        assertFalse(coordinator.journalOf(open2Key).acknowledged);
        assertEq(coordinator.journalOf(open2Key).callbackRequests, 0);
        assertEq(uint8(coordinator.journalOf(open2Key).status), uint8(SessionContinuityReactive.JournalStatus.PENDING));
        assertTrue(coordinator.pendingForSession(2).exists);
        assertFalse(coordinator.pendingForSession(2).requested);
        assertEq(coordinator.pendingOpenCount(), 1);
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(coordinator.lastClosedSession(), 0);
        assertEq(book.currentSession(), 1);

        vm.chainId(REACTIVE_CHAIN);
        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.retryCallback(open2Key);

        _feed(closeAck);
        assertTrue(coordinator.journalOf(closeKey).acknowledged);
        assertEq(coordinator.lastClosedSession(), 1);
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        assertTrue(coordinator.journalOf(open2Key).requested);
        assertEq(coordinator.journalOf(open2Key).callbackRequests, 1);
        assertEq(uint8(coordinator.journalOf(open2Key).status), uint8(SessionContinuityReactive.JournalStatus.REQUESTED));
        assertTrue(coordinator.pendingForSession(2).requested);
        assertEq(coordinator.pendingOpenCount(), 0);
        assertEq(system.callbackCount(), callbacksBefore + 1);

        IReactive.LogRecord memory open2Ack = _deliverOpen(open2Key);
        _feed(open2Ack);
        assertTrue(coordinator.journalOf(open2Key).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 2);
        assertEq(book.currentSession(), 2);
        assertEq(book.currentRound(), 3);
        assertEq(book.entryBasis(), 100e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        book.assertAccounting();
    }

    function testEquivalentOriginRecoveryDoesNotDuplicateCallback() public {
        IReactive.LogRecord memory openEvidence;
        bytes32 recordDigest;
        (openEvidence, recordDigest) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(1);
        bytes memory originalCallback = coordinator.callbackPayload(openKey);
        uint256 requestBefore = coordinator.journalOf(openKey).callbackRequests;
        uint256 callbacksBefore = system.callbackCount();

        assertEq(requestBefore, 1);
        assertEq(uint8(coordinator.journalOf(openKey).status), uint8(SessionContinuityReactive.JournalStatus.REQUESTED));

        _feed(openEvidence);
        assertEq(coordinator.journalOf(openKey).callbackRequests, requestBefore);
        assertEq(system.callbackCount(), callbacksBefore);

        IReactive.LogRecord memory recovered = _recoveredEvidence(recordDigest);
        _feed(recovered);

        assertEq(coordinator.openForSession(1), openKey);
        assertEq(coordinator.journalOf(openKey).callbackRequests, requestBefore);
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(coordinator.callbackPayload(openKey), originalCallback);
        assertFalse(coordinator.journalOf(openKey).conflicted);
        assertEq(coordinator.journalOf(openKey).payload.price, 100e18);
        assertEq(coordinator.acknowledgedOpenCount(), 0);

        IReactive.LogRecord memory openAck = _deliverOpen(openKey);
        _feed(openAck);
        assertTrue(coordinator.journalOf(openKey).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(coordinator.journalOf(openKey).callbackRequests, requestBefore);
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(book.currentSession(), 1);
    }

    function _measureReact(IReactive.LogRecord memory record) internal returns (uint256 gasUsed) {
        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        uint256 gasBefore = gasleft();
        coordinator.react(record);
        gasUsed = gasBefore - gasleft();
    }

    function testReactExecutionGasBelowReleaseCeiling() public {
        IReactive.LogRecord memory open1Evidence;
        (open1Evidence,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        uint256 open1Gas = _measureReact(open1Evidence);
        bytes32 open1Key = coordinator.openForSession(1);
        IReactive.LogRecord memory open1Ack = _deliverOpen(open1Key);
        uint256 open1AckGas = _measureReact(open1Ack);

        IReactive.LogRecord memory close1Evidence;
        (close1Evidence,) = _submitClose(1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        uint256 close1Gas = _measureReact(close1Evidence);
        bytes32 close1Key = coordinator.closeForSession(1);
        IReactive.LogRecord memory close1Ack = _deliverClose(close1Key);
        uint256 close1AckGas = _measureReact(close1Ack);

        IReactive.LogRecord memory open2Evidence;
        (open2Evidence,) = _submitOpen(2, 100e18, OPEN_2, CUTOFF_2);
        uint256 open2Gas = _measureReact(open2Evidence);
        bytes32 open2Key = coordinator.openForSession(2);
        IReactive.LogRecord memory open2Ack = _deliverOpen(open2Key);
        uint256 open2AckGas = _measureReact(open2Ack);

        emit log_named_uint("react open 1 execution gas", open1Gas);
        emit log_named_uint("react open 1 ack execution gas", open1AckGas);
        emit log_named_uint("react close 1 execution gas", close1Gas);
        emit log_named_uint("react close 1 ack execution gas", close1AckGas);
        emit log_named_uint("react open 2 execution gas", open2Gas);
        emit log_named_uint("react open 2 ack execution gas", open2AckGas);

        assertLt(open1Gas, 900_000, "open evidence exceeds release gas ceiling");
        assertLt(open1AckGas, 900_000, "open acknowledgement exceeds release gas ceiling");
        assertLt(close1Gas, 900_000, "close evidence exceeds release gas ceiling");
        assertLt(close1AckGas, 900_000, "close acknowledgement exceeds release gas ceiling");
        assertLt(open2Gas, 900_000, "second open evidence exceeds release gas ceiling");
        assertLt(open2AckGas, 900_000, "second open acknowledgement exceeds release gas ceiling");
    }

    function _feedExpect(IReactive.LogRecord memory record, bytes4 reason) internal {
        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        vm.expectRevert(reason);
        coordinator.react(record);
    }

    function _cloneAck(IReactive.LogRecord memory record) internal pure returns (IReactive.LogRecord memory) {
        return abi.decode(abi.encode(record), (IReactive.LogRecord));
    }

    function testAckRetainsSourceProvenance() public {
        IReactive.LogRecord memory openEvidence;
        (openEvidence,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(1);
        require(openKey != bytes32(0), "missing open");

        IReactive.LogRecord memory ack = _deliverOpen(openKey);
        IReactive.LogRecord memory forged = _cloneAck(ack);

        forged.contractAddress = intruder;
        _feedExpect(forged, SessionContinuityReactive.InvalidSource.selector);
        forged = _cloneAck(ack);
        forged.opCode = 3;
        _feedExpect(forged, SessionContinuityReactive.InvalidSource.selector);
        forged = _cloneAck(ack);
        forged.topic0 = uint256(keccak256("WRONG_TOPIC"));
        _feedExpect(forged, SessionContinuityReactive.InvalidSource.selector);
        forged = _cloneAck(ack);
        forged.topic2 = uint256(bytes32(uint256(coordinator.journalOf(openKey).digest) ^ 1));
        _feedExpect(forged, SessionContinuityReactive.InvalidDigest.selector);
        forged = _cloneAck(ack);
        forged.topic3 = uint256(AfterhoursTypes.ACTION_CLOSE);
        _feedExpect(forged, SessionContinuityReactive.InvalidDigest.selector);
        forged = _cloneAck(ack);
        forged.topic1 = uint256(bytes32(uint256(openKey) ^ 1));
        _feedExpect(forged, SessionContinuityReactive.UnknownAck.selector);
        forged = _cloneAck(ack);
        AfterhoursTypes.AcknowledgementData memory badData = _ackData(ack);
        badData.sessionId = 2;
        forged.data = abi.encode(badData);
        _feedExpect(forged, SessionContinuityReactive.InvalidEvidence.selector);
        assertFalse(coordinator.journalOf(openKey).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 0);

        uint256 acknowledgedAt = block.timestamp;
        _feed(ack);
        assertTrue(coordinator.journalOf(openKey).acknowledged);
        assertTrue(coordinator.journalOf(openKey).requested);
        assertFalse(coordinator.journalOf(openKey).replayed);
        assertEq(coordinator.journalOf(openKey).ackTxHash, bytes32(ack.txHash));
        assertEq(coordinator.journalOf(openKey).ackBlockHash, bytes32(ack.blockHash));
        assertEq(coordinator.journalOf(openKey).ackBlockNumber, ack.blockNumber);
        assertEq(coordinator.journalOf(openKey).ackLogIndex, ack.logIndex);
        assertEq(coordinator.journalOf(openKey).acknowledgedAt, acknowledgedAt);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(coordinator.lastOpenedSession(), 1);

        _feed(ack);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(coordinator.journalOf(openKey).ackTxHash, bytes32(ack.txHash));
        assertEq(coordinator.journalOf(openKey).ackBlockHash, bytes32(ack.blockHash));
        assertEq(coordinator.journalOf(openKey).ackBlockNumber, ack.blockNumber);
        assertEq(coordinator.journalOf(openKey).ackLogIndex, ack.logIndex);
        assertFalse(coordinator.journalOf(openKey).replayed);
    }

    function testConflictBeforeAckDisputesWithoutAdvancingNextOpen() public {
        (, bytes32 openProof) = _openSessionOne();
        _submitPairedOrders();

        IReactive.LogRecord memory closeEvidence;
        (closeEvidence,) = _submitClose(1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        uint256 callbacksBefore = system.callbackCount();

        IReactive.LogRecord memory conflict = _syntheticCloseEvidence(
            1,
            2,
            101e18,
            100e18,
            CUTOFF_1,
            CUTOFF_1,
            AfterhoursTypes.CLOSE_SCHEDULED,
            openProof,
            keccak256("before-ack-conflict")
        );
        _feed(conflict);
        assertEq(coordinator.closeForSession(1), closeKey);
        assertTrue(coordinator.journalOf(closeKey).conflicted);
        assertEq(uint8(coordinator.journalOf(closeKey).status), uint8(SessionContinuityReactive.JournalStatus.DISPUTED));
        assertEq(coordinator.journalOf(closeKey).callbackRequests, 1);
        assertEq(system.callbackCount(), callbacksBefore);

        IReactive.LogRecord memory open2Evidence;
        (open2Evidence,) = _submitOpen(2, 100e18, OPEN_2, CUTOFF_2);
        _feed(open2Evidence);
        bytes32 open2Key = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(open2Key).requested);
        assertEq(coordinator.journalOf(open2Key).callbackRequests, 0);
        assertEq(coordinator.pendingOpenCount(), 1);

        IReactive.LogRecord memory closeAck = _deliverClose(closeKey);
        _feed(closeAck);
        assertTrue(coordinator.journalOf(closeKey).acknowledged);
        assertTrue(coordinator.journalOf(closeKey).conflicted);
        assertEq(uint8(coordinator.journalOf(closeKey).status), uint8(SessionContinuityReactive.JournalStatus.DISPUTED));
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        assertEq(coordinator.lastClosedSession(), 0);
        assertFalse(coordinator.journalOf(open2Key).requested);
        assertEq(coordinator.journalOf(open2Key).callbackRequests, 0);
        assertEq(coordinator.pendingOpenCount(), 1);
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(book.currentSession(), 1);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertFalse(book.processed(open2Key));

        vm.chainId(REACTIVE_CHAIN);
        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.retryCallback(open2Key);
    }

    function testConflictAfterAckRetainsEffectButWithholdsNextOpen() public {
        (, bytes32 openProof) = _openSessionOne();
        _submitPairedOrders();
        (bytes32 closeKey,) = _closeSessionOne(100e18);
        assertTrue(coordinator.journalOf(closeKey).acknowledged);
        assertEq(coordinator.lastClosedSession(), 1);
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        uint256 callbacksBefore = system.callbackCount();

        IReactive.LogRecord memory conflict = _syntheticCloseEvidence(
            1,
            2,
            101e18,
            100e18,
            CUTOFF_1,
            CUTOFF_1,
            AfterhoursTypes.CLOSE_SCHEDULED,
            openProof,
            keccak256("after-ack-conflict")
        );
        _feed(conflict);
        assertEq(coordinator.closeForSession(1), closeKey);
        assertTrue(coordinator.journalOf(closeKey).acknowledged);
        assertTrue(coordinator.journalOf(closeKey).conflicted);
        assertEq(uint8(coordinator.journalOf(closeKey).status), uint8(SessionContinuityReactive.JournalStatus.DISPUTED));
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        assertEq(coordinator.lastClosedSession(), 1);
        assertEq(coordinator.journalOf(closeKey).callbackRequests, 1);
        assertEq(system.callbackCount(), callbacksBefore);

        IReactive.LogRecord memory open2Evidence;
        (open2Evidence,) = _submitOpen(2, 100e18, OPEN_2, CUTOFF_2);
        _feed(open2Evidence);
        bytes32 open2Key = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(open2Key).requested);
        assertEq(coordinator.journalOf(open2Key).callbackRequests, 0);
        assertEq(uint8(coordinator.journalOf(open2Key).status), uint8(SessionContinuityReactive.JournalStatus.PENDING));
        assertEq(coordinator.pendingOpenCount(), 1);
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(book.currentSession(), 1);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertFalse(book.processed(open2Key));
        assertEq(coordinator.lastClosedSession(), 1);

        vm.chainId(REACTIVE_CHAIN);
        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.retryCallback(open2Key);
    }

    function testConflictedAcknowledgedOpenBlocksCloseNextOpenAndCoveredResume() public {
        (IReactive.LogRecord memory openEvidence,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(1);
        _feed(_deliverOpen(openKey));
        assertTrue(coordinator.journalOf(openKey).acknowledged);
        assertFalse(coordinator.lineageConflicted());
        _submitPairedOrders();
        uint256 callbacksBefore = system.callbackCount();

        AfterhoursTypes.Payload memory competingPayload = _payload(
            1, 1, AfterhoursTypes.ACTION_OPEN, 101e18, 101e18, T0, CUTOFF_1, 0
        );
        bytes32 competingRecord = AfterhoursTypes.recordDigest(
            BASE_CHAIN, address(origin), competingPayload, bytes32(0)
        );
        openEvidence.data = abi.encode(
            competingPayload.roundId,
            competingPayload.price,
            competingPayload.basis,
            competingPayload.effectiveAt,
            competingPayload.orderCutoff,
            competingPayload.closeReason,
            competingRecord,
            keccak256("competing-open-evidence"),
            bytes32(0)
        );
        openEvidence.blockHash = uint256(keccak256("competing-open-block"));
        openEvidence.txHash = uint256(keccak256("competing-open-tx"));
        openEvidence.logIndex++;
        _feed(openEvidence);

        assertTrue(coordinator.lineageConflicted());
        assertTrue(coordinator.journalOf(openKey).acknowledged);
        assertTrue(coordinator.journalOf(openKey).conflicted);
        assertEq(
            uint8(coordinator.journalOf(openKey).status),
            uint8(SessionContinuityReactive.JournalStatus.DISPUTED)
        );
        assertEq(system.callbackCount(), callbacksBefore);

        (IReactive.LogRecord memory closeEvidence,) = _submitClose(
            1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED
        );
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        assertFalse(coordinator.journalOf(closeKey).requested);
        assertFalse(coordinator.journalOf(closeKey).acknowledged);
        assertEq(coordinator.journalOf(closeKey).callbackRequests, 0);
        assertEq(
            uint8(coordinator.journalOf(closeKey).status),
            uint8(SessionContinuityReactive.JournalStatus.PENDING)
        );
        assertEq(system.callbackCount(), callbacksBefore);
        assertEq(book.currentSession(), 1);
        assertEq(book.currentRound(), 1);

        (IReactive.LogRecord memory open2Evidence,) = _submitOpen(2, 100e18, OPEN_2, CUTOFF_2);
        _feed(open2Evidence);
        bytes32 open2Key = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(open2Key).requested);
        assertEq(coordinator.journalOf(open2Key).callbackRequests, 0);
        assertEq(coordinator.pendingOpenCount(), 1);
        assertEq(system.callbackCount(), callbacksBefore);

        vm.chainId(REACTIVE_CHAIN);
        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.resumeOpenAfterCoverage(2);
        assertEq(system.callbackCount(), callbacksBefore);
        assertTrue(coordinator.lineageConflicted());
    }

}
