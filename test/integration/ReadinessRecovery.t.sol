// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AfterhoursFixture} from "../helpers/AfterhoursFixture.sol";
import {Vm} from "forge-std/Vm.sol";
import {AfterhoursTypes} from "../../src/shared/AfterhoursTypes.sol";
import {IReactive} from "@reactive/interfaces/IReactive.sol";
import {SessionBook} from "../../src/destination/SessionBook.sol";

/// @notice Positive-deficit recovery joins immutable close history to fresh destination readiness.
contract ReadinessRecoveryTest is AfterhoursFixture {
    bytes32 private constant READINESS_TOPIC = keccak256(
        "EconomicReadiness(bytes32,bytes32,bytes32,uint64,uint64,uint64,uint8)"
    );

    function _readinessFromLogs(bytes32 salt) internal returns (IReactive.LogRecord memory record) {
        Vm.Log[] memory entries = vm.getRecordedLogs();
        for (uint256 i; i < entries.length; ++i) {
            if (
                entries[i].emitter == address(book) && entries[i].topics.length == 4
                    && entries[i].topics[0] == READINESS_TOPIC
            ) {
                return _entryToRecord(entries[i], DEST_CHAIN, salt);
            }
        }
        revert("economic readiness not found");
    }

    function _cover(uint256 amount, bytes32 salt) internal returns (IReactive.LogRecord memory record) {
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        book.coverDeficit(amount);
        record = _readinessFromLogs(salt);
    }

    function _depositShort(uint256 amount, bytes32 salt) internal returns (IReactive.LogRecord memory record) {
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        book.depositMarginFor(shortParty, amount);
        record = _readinessFromLogs(salt);
    }

    function _withdrawShort(uint256 amount, bytes32 salt) internal returns (IReactive.LogRecord memory record) {
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        vm.prank(shortParty);
        book.withdrawMargin(amount);
        record = _readinessFromLogs(salt);
    }

    function _mask(IReactive.LogRecord memory record) internal pure returns (uint8) {
        (,,, uint8 mask) = abi.decode(record.data, (uint64, uint64, uint64, uint8));
        return mask;
    }

    function _version(IReactive.LogRecord memory record) internal pure returns (uint64) {
        (,, uint64 version,) = abi.decode(record.data, (uint64, uint64, uint64, uint8));
        return version;
    }

    function _copyRecord(IReactive.LogRecord memory record)
        internal
        pure
        returns (IReactive.LogRecord memory)
    {
        return IReactive.LogRecord({
            chainId: record.chainId,
            contractAddress: record.contractAddress,
            topic0: record.topic0,
            topic1: record.topic1,
            topic2: record.topic2,
            topic3: record.topic3,
            data: record.data,
            blockNumber: record.blockNumber,
            opCode: record.opCode,
            blockHash: record.blockHash,
            txHash: record.txHash,
            logIndex: record.logIndex
        });
    }

    function _positiveDeficitCase()
        internal
        returns (
            bytes32 closeKey,
            IReactive.LogRecord memory closeAck,
            IReactive.LogRecord memory openEvidence
        )
    {
        _openSessionOne();
        _submitPairedOrders();
        (IReactive.LogRecord memory closeEvidence,) = _submitClose(
            1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED
        );
        _feed(closeEvidence);
        closeKey = coordinator.closeForSession(1);
        closeAck = _deliverClose(closeKey);
        assertEq(_ackData(closeAck).outstandingDeficit, 5e18);
        (openEvidence,) = _submitOpen(2, 205e18, OPEN_2, CUTOFF_2);
    }

    function testPreReadyOwnerAttemptsDoNotConsumeBudget() public {
        (, IReactive.LogRecord memory ack, IReactive.LogRecord memory evidence) = _positiveDeficitCase();
        _feed(ack); _feed(evidence);
        bytes32 key = coordinator.openForSession(2);
        uint256 count = system.callbackCount();
        vm.chainId(REACTIVE_CHAIN);
        for (uint256 i; i < 8; ++i) {
            (bool ok,) = address(coordinator).call(abi.encodeWithSignature("resumeOpenAfterCoverage(uint64)", uint64(2)));
            assertFalse(ok, "pre-ready resume must fail");
            (ok,) = address(coordinator).call(abi.encodeWithSignature("retryCallback(bytes32)", key));
            assertFalse(ok, "pre-ready retry must fail");
        }
        assertEq(system.callbackCount(), count);
        assertEq(coordinator.journalOf(key).callbackRequests, 0);
    }

    function testSuccessfulOpenAndActiveDepositDoNotReviseOldClose() public {
        (, IReactive.LogRecord memory ack, IReactive.LogRecord memory evidence) = _positiveDeficitCase();
        _feed(ack); _feed(evidence); _cover(5e18, keccak256("no-old-close-cover"));
        _feed(_depositShort(50e18, keccak256("no-old-close-ready")));
        uint64 version = book.economicReadinessVersion();
        _deliverOpen(coordinator.openForSession(2));
        vm.chainId(DEST_CHAIN); book.depositMarginFor(shortParty, 1e18);
        assertEq(book.economicReadinessVersion(), version, "old close cannot be revoked by new epoch");
    }

    function testReadinessJoinReleasesPositiveDeficitOpenWithoutOwner() public {
        (bytes32 closeKey, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _feed(closeAck);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(openKey).requested);

        IReactive.LogRecord memory partialCover = _cover(3e18, keccak256("readiness-partial"));
        assertEq(_mask(partialCover), 2, "only the long margin is ready");
        _feed(partialCover);
        assertFalse(coordinator.journalOf(openKey).requested);

        IReactive.LogRecord memory covered = _cover(2e18, keccak256("readiness-covered"));
        assertEq(_mask(covered), 11, "debt and phase are ready; short margin is not");
        _feed(covered);
        assertFalse(coordinator.journalOf(openKey).requested);

        IReactive.LogRecord memory ready = _depositShort(50e18, keccak256("readiness-ready"));
        assertEq(_mask(ready), 15);
        _feed(ready);
        assertTrue(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        assertEq(coordinator.pendingOpenCount(), 0);

        IReactive.LogRecord memory openAck = _deliverOpen(openKey);
        _feed(openAck);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        assertEq(book.currentSession(), 2);
        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 50e18);
        assertEq(book.accountedEscrow(), 255e18);
        assertEq(book.outstandingDeficit(), 0);
        assertTrue(coordinator.journalOf(closeKey).acknowledged);
        book.assertAccounting();
    }

    function testReadinessAckOpenPermutationRAO() public { _permutation(0); }
    function testReadinessAckOpenPermutationROA() public { _permutation(1); }
    function testReadinessAckOpenPermutationARO() public { _permutation(2); }
    function testReadinessAckOpenPermutationAOR() public { _permutation(3); }
    function testReadinessAckOpenPermutationORA() public { _permutation(4); }
    function testReadinessAckOpenPermutationOAR() public { _permutation(5); }

    function _permutation(uint8 order) internal {
        (, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _cover(5e18, keccak256(abi.encode("readiness-permutation-cover", order)));
        IReactive.LogRecord memory ready = _depositShort(
            50e18, keccak256(abi.encode("readiness-permutation-ready", order))
        );
        uint256 callbacksBefore = system.callbackCount();

        for (uint8 i; i < 3; ++i) {
            uint8 item = order == 0 ? i : order == 1 ? (i == 0 ? 0 : i == 1 ? 2 : 1)
                : order == 2 ? (i == 0 ? 1 : i == 1 ? 0 : 2)
                : order == 3 ? (i == 0 ? 1 : i == 1 ? 2 : 0)
                : order == 4 ? (i == 0 ? 2 : i == 1 ? 0 : 1)
                : (i == 0 ? 2 : i == 1 ? 1 : 0);
            if (item == 0) _feed(ready);
            else if (item == 1) _feed(closeAck);
            else _feed(openEvidence);
            assertEq(system.callbackCount(), callbacksBefore + (i == 2 ? 1 : 0), "request only after third join");
        }

        bytes32 openKey = coordinator.openForSession(2);
        assertTrue(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        assertEq(system.callbackCount(), callbacksBefore + 1);
        assertEq(coordinator.pendingOpenCount(), 0);
    }

    function testNewerNotReadySnapshotInvalidatesOlderReady() public {
        (, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _cover(5e18, keccak256("readiness-stale-cover"));
        IReactive.LogRecord memory ready = _depositShort(50e18, keccak256("readiness-stale-ready"));
        IReactive.LogRecord memory notReady = _withdrawShort(1e18, keccak256("readiness-stale-withdraw"));

        _feed(ready);
        _feed(notReady);
        _feed(ready);
        _feed(notReady);
        _feed(closeAck);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 0);

        IReactive.LogRecord memory repaired = _depositShort(1e18, keccak256("readiness-stale-repaired"));
        _feed(repaired);
        assertTrue(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
    }

    function testReadinessIsNotFinancialLockAndNewerSnapshotDoesNotDuplicateRequest() public {
        (, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _feed(closeAck);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        _cover(5e18, keccak256("readiness-race-cover"));
        IReactive.LogRecord memory ready = _depositShort(50e18, keccak256("readiness-race-ready"));
        _feed(ready);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
        bytes memory body = coordinator.callbackPayload(openKey);

        IReactive.LogRecord memory notReady = _withdrawShort(1e18, keccak256("readiness-race-withdraw"));
        _feed(notReady);
        uint256 requestsBefore = system.callbackCount();
        vm.chainId(REACTIVE_CHAIN);
        vm.expectRevert(bytes4(keccak256("RecoveryNotReady()")));
        coordinator.resumeOpenAfterCoverage(2);
        vm.expectRevert(bytes4(keccak256("RecoveryNotReady()")));
        coordinator.retryCallback(openKey);
        assertEq(system.callbackCount(), requestsBefore);
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InsufficientMargin.selector);
        book.onOpen(address(coordinator), body);
        assertFalse(book.processed(openKey));
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        book.assertAccounting();

        uint256 callbacksBefore = system.callbackCount();
        IReactive.LogRecord memory repaired = _depositShort(1e18, keccak256("readiness-race-repaired"));
        _feed(repaired);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1, "new readiness must not duplicate an in-flight request");
        assertEq(system.callbackCount(), callbacksBefore);
        _feed(_deliverOpen(openKey));
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
    }

    function testSameVersionConflictBlocksLaterRecovery() public {
        (bytes32 closeKey, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _cover(5e18, keccak256("readiness-conflict-cover"));
        IReactive.LogRecord memory ready = _depositShort(50e18, keccak256("readiness-conflict-ready"));
        IReactive.LogRecord memory conflicting = _copyRecord(ready);
        conflicting.data = abi.encode(uint64(1), uint64(2), _version(ready), uint8(14));
        _feed(ready);
        _feed(conflicting);
        assertTrue(coordinator.readinessOf(closeKey).conflicted);

        IReactive.LogRecord memory newer = _depositShort(1e18, keccak256("readiness-conflict-newer"));
        _feed(newer);
        _feed(closeAck);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        assertFalse(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 0);
        assertTrue(coordinator.readinessOf(closeKey).conflicted);
    }

    function testReadinessReactFitsReactiveGasCeiling() public {
        (, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _feed(closeAck);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        _cover(5e18, keccak256("readiness-gas-cover"));
        IReactive.LogRecord memory ready = _depositShort(50e18, keccak256("readiness-gas-ready"));

        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        uint256 start = gasleft();
        coordinator.react(ready);
        uint256 used = start - gasleft();
        emit log_named_uint("readiness plus recovered-open request gas", used);
        assertLt(used, 900_000);
        assertTrue(coordinator.journalOf(openKey).requested);
    }

    function testForgedReadinessCannotReleaseOpen() public {
        (, IReactive.LogRecord memory closeAck, IReactive.LogRecord memory openEvidence) =
            _positiveDeficitCase();
        _feed(closeAck);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        _cover(5e18, keccak256("readiness-forged-cover"));
        IReactive.LogRecord memory valid = _depositShort(50e18, keccak256("readiness-forged-ready"));

        IReactive.LogRecord memory bad = _copyRecord(valid);
        bad.chainId = DEST_CHAIN + 1;
        vm.expectRevert();
        _feed(bad);
        bad = _copyRecord(valid);
        bad.contractAddress = address(this);
        vm.expectRevert();
        _feed(bad);
        bad = _copyRecord(valid);
        bad.topic1 = uint256(keccak256("wrong instrument"));
        vm.expectRevert();
        _feed(bad);
        bad = _copyRecord(valid);
        bad.topic2 = uint256(keccak256("wrong close"));
        vm.expectRevert();
        _feed(bad);
        bad = _copyRecord(valid);
        bad.data = abi.encode(uint64(1), uint64(2), uint64(1), uint8(16));
        vm.expectRevert();
        _feed(bad);

        assertFalse(coordinator.journalOf(openKey).requested);
        _feed(valid);
        assertTrue(coordinator.journalOf(openKey).requested);
        assertEq(coordinator.journalOf(openKey).callbackRequests, 1);
    }
}
