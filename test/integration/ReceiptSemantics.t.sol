// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AfterhoursFixture} from "../helpers/AfterhoursFixture.sol";
import {AfterhoursTypes} from "../../src/shared/AfterhoursTypes.sol";
import {IReactive} from "@reactive/interfaces/IReactive.sol";

/// @notice A replay repeats the original economic result; it is not a fresh balance snapshot.
/// @dev Conservative local model: 100k is reserved from the requested budget.
/// This is not an assertion about current public proxy billing parameters.
contract ConservativeCallbackProxy {
    function deliver(address target, bytes calldata callData, uint256 requestedGas) external {
        (bool ok, bytes memory reason) = target.call{gas: requestedGas - 100_000}(callData);
        if (!ok) assembly { revert(add(reason, 32), mload(reason)) }
    }
}

contract ReceiptSemanticsTest is AfterhoursFixture {
    function _assertSameResult(IReactive.LogRecord memory original, IReactive.LogRecord memory replayed)
        internal pure
    {
        AfterhoursTypes.AcknowledgementData memory a = _ackData(original);
        AfterhoursTypes.AcknowledgementData memory b = _ackData(replayed);
        assertFalse(a.replayed);
        assertTrue(b.replayed);
        assertEq(replayed.topic1, original.topic1);
        assertEq(replayed.topic2, original.topic2);
        assertEq(replayed.topic3, original.topic3);
        assertEq(b.sessionId, a.sessionId);
        assertEq(b.roundId, a.roundId);
        assertEq(b.longClaim, a.longClaim, "historical long claim");
        assertEq(b.shortClaim, a.shortClaim, "historical short claim");
        assertEq(b.feeClaim, a.feeClaim, "historical fee claim");
        assertEq(b.accountedEscrow, a.accountedEscrow, "historical escrow");
        assertEq(b.outstandingDeficit, a.outstandingDeficit, "historical deficit");
    }

    function _settleDeficitWithoutAck() internal returns (bytes32 closeKey, IReactive.LogRecord memory ack) {
        _openSessionOne();
        _submitPairedOrders();
        (IReactive.LogRecord memory evidence,) = _submitClose(
            1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED
        );
        _feed(evidence);
        closeKey = coordinator.closeForSession(1);
        ack = _deliverClose(closeKey);
        assertEq(_ackData(ack).outstandingDeficit, 5e18);
        assertFalse(coordinator.journalOf(closeKey).acknowledged);
    }

    function testCloseReplayAfterCoverageKeepsOriginalEconomicResult() public {
        (bytes32 closeKey, IReactive.LogRecord memory original) = _settleDeficitWithoutAck();
        vm.chainId(DEST_CHAIN);
        book.coverDeficit(5e18);
        assertEq(book.outstandingDeficit(), 0);
        IReactive.LogRecord memory repeated = _deliverClose(closeKey);
        _assertSameResult(original, repeated);
        assertEq(book.accountedEscrow(), 205e18);
        assertEq(book.outstandingDeficit(), 0, "receipt replay must not undo coverage");
        book.assertAccounting();
    }

    function testReplayArrivingBeforeOriginalAckCannotRewriteCoordinatorDeficit() public {
        (bytes32 closeKey, IReactive.LogRecord memory original) = _settleDeficitWithoutAck();
        vm.chainId(DEST_CHAIN);
        book.coverDeficit(5e18);
        (IReactive.LogRecord memory nextOpen,) = _submitOpen(2, 205e18, OPEN_2, CUTOFF_2);
        _feed(nextOpen);
        bytes32 nextKey = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(nextKey).requested);
        IReactive.LogRecord memory repeated = _deliverClose(closeKey);
        _feed(repeated);
        assertFalse(coordinator.journalOf(nextKey).requested, "replay must preserve positive-deficit scheduling gate");
        _feed(original);
        assertFalse(coordinator.journalOf(nextKey).requested);
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        assertEq(book.outstandingDeficit(), 0, "current deficit differs from historical receipt");
    }

    function testOpenReplayAfterDepositKeepsOriginalEconomicResult() public {
        (IReactive.LogRecord memory evidence,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(evidence);
        bytes32 openKey = coordinator.openForSession(1);
        IReactive.LogRecord memory original = _deliverOpen(openKey);
        vm.chainId(DEST_CHAIN);
        book.depositMarginFor(longParty, 7e18);
        IReactive.LogRecord memory repeated = _deliverOpen(openKey);
        _assertSameResult(original, repeated);
        assertEq(book.longClaim(), 107e18, "replay leaves current deposits intact");
        assertEq(book.accountedEscrow(), 207e18);
    }

    function _coldProxyDelivery(bytes memory callData) private {
        // Probe storage reads, then roll back and cool every accessed book/token slot.
        uint256 snapshot = vm.snapshotState();
        vm.record();
        vm.prank(CALLBACK_PROXY_BLUE);
        (bool ok,) = address(book).call(callData);
        assertTrue(ok);
        (bytes32[] memory bookReads, bytes32[] memory bookWrites) = vm.accesses(address(book));
        (bytes32[] memory tokenReads, bytes32[] memory tokenWrites) = vm.accesses(address(usd));
        assertTrue(vm.revertToState(snapshot));
        for (uint256 i; i < bookReads.length; ++i) vm.coolSlot(address(book), bookReads[i]);
        for (uint256 i; i < tokenReads.length; ++i) vm.coolSlot(address(usd), tokenReads[i]);
        for (uint256 i; i < bookWrites.length; ++i) vm.coolSlot(address(book), bookWrites[i]);
        for (uint256 i; i < tokenWrites.length; ++i) vm.coolSlot(address(usd), tokenWrites[i]);
        vm.cool(address(book)); vm.cool(address(usd));
        uint256 start = gasleft();
        ConservativeCallbackProxy(CALLBACK_PROXY_BLUE).deliver{gas: 500_000}(address(book), callData, 500_000);
        emit log_named_uint("cold conservative proxy delivery gas (100k reserve)", start - gasleft());
    }

    function testColdPairedCloseOpenAndReplayFitConservativeProxyModel() public {
        ConservativeCallbackProxy template = new ConservativeCallbackProxy();
        vm.etch(CALLBACK_PROXY_BLUE, address(template).code);
        (IReactive.LogRecord memory evidence,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(evidence);
        bytes32 openKey = coordinator.openForSession(1);
        vm.chainId(DEST_CHAIN);
        _coldProxyDelivery(abi.encodeWithSignature("onOpen(address,bytes)", address(coordinator), coordinator.callbackPayload(openKey)));
        _feed(_deliverOpen(openKey));
        // A real paired branch, including deficit storage and readiness emission.
        _submitPairedOrders();
        (evidence,) = _submitClose(1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(evidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        vm.chainId(DEST_CHAIN);
        bytes memory callData = abi.encodeWithSignature("onClose(address,bytes)", address(coordinator), coordinator.callbackPayload(closeKey));
        _coldProxyDelivery(callData);
        _coldProxyDelivery(callData);
        book.assertAccounting();
    }

    function testOldCloseReplayAfterNewCloseCannotRegressEpochPointers() public {
        _openSessionOne();
        (bytes32 firstClose,) = _closeSessionOne(100e18);
        _reopenSessionTwo();
        (IReactive.LogRecord memory evidence,) = _submitClose(
            2, 101e18, CUTOFF_2, CUTOFF_2, AfterhoursTypes.CLOSE_SCHEDULED
        );
        _feed(evidence);
        bytes32 latestClose = coordinator.closeForSession(2);
        _feed(_deliverClose(latestClose));
        assertTrue(latestClose != firstClose);
        bytes32 latestProof = book.lastCloseAckProof();
        uint64 latestRound = book.currentRound();
        int256 latestPrice = book.lastClosePrice();
        _deliverClose(firstClose);
        assertEq(book.lastCloseTransitionKey(), latestClose, "historical replay cannot regress latest close");
        assertEq(book.lastCloseAckProof(), latestProof);
        assertEq(book.currentRound(), latestRound);
        assertEq(book.currentSession(), 2);
        assertEq(book.lastClosePrice(), latestPrice);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        book.assertAccounting();
    }
}
