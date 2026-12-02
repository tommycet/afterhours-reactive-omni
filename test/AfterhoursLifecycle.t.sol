// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { Vm } from "forge-std/Vm.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { ReferenceSession } from "../src/origin/ReferenceSession.sol";
import { SessionBook } from "../src/destination/SessionBook.sol";
import { MockUSD } from "../src/destination/MockUSD.sol";
import { SessionContinuityReactive } from "../src/reactive/SessionContinuityReactive.sol";
import { MockSystem } from "../src/mocks/MockSystem.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";

contract AfterhoursLifecycleTest is Test {
    uint256 constant BASE_CHAIN = 84532;
    uint256 constant REACTIVE_CHAIN = 5_318_007;
    uint256 constant DEST_CHAIN = 1301;
    address constant SYSTEM = address(0x8888888888888888888888888888888888888888);
    address constant CALLBACK_PROXY_BLUE = address(0xB00B1E);
    address constant FEE = address(0xFEE);

    uint256 constant PK_LONG = 0xA11CE;
    uint256 constant PK_SHORT = 0xB0B;
    uint256 constant POSITION = 1e18;
    uint256 constant MARGIN = 100e18;
    uint256 constant T0 = 1_700_000_000;
    uint256 constant CUTOFF_1 = T0 + 3600;
    uint256 constant OPEN_2 = T0 + 3700;
    uint256 constant CUTOFF_2 = T0 + 6000;

    address longParty;
    address shortParty;

    ReferenceSession origin;
    MockUSD usd;
    SessionBook book;
    SessionContinuityReactive coordinator;
    MockSystem system;

    AfterhoursTypes.InstrumentKey instrument;
    bytes32 instrumentKey;

    function fixture() internal pure returns (AfterhoursTypes.InstrumentKey memory) {
        return AfterhoursTypes.InstrumentKey({
            venue: keccak256("NYSE_REFERENCE_FIXTURE"),
            marketId: keccak256("AAPL_REFERENCE"),
            issuerOrWrapperId: keccak256("ISSUER_ONE"),
            underlyingId: keccak256("ISIN_US0378331005"),
            settlementAssetId: keccak256("MOCK_USD_18")
        });
    }

    function setUp() public {
        instrument = fixture();
        instrumentKey = AfterhoursTypes.instrumentHash(instrument);
        longParty = vm.addr(PK_LONG);
        shortParty = vm.addr(PK_SHORT);
        vm.warp(T0);

        vm.chainId(BASE_CHAIN);
        origin = new ReferenceSession(address(this), instrument);

        vm.chainId(REACTIVE_CHAIN);
        MockSystem systemTemplate = new MockSystem();
        vm.etch(SYSTEM, address(systemTemplate).code);
        system = MockSystem(payable(SYSTEM));

        coordinator = new SessionContinuityReactive(
            address(this),
            BASE_CHAIN,
            address(origin),
            instrumentKey,
            DEST_CHAIN,
            SYSTEM,
            500_000,
            500_000,
            0
        );

        vm.chainId(DEST_CHAIN);
        usd = new MockUSD("Afterhours USD", "aUSD");
        book = new SessionBook(
            SessionBook.Config({
                deployer: address(this),
                callbackProxy: CALLBACK_PROXY_BLUE,
                collateral: address(usd),
                longParty: longParty,
                shortParty: shortParty,
                feeRecipient: FEE,
                instrumentKey: instrumentKey,
                reactiveChainId: REACTIVE_CHAIN,
                originChainId: BASE_CHAIN,
                originEmitter: address(origin),
                positionSize: POSITION,
                minSessionMargin: 50e18,
                holdingFeePerParty: 0
            })
        );
        book.bindCoordinator(address(coordinator));
        coordinator.configureDestination(address(book), 500_000, 500_000);

        usd.mint(address(this), 1_000e18);
        usd.approve(address(book), type(uint256).max);
        book.depositMarginFor(longParty, MARGIN);
        book.depositMarginFor(shortParty, MARGIN);
    }

    function _submitOpen(uint64 sessionId, int256 price, uint256 effectiveAt, uint256 cutoff)
        internal
        returns (IReactive.LogRecord memory record, bytes32 digest)
    {
        vm.chainId(BASE_CHAIN);
        vm.warp(effectiveAt);
        vm.recordLogs();
        digest = origin.submitOpen(sessionId, price, effectiveAt, cutoff);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        record = _entryToRecord(entries[0], BASE_CHAIN, keccak256(abi.encode("origin-open", digest)));
    }

    function _submitClose(uint64 sessionId, int256 price, uint256 effectiveAt, uint256 cutoff, uint8 reason)
        internal
        returns (IReactive.LogRecord memory record, bytes32 digest)
    {
        vm.chainId(BASE_CHAIN);
        vm.warp(effectiveAt);
        vm.recordLogs();
        digest = origin.submitClose(sessionId, price, effectiveAt, cutoff, reason);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        record = _entryToRecord(entries[0], BASE_CHAIN, keccak256(abi.encode("origin-close", digest)));
    }

    function _entryToRecord(Vm.Log memory entry, uint256 chainId_, bytes32 salt)
        internal
        returns (IReactive.LogRecord memory record)
    {
        require(entry.topics.length == 4, "origin event topics");
        record = IReactive.LogRecord({
            chainId: chainId_,
            contractAddress: entry.emitter,
            topic0: uint256(entry.topics[0]),
            topic1: uint256(entry.topics[1]),
            topic2: uint256(entry.topics[2]),
            topic3: uint256(entry.topics[3]),
            data: entry.data,
            blockNumber: block.number,
            opCode: 4,
            blockHash: uint256(keccak256(abi.encode("block", salt))),
            txHash: uint256(keccak256(abi.encode("tx", salt))),
            logIndex: 0
        });
    }

    function _conflictCloseRecord(
        uint64 sessionId,
        uint64 roundId,
        int256 price,
        int256 basis,
        uint256 effectiveAt,
        uint256 cutoff,
        uint8 closeReason,
        bytes32 parentDigest
    ) internal returns (IReactive.LogRecord memory record) {
        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: instrumentKey,
            sessionId: sessionId,
            roundId: roundId,
            actionKind: AfterhoursTypes.ACTION_CLOSE,
            price: price,
            basis: basis,
            effectiveAt: effectiveAt,
            orderCutoff: cutoff,
            closeReason: closeReason
        });
        bytes32 digest = AfterhoursTypes.recordDigest(BASE_CHAIN, address(origin), p, parentDigest);
        bytes32 evidence = keccak256(abi.encode("conflict-evidenceAt", digest, price));
        record = IReactive.LogRecord({
            chainId: BASE_CHAIN,
            contractAddress: address(origin),
            topic0: uint256(origin.SESSION_ACTION_TOPIC()),
            topic1: uint256(instrumentKey),
            topic2: uint256(sessionId),
            topic3: uint256(AfterhoursTypes.ACTION_CLOSE),
            data: abi.encode(roundId, price, basis, effectiveAt, cutoff, closeReason, digest, evidence, parentDigest),
            blockNumber: block.number,
            opCode: 4,
            blockHash: uint256(keccak256(abi.encode("conflict-block", digest))),
            txHash: uint256(keccak256(abi.encode("conflict-tx", digest))),
            logIndex: 0
        });
    }

    function _feed(IReactive.LogRecord memory record) internal {
        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        coordinator.react(record);
    }

    function _captureAck(bytes32 salt) internal returns (IReactive.LogRecord memory record) {
        Vm.Log[] memory logs_ = vm.getRecordedLogs();
        for (uint256 i; i < logs_.length; ++i) {
            Vm.Log memory entry = logs_[i];
            if (
                entry.emitter == address(book) && entry.topics.length == 4 &&
                entry.topics[0] == AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC
            ) {
                return IReactive.LogRecord({
                    chainId: DEST_CHAIN,
                    contractAddress: address(book),
                    topic0: uint256(entry.topics[0]),
                    topic1: uint256(entry.topics[1]),
                    topic2: uint256(entry.topics[2]),
                    topic3: uint256(entry.topics[3]),
                    data: entry.data,
                    blockNumber: block.number,
                    opCode: 4,
                    blockHash: uint256(keccak256(abi.encode("ack-block", salt))),
                    txHash: uint256(keccak256(abi.encode("ack-tx", salt))),
                    logIndex: 0
                });
            }
        }
        revert("acknowledgement not found");
    }

    function _deliverOpen(bytes32 transition) internal returns (IReactive.LogRecord memory ack) {
        bytes memory body = coordinator.callbackPayload(transition);
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        vm.prank(CALLBACK_PROXY_BLUE);
        book.onOpen(address(coordinator), body);
        ack = _captureAck(keccak256(abi.encode("open-ack", transition)));
    }

    function _deliverClose(bytes32 transition) internal returns (IReactive.LogRecord memory ack) {
        bytes memory body = coordinator.callbackPayload(transition);
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        vm.prank(CALLBACK_PROXY_BLUE);
        book.onClose(address(coordinator), body);
        ack = _captureAck(keccak256(abi.encode("close-ack", transition)));
    }

    function _assertOpenRequest(bytes32 transition) internal view {
        bytes memory payload = system.lastPayload();
        assertEq(system.lastChainId(), DEST_CHAIN);
        assertEq(system.lastRecipient(), address(book));
        assertEq(
            payload,
            abi.encodeWithSelector(
                bytes4(keccak256("onOpen(address,bytes)")), address(0), coordinator.callbackPayload(transition)
            )
        );
    }

    function _assertCloseRequest(bytes32 transition) internal view {
        bytes memory payload = system.lastPayload();
        assertEq(system.lastChainId(), DEST_CHAIN);
        assertEq(system.lastRecipient(), address(book));
        assertEq(
            payload,
            abi.encodeWithSelector(
                bytes4(keccak256("onClose(address,bytes)")), address(0), coordinator.callbackPayload(transition)
            )
        );
    }

    function testEntryOrderingAcrossSessions() public {
        (IReactive.LogRecord memory openOne, bytes32 openProof) =
            _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openOne);
        bytes32 openKey = coordinator.openForSession(1);
        assertEq(openProof, origin.lastDigest());
        _assertOpenRequest(openKey);
        assertEq(system.callbackCount(), 1);

        IReactive.LogRecord memory openAck = _deliverOpen(openKey);
        _feed(openAck);
        assertEq(coordinator.acknowledgedOpenCount(), 1);
        assertEq(coordinator.lastOpenedSession(), 1);

        (IReactive.LogRecord memory closeOne, bytes32 closeProof) =
            _submitClose(1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeOne);
        bytes32 closeKey = coordinator.closeForSession(1);
        assertEq(closeProof, origin.lastDigest());
        _assertCloseRequest(closeKey);
        assertEq(system.callbackCount(), 2);

        IReactive.LogRecord memory closeAck = _deliverClose(closeKey);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(book.currentRound(), 2);
        _feed(closeAck);
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        assertEq(coordinator.lastClosedSession(), 1);
        assertEq(coordinator.openForSession(2), bytes32(0));

        (IReactive.LogRecord memory openTwo, bytes32 openTwoProof) =
            _submitOpen(2, 205e18, OPEN_2, CUTOFF_2);
        _feed(openTwo);
        bytes32 openTwoKey = coordinator.openForSession(2);
        assertEq(openTwoProof, origin.lastDigest());
        _assertOpenRequest(openTwoKey);
        assertEq(system.callbackCount(), 3);

        IReactive.LogRecord memory openTwoAck = _deliverOpen(openTwoKey);
        _feed(openTwoAck);
        assertEq(coordinator.acknowledgedOpenCount(), 2);
        assertEq(book.currentSession(), 2);
        assertEq(book.currentRound(), 3);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));

        (IReactive.LogRecord memory closeTwo, bytes32 closeTwoProof) =
            _submitClose(2, 205e18, CUTOFF_2, CUTOFF_2, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeTwo);
        bytes32 closeTwoKey = coordinator.closeForSession(2);
        assertEq(closeTwoProof, origin.lastDigest());
        IReactive.LogRecord memory closeTwoAck = _deliverClose(closeTwoKey);
        _feed(closeTwoAck);
        assertEq(coordinator.acknowledgedCloseCount(), 2);
        assertEq(coordinator.lastClosedSession(), 2);
    }

    function testDuplicateSourceLogIsIdempotent() public {
        (IReactive.LogRecord memory openOne, bytes32 openProof) =
            _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openOne);
        _feed(openOne);
        assertEq(system.callbackCount(), 1);
        assertEq(openProof, origin.lastDigest());
    }
    function testConflictBeforeAckBlocksRetryAndNextOpen() public {
        (IReactive.LogRecord memory openOne, bytes32 openProof) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openOne);
        bytes32 openKey = coordinator.openForSession(1);
        _feed(_deliverOpen(openKey));

        (IReactive.LogRecord memory closeOne, bytes32 closeProof) =
            _submitClose(1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeOne);
        bytes32 closeKey = coordinator.closeForSession(1);
        assertEq(closeProof, origin.lastDigest());

        IReactive.LogRecord memory conflicting = _conflictCloseRecord(
            1, 2, 206e18, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED, openProof
        );
        _feed(conflicting);
        SessionContinuityReactive.Journal memory disputed = coordinator.journalOf(closeKey);
        assertTrue(disputed.conflicted);
        assertEq(uint8(disputed.status), uint8(SessionContinuityReactive.JournalStatus.DISPUTED));
        assertEq(system.callbackCount(), 2);
        assertEq(book.currentSession(), 1);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));

        vm.expectRevert(SessionContinuityReactive.NotRetryable.selector);
        coordinator.retryCallback(closeKey);
        disputed = coordinator.journalOf(closeKey);
        assertEq(disputed.callbackRequests, 1);
        assertEq(system.callbackCount(), 2);

        IReactive.LogRecord memory ack = _deliverClose(closeKey);
        _feed(ack);
        _feed(ack);
        disputed = coordinator.journalOf(closeKey);
        assertTrue(disputed.acknowledged);
        assertTrue(disputed.conflicted);
        assertEq(coordinator.acknowledgedCloseCount(), 1);
        assertEq(coordinator.lastClosedSession(), 0);
        assertEq(coordinator.openForSession(2), bytes32(0));
        assertEq(system.callbackCount(), 2);
    }


    function _order(bool longSide) internal view returns (AfterhoursTypes.Order memory o) {
        o.chainId = block.chainid;
        o.book = address(book);
        o.party = longSide ? longParty : shortParty;
        o.instrumentKey = instrumentKey;
        o.sessionId = book.currentSession();
        o.roundId = book.currentRound();
        o.size = int256(POSITION);
        o.side = longSide ? AfterhoursTypes.SIDE_LONG : AfterhoursTypes.SIDE_SHORT;
        o.limitPrice = int256(100e18);
        o.nonce = longSide ? 1 : 2;
        o.expiry = book.orderCutoff();
    }

    function _submitParticipantOrder(bool longSide, uint256 privateKey) internal {
        AfterhoursTypes.Order memory o = _order(longSide);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, book.hashOrder(o));
        vm.prank(o.party);
        book.submitOrder(o, abi.encodePacked(r, s, v));
    }

    function testGoldenConservationDeficitCoverWithdrawAndNextOpen() public {
        (IReactive.LogRecord memory openEvidence, bytes32 openProof) =
            _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(1);
        assertEq(openProof, origin.lastDigest());
        _feed(_deliverOpen(openKey));

        _submitParticipantOrder(true, PK_LONG);
        _submitParticipantOrder(false, PK_SHORT);
        assertTrue(book.paired(AfterhoursTypes.orderSlot(1, 1)));

        (IReactive.LogRecord memory closeEvidence, bytes32 closeProof) =
            _submitClose(1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        assertEq(closeProof, origin.lastDigest());
        _feed(_deliverClose(closeKey));

        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        book.assertAccounting();

        vm.prank(longParty);
        vm.expectRevert(SessionBook.OutstandingDeficit.selector);
        book.withdrawMargin(1);

        usd.mint(address(this), 5e18);
        book.coverDeficit(5e18);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));

        vm.prank(longParty);
        book.withdrawMargin(1e18);
        assertEq(book.longClaim(), 204e18);
        usd.mint(address(this), 50e18);
        vm.recordLogs();
        book.depositMarginFor(shortParty, 50e18);
        Vm.Log[] memory readyLogs = vm.getRecordedLogs();
        for (uint256 i; i < readyLogs.length; ++i) {
            if (readyLogs[i].emitter == address(book) && readyLogs[i].topics.length == 4
                && readyLogs[i].topics[0] == AfterhoursTypes.ECONOMIC_READINESS_TOPIC)
                _feed(_entryToRecord(readyLogs[i], DEST_CHAIN, keccak256("lifecycle-ready")));
        }
        book.assertAccounting();

        (IReactive.LogRecord memory openTwo, ) = _submitOpen(2, 205e18, OPEN_2, CUTOFF_2);
        _feed(openTwo);
        bytes32 openTwoKey = coordinator.openForSession(2);
        _feed(_deliverOpen(openTwoKey));
        assertEq(book.currentSession(), 2);
        assertEq(book.currentRound(), 3);
        assertEq(book.entryBasis(), 205e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        book.assertAccounting();
    }

}
