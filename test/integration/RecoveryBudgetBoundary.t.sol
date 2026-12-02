// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AfterhoursFixture} from "../helpers/AfterhoursFixture.sol";
import {Vm} from "forge-std/Vm.sol";
import {IReactive} from "@reactive/interfaces/IReactive.sol";
import {SessionBook} from "../../src/destination/SessionBook.sol";
import {SessionContinuityReactive} from "../../src/reactive/SessionContinuityReactive.sol";
import {AfterhoursTypes} from "../../src/shared/AfterhoursTypes.sol";

/// @notice Fixed fault-schedule family, not a production transport guarantee.
contract RecoveryBudgetBoundaryTest is AfterhoursFixture {
    function testRecoveryBudgetN0() public { _run(0); }
    function testRecoveryBudgetN1() public { _run(1); }
    function testRecoveryBudgetN2() public { _run(2); }
    function testRecoveryBudgetN3() public { _run(3); }
    function testRecoveryBudgetN4() public { _run(4); }
    function testRecoveryBudgetN5() public { _run(5); }
    function testRecoveryBudgetN6() public { _run(6); }
    function testRecoveryBudgetN7() public { _run(7); }
    function testRecoveryBudgetN8() public { _run(8); }

    function _backed() internal view {
        assertEq(book.longClaim() + book.shortClaim() + book.feeClaim(), book.accountedEscrow() + book.outstandingDeficit());
        assertEq(usd.balanceOf(address(book)), book.accountedEscrow());
    }

    function _state(bytes32 key) internal view returns (string memory) {
        return string.concat('{"phase":', vm.toString(uint256(book.phase())),
            ',"session":', vm.toString(book.currentSession()), ',"round":', vm.toString(book.currentRound()),
            ',"longClaim":"', vm.toString(book.longClaim()), '","shortClaim":"', vm.toString(book.shortClaim()),
            '","feeClaim":"', vm.toString(book.feeClaim()), '","escrow":"', vm.toString(book.accountedEscrow()),
            '","deficit":"', vm.toString(book.outstandingDeficit()), '","tokenBalance":"', vm.toString(usd.balanceOf(address(book))),
            '","processed":', vm.toString(book.processed(key)), ',"timestamp":', vm.toString(block.timestamp),
            ',"cutoff":', vm.toString(CUTOFF_2), ',"minMargin":"', vm.toString(book.minSessionMargin()), '"}');
    }

    function _request(bytes32 key, uint256 ordinal) internal returns (bytes memory body) {
        vm.chainId(REACTIVE_CHAIN);
        uint256 count = system.callbackCount();
        vm.recordLogs();
        coordinator.resumeOpenAfterCoverage(2);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 emitted;
        bytes32 topic = keccak256("CallbackRequested(bytes32,bytes32,uint8,uint64,uint64,uint256,address,uint64,uint8)");
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(coordinator) && logs[i].topics[0] == topic) {
                emitted++;
                assertEq(logs[i].topics[1], key);
                assertEq(logs[i].topics[2], coordinator.journalOf(key).digest);
                (uint64 session, uint64 round, uint256 chain, address recipient, uint64 gasLimit, uint8 actualOrdinal) =
                    abi.decode(logs[i].data, (uint64,uint64,uint256,address,uint64,uint8));
                assertEq(session, 2); assertEq(round, 3); assertEq(chain, DEST_CHAIN);
                assertEq(recipient, address(book)); assertEq(gasLimit, 500_000); assertEq(actualOrdinal, ordinal);
            }
        }
        assertEq(emitted, 1);
        assertEq(system.callbackCount(), count + 1);
        assertEq(coordinator.journalOf(key).callbackRequests, ordinal);
        assertEq(system.lastChainId(), DEST_CHAIN);
        assertEq(system.lastRecipient(), address(book));
        body = coordinator.callbackPayload(key);
        // Bind the actual MockSystem request bytes to the body executed below.
        assertEq(system.lastPayload(), abi.encodeWithSelector(ON_OPEN_SELECTOR, address(0), body));
    }

    function _activate(bytes32 key, bytes memory body) internal {
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        vm.prank(CALLBACK_PROXY_BLUE);
        book.onOpen(address(coordinator), body);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 acks;
        IReactive.LogRecord memory ack;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(book) && logs[i].topics[0] == AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC) {
                acks++;
                assertEq(logs[i].topics[1], key);
                ack = _entryToRecord(logs[i], DEST_CHAIN, key);
            }
        }
        assertEq(acks, 1);
        assertFalse(_ackData(ack).replayed);
        _feed(ack);
        assertTrue(coordinator.journalOf(key).acknowledged);
        assertEq(coordinator.acknowledgedOpenCount(), 2);
        assertEq(uint256(book.phase()), uint256(AfterhoursTypes.Phase.ACTIVE));
        assertEq(book.currentSession(), 2); assertEq(book.currentRound(), 3);
        assertEq(book.entryBasis(), 205e18);
        assertTrue(book.processed(key));
        _backed();
    }

    function _run(uint256 n) internal {
        _openSessionOne(); _submitPairedOrders();
        (IReactive.LogRecord memory closeEvidence,) = _submitClose(1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        IReactive.LogRecord memory closeAck = _deliverClose(closeKey);
        uint256 historicalDeficit = _ackData(closeAck).outstandingDeficit;
        assertEq(historicalDeficit, 5e18);
        _feed(closeAck);
        assertTrue(coordinator.journalOf(closeKey).acknowledged);
        assertEq(book.longClaim(), 205e18); assertEq(book.shortClaim(), 0);
        assertEq(book.accountedEscrow(), 200e18); assertEq(book.outstandingDeficit(), 5e18);
        assertEq(uint256(book.phase()), uint256(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        (IReactive.LogRecord memory evidence,) = _submitOpen(2, 205e18, OPEN_2, CUTOFF_2);
        _feed(evidence);
        bytes32 key = coordinator.openForSession(2);
        assertNotEq(key, bytes32(0));
        assertFalse(coordinator.journalOf(key).requested);
        assertEq(coordinator.journalOf(key).callbackRequests, 0);
        assertEq(block.timestamp, OPEN_2); assertLt(block.timestamp, CUTOFF_2);
        // Owner APIs cannot consume transport budget before authenticated readiness.
        uint256 preCount = system.callbackCount();
        vm.chainId(REACTIVE_CHAIN);
        for (uint256 i; i < 8; ++i) {
            vm.expectRevert(SessionContinuityReactive.RecoveryNotReady.selector);
            coordinator.resumeOpenAfterCoverage(2);
            vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
            coordinator.retryCallback(key);
        }
        assertEq(system.callbackCount(), preCount);
        assertEq(coordinator.journalOf(key).callbackRequests, 0);
        vm.chainId(DEST_CHAIN);
        book.coverDeficit(5e18);
        vm.recordLogs();
        book.depositMarginFor(shortParty, 50e18);
        _feed(_capturedReadiness(keccak256("budget-ready")));
        assertEq(coordinator.journalOf(key).callbackRequests, 1);
        string memory actions = "[";
        bytes memory body = coordinator.callbackPayload(key);
        for (uint256 i; i < n; ++i) {
            if (i != 0) body = _request(key, i + 1);
            // A withdrawal after scheduling demonstrates live destination rejection.
            // Its readiness event is deliberately delayed: cached readiness is not a lock.
            vm.chainId(DEST_CHAIN);
            vm.prank(shortParty); book.withdrawMargin(1e18);
            string memory beforeState = _state(key);
            vm.recordLogs();
            vm.prank(CALLBACK_PROXY_BLUE);
            (bool ok, bytes memory reason) = address(book).call(abi.encodeWithSelector(ON_OPEN_SELECTOR, address(coordinator), body));
            assertFalse(ok); assertEq(reason, abi.encodeWithSelector(SessionBook.InsufficientMargin.selector));
            assertEq(vm.getRecordedLogs().length, 0);
            string memory afterState = _state(key);
            assertEq(beforeState, afterState);
            _backed();
            actions = string.concat(actions, i == 0 ? "" : ",", '{"ordinal":', vm.toString(i + 1),
                ',"requestCountBefore":', vm.toString(i), ',"requestCountAfter":', vm.toString(coordinator.journalOf(key).callbackRequests),
                ',"emittedCallbackCount":1,"result":"REVERT","revertSelector":"', vm.toString(abi.encodePacked(bytes4(reason))),
                '","payloadHash":"', vm.toString(keccak256(body)), '","destinationBefore":', beforeState,
                ',"destinationAfter":', afterState, '}');
            book.depositMarginFor(shortParty, 1e18);
        }
        actions = string.concat(actions, "]");
        string memory ready = _state(key);
        bool fresh;
        bool redelivered;
        bytes4 resumeError;
        bytes4 retryError;
        if (n < 8) {
            if (n != 0) body = _request(key, n + 1);
            _activate(key, body);
            fresh = coordinator.journalOf(key).acknowledged;
        } else {
            uint256 count = system.callbackCount();
            vm.chainId(REACTIVE_CHAIN);
            (bool ok, bytes memory reason) = address(coordinator).call(abi.encodeCall(coordinator.resumeOpenAfterCoverage, (2)));
            assertFalse(ok); assertEq(reason, abi.encodeWithSelector(SessionContinuityReactive.NotRetryable.selector));
            resumeError = bytes4(reason);
            (ok, reason) = address(coordinator).call(abi.encodeCall(coordinator.retryCallback, (key)));
            assertFalse(ok); assertEq(reason, abi.encodeWithSelector(SessionContinuityReactive.NotRetryable.selector));
            retryError = bytes4(reason);
            assertEq(system.callbackCount(), count);
            assertEq(coordinator.journalOf(key).callbackRequests, 8);
            assertEq(ready, _state(key));
            assertEq(body, coordinator.callbackPayload(key));
            _activate(key, body);
            assertEq(system.callbackCount(), count);
            redelivered = coordinator.journalOf(key).acknowledged;
        }
        emit log_string(string.concat('RECOVERY_BUDGET_RESULT={"n":', vm.toString(n),
            ',"preReadyBlockedAttempts":8,"reactiveChainId":', vm.toString(coordinator.reactiveChainId()), ',"transitionKey":"', vm.toString(key),
            '","digest":"', vm.toString(coordinator.journalOf(key).digest), '","actions":', actions,
            ',"historicalDeficitSnapshot":"', vm.toString(historicalDeficit), '","readyState":', ready, ',"activatedViaFreshRequest":', vm.toString(fresh),
            ',"resumeRevertSelector":"', vm.toString(abi.encodePacked(resumeError)), '","retryRevertSelector":"', vm.toString(abi.encodePacked(retryError)),
            '","oldPayloadAccepted":', vm.toString(redelivered), ',"callbackRequests":', vm.toString(coordinator.journalOf(key).callbackRequests),
            ',"finalState":', _state(key), ',"book":"', vm.toString(address(book)), '","coordinator":"', vm.toString(address(coordinator)),
            '","bookCodeHash":"', vm.toString(address(book).codehash), '","coordinatorCodeHash":"', vm.toString(address(coordinator).codehash), '"}'));
    }
}
