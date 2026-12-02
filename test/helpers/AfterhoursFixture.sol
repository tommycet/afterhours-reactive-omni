// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { Vm } from "forge-std/Vm.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { ReferenceSession } from "../../src/origin/ReferenceSession.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { MockUSD } from "../../src/destination/MockUSD.sol";
import { SessionContinuityReactive } from "../../src/reactive/SessionContinuityReactive.sol";
import { MockSystem } from "../../src/mocks/MockSystem.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";

/// @notice Shared mechanism-level fixture for the new acceptance suites.
/// It deploys the canonical contracts on their real chain IDs and switches
/// chains with `vm.chainId`; no test-local economic model is introduced.
abstract contract AfterhoursFixture is Test {
    uint256 internal constant BASE_CHAIN = 84532;
    uint256 internal constant REACTIVE_CHAIN = 5_318_008;
    uint256 internal constant DEST_CHAIN = 1301;
    address internal constant SYSTEM = address(0x8888888888888888888888888888888888888888);
    address internal constant CALLBACK_PROXY_BLUE = address(0xB00B1E);
    address internal constant FEE = address(0xFEE);

    uint256 internal constant PK_LONG = 0xA11CE;
    uint256 internal constant PK_SHORT = 0xB0B;
    uint256 internal constant PK_INTRUDER = 0xC0FFEE;
    uint256 internal constant POSITION = 1e18;
    uint256 internal constant MARGIN = 100e18;
    uint256 internal constant MIN_MARGIN = 50e18;

    uint256 internal constant T0 = 1_700_000_000;
    uint256 internal constant CUTOFF_1 = T0 + 3600;
    uint256 internal constant OPEN_2 = T0 + 3700;
    uint256 internal constant CUTOFF_2 = T0 + 6000;

    bytes4 internal constant ON_CLOSE_SELECTOR = bytes4(keccak256("onClose(address,bytes)"));
    bytes4 internal constant ON_OPEN_SELECTOR = bytes4(keccak256("onOpen(address,bytes)"));

    address internal longParty;
    address internal shortParty;
    address internal intruder;

    ReferenceSession internal origin;
    MockUSD internal usd;
    SessionBook internal book;
    SessionContinuityReactive internal coordinator;
    MockSystem internal system;

    AfterhoursTypes.InstrumentKey internal instrument;
    bytes32 internal instrumentKey;

    uint256 private _evidenceNonce;

    function setUp() public virtual {
        _deploy(0, MIN_MARGIN);
    }

    function _fixtureInstrument() internal pure returns (AfterhoursTypes.InstrumentKey memory) {
        return AfterhoursTypes.InstrumentKey({
            venue: keccak256("NYSE_REFERENCE_FIXTURE"),
            marketId: keccak256("AAPL_REFERENCE"),
            issuerOrWrapperId: keccak256("ISSUER_ONE"),
            underlyingId: keccak256("ISIN_US0378331005"),
            settlementAssetId: keccak256("MOCK_USD_18")
        });
    }

    function _deploy(uint256 holdingFeePerParty, uint256 minSessionMargin) internal {
        vm.warp(T0);
        _evidenceNonce = 0;

        instrument = _fixtureInstrument();
        instrumentKey = AfterhoursTypes.instrumentHash(instrument);
        longParty = vm.addr(PK_LONG);
        shortParty = vm.addr(PK_SHORT);
        intruder = vm.addr(PK_INTRUDER);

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
                minSessionMargin: minSessionMargin,
                holdingFeePerParty: holdingFeePerParty
            })
        );
        book.bindCoordinator(address(coordinator));
        coordinator.configureDestination(address(book), 500_000, 500_000);

        usd.mint(address(this), 100_000e18);
        usd.approve(address(book), type(uint256).max);
        book.depositMarginFor(longParty, MARGIN);
        book.depositMarginFor(shortParty, MARGIN);
    }

    function _capturedReadiness(bytes32 salt) internal returns (IReactive.LogRecord memory) {
        Vm.Log[] memory entries = vm.getRecordedLogs();
        for (uint256 i; i < entries.length; ++i) {
            if (entries[i].emitter == address(book) && entries[i].topics.length == 4
                && entries[i].topics[0] == AfterhoursTypes.ECONOMIC_READINESS_TOPIC)
                return _entryToRecord(entries[i], DEST_CHAIN, salt);
        }
        revert("missing readiness log");
    }

    // ---------------------------------------------------------------------
    // Origin evidence
    // ---------------------------------------------------------------------

    function _submitOpen(uint64 sessionId, int256 price, uint256 effectiveAt, uint256 cutoff)
        internal
        returns (IReactive.LogRecord memory evidence, bytes32 recordDigest)
    {
        vm.chainId(BASE_CHAIN);
        vm.warp(effectiveAt);
        vm.recordLogs();
        recordDigest = origin.submitOpen(sessionId, price, effectiveAt, cutoff);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        require(entries.length == 1, "origin open log count");
        evidence = _entryToRecord(entries[0], BASE_CHAIN, keccak256(abi.encode("origin-open", recordDigest)));
    }

    function _submitClose(uint64 sessionId, int256 price, uint256 effectiveAt, uint256 cutoff, uint8 reason)
        internal
        returns (IReactive.LogRecord memory evidence, bytes32 recordDigest)
    {
        vm.chainId(BASE_CHAIN);
        vm.warp(effectiveAt);
        vm.recordLogs();
        recordDigest = origin.submitClose(sessionId, price, effectiveAt, cutoff, reason);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        require(entries.length == 1, "origin close log count");
        evidence = _entryToRecord(entries[0], BASE_CHAIN, keccak256(abi.encode("origin-close", recordDigest)));
    }

    /// @dev Builds the origin log shape directly so a conflicting round can be
    /// fed through the same canonical subscription path.
    function _syntheticCloseEvidence(
        uint64 sessionId,
        uint64 roundId,
        int256 price,
        int256 basis,
        uint256 effectiveAt,
        uint256 cutoff,
        uint8 closeReason,
        bytes32 parentDigest,
        bytes32 salt
    ) internal returns (IReactive.LogRecord memory evidence) {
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
        bytes32 recordDigest = AfterhoursTypes.recordDigest(BASE_CHAIN, address(origin), p, parentDigest);
        _evidenceNonce++;
        evidence = IReactive.LogRecord({
            chainId: BASE_CHAIN,
            contractAddress: address(origin),
            topic0: uint256(origin.SESSION_ACTION_TOPIC()),
            topic1: uint256(instrumentKey),
            topic2: uint256(uint64(sessionId)),
            topic3: uint256(AfterhoursTypes.ACTION_CLOSE),
            data: abi.encode(
                roundId,
                price,
                basis,
                effectiveAt,
                cutoff,
                closeReason,
                recordDigest,
                keccak256(abi.encode("evidence", salt, _evidenceNonce)),
                parentDigest
            ),
            blockNumber: block.number,
            opCode: 4,
            blockHash: uint256(keccak256(abi.encode("block", salt, _evidenceNonce))),
            txHash: uint256(keccak256(abi.encode("tx", salt, _evidenceNonce))),
            logIndex: _evidenceNonce
        });
    }

    function _recoveredEvidence(bytes32 recordDigest) internal returns (IReactive.LogRecord memory evidence) {
        vm.chainId(BASE_CHAIN);
        vm.recordLogs();
        bytes32 evidenceKey = origin.recoverSession(recordDigest);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        require(entries.length == 2, "recovery log count");
        require(entries[0].topics.length == 4, "recovered action LOG4");
        evidence = _entryToRecord(entries[0], BASE_CHAIN, keccak256(abi.encode("origin-recovery", evidenceKey)));
    }

    function _entryToRecord(Vm.Log memory entry, uint256 chainId_, bytes32 salt)
        internal
        returns (IReactive.LogRecord memory record)
    {
        require(entry.topics.length == 4, "expected LOG4");
        _evidenceNonce++;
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
            blockHash: uint256(keccak256(abi.encode("block", salt, _evidenceNonce))),
            txHash: uint256(keccak256(abi.encode("tx", salt, _evidenceNonce))),
            logIndex: _evidenceNonce
        });
    }

    function _feed(IReactive.LogRecord memory record) internal {
        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        coordinator.react(record);
    }

    // ---------------------------------------------------------------------
    // Destination callback delivery
    // ---------------------------------------------------------------------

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

    function _captureAck(bytes32 salt) internal returns (IReactive.LogRecord memory record) {
        Vm.Log[] memory logs_ = vm.getRecordedLogs();
        for (uint256 i; i < logs_.length; ++i) {
            Vm.Log memory entry = logs_[i];
            if (
                entry.emitter == address(book) && entry.topics.length == 4
                    && entry.topics[0] == AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC
            ) {
                return _entryToRecord(entry, DEST_CHAIN, salt);
            }
        }
        revert("acknowledgement not found");
    }

    // ---------------------------------------------------------------------
    // Standalone end-to-end drivers
    // ---------------------------------------------------------------------

    function _openSessionOne() internal returns (bytes32 openKey, bytes32 openProof) {
        IReactive.LogRecord memory evidence;
        (evidence, openProof) = _submitOpen(1, 100e18, T0, CUTOFF_1);
        _feed(evidence);
        openKey = coordinator.openForSession(1);
        require(openKey != bytes32(0), "no open transition");
        IReactive.LogRecord memory ack = _deliverOpen(openKey);
        _feed(ack);
        require(coordinator.journalOf(openKey).acknowledged, "open not acknowledged");
    }

    function _closeSessionOne(int256 closePrice) internal returns (bytes32 closeKey, bytes32 closeProof) {
        IReactive.LogRecord memory evidence;
        (evidence, closeProof) = _submitClose(1, closePrice, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(evidence);
        closeKey = coordinator.closeForSession(1);
        require(closeKey != bytes32(0), "no close transition");
        IReactive.LogRecord memory ack = _deliverClose(closeKey);
        _feed(ack);
    }

    function _reopenSessionTwo() internal returns (bytes32 openKey) {
        IReactive.LogRecord memory evidence;
        (evidence,) = _submitOpen(2, book.lastClosePrice(), OPEN_2, CUTOFF_2);
        _feed(evidence);
        openKey = coordinator.openForSession(2);
        require(openKey != bytes32(0), "no reopen transition");
        IReactive.LogRecord memory ack = _deliverOpen(openKey);
        _feed(ack);
    }

    // ---------------------------------------------------------------------
    // Payloads / envelopes
    // ---------------------------------------------------------------------

    function _payload(
        uint64 sessionId,
        uint64 roundId,
        uint8 actionKind,
        int256 price,
        int256 basis,
        uint256 effectiveAt,
        uint256 cutoff,
        uint8 closeReason
    ) internal view returns (AfterhoursTypes.Payload memory) {
        return AfterhoursTypes.Payload({
            instrumentKey: instrumentKey,
            sessionId: sessionId,
            roundId: roundId,
            actionKind: actionKind,
            price: price,
            basis: basis,
            effectiveAt: effectiveAt,
            orderCutoff: cutoff,
            closeReason: closeReason
        });
    }

    function _closePayload(uint64 sessionId, uint64 roundId, int256 price)
        internal
        view
        returns (AfterhoursTypes.Payload memory)
    {
        return _payload(
            sessionId,
            roundId,
            AfterhoursTypes.ACTION_CLOSE,
            price,
            100e18,
            CUTOFF_1,
            CUTOFF_1,
            AfterhoursTypes.CLOSE_SCHEDULED
        );
    }

    function _envelope(AfterhoursTypes.Payload memory p)
        internal
        view
        returns (AfterhoursTypes.CallbackEnvelope memory e)
    {
        e.payload = p;
        e.digest = AfterhoursTypes.payloadDigest(DEST_CHAIN, address(book), address(coordinator), p);
        e.transitionKey = AfterhoursTypes.transitionKey(
            REACTIVE_CHAIN,
            address(coordinator),
            BASE_CHAIN,
            address(origin),
            DEST_CHAIN,
            address(book),
            e.digest
        );
    }

    function _ackData(IReactive.LogRecord memory ack)
        internal
        pure
        returns (AfterhoursTypes.AcknowledgementData memory)
    {
        return abi.decode(ack.data, (AfterhoursTypes.AcknowledgementData));
    }

    function _evidenceOf(IReactive.LogRecord memory record)
        internal
        pure
        returns (bytes32 evidenceKey, bytes32 recordDigest)
    {
        (,,,,,, recordDigest, evidenceKey,) = abi.decode(
            record.data,
            (uint64, int256, int256, uint256, uint256, uint8, bytes32, bytes32, bytes32)
        );
    }

    // ---------------------------------------------------------------------
    // Orders
    // ---------------------------------------------------------------------

    function _order(bool longSide) internal returns (AfterhoursTypes.Order memory o) {
        vm.chainId(DEST_CHAIN);
        o.chainId = block.chainid;
        o.book = address(book);
        o.party = longSide ? longParty : shortParty;
        o.instrumentKey = instrumentKey;
        o.sessionId = book.currentSession();
        o.roundId = book.currentRound();
        o.size = int256(POSITION);
        o.side = longSide ? AfterhoursTypes.SIDE_LONG : AfterhoursTypes.SIDE_SHORT;
        o.limitPrice = int256(book.entryBasis());
        o.nonce = longSide ? 1 : 2;
        o.expiry = book.orderCutoff();
    }

    function _signOrder(AfterhoursTypes.Order memory o, uint256 privateKey) internal returns (bytes memory) {
        vm.chainId(DEST_CHAIN);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, book.hashOrder(o));
        return abi.encodePacked(r, s, v);
    }

    function _submitOrder(AfterhoursTypes.Order memory o, uint256 privateKey) internal returns (bytes32 digest) {
        bytes memory signature = _signOrder(o, privateKey);
        vm.chainId(DEST_CHAIN);
        vm.prank(o.party);
        return book.submitOrder(o, signature);
    }

    function _submitPairedOrders() internal returns (bytes32 longDigest, bytes32 shortDigest) {
        AfterhoursTypes.Order memory longOrder = _order(true);
        AfterhoursTypes.Order memory shortOrder = _order(false);
        longDigest = _submitOrder(longOrder, PK_LONG);
        shortDigest = _submitOrder(shortOrder, PK_SHORT);
        require(book.paired(AfterhoursTypes.orderSlot(longOrder.sessionId, longOrder.roundId)), "pair not formed");
    }

    function _marginSlot() internal view returns (bytes32) {
        return AfterhoursTypes.orderSlot(book.currentSession(), book.currentRound());
    }

    function _mintAndApprove(address account, uint256 amount) internal {
        usd.mint(account, amount);
        vm.prank(account);
        usd.approve(address(book), amount);
    }
}
