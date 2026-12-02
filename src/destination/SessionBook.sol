// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {EIP712} from "@openzeppelin/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/utils/cryptography/ECDSA.sol";
import {AbstractPayer} from "@reactive/base/AbstractPayer.sol";
import {IPayable} from "@reactive/interfaces/IPayable.sol";
import {ReentrancyGuard} from "@openzeppelin/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/token/ERC20/utils/SafeERC20.sol";
import {AfterhoursTypes} from "../shared/AfterhoursTypes.sol";
import {SessionMath} from "./SessionMath.sol";

contract SessionBook is EIP712, ReentrancyGuard, AbstractPayer {
    using SafeERC20 for IERC20;

    struct Config {
        address deployer;
        address callbackProxy;
        address collateral;
        address longParty;
        address shortParty;
        address feeRecipient;
        bytes32 instrumentKey;
        uint256 reactiveChainId;
        uint256 originChainId;
        address originEmitter;
        uint256 positionSize;
        uint256 minSessionMargin;
        uint256 holdingFeePerParty;
    }

    struct OrderRecord {
        bool exists;
        bool tombstoned;
        address party;
        uint8 side;
        int256 size;
        int256 limitPrice;
        uint256 nonce;
        uint256 expiry;
        uint64 sessionId;
        uint64 roundId;
    }

    error NotDeployer();
    error NotCallbackProxy();
    error NotCoordinator(address rcvr);
    error InvalidAddress();
    error InvalidConfiguration();
    error AlreadyBound();
    error AlreadyBoundLibParameter();
    error InvalidTransition();
    error InvalidDigest();
    error InvalidAction();
    error InvalidSession();
    error InvalidPhase();
    error InvalidPrice();
    error InvalidCutoff();
    error FutureEvidence();
    error TransitionConflict();
    error InvalidOrder();
    error OrderNotActive();
    error PairAlreadyFilled();
    error NonceUsed();
    error PlainError();
    error Unauthorized();
    error OutstandingDeficit();
    error ExcessCoverage();
    error InsufficientClaim();
    error InsufficientMargin();
    error TokenDeltaMismatch();
    error InvalidLimit();
    error CloseTooEarly();

    bytes32 private constant ORDER_TYPEHASH = keccak256(
        "Order(uint256 chainId,address book,address party,bytes32 instrumentKey,uint64 sessionId,uint64 roundId,int256 size,uint8 side,int256 limitPrice,uint256 nonce,uint256 expiry)"
    );
    bytes32 public constant ACKNOWLEDGEMENT_TOPIC = keccak256(
        "Acknowledgement(bytes32,bytes32,uint8,uint64,uint64,bool,uint256,uint256,uint256,uint256,uint256)"
    );
    bytes32 public constant ECONOMIC_READINESS_TOPIC = keccak256(
        "EconomicReadiness(bytes32,bytes32,bytes32,uint64,uint64,uint64,uint8)"
    );

    event EconomicReadiness(
        bytes32 indexed instrumentKey,
        bytes32 indexed closeTransitionKey,
        bytes32 indexed closeDigest,
        uint64 sessionId,
        uint64 roundId,
        uint64 version,
        uint8 gateMask
    );
    event Acknowledgement(
        bytes32 indexed transitionKey,
        bytes32 indexed payloadDigest,
        uint8 indexed actionKind,
        uint64 sessionId,
        uint64 roundId,
        bool replayed,
        uint256 longClaim,
        uint256 shortClaim,
        uint256 feeClaim,
        uint256 accountedEscrow,
        uint256 outstandingDeficit
    );
    event SessionSettled(
        bytes32 indexed transitionKey,
        uint64 indexed sessionId,
        bool paired,
        uint256 longClaim,
        uint256 shortClaim,
        uint256 feeClaim,
        uint256 deficit
    );
    event OrderSubmitted(
        bytes32 indexed orderHash, uint64 indexed sessionId, uint8 indexed side, address party
    );
    event OrderCancelled(bytes32 indexed orderHash, uint64 indexed sessionId);
    event CutoffFrozen(uint64 indexed sessionId, uint64 indexed roundId, bool completePair);
    event CoverReceived(address indexed payer, uint256 amount, uint256 remainingDeficit);
    event Diverged(bytes32 observedStateHash);
    event DivergenceSafeClosed(
        uint64 indexed sessionId, uint64 indexed roundId, uint256 longClaim, uint256 shortClaim
    );

    address public immutable deployer;
    address public immutable callbackProxy;
    IERC20 public immutable collateral;
    address public immutable longParty;
    address public immutable shortParty;
    address public immutable feeRecipient;
    bytes32 public immutable instrumentKey;
    uint256 public immutable reactiveChainId;
    uint256 public immutable originChainId;
    address public immutable originEmitter;
    uint256 public immutable positionSize;
    uint256 public immutable minSessionMargin;
    uint256 public immutable holdingFeePerParty;
    address public coordinator;

    AfterhoursTypes.Phase public phase;
    uint64 public currentSession;
    uint64 public currentRound;
    uint256 public entryBasis;
    uint256 public orderCutoff;
    uint256 public longClaim;
    uint256 public shortClaim;
    uint256 public feeClaim;
    uint256 public accountedEscrow;
    uint256 public outstandingDeficit;
    bytes32 public lastCloseTransitionKey;
    int256 public lastClosePrice;
    bytes32 public lastOpenTransitionKey;
    uint64 public lastClosedSession;
    uint64 public lastClosedRound;
    uint64 public economicReadinessVersion;
    /// @notice Accepted callback payload digest, not an acknowledgement-block inclusion proof.
    bytes32 public lastCloseAckProof;
    mapping(bytes32 => bool) public processed;
    /// @dev Written atomically on first execution. Replay announces history, not current balances.
    mapping(bytes32 => AfterhoursTypes.AcknowledgementData) private settlementReceipts;
    mapping(bytes32 => bytes32) public consumedActions;
    mapping(bytes32 => OrderRecord) public orderRecords;
    mapping(bytes32 => bytes32) public pairOrders;
    mapping(bytes32 => bool) public paired;
    mapping(address => mapping(uint256 => bool)) public usedNonces;
    mapping(bytes32 => mapping(address => uint256)) public unmatchedRecoverable;
    mapping(bytes32 => bool) public divergentPayload;

    constructor(Config memory c)
        EIP712("AFTERHOURS_BOOK", "1")
        AbstractPayer(IPayable(payable(c.callbackProxy)))
    {
        if (
            c.deployer == address(0) || c.callbackProxy == address(0) || c.collateral == address(0)
                || c.longParty == address(0) || c.shortParty == address(0) || c.originEmitter == address(0)
                || c.longParty == c.shortParty || c.instrumentKey == bytes32(0)
        ) revert InvalidConfiguration();
        if (
            c.positionSize < AfterhoursTypes.MIN_POSITION_SIZE
                || c.positionSize > AfterhoursTypes.MAX_POSITION_SIZE || c.minSessionMargin == 0
        ) revert InvalidConfiguration();
        if (c.holdingFeePerParty > 0 && c.feeRecipient == address(0)) revert InvalidConfiguration();
        deployer = c.deployer;
        callbackProxy = c.callbackProxy;
        collateral = IERC20(c.collateral);
        longParty = c.longParty;
        shortParty = c.shortParty;
        feeRecipient = c.feeRecipient;
        instrumentKey = c.instrumentKey;
        reactiveChainId = c.reactiveChainId;
        originChainId = c.originChainId;
        originEmitter = c.originEmitter;
        positionSize = c.positionSize;
        minSessionMargin = c.minSessionMargin;
        holdingFeePerParty = c.holdingFeePerParty;
        phase = AfterhoursTypes.Phase.UNOPENED;
    }

    function bindCoordinator(address coordinator_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (coordinator_ == address(0)) revert InvalidAddress();
        if (coordinator != address(0)) revert AlreadyBound();
        coordinator = coordinator_;
    }

    function hashOrder(AfterhoursTypes.Order memory o) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    ORDER_TYPEHASH,
                    o.chainId,
                    o.book,
                    o.party,
                    o.instrumentKey,
                    o.sessionId,
                    o.roundId,
                    o.size,
                    o.side,
                    o.limitPrice,
                    o.nonce,
                    o.expiry
                )
            )
        );
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function totalClaims() public view returns (uint256) {
        return longClaim + shortClaim + feeClaim;
    }

    function assertAccounting() public view {
        require(totalClaims() == accountedEscrow + outstandingDeficit, "accounting");
        require(collateral.balanceOf(address(this)) >= accountedEscrow, "backing");
    }

    function onClose(address rcvr_, bytes calldata encoded) external {
        if (msg.sender != callbackProxy) revert NotCallbackProxy();
        if (rcvr_ != coordinator || coordinator == address(0)) revert NotCoordinator(rcvr_);
        AfterhoursTypes.CallbackEnvelope memory e = abi.decode(encoded, (AfterhoursTypes.CallbackEnvelope));
        bytes32 action = _validateEnvelope(e, AfterhoursTypes.ACTION_CLOSE);
        if (processed[e.transitionKey]) {
            _ack(e, true);
            return;
        }
        if (phase != AfterhoursTypes.Phase.ACTIVE && phase != AfterhoursTypes.Phase.CUTOFF) {
            revert InvalidPhase();
        }
        _validateCloseTime(e.payload);
        if (e.payload.sessionId != currentSession || e.payload.roundId != currentRound + 1) {
            revert InvalidSession();
        }
        if (e.payload.orderCutoff != orderCutoff || uint256(e.payload.basis) != entryBasis) {
            revert InvalidTransition();
        }
        if (e.payload.closeReason == AfterhoursTypes.CLOSE_SCHEDULED && block.timestamp < orderCutoff) {
            revert CloseTooEarly();
        }
        processed[e.transitionKey] = true;
        consumedActions[action] = e.transitionKey;
        currentRound = e.payload.roundId;
        lastCloseTransitionKey = e.transitionKey;
        lastCloseAckProof = e.digest;
        lastClosePrice = e.payload.price;
        lastClosedSession = e.payload.sessionId;
        lastClosedRound = e.payload.roundId;
        bool complete = paired[AfterhoursTypes.orderSlot(e.payload.sessionId, e.payload.roundId - 1)];
        if (complete) {
            SessionMath.CloseResult memory r = SessionMath.applyClose(
                longClaim,
                shortClaim,
                int256(positionSize),
                int256(entryBasis),
                e.payload.price,
                holdingFeePerParty,
                feeClaim,
                accountedEscrow
            );
            longClaim = r.longClaim;
            shortClaim = r.shortClaim;
            feeClaim = r.feeClaim;
            outstandingDeficit = r.deficit;
            phase = outstandingDeficit == 0
                ? AfterhoursTypes.Phase.CLOSED
                : AfterhoursTypes.Phase.PAUSED_INSOLVENT;
        } else {
            _tombstoneHalfPair(AfterhoursTypes.orderSlot(e.payload.sessionId, e.payload.roundId - 1));
            phase = AfterhoursTypes.Phase.CLOSED;
        }
        emit SessionSettled(
            e.transitionKey,
            e.payload.sessionId,
            complete,
            longClaim,
            shortClaim,
            feeClaim,
            outstandingDeficit
        );
        assertAccounting();
        _ack(e, false);
        _emitEconomicReadiness();
    }

    function onOpen(address rcvr_, bytes calldata encoded) external {
        if (msg.sender != callbackProxy) revert NotCallbackProxy();
        if (rcvr_ != coordinator || coordinator == address(0)) revert NotCoordinator(rcvr_);
        AfterhoursTypes.CallbackEnvelope memory e = abi.decode(encoded, (AfterhoursTypes.CallbackEnvelope));
        bytes32 action = _validateEnvelope(e, AfterhoursTypes.ACTION_OPEN);
        if (processed[e.transitionKey]) {
            _ack(e, true);
            return;
        }
        if (phase != AfterhoursTypes.Phase.UNOPENED && phase != AfterhoursTypes.Phase.CLOSED) {
            revert InvalidPhase();
        }
        _validateOpenTime(e.payload);
        if (e.payload.sessionId != currentSession + 1 || e.payload.roundId != currentRound + 1) {
            revert InvalidSession();
        }
        if (
            currentSession != 0 && (lastCloseTransitionKey == bytes32(0) || e.payload.price != lastClosePrice)
        ) {
            revert InvalidTransition();
        }
        if (outstandingDeficit != 0) revert OutstandingDeficit();
        if (longClaim < minSessionMargin || shortClaim < minSessionMargin) revert InsufficientMargin();
        if (e.payload.price != e.payload.basis || e.payload.closeReason != 0) revert InvalidTransition();

        processed[e.transitionKey] = true;
        consumedActions[action] = e.transitionKey;
        currentSession = e.payload.sessionId;
        currentRound = e.payload.roundId;
        entryBasis = uint256(e.payload.basis);
        orderCutoff = e.payload.orderCutoff;
        phase = AfterhoursTypes.Phase.ACTIVE;
        lastOpenTransitionKey = e.transitionKey;
        assertAccounting();
        _ack(e, false);
        _emitEconomicReadiness();
    }

    function submitOrder(AfterhoursTypes.Order calldata o, bytes calldata signature)
        external
        returns (bytes32)
    {
        if (phase != AfterhoursTypes.Phase.ACTIVE || block.timestamp >= orderCutoff) {
            revert OrderNotActive();
        }
        if (
            o.chainId != block.chainid || o.book != address(this) || o.instrumentKey != instrumentKey
                || msg.sender != o.party || (o.party != longParty && o.party != shortParty)
                || o.sessionId != currentSession || o.roundId != currentRound
                || o.size != int256(positionSize) || o.expiry != orderCutoff || o.expiry <= block.timestamp
        ) revert InvalidOrder();
        if (
            (o.party == longParty && o.side != AfterhoursTypes.SIDE_LONG)
                || (o.party == shortParty && o.side != AfterhoursTypes.SIDE_SHORT)
                || (o.side != AfterhoursTypes.SIDE_LONG && o.side != AfterhoursTypes.SIDE_SHORT)
        ) revert InvalidOrder();
        if (o.limitPrice <= 0 || uint256(o.limitPrice) > AfterhoursTypes.MAX_PRICE) revert InvalidLimit();
        if (o.side == AfterhoursTypes.SIDE_LONG && uint256(o.limitPrice) < entryBasis) revert InvalidLimit();
        if (o.side == AfterhoursTypes.SIDE_SHORT && uint256(o.limitPrice) > entryBasis) {
            revert InvalidLimit();
        }
        if (_claimOf(o.party) < minSessionMargin) revert InsufficientMargin();
        if (usedNonces[o.party][o.nonce]) revert NonceUsed();

        bytes32 digest = hashOrder(o);
        if (orderRecords[digest].exists || ECDSA.recover(digest, signature) != o.party) {
            revert InvalidOrder();
        }
        bytes32 slot = AfterhoursTypes.orderSlot(o.sessionId, o.roundId);
        bytes32 sideSlot = keccak256(abi.encode(slot, o.side));
        if (pairOrders[sideSlot] != bytes32(0)) revert PairAlreadyFilled();
        orderRecords[digest] = OrderRecord({
            exists: true,
            tombstoned: false,
            party: o.party,
            side: o.side,
            size: o.size,
            limitPrice: o.limitPrice,
            nonce: o.nonce,
            expiry: o.expiry,
            sessionId: o.sessionId,
            roundId: o.roundId
        });
        pairOrders[sideSlot] = digest;
        usedNonces[o.party][o.nonce] = true;
        if (
            pairOrders[keccak256(abi.encode(slot, AfterhoursTypes.SIDE_LONG))] != bytes32(0)
                && pairOrders[keccak256(abi.encode(slot, AfterhoursTypes.SIDE_SHORT))] != bytes32(0)
        ) paired[slot] = true;
        emit OrderSubmitted(digest, o.sessionId, o.side, o.party);
        return digest;
    }

    function freezeCutoff() external {
        if (phase != AfterhoursTypes.Phase.ACTIVE || block.timestamp < orderCutoff) revert InvalidCutoff();
        phase = AfterhoursTypes.Phase.CUTOFF;
        bytes32 slot = AfterhoursTypes.orderSlot(currentSession, currentRound);
        _tombstoneHalfPair(slot);
        emit CutoffFrozen(currentSession, currentRound, paired[slot]);
        _emitEconomicReadiness();
    }

    function depositMarginFor(address party, uint256 amount) external nonReentrant {
        if (party != longParty && party != shortParty) revert Unauthorized();
        if (amount == 0) revert InsufficientClaim();
        _transferIn(msg.sender, amount);
        if (party == longParty) longClaim += amount;
        else shortClaim += amount;
        accountedEscrow += amount;
        assertAccounting();
        _emitEconomicReadiness();
    }

    function depositMargin(uint256 amount) external nonReentrant {
        if (msg.sender != longParty && msg.sender != shortParty) revert Unauthorized();
        if (amount == 0) revert InsufficientClaim();
        _transferIn(msg.sender, amount);
        if (msg.sender == longParty) longClaim += amount;
        else shortClaim += amount;
        accountedEscrow += amount;
        assertAccounting();
        _emitEconomicReadiness();
    }

    function coverDeficit(uint256 amount) external nonReentrant {
        if (amount == 0 || amount > outstandingDeficit) revert ExcessCoverage();
        _transferIn(msg.sender, amount);
        accountedEscrow += amount;
        outstandingDeficit -= amount;
        if (outstandingDeficit == 0 && phase == AfterhoursTypes.Phase.PAUSED_INSOLVENT) {
            phase = AfterhoursTypes.Phase.CLOSED;
        }
        assertAccounting();
        emit CoverReceived(msg.sender, amount, outstandingDeficit);
        _emitEconomicReadiness();
    }

    function withdrawMargin(uint256 amount) external nonReentrant {
        if (msg.sender != longParty && msg.sender != shortParty) revert Unauthorized();
        if (outstandingDeficit != 0) revert OutstandingDeficit();
        if (amount == 0) revert InsufficientClaim();
        bool closed = phase == AfterhoursTypes.Phase.CLOSED || phase == AfterhoursTypes.Phase.UNOPENED;
        bytes32 slot = AfterhoursTypes.orderSlot(currentSession, currentRound);
        bool unmatchedRecovery = phase == AfterhoursTypes.Phase.CUTOFF && !paired[slot]
            && amount <= unmatchedRecoverable[slot][msg.sender];
        if (!closed && !unmatchedRecovery) revert InvalidPhase();
        if (unmatchedRecovery) unmatchedRecoverable[slot][msg.sender] -= amount;
        if (msg.sender == longParty) {
            if (amount > longClaim) revert InsufficientClaim();
            longClaim -= amount;
        } else {
            if (amount > shortClaim) revert InsufficientClaim();
            shortClaim -= amount;
        }
        accountedEscrow -= amount;
        collateral.safeTransfer(msg.sender, amount);
        assertAccounting();
        _emitEconomicReadiness();
    }

    function withdrawFees(uint256 amount) external nonReentrant {
        if (msg.sender != feeRecipient) revert Unauthorized();
        if (outstandingDeficit != 0 || amount > feeClaim || amount == 0) revert InsufficientClaim();
        if (phase == AfterhoursTypes.Phase.ACTIVE || phase == AfterhoursTypes.Phase.CUTOFF) {
            revert InvalidPhase();
        }
        feeClaim -= amount;
        accountedEscrow -= amount;
        collateral.safeTransfer(msg.sender, amount);
        assertAccounting();
    }

    function declareDiverged(bytes32 observedStateHash) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (observedStateHash == bytes32(0)) revert InvalidTransition();
        phase = AfterhoursTypes.Phase.DIVERGED;
        divergentPayload[observedStateHash] = true;
        emit Diverged(observedStateHash);
        _emitEconomicReadiness();
    }

    /// @notice Aborts the divergent epoch at existing claims; it never invents a PnL reversal.
    /// A later open still requires the real authorized close acknowledgement.
    function safeCloseAfterDivergence() external {
        if (msg.sender != deployer) revert NotDeployer();
        if (phase != AfterhoursTypes.Phase.DIVERGED) revert InvalidPhase();
        bytes32 slot = AfterhoursTypes.orderSlot(currentSession, currentRound);
        if (!paired[slot]) _tombstoneHalfPair(slot);
        phase = AfterhoursTypes.Phase.CLOSED;
        emit DivergenceSafeClosed(currentSession, currentRound, longClaim, shortClaim);
        assertAccounting();
        _emitEconomicReadiness();
    }

    function _emitEconomicReadiness() private {
        if (lastCloseTransitionKey == bytes32(0) || currentSession != lastClosedSession
            || currentRound != lastClosedRound) return;
        uint8 gateMask;
        if (outstandingDeficit == 0) gateMask |= 1;
        if (longClaim >= minSessionMargin) gateMask |= 2;
        if (shortClaim >= minSessionMargin) gateMask |= 4;
        if (
            phase == AfterhoursTypes.Phase.CLOSED && currentSession == lastClosedSession
                && currentRound == lastClosedRound
        ) gateMask |= 8;
        economicReadinessVersion++;
        emit EconomicReadiness(
            instrumentKey,
            lastCloseTransitionKey,
            lastCloseAckProof,
            lastClosedSession,
            lastClosedRound,
            economicReadinessVersion,
            gateMask
        );
    }

    function _validateEnvelope(AfterhoursTypes.CallbackEnvelope memory e, uint8 expectedAction)
        private
        returns (bytes32 action)
    {
        if (e.payload.actionKind != expectedAction || e.payload.instrumentKey != instrumentKey) {
            revert InvalidAction();
        }
        bytes32 computedDigest =
            AfterhoursTypes.payloadDigest(block.chainid, address(this), coordinator, e.payload);
        bytes32 computedKey = AfterhoursTypes.transitionKey(
            reactiveChainId,
            coordinator,
            originChainId,
            originEmitter,
            block.chainid,
            address(this),
            computedDigest
        );
        if (computedDigest != e.digest || computedKey != e.transitionKey) revert InvalidDigest();
        action =
            AfterhoursTypes.actionKey(originChainId, originEmitter, block.chainid, address(this), e.payload);
        if (consumedActions[action] != bytes32(0) && consumedActions[action] != e.transitionKey) {
            revert TransitionConflict();
        }
        if (divergentPayload[e.transitionKey]) revert InvalidPhase();
        if (!processed[e.transitionKey]) _validatePrice(e.payload.price);
    }

    function _validatePrice(int256 price) private pure {
        if (price <= 0 || uint256(price) > AfterhoursTypes.MAX_PRICE) revert InvalidPrice();
    }

    function _validateCloseTime(AfterhoursTypes.Payload memory p) private view {
        if (p.effectiveAt == 0 || p.effectiveAt > block.timestamp + 5 minutes) revert FutureEvidence();
        if (p.closeReason == AfterhoursTypes.CLOSE_SCHEDULED) {
            if (p.effectiveAt < p.orderCutoff) revert InvalidCutoff();
        } else if (p.closeReason == AfterhoursTypes.CLOSE_UNSCHEDULED) {
            if (p.effectiveAt >= p.orderCutoff) revert InvalidCutoff();
        } else {
            revert InvalidTransition();
        }
    }

    function _validateOpenTime(AfterhoursTypes.Payload memory p) private view {
        if (p.effectiveAt == 0 || p.effectiveAt > block.timestamp + 5 minutes) revert FutureEvidence();
        if (
            block.timestamp >= p.orderCutoff || p.orderCutoff <= p.effectiveAt
                || p.orderCutoff > p.effectiveAt + 31 days
        ) revert InvalidCutoff();
        if (currentRound != 0 && p.effectiveAt <= uint256(_priorCloseTimestamp)) revert InvalidCutoff();
        if (p.roundId == 0) revert InvalidSession();
    }

    uint256 private _priorCloseTimestamp;

    function _tombstoneHalfPair(bytes32 slot) internal {
        // A complete pair is matched collateral, not an unmatched order awaiting recovery.
        if (paired[slot]) return;
        for (uint8 side; side <= AfterhoursTypes.SIDE_SHORT; ++side) {
            bytes32 digest = pairOrders[keccak256(abi.encode(slot, side))];
            if (digest == bytes32(0)) continue;
            OrderRecord storage record = orderRecords[digest];
            record.tombstoned = true;
            unmatchedRecoverable[slot][record.party] = _claimOf(record.party);
            emit OrderCancelled(digest, record.sessionId);
        }
    }

    function _ack(AfterhoursTypes.CallbackEnvelope memory e, bool replayed) internal {
        if (!replayed) {
            if (e.payload.actionKind == AfterhoursTypes.ACTION_CLOSE) {
                _priorCloseTimestamp = e.payload.effectiveAt;
            }
            settlementReceipts[e.transitionKey] = AfterhoursTypes.AcknowledgementData({
                sessionId: e.payload.sessionId,
                roundId: e.payload.roundId,
                replayed: false,
                longClaim: longClaim,
                shortClaim: shortClaim,
                feeClaim: feeClaim,
                accountedEscrow: accountedEscrow,
                outstandingDeficit: outstandingDeficit
            });
        }
        AfterhoursTypes.AcknowledgementData storage receipt = settlementReceipts[e.transitionKey];
        emit Acknowledgement(
            e.transitionKey,
            e.digest,
            e.payload.actionKind,
            receipt.sessionId,
            receipt.roundId,
            replayed,
            receipt.longClaim,
            receipt.shortClaim,
            receipt.feeClaim,
            receipt.accountedEscrow,
            receipt.outstandingDeficit
        );
    }

    function _transferIn(address payer, uint256 amount) private {
        uint256 before = collateral.balanceOf(address(this));
        collateral.safeTransferFrom(payer, address(this), amount);
        if (collateral.balanceOf(address(this)) - before != amount) revert TokenDeltaMismatch();
    }

    function _claimOf(address party) private view returns (uint256) {
        if (party == longParty) return longClaim;
        if (party == shortParty) return shortClaim;
        if (party == feeRecipient) return feeClaim;
        return 0;
    }
}
