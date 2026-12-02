// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursFixture } from "../helpers/AfterhoursFixture.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { SessionContinuityReactive } from "../../src/reactive/SessionContinuityReactive.sol";

contract SequencingHardeningTest is AfterhoursFixture {
    function testCrossChainRegistrationDoesNotInspectRemoteBytecode() public {
        vm.chainId(REACTIVE_CHAIN);
        SessionContinuityReactive remote = new SessionContinuityReactive(
            address(this), BASE_CHAIN, address(origin), instrumentKey, DEST_CHAIN, SYSTEM, 500_000, 500_000, 0
        );
        address remoteBook = address(0x123456789);
        assertEq(remoteBook.code.length, 0);
        remote.configureDestination(remoteBook, 500_000, 500_000);
        assertEq(remote.book(), remoteBook);
    }

    function _closedSession() internal {
        _openSessionOne();
        _closeSessionOne(100e18);
    }

    function _encodedOpen(AfterhoursTypes.Payload memory p) internal view returns (bytes memory) {
        bytes32 digest = AfterhoursTypes.payloadDigest(DEST_CHAIN, address(book), address(coordinator), p);
        bytes32 transition = AfterhoursTypes.transitionKey(
            REACTIVE_CHAIN, address(coordinator), BASE_CHAIN, address(origin), DEST_CHAIN, address(book), digest
        );
        return abi.encode(AfterhoursTypes.CallbackEnvelope({transitionKey: transition, digest: digest, payload: p}));
    }

    function _rejectNextOpen(AfterhoursTypes.Payload memory p, bytes4 reason) internal {
        _closedSession();
        vm.chainId(DEST_CHAIN);
        vm.warp(OPEN_2);
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(reason);
        book.onOpen(address(coordinator), _encodedOpen(p));
    }

    function testCloseBindsNextOpenToNextRound() public {
        AfterhoursTypes.Payload memory open = _payload(2, 2, AfterhoursTypes.ACTION_OPEN, 100e18, 100e18, OPEN_2, CUTOFF_2, 0);
        _rejectNextOpen(open, SessionBook.InvalidSession.selector);
    }

    function testCloseBindsNextOpenToLastPrice() public {
        AfterhoursTypes.Payload memory open = _payload(2, 3, AfterhoursTypes.ACTION_OPEN, 101e18, 101e18, OPEN_2, CUTOFF_2, 0);
        _rejectNextOpen(open, SessionBook.InvalidTransition.selector);
    }

    function testDelayedOpenCannotActivateExpiredSession() public {
        AfterhoursTypes.Payload memory open = _payload(2, 3, AfterhoursTypes.ACTION_OPEN, 100e18, 100e18, OPEN_2, CUTOFF_2, 0);
        _closedSession();
        vm.chainId(DEST_CHAIN);
        vm.warp(CUTOFF_2);
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidCutoff.selector);
        book.onOpen(address(coordinator), _encodedOpen(open));
    }

    function testInsolventCloseWithholdsOpenUntilExplicitResume() public {
        _openSessionOne();
        _submitPairedOrders();
        _closeSessionOne(205e18);
        assertEq(book.outstandingDeficit(), 5e18);

        (IReactive.LogRecord memory evidence, ) = _submitOpen(2, 205e18, OPEN_2, CUTOFF_2);
        _feed(evidence);
        bytes32 openKey = coordinator.openForSession(2);
        SessionContinuityReactive.Journal memory pending = coordinator.journalOf(openKey);
        assertEq(uint8(pending.status), uint8(SessionContinuityReactive.JournalStatus.PENDING));
        assertFalse(pending.requested);
        assertEq(pending.callbackRequests, 0);
        assertEq(coordinator.pendingOpenCount(), 1);

        usd.mint(address(this), 5e18);
        book.coverDeficit(5e18);
        usd.mint(address(this), 50e18);
        vm.recordLogs();
        book.depositMarginFor(shortParty, 50e18);
        _feed(_capturedReadiness(keccak256("sequencing-ready")));
        vm.warp(OPEN_2);
        assertTrue(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        assertEq(coordinator.pendingOpenCount(), 0);

        vm.chainId(REACTIVE_CHAIN);
        coordinator.retryCallback(openKey);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 2);
        _feed(_deliverOpen(openKey));
        assertEq(book.currentSession(), 2);
        assertEq(book.entryBasis(), 205e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        assertEq(coordinator.acknowledgedOpenCount(), 2);
        book.assertAccounting();
    }

    function testFirstRequestTimestampMatchesArrival() public {
        _openSessionOne();
        bytes32 openKey = coordinator.openForSession(1);
        assertEq(coordinator.journalOf(openKey).requestedAt, T0);
    }
}
