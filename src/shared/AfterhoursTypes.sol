// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

library AfterhoursTypes {
    uint256 internal constant PRICE_SCALE = 1e18;
    uint256 internal constant MAX_PRICE = 1e30;
    uint256 internal constant MAX_POSITION_SIZE = 100e18;
    uint8 internal constant SIDE_LONG = 0;
    uint256 internal constant MIN_POSITION_SIZE = 1e18;
    uint8 internal constant SIDE_SHORT = 1;
    uint8 internal constant ACTION_OPEN = 1;
    uint8 internal constant ACTION_CLOSE = 2;
    uint8 internal constant CLOSE_SCHEDULED = 1;
    uint8 internal constant CLOSE_UNSCHEDULED = 2;
    bytes32 internal constant RECORD_DOMAIN = keccak256("AFTERHOURS_REFERENCE_RECORD_V1");
    bytes32 internal constant PAYLOAD_DOMAIN = keccak256("AFTERHOURS_CALLBACK_PAYLOAD_V1");
    bytes32 internal constant TRANSITION_DOMAIN = keccak256("AFTERHOURS_TRANSITION_V1");
    bytes32 internal constant ACTION_DOMAIN = keccak256("AFTERHOURS_ACTION_V1");
    bytes32 internal constant EVIDENCE_DOMAIN = keccak256("AFTERHOURS_EVIDENCE_V1");
    bytes32 internal constant SLOT_DOMAIN = keccak256("AFTERHOURS_ORDER_SLOT_V1");
    bytes32 internal constant SESSION_ACTION_TOPIC = keccak256(
        "SessionAction(bytes32,uint64,uint8,uint64,int256,int256,uint256,uint256,uint8,bytes32,bytes32,bytes32)"
    );
    bytes32 internal constant ACKNOWLEDGEMENT_TOPIC = keccak256(
        "Acknowledgement(bytes32,bytes32,uint8,uint64,uint64,bool,uint256,uint256,uint256,uint256,uint256)"
    );
    bytes32 internal constant ECONOMIC_READINESS_TOPIC = keccak256(
        "EconomicReadiness(bytes32,bytes32,bytes32,uint64,uint64,uint64,uint8)"
    );

    enum Phase {
        UNOPENED,
        ACTIVE,
        CUTOFF,
        CLOSED,
        PAUSED_INSOLVENT,
        DISPUTED,
        DIVERGED
    }

    struct InstrumentKey {
        bytes32 venue;
        bytes32 marketId;
        bytes32 issuerOrWrapperId;
        bytes32 underlyingId;
        bytes32 settlementAssetId;
    }

    struct Payload {
        bytes32 instrumentKey;
        uint64 sessionId;
        uint64 roundId;
        uint8 actionKind;
        int256 price;
        int256 basis;
        uint256 effectiveAt;
        uint256 orderCutoff;
        uint8 closeReason;
    }

    struct CallbackEnvelope {
        bytes32 transitionKey;
        bytes32 digest;
        Payload payload;
    }

    struct AcknowledgementData {
        uint64 sessionId;
        uint64 roundId;
        bool replayed;
        uint256 longClaim;
        uint256 shortClaim;
        uint256 feeClaim;
        uint256 accountedEscrow;
        uint256 outstandingDeficit;
    }

    function recordDigest(uint256 chainId, address emitter, Payload memory p, bytes32 parentDigest)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(RECORD_DOMAIN, chainId, emitter, p, parentDigest));
    }

    struct Order {
        uint256 chainId;
        address book;
        address party;
        bytes32 instrumentKey;
        uint64 sessionId;
        uint64 roundId;
        int256 size;
        uint8 side;
        int256 limitPrice;
        uint256 nonce;
        uint256 expiry;
    }

    function instrumentHash(InstrumentKey memory instrument) internal pure returns (bytes32) {
        return keccak256(abi.encode(instrument));
    }

    function payloadDigest(
        uint256 destinationChainId,
        address book,
        address coordinator,
        Payload memory p
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(PAYLOAD_DOMAIN, destinationChainId, book, coordinator, p));
    }

    function transitionKey(
        uint256 reactiveChainId,
        address coordinator,
        uint256 originChainId,
        address originEmitter,
        uint256 destinationChainId,
        address book,
        bytes32 digest
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                TRANSITION_DOMAIN,
                reactiveChainId,
                coordinator,
                originChainId,
                originEmitter,
                destinationChainId,
                book,
                digest
            )
        );
    }

    function actionKey(
        uint256 originChainId,
        address originEmitter,
        uint256 destinationChainId,
        address book,
        Payload memory p
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                ACTION_DOMAIN,
                originChainId,
                originEmitter,
                destinationChainId,
                book,
                p.instrumentKey,
                p.sessionId,
                p.roundId,
                p.actionKind
            )
        );
    }

    function orderSlot(uint64 sessionId, uint64 roundId) internal pure returns (bytes32) {
        return keccak256(abi.encode(SLOT_DOMAIN, sessionId, roundId));
    }
}
