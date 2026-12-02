// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursTypes } from "../shared/AfterhoursTypes.sol";
import { SessionRecord } from "./SessionTypes.sol";

/// @notice Authorized reference fixture. It is not an issuer attestation or market-data oracle.
contract ReferenceSession {
    uint8 private constant OPEN = AfterhoursTypes.ACTION_OPEN;
    uint8 private constant CLOSE = AfterhoursTypes.ACTION_CLOSE;
    uint8 private constant NOT_CLOSED = 0;
    uint256 private constant MAX_DRIFT = 5 minutes;
    uint256 private constant MAX_SESSION_LENGTH = 31 days;
    bytes32 public constant SESSION_ACTION_TOPIC = keccak256(
        "SessionAction(bytes32,uint64,uint8,uint64,int256,int256,uint256,uint256,uint8,bytes32,bytes32,bytes32)"
    );

    error Unauthorized();
    error InvalidInstrument();
    error InvalidSession();
    error InvalidRound();
    error InvalidPrice();
    error InvalidTime();
    error InvalidCutoff();
    error InvalidCloseReason();
    error UnknownRecord(bytes32 digest);

    event SessionAction(
        bytes32 indexed instrumentKey,
        uint64 indexed sessionId,
        uint8 indexed actionKind,
        uint64 roundId,
        int256 price,
        int256 basis,
        uint256 effectiveAt,
        uint256 orderCutoff,
        uint8 closeReason,
        bytes32 payloadDigest,
        bytes32 evidenceKey,
        bytes32 parentDigest
    );
    event RecordRecovered(bytes32 indexed recordDigest, bytes32 indexed evidenceKey);

    address public immutable reporter;
    AfterhoursTypes.InstrumentKey public instrument;
    bytes32 public immutable instrumentKey;
    uint64 public currentSession;
    uint64 public currentRound;
    uint8 public lastActionKind;
    bytes32 public lastDigest;
    uint256 public evidenceSequence;
    mapping(bytes32 => bool) public committed;
    mapping(bytes32 => SessionRecord) private records;

    constructor(address reporter_, AfterhoursTypes.InstrumentKey memory instrument_) {
        if (reporter_ == address(0)) revert Unauthorized();
        bytes32 hash = AfterhoursTypes.instrumentHash(instrument_);
        if (hash == bytes32(0)) revert InvalidInstrument();
        reporter = reporter_;
        instrument = instrument_;
        instrumentKey = hash;
    }

    modifier onlyReporter() {
        if (msg.sender != reporter) revert Unauthorized();
        _;
    }

    function latest() external view returns (SessionRecord memory) {
        return records[lastDigest];
    }

    function getRecord(bytes32 digest) external view returns (SessionRecord memory) {
        if (!committed[digest]) revert UnknownRecord(digest);
        return records[digest];
    }

    function submitOpen(
        uint64 sessionId,
        int256 openPrice,
        uint256 openTime,
        uint256 orderCutoff
    ) external onlyReporter returns (bytes32 digest) {
        if (sessionId != currentSession + 1) revert InvalidSession();
        if (currentRound != 0 && lastActionKind != CLOSE) revert InvalidSession();
        _checkPrice(openPrice);
        if (openTime == 0 || openTime > block.timestamp + MAX_DRIFT) revert InvalidTime();
        if (currentRound != 0 && openTime <= records[lastDigest].payload.effectiveAt) revert InvalidTime();
        if (orderCutoff <= openTime || orderCutoff > openTime + MAX_SESSION_LENGTH) revert InvalidCutoff();

        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: instrumentKey,
            sessionId: sessionId,
            roundId: currentRound + 1,
            actionKind: OPEN,
            price: openPrice,
            basis: openPrice,
            effectiveAt: openTime,
            orderCutoff: orderCutoff,
            closeReason: NOT_CLOSED
        });
        digest = _commit(p);
        currentSession = sessionId;
        lastActionKind = OPEN;
    }

    function submitClose(
        uint64 sessionId,
        int256 closePrice,
        uint256 closeTime,
        uint256 orderCutoff,
        uint8 closeReason
    ) external onlyReporter returns (bytes32 digest) {
        if (sessionId != currentSession || currentSession == 0 || lastActionKind != OPEN) revert InvalidSession();
        _checkPrice(closePrice);
        SessionRecord memory prior = records[lastDigest];
        if (orderCutoff != prior.payload.orderCutoff) revert InvalidCutoff();
        if (closeTime <= prior.payload.effectiveAt || closeTime > block.timestamp + MAX_DRIFT) revert InvalidTime();
        if (closeReason == AfterhoursTypes.CLOSE_SCHEDULED) {
            if (closeTime < orderCutoff) revert InvalidCloseReason();
        } else if (closeReason == AfterhoursTypes.CLOSE_UNSCHEDULED) {
            if (closeTime >= orderCutoff) revert InvalidCloseReason();
        } else {
            revert InvalidCloseReason();
        }

        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: instrumentKey,
            sessionId: sessionId,
            roundId: currentRound + 1,
            actionKind: CLOSE,
            price: closePrice,
            basis: prior.payload.basis,
            effectiveAt: closeTime,
            orderCutoff: orderCutoff,
            closeReason: closeReason
        });
        digest = _commit(p);
        lastActionKind = CLOSE;
    }

    /// @dev Re-emits the same economic payload with a fresh evidence identity; no journal state advances.
    function recoverSession(bytes32 digest) external onlyReporter returns (bytes32 evidenceKey) {
        if (!committed[digest]) revert UnknownRecord(digest);
        evidenceKey = _emit(records[digest]);
        emit RecordRecovered(digest, evidenceKey);
    }

    function _commit(AfterhoursTypes.Payload memory p) internal returns (bytes32 digest) {
        bytes32 parent = lastDigest;
        digest = keccak256(abi.encode(AfterhoursTypes.RECORD_DOMAIN, block.chainid, address(this), p, parent));
        records[digest] = SessionRecord({ payload: p, parentDigest: parent, recordDigest: digest });
        committed[digest] = true;
        lastDigest = digest;
        currentRound = p.roundId;
        _emit(records[digest]);
    }

    function _emit(SessionRecord memory r) internal returns (bytes32 evidenceKey) {
        evidenceSequence++;
        evidenceKey = keccak256(
            abi.encode(block.chainid, address(this), evidenceSequence, r.recordDigest)
        );
        emit SessionAction(
            r.payload.instrumentKey,
            r.payload.sessionId,
            r.payload.actionKind,
            r.payload.roundId,
            r.payload.price,
            r.payload.basis,
            r.payload.effectiveAt,
            r.payload.orderCutoff,
            r.payload.closeReason,
            r.recordDigest,
            evidenceKey,
            r.parentDigest
        );
    }

    function _checkPrice(int256 price) private pure {
        if (price <= 0 || uint256(price) > AfterhoursTypes.MAX_PRICE) revert InvalidPrice();
    }
}
