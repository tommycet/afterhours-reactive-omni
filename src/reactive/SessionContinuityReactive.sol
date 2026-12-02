// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AbstractReactive } from "@reactive/base/AbstractReactive.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { ISystemContract } from "@reactive/interfaces/ISystemContract.sol";
import { AfterhoursTypes } from "../shared/AfterhoursTypes.sol";

/// @notice Reactive ordering and acknowledgement journal. It never derives user claims.
contract SessionContinuityReactive is AbstractReactive {
    uint256 private constant MIN_CALLBACK_GAS = 100_000;
    uint256 private constant MAX_CALLBACK_GAS = 5_000_000;
    uint8 private constant MAX_PENDING_OPENS = 4;
    uint8 private constant MAX_RECOVERY_ATTEMPTS = 8;
    bytes4 private constant ON_CLOSE_SELECTOR = bytes4(keccak256("onClose(address,bytes)"));
    bytes4 private constant ON_OPEN_SELECTOR = bytes4(keccak256("onOpen(address,bytes)"));

    enum JournalStatus { NONE, PENDING, REQUESTED, ACKNOWLEDGED, DISPUTED }

    struct Journal {
        bytes32 digest;
        bytes32 actionId;
        AfterhoursTypes.Payload payload;
        JournalStatus status;
        bool requested;
        bool acknowledged;
        bool replayed;
        bool conflicted;
        uint8 callbackRequests;
        uint256 requestedAt;
        uint256 acknowledgedAt;
        bytes32 ackTxHash;
        bytes32 ackBlockHash;
        uint256 ackBlockNumber;
        uint256 ackLogIndex;
    }

    struct PendingOpen {
        bytes32 transitionKey;
        bytes32 digest;
        AfterhoursTypes.Payload payload;
        bool exists;
        bool requested;
        bool disputed;
    }

    // Compact storage reference; the public PendingOpen view is rebuilt from the journal.
    struct PendingOpenRef {
        bytes32 transitionKey;
        bool exists;
        bool requested;
        bool disputed;
    }

    struct EconomicReadiness {
        bytes32 closeDigest;
        uint64 sessionId;
        uint64 roundId;
        uint64 version;
        uint8 gateMask;
        bool exists;
        bool conflicted;
        uint256 sourceBlockNumber;
        bytes32 sourceBlockHash;
        uint256 sourceLogIndex;
    }

    error Unauthorized();
    error InvalidConfiguration();
    error InvalidSource();
    error InvalidEvidence();
    error InvalidAction();
    error InvalidDigest();
    error AlreadyBound();
    error OutOfSequence();
    error CloseRequiresOpen();
    error UnknownAck();
    error NotRetryable();
    error RecoveryNotReady();
    error RecoveryLimit();
    error PendingQueueFull();

    event CallbackRequested(
        bytes32 indexed transitionKey,
        bytes32 indexed payloadDigest,
        uint8 indexed actionKind,
        uint64 sessionId,
        uint64 roundId,
        uint256 destinationChainId,
        address recipient,
        uint64 gasLimit,
        uint8 requestOrdinal
    );
    event AcknowledgementRecorded(
        bytes32 indexed transitionKey,
        bytes32 indexed payloadDigest,
        uint8 indexed actionKind,
        uint64 sessionId,
        uint64 roundId,
        bool replayed,
        bool conflicted,
        bytes32 txHash,
        uint256 sourceBlockNumber,
        bytes32 sourceBlockHash,
        uint256 logIndex
    );
    event ConflictObserved(
        bytes32 indexed transitionKey,
        bytes32 indexed payloadDigest,
        bytes32 existingDigest,
        uint8 actionKind,
        uint64 sessionId
    );
    event PendingOpenStored(uint64 indexed sessionId, bytes32 transitionKey, uint256 queueDepth);
    event EvidenceReplayed(bytes32 indexed evidenceKey, bytes32 transitionKey);
    event EconomicReadinessRecorded(
        bytes32 indexed closeTransitionKey,
        bytes32 indexed closeDigest,
        uint64 sessionId,
        uint64 roundId,
        uint64 version,
        uint8 gateMask,
        bool conflicted,
        uint256 sourceBlockNumber,
        bytes32 sourceBlockHash,
        uint256 sourceLogIndex
    );

    address public immutable owner;
    uint256 public immutable originChainId;
    address public immutable originEmitter;
    bytes32 public immutable instrumentKey;
    uint256 public immutable destinationChainId;
    uint256 public immutable reactiveChainId;
    address public immutable reactiveSystem;
    uint256 public immutable maxReactiveDebt;

    address public book;
    uint64 public closeCallbackGasLimit;
    uint64 public openCallbackGasLimit;
    uint64 public lastOpenedSession;
    uint64 public lastClosedSession;
    uint64 public acknowledgedCloseCount;
    uint64 public acknowledgedOpenCount;
    uint256 public pendingOpenCount;
    bool public lineageConflicted;

    mapping(bytes32 => Journal) private journals;
    mapping(bytes32 => bytes32) private selectedTransition;
    mapping(bytes32 => bytes32) private evidenceTransition;
    mapping(bytes32 => bytes32) private closeTransitionForSession;
    mapping(bytes32 => bytes32) private openTransitionForSession;
    mapping(bytes32 => PendingOpenRef) private pendingOpen;
    mapping(bytes32 => uint256) private acknowledgedDeficit;
    mapping(bytes32 => EconomicReadiness) private economicReadiness;

    constructor(
        address owner_,
        uint256 originChainId_,
        address originEmitter_,
        bytes32 instrumentKey_,
        uint256 destinationChainId_,
        address reactiveSystem_,
        uint64 closeGas_,
        uint64 openGas_,
        uint256 maxReactiveDebt_
    ) {
        if (
            owner_ == address(0) || originChainId_ == 0 || originEmitter_ == address(0) ||
            instrumentKey_ == bytes32(0) || destinationChainId_ == 0 ||
            destinationChainId_ == block.chainid || reactiveSystem_ != address(SYSTEM) ||
            closeGas_ < MIN_CALLBACK_GAS || closeGas_ > MAX_CALLBACK_GAS ||
            openGas_ < MIN_CALLBACK_GAS || openGas_ > MAX_CALLBACK_GAS
        ) revert InvalidConfiguration();
        owner = owner_;
        originChainId = originChainId_;
        originEmitter = originEmitter_;
        instrumentKey = instrumentKey_;
        destinationChainId = destinationChainId_;
        reactiveChainId = block.chainid;
        reactiveSystem = reactiveSystem_;
        closeCallbackGasLimit = closeGas_;
        openCallbackGasLimit = openGas_;
        maxReactiveDebt = maxReactiveDebt_;

        SYSTEM.subscribe(
            originChainId_,
            originEmitter_,
            uint256(AfterhoursTypes.SESSION_ACTION_TOPIC),
            uint256(instrumentKey_),
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
    }

    function configureDestination(address book_, uint64 closeGas_, uint64 openGas_) external {
        if (msg.sender != owner) revert Unauthorized();
        if (book != address(0)) revert AlreadyBound();
        if (book_ == address(0)) revert InvalidConfiguration();
        if (
            closeGas_ < MIN_CALLBACK_GAS || closeGas_ > MAX_CALLBACK_GAS ||
            openGas_ < MIN_CALLBACK_GAS || openGas_ > MAX_CALLBACK_GAS
        ) revert InvalidConfiguration();
        book = book_;
        closeCallbackGasLimit = closeGas_;
        openCallbackGasLimit = openGas_;
        SYSTEM.subscribe(
            destinationChainId,
            book_,
            uint256(AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC),
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            destinationChainId,
            book_,
            uint256(AfterhoursTypes.ECONOMIC_READINESS_TOPIC),
            uint256(instrumentKey),
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        _tryRequestOpen(1);
    }

    function react(IReactive.LogRecord calldata log_) external onlySystem {
        if (log_.chainId == originChainId) {
            _onOrigin(log_);
        } else if (log_.chainId == destinationChainId) {
            if (log_.topic0 == uint256(AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC)) {
                _onAcknowledgement(log_);
            } else if (log_.topic0 == uint256(AfterhoursTypes.ECONOMIC_READINESS_TOPIC)) {
                _onEconomicReadiness(log_);
            } else {
                revert InvalidSource();
            }
        } else {
            revert InvalidSource();
        }
    }
    function _onOrigin(IReactive.LogRecord calldata log_) private {
        if (book == address(0)) revert InvalidConfiguration();
        if (
            log_.contractAddress != originEmitter ||
            log_.opCode != 4 ||
            log_.topic0 != uint256(AfterhoursTypes.SESSION_ACTION_TOPIC) ||
            log_.topic1 != uint256(instrumentKey) ||
            log_.topic3 > AfterhoursTypes.ACTION_CLOSE
        ) revert InvalidSource();
        uint8 actionKind = uint8(log_.topic3);
        if (actionKind != AfterhoursTypes.ACTION_OPEN && actionKind != AfterhoursTypes.ACTION_CLOSE) {
            revert InvalidAction();
        }
        (
            uint64 roundId,
            int256 price,
            int256 basis,
            uint256 effectiveAt,
            uint256 orderCutoff,
            uint8 closeReason,
            bytes32 recordDigest,
            bytes32 evidenceKey,
            bytes32 parentDigest
        ) = abi.decode(log_.data, (uint64, int256, int256, uint256, uint256, uint8, bytes32, bytes32, bytes32));

        if (parentDigest == bytes32(0) && roundId != 1) revert InvalidDigest();
        AfterhoursTypes.Payload memory p = AfterhoursTypes.Payload({
            instrumentKey: instrumentKey,
            sessionId: uint64(log_.topic2),
            roundId: roundId,
            actionKind: actionKind,
            price: price,
            basis: basis,
            effectiveAt: effectiveAt,
            orderCutoff: orderCutoff,
            closeReason: closeReason
        });
        _validatePayload(p);
        if (recordDigest != AfterhoursTypes.recordDigest(log_.chainId, log_.contractAddress, p, parentDigest)) {
            revert InvalidDigest();
        }
        bytes32 evidence = evidenceKeyFor(log_);
        if (evidenceKey == bytes32(0)) revert InvalidEvidence();
        if (evidenceTransition[evidence] != bytes32(0)) {
            emit EvidenceReplayed(evidence, evidenceTransition[evidence]);
            return;
        }
        bytes32 transition = transitionKeyFor(p);
        evidenceTransition[evidence] = transition;

        if (actionKind == AfterhoursTypes.ACTION_OPEN) {
            _onOpenEvidence(p, transition);
        } else {
            _onCloseEvidence(p, transition);
        }
    }

    function _onOpenEvidence(AfterhoursTypes.Payload memory p, bytes32 transition) private {
        bytes32 sessionKey = bytes32(uint256(p.sessionId));
        bytes32 prior = openTransitionForSession[sessionKey];
        if (prior != bytes32(0)) {
            if (journals[prior].digest != payloadHash(p)) _conflict(prior, p);
            return;
        }
        if (p.sessionId > uint256(lastOpenedSession) + 1) revert OutOfSequence();
        if (p.sessionId == 1) {
            if (lastOpenedSession != 0) revert OutOfSequence();
        } else {
            bytes32 closeKey = closeTransitionForSession[bytes32(uint256(p.sessionId - 1))];
            if (closeKey == bytes32(0)) revert CloseRequiresOpen();
            if (p.roundId <= journals[closeKey].payload.roundId) revert InvalidEvidence();
        }

        _createJournal(p, transition);
        openTransitionForSession[sessionKey] = transition;
        if (p.sessionId != 1) {
            if (pendingOpenCount >= MAX_PENDING_OPENS) revert PendingQueueFull();
            pendingOpenCount++;
            pendingOpen[sessionKey] = PendingOpenRef({
                transitionKey: transition,
                exists: true,
                requested: false,
                disputed: false
            });
        }
        if (p.sessionId > lastOpenedSession) lastOpenedSession = p.sessionId;
        _tryRequestOpen(p.sessionId);
    }

    function _onCloseEvidence(AfterhoursTypes.Payload memory p, bytes32 transition) private {
        bytes32 sessionKey = bytes32(uint256(p.sessionId));
        bytes32 prior = closeTransitionForSession[sessionKey];
        if (prior != bytes32(0)) {
            if (journals[prior].digest != payloadHash(p)) _conflict(prior, p);
            return;
        }
        bytes32 openKey = openTransitionForSession[sessionKey];
        if (openKey == bytes32(0)) revert CloseRequiresOpen();
        if (p.roundId <= journals[openKey].payload.roundId) revert InvalidEvidence();

        _createJournal(p, transition);
        closeTransitionForSession[sessionKey] = transition;
        Journal storage j = journals[transition];
        j.status = JournalStatus.PENDING;
        _tryRequestClose(p.sessionId);
    }

    function _tryRequestOpen(uint64 sessionId) private {
        bytes32 transition = openTransitionForSession[bytes32(uint256(sessionId))];
        if (lineageConflicted || transition == bytes32(0) || book == address(0)) return;
        Journal storage j = journals[transition];
        if (j.requested || j.acknowledged || j.conflicted) return;
        if (sessionId != 1) {
            bytes32 closeKey = closeTransitionForSession[bytes32(uint256(sessionId - 1))];
            if (closeKey == bytes32(0) || !journals[closeKey].acknowledged || journals[closeKey].conflicted) {
                return;
            }
            if (acknowledgedDeficit[closeKey] != 0 && (
                !_recoveryReady(closeKey) || j.payload.roundId != journals[closeKey].payload.roundId + 1
                || j.payload.price != journals[closeKey].payload.price
            )) return;
        }
        j.status = JournalStatus.REQUESTED;
        j.requested = true;
        PendingOpenRef storage po = pendingOpen[bytes32(uint256(sessionId))];
        if (po.exists && !po.requested) {
            po.requested = true;
            if (pendingOpenCount != 0) pendingOpenCount--;
        }
        _request(transition, j.digest, AfterhoursTypes.ACTION_OPEN, sessionId, j.payload.roundId, openCallbackGasLimit, ON_OPEN_SELECTOR);
    }

    function _tryRequestClose(uint64 sessionId) private {
        bytes32 transition = closeTransitionForSession[bytes32(uint256(sessionId))];
        if (transition == bytes32(0) || book == address(0)) return;
        bytes32 openKey = openTransitionForSession[bytes32(uint256(sessionId))];
        if (
            lineageConflicted || openKey == bytes32(0) ||
            !journals[openKey].acknowledged || journals[openKey].conflicted
        ) return;
        Journal storage j = journals[transition];
        if (j.requested || j.acknowledged || j.conflicted) return;
        j.status = JournalStatus.REQUESTED;
        j.requested = true;
        _request(transition, j.digest, AfterhoursTypes.ACTION_CLOSE, sessionId, j.payload.roundId, closeCallbackGasLimit, ON_CLOSE_SELECTOR);
    }

    function _createJournal(AfterhoursTypes.Payload memory p, bytes32 transition) private {
        Journal storage j = journals[transition];
        bytes32 digest = payloadHash(p);
        bytes32 actionId = AfterhoursTypes.actionKey(
            originChainId, originEmitter, destinationChainId, book, p
        );
        j.digest = digest;
        j.actionId = actionId;
        j.payload = p;
        j.status = JournalStatus.PENDING;

        bytes32 chosen = selectedTransition[actionId];
        if (chosen == bytes32(0)) {
            selectedTransition[actionId] = transition;
        } else if (chosen != transition) {
            _conflict(chosen, p);
        }


    }

    function _conflict(bytes32 prior, AfterhoursTypes.Payload memory incoming) private {
        lineageConflicted = true;
        Journal storage old = journals[prior];
        if (old.digest != bytes32(0)) {
            old.conflicted = true;
            old.status = JournalStatus.DISPUTED;
        }
        PendingOpenRef storage po = pendingOpen[bytes32(uint256(incoming.sessionId))];
        if (po.exists) po.disputed = true;
        emit ConflictObserved(
            prior, old.digest, payloadHash(incoming), incoming.actionKind, incoming.sessionId
        );
    }

    function payloadHash(AfterhoursTypes.Payload memory p) private view returns (bytes32) {
        return AfterhoursTypes.payloadDigest(destinationChainId, book, address(this), p);
    }

    function transitionKeyFor(AfterhoursTypes.Payload memory p) private view returns (bytes32) {
        return AfterhoursTypes.transitionKey(
            reactiveChainId,
            address(this),
            originChainId,
            originEmitter,
            destinationChainId,
            book,
            payloadHash(p)
        );
    }

    function evidenceKeyFor(IReactive.LogRecord calldata log_) private pure returns (bytes32) {
        return keccak256(
            abi.encode(
                AfterhoursTypes.EVIDENCE_DOMAIN,
                log_.chainId,
                log_.contractAddress,
                bytes32(log_.blockHash),
                bytes32(log_.txHash),
                log_.logIndex
            )
        );
    }

    function _validatePayload(AfterhoursTypes.Payload memory p) private view {
        if (p.instrumentKey != instrumentKey || p.sessionId == 0 || p.roundId == 0) {
            revert InvalidEvidence();
        }
        if (p.price <= 0 || uint256(p.price) > AfterhoursTypes.MAX_PRICE) revert InvalidEvidence();
        if (p.effectiveAt == 0) revert InvalidEvidence();
        if (p.actionKind == AfterhoursTypes.ACTION_OPEN) {
            if (
                p.basis != p.price ||
                p.orderCutoff <= p.effectiveAt ||
                p.closeReason != 0
            ) revert InvalidEvidence();
        } else if (p.actionKind == AfterhoursTypes.ACTION_CLOSE) {
            if (
                p.basis <= 0 ||
                uint256(p.basis) > AfterhoursTypes.MAX_PRICE ||
                (p.closeReason != AfterhoursTypes.CLOSE_SCHEDULED &&
                    p.closeReason != AfterhoursTypes.CLOSE_UNSCHEDULED)
            ) revert InvalidEvidence();
            if (
                (p.closeReason == AfterhoursTypes.CLOSE_SCHEDULED && p.effectiveAt < p.orderCutoff) ||
                (p.closeReason == AfterhoursTypes.CLOSE_UNSCHEDULED && p.effectiveAt >= p.orderCutoff)
            ) revert InvalidEvidence();
        } else {
            revert InvalidAction();
        }
    }

    function _onEconomicReadiness(IReactive.LogRecord calldata log_) private {
        if (
            log_.chainId != destinationChainId || log_.contractAddress != book || log_.opCode != 4
                || book == address(0) || log_.topic0 != uint256(AfterhoursTypes.ECONOMIC_READINESS_TOPIC)
                || log_.topic1 != uint256(instrumentKey)
        ) revert InvalidSource();
        bytes32 closeKey = bytes32(log_.topic2);
        bytes32 closeDigest = bytes32(log_.topic3);
        Journal storage closeJournal = journals[closeKey];
        if (
            closeKey == bytes32(0) || closeDigest == bytes32(0) || closeJournal.digest != closeDigest
                || closeJournal.payload.actionKind != AfterhoursTypes.ACTION_CLOSE
        ) revert InvalidDigest();
        (uint64 sessionId, uint64 roundId, uint64 version, uint8 gateMask) =
            abi.decode(log_.data, (uint64, uint64, uint64, uint8));
        if (
            version == 0 || gateMask & ~uint8(15) != 0 || sessionId != closeJournal.payload.sessionId
                || roundId != closeJournal.payload.roundId
        ) revert InvalidEvidence();

        EconomicReadiness storage current = economicReadiness[closeKey];
        if (current.conflicted) return;
        if (current.exists && version < current.version) return;
        if (current.exists && version == current.version) {
            bool same = current.closeDigest == closeDigest && current.sessionId == sessionId
                && current.roundId == roundId && current.gateMask == gateMask;
            if (!same) {
                current.conflicted = true;
                emit EconomicReadinessRecorded(
                    closeKey, closeDigest, sessionId, roundId, version, gateMask, true,
                    log_.blockNumber, bytes32(log_.blockHash), log_.logIndex
                );
            }
            return;
        }

        economicReadiness[closeKey] = EconomicReadiness({
            closeDigest: closeDigest,
            sessionId: sessionId,
            roundId: roundId,
            version: version,
            gateMask: gateMask,
            exists: true,
            conflicted: false,
            sourceBlockNumber: log_.blockNumber,
            sourceBlockHash: bytes32(log_.blockHash),
            sourceLogIndex: log_.logIndex
        });
        emit EconomicReadinessRecorded(
            closeKey, closeDigest, sessionId, roundId, version, gateMask, false,
            log_.blockNumber, bytes32(log_.blockHash), log_.logIndex
        );
        _tryRequestOpen(sessionId + 1);
    }

    function _recoveryReady(bytes32 closeKey) private view returns (bool) {
        EconomicReadiness storage ready = economicReadiness[closeKey];
        Journal storage closeJournal = journals[closeKey];
        return ready.exists && !ready.conflicted && ready.version != 0 && ready.gateMask == 15
            && ready.closeDigest == closeJournal.digest && ready.sessionId == closeJournal.payload.sessionId
            && ready.roundId == closeJournal.payload.roundId;
    }

    function _onAcknowledgement(IReactive.LogRecord calldata log_) private {
        if (
            log_.chainId != destinationChainId ||
            log_.contractAddress != book ||
            log_.opCode != 4 ||
            book == address(0) ||
            log_.topic0 != uint256(AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC)
        ) revert InvalidSource();
        uint8 actionKind = uint8(log_.topic3);
        bytes32 transition = bytes32(log_.topic1);
        Journal storage j = journals[transition];
        if (!j.requested) revert UnknownAck();
        if (j.digest != bytes32(log_.topic2) || j.payload.actionKind != actionKind) {
            revert InvalidDigest();
        }
        AfterhoursTypes.AcknowledgementData memory ack =
            abi.decode(log_.data, (AfterhoursTypes.AcknowledgementData));
        if (ack.sessionId != j.payload.sessionId || ack.roundId != j.payload.roundId) {
            revert InvalidEvidence();
        }

        bool duplicate = j.acknowledged;
        if (!duplicate) {
            j.acknowledged = true;
            j.replayed = ack.replayed;
            j.acknowledgedAt = block.timestamp;
            j.ackTxHash = bytes32(log_.txHash);
            j.ackBlockHash = bytes32(log_.blockHash);
            j.ackBlockNumber = log_.blockNumber;
            j.ackLogIndex = log_.logIndex;
            if (actionKind == AfterhoursTypes.ACTION_CLOSE) {
                acknowledgedDeficit[transition] = ack.outstandingDeficit;
            }
            if (!j.conflicted && j.status != JournalStatus.DISPUTED) {
                j.status = JournalStatus.ACKNOWLEDGED;
            }
            if (actionKind == AfterhoursTypes.ACTION_CLOSE) {
                acknowledgedCloseCount++;
                if (!j.conflicted) {
                    if (ack.sessionId > lastClosedSession) lastClosedSession = ack.sessionId;
                    _tryRequestOpen(ack.sessionId + 1);
                }
            } else if (actionKind == AfterhoursTypes.ACTION_OPEN) {
                acknowledgedOpenCount++;
                if (!j.conflicted) _tryRequestClose(ack.sessionId);
            }
        }
        emit AcknowledgementRecorded(
            transition, j.digest, actionKind, ack.sessionId, ack.roundId, ack.replayed || duplicate, j.conflicted,
            bytes32(log_.txHash), log_.blockNumber, bytes32(log_.blockHash), log_.logIndex
        );
    }

    function _request(
        bytes32 transition,
        bytes32 digest,
        uint8 actionKind,
        uint64 sessionId,
        uint64 roundId,
        uint64 gasLimit,
        bytes4 selector
    ) private {
        Journal storage j = journals[transition];
        bytes memory body = abi.encode(
            AfterhoursTypes.CallbackEnvelope({transitionKey: transition, digest: digest, payload: j.payload})
        );
        if (body.length == 0 || book == address(0)) revert InvalidConfiguration();
        if (SYSTEM.debt(address(this)) > maxReactiveDebt) revert RecoveryLimit();
        if (j.callbackRequests == 0) j.requestedAt = block.timestamp;
        j.callbackRequests++;
        bytes memory payload = abi.encodeWithSelector(selector, address(0), body);
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: destinationChainId,
                recipient: book,
                gasLimit: gasLimit,
                payload: payload
            })
        );
        emit CallbackRequested(
            transition, digest, actionKind, sessionId, roundId,
            destinationChainId, book, gasLimit, j.callbackRequests
        );
    }

    function retryCallback(bytes32 transition) external {
        if (msg.sender != owner) revert Unauthorized();
        Journal storage j = journals[transition];
        if (
            lineageConflicted || j.conflicted || j.digest == bytes32(0) || !j.requested || j.acknowledged ||
            j.callbackRequests >= MAX_RECOVERY_ATTEMPTS
        ) revert NotRetryable();
        if (j.payload.actionKind == AfterhoursTypes.ACTION_OPEN && j.payload.sessionId > 1) {
            bytes32 closeKey = closeTransitionForSession[bytes32(uint256(j.payload.sessionId - 1))];
            if (acknowledgedDeficit[closeKey] != 0 && !_recoveryReady(closeKey)) revert RecoveryNotReady();
        }
        if (book == address(0)) revert InvalidConfiguration();
        if (j.payload.actionKind == AfterhoursTypes.ACTION_CLOSE) {
            _request(
                transition, j.digest, AfterhoursTypes.ACTION_CLOSE, j.payload.sessionId, j.payload.roundId,
                closeCallbackGasLimit, ON_CLOSE_SELECTOR
            );
        } else {
            _request(
                transition, j.digest, AfterhoursTypes.ACTION_OPEN, j.payload.sessionId, j.payload.roundId,
                openCallbackGasLimit, ON_OPEN_SELECTOR
            );
        }
    }

    /// @notice Bounded owner transport retry after close-bound economic readiness.
    /// Destination checks remain authoritative at execution time.
    function resumeOpenAfterCoverage(uint64 sessionId) external {
        if (msg.sender != owner) revert Unauthorized();
        if (sessionId == 0) revert OutOfSequence();
        bytes32 transition = openTransitionForSession[bytes32(uint256(sessionId))];
        Journal storage j = journals[transition];
        if (
            lineageConflicted || transition == bytes32(0) || j.payload.actionKind != AfterhoursTypes.ACTION_OPEN ||
            j.payload.sessionId != sessionId || j.acknowledged || j.conflicted ||
            j.callbackRequests >= MAX_RECOVERY_ATTEMPTS
        ) revert NotRetryable();
        bytes32 closeKey = closeTransitionForSession[bytes32(uint256(sessionId - 1))];
        Journal storage prior = journals[closeKey];
        if (
            closeKey == bytes32(0) || !prior.acknowledged || prior.conflicted ||
            acknowledgedDeficit[closeKey] == 0
        ) revert OutOfSequence();
        if (!_recoveryReady(closeKey) || j.payload.roundId != prior.payload.roundId + 1
            || j.payload.price != prior.payload.price) revert RecoveryNotReady();
        j.status = JournalStatus.REQUESTED;
        j.requested = true;
        PendingOpenRef storage pending = pendingOpen[bytes32(uint256(sessionId))];
        if (pending.exists && !pending.requested) {
            pending.requested = true;
            if (pendingOpenCount != 0) pendingOpenCount--;
        }
        _request(
            transition, j.digest, AfterhoursTypes.ACTION_OPEN, sessionId, j.payload.roundId,
            openCallbackGasLimit, ON_OPEN_SELECTOR
        );
    }

    function journalOf(bytes32 transition) external view returns (Journal memory) {
        return journals[transition];
    }

    function openForSession(uint64 sessionId) external view returns (bytes32) {
        return openTransitionForSession[bytes32(uint256(sessionId))];
    }

    function closeForSession(uint64 sessionId) external view returns (bytes32) {
        return closeTransitionForSession[bytes32(uint256(sessionId))];
    }

    function selectedForAction(bytes32 actionId) external view returns (bytes32) {
        return selectedTransition[actionId];
    }

    function pendingForSession(uint64 sessionId) external view returns (PendingOpen memory) {
        PendingOpenRef storage ref = pendingOpen[bytes32(uint256(sessionId))];
        Journal storage j = journals[ref.transitionKey];
        return PendingOpen({
            transitionKey: ref.transitionKey,
            digest: j.digest,
            payload: j.payload,
            exists: ref.exists,
            requested: ref.requested,
            disputed: ref.disputed
        });
    }

    function readinessOf(bytes32 closeTransition) external view returns (EconomicReadiness memory) {
        return economicReadiness[closeTransition];
    }

    function callbackPayload(bytes32 transition) external view returns (bytes memory) {
        Journal storage j = journals[transition];
        if (j.digest == bytes32(0)) return bytes("");
        return abi.encode(
            AfterhoursTypes.CallbackEnvelope({transitionKey: transition, digest: j.digest, payload: j.payload})
        );
    }
    }
