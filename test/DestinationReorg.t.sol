// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursFixture } from "./helpers/AfterhoursFixture.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { SessionContinuityReactive } from "../src/reactive/SessionContinuityReactive.sol";

/// @dev Foundry `snapshotState` / `revertToState` branch and roll back actual EVM
/// state. They are not an RPC-fork reorg or proof of chain finality. These tests
/// prove the required state-machine re-proof behavior without clearing storage.
contract DestinationReorgTest is AfterhoursFixture {
    function _reproven(IReactive.LogRecord memory original)
        internal
        pure
        returns (IReactive.LogRecord memory replacement)
    {
        replacement = abi.decode(abi.encode(original), (IReactive.LogRecord));
        replacement.blockHash = uint256(keccak256(abi.encode("replacement-block", original.blockHash)));
        replacement.txHash = uint256(keccak256(abi.encode("replacement-tx", original.txHash)));
        replacement.logIndex = original.logIndex + 1;
    }

    function _expectUnknownAck(IReactive.LogRecord memory ack) internal {
        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        vm.expectRevert(SessionContinuityReactive.UnknownAck.selector);
        coordinator.react(ack);
    }

    function testReorgBranchRequiresReproof() public {
        IReactive.LogRecord memory original;
        (original,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        uint256 branchRoot = vm.snapshotState();

        _feed(original);
        bytes32 originalKey = coordinator.openForSession(1);
        bytes32 originalDigest = coordinator.journalOf(originalKey).digest;
        _deliverOpen(originalKey);
        assertEq(book.currentSession(), 1);
        assertTrue(book.processed(originalKey));
        assertEq(system.callbackCount(), 1);

        bool reverted = vm.revertToState(branchRoot);
        assertTrue(reverted);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.UNOPENED));
        assertEq(book.currentSession(), 0);
        assertEq(book.currentRound(), 0);
        assertEq(coordinator.openForSession(1), bytes32(0));
        assertEq(coordinator.acknowledgedOpenCount(), 0);
        assertEq(coordinator.lastOpenedSession(), 0);
        assertEq(system.callbackCount(), 0);

        IReactive.LogRecord memory replacement = _reproven(original);
        assertTrue(replacement.blockHash != original.blockHash);
        assertTrue(replacement.txHash != original.txHash);
        assertEq(replacement.data, original.data);
        _feed(replacement);

        bytes32 reopenedKey = coordinator.openForSession(1);
        assertEq(reopenedKey, originalKey);
        assertEq(coordinator.journalOf(reopenedKey).digest, originalDigest);
        assertEq(coordinator.journalOf(reopenedKey).callbackRequests, 1);
        assertEq(system.callbackCount(), 1);

        IReactive.LogRecord memory reopenedAck = _deliverOpen(reopenedKey);
        _feed(reopenedAck);
        assertTrue(coordinator.journalOf(reopenedKey).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(coordinator.lastOpenedSession(), 1);
        assertEq(book.currentSession(), 1);
        assertEq(book.currentRound(), 1);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        book.assertAccounting();
    }

    function testOrphanedAckDoesNotAdvanceTerminalState() public {
        IReactive.LogRecord memory original;
        (original,) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        uint256 branchRoot = vm.snapshotState();

        _feed(original);
        bytes32 orphanedKey = coordinator.openForSession(1);
        IReactive.LogRecord memory orphanedAck = _deliverOpen(orphanedKey);
        assertEq(book.currentSession(), 1);
        assertTrue(book.processed(orphanedKey));

        bool reverted = vm.revertToState(branchRoot);
        assertTrue(reverted);
        assertEq(coordinator.openForSession(1), bytes32(0));
        assertEq(coordinator.acknowledgedOpenCount(), 0);
        assertEq(coordinator.lastOpenedSession(), 0);
        assertEq(coordinator.lastClosedSession(), 0);
        assertEq(book.currentSession(), 0);
        assertEq(book.currentRound(), 0);
        assertFalse(book.processed(orphanedKey));
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.UNOPENED));

        _expectUnknownAck(orphanedAck);

        assertFalse(coordinator.journalOf(orphanedKey).requested);
        assertFalse(coordinator.journalOf(orphanedKey).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 0);
        assertEq(coordinator.lastOpenedSession(), 0);
        assertEq(coordinator.lastClosedSession(), 0);
        assertEq(book.currentSession(), 0);
        assertFalse(book.processed(orphanedKey));
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.UNOPENED));
    }
}
