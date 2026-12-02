// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Vm } from "forge-std/Vm.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";
import { ReferenceSession } from "../src/origin/ReferenceSession.sol";

/// @notice Shared, fail-closed environment parsing. Private keys are never read or printed here.
library DeployConfig {
    uint256 internal constant ORIGIN_CHAIN_ID = 84532;
    uint256 internal constant REACTIVE_CHAIN_ID = 5318007;
    uint256 internal constant DESTINATION_CHAIN_ID = 1301;
    uint64 internal constant MAX_CALLBACK_GAS = 5_000_000;
    uint64 internal constant DEPLOYED_MIN_CALLBACK_GAS = 300_000;
    address internal constant UNICHAIN_CALLBACK_PROXY = 0x775c9B990ADe401060B78D0e98684eEf8d2466C1;
    address internal constant LASNA_SYSTEM = 0x8888888888888888888888888888888888888888;
    Vm internal constant ENV = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    error ConfigurationError(string message);

    struct OriginEnv {
        address deployer;
        address reporter;
        AfterhoursTypes.InstrumentKey instrument;
        bytes32 instrumentKey;
    }

    struct ReactiveEnv {
        address deployer;
        address owner;
        address originEmitter;
        bytes32 instrumentKey;
        uint64 closeGas;
        uint64 openGas;
        uint256 maxReactiveDebt;
    }

    struct BookEnv {
        address deployer;
        address collateral;
        address longParty;
        address shortParty;
        address feeRecipient;
        address originEmitter;
        bytes32 instrumentKey;
        uint256 positionSize;
        uint256 minSessionMargin;
        uint256 holdingFeePerParty;
        bool deployMockCollateral;
        string mockName;
        string mockSymbol;
    }

    function requireChain(uint256 expectedChainId) internal view {
        if (block.chainid != expectedChainId) {
            revert ConfigurationError("script chain does not match the configured deployment role");
        }
    }

    function assertPinnedOverrides(uint256 expectedChainId) internal view {
        if (expectedChainId == ORIGIN_CHAIN_ID) {
            assertOptionalChainId("BASE_CHAIN_ID", ORIGIN_CHAIN_ID);
        } else if (expectedChainId == REACTIVE_CHAIN_ID) {
            assertOptionalChainId("REACTIVE_CHAIN_ID", REACTIVE_CHAIN_ID);
        } else if (expectedChainId == DESTINATION_CHAIN_ID) {
            assertOptionalChainId("UNICHAIN_CHAIN_ID", DESTINATION_CHAIN_ID);
        } else {
            revert ConfigurationError("unsupported chain role");
        }
    }

    function assertOptionalChainId(string memory name, uint256 expected) internal view {
        string memory raw = ENV.envOr(name, string(""));
        if (bytes(raw).length == 0) return;
        if (ENV.parseUint(raw) != expected) {
            revert ConfigurationError(string.concat(name, " conflicts with the pinned chain ID"));
        }
    }

    function readDeployer() internal view returns (address) {
        return readAddress("AFTERHOURS_DEPLOYER");
    }

    function readOrigin() internal view returns (OriginEnv memory cfg) {
        cfg.deployer = readDeployer();
        cfg.reporter = readAddress("AFTERHOURS_ORIGIN_REPORTER");
        (cfg.instrument, cfg.instrumentKey) = readInstrument();
    }

    function readReactive() internal view returns (ReactiveEnv memory cfg) {
        cfg.deployer = readDeployer();
        cfg.owner = readAddress("AFTERHOURS_REACTIVE_OWNER");
        cfg.originEmitter = readAddress("AFTERHOURS_ORIGIN_SESSION");
        (, cfg.instrumentKey) = readInstrument();
        (cfg.closeGas, cfg.openGas) = readCallbackGas();
        cfg.maxReactiveDebt = readUint("AFTERHOURS_MAX_REACTIVE_DEBT");
        assertOptionalChainId("BASE_CHAIN_ID", ORIGIN_CHAIN_ID);
        assertOptionalChainId("UNICHAIN_CHAIN_ID", DESTINATION_CHAIN_ID);
    }

    function readBook() internal view returns (BookEnv memory cfg) {
        cfg.deployer = readDeployer();
        cfg.longParty = readAddress("AFTERHOURS_LONG_PARTY");
        cfg.shortParty = readAddress("AFTERHOURS_SHORT_PARTY");
        if (cfg.longParty == cfg.shortParty) revert ConfigurationError("book parties must be distinct");
        cfg.originEmitter = readAddress("AFTERHOURS_ORIGIN_SESSION");
        (, cfg.instrumentKey) = readInstrument();
        cfg.deployMockCollateral = ENV.envOr("AFTERHOURS_DEPLOY_MOCK_COLLATERAL", false);
        if (cfg.deployMockCollateral) {
            if (bytes(ENV.envOr("AFTERHOURS_COLLATERAL", string(""))).length != 0) {
                revert ConfigurationError("mock collateral and an injected collateral address are mutually exclusive");
            }
            cfg.mockName = readString("AFTERHOURS_MOCK_COLLATERAL_NAME");
            cfg.mockSymbol = readString("AFTERHOURS_MOCK_COLLATERAL_SYMBOL");
        } else {
            cfg.collateral = readAddress("AFTERHOURS_COLLATERAL");
        }
        cfg.feeRecipient = readOptionalAddress("AFTERHOURS_FEE_RECIPIENT");
        cfg.positionSize = readUint("AFTERHOURS_POSITION_SIZE");
        cfg.minSessionMargin = readUint("AFTERHOURS_MIN_SESSION_MARGIN");
        cfg.holdingFeePerParty = readUint("AFTERHOURS_HOLDING_FEE_PER_PARTY");
        if (
            cfg.positionSize < 1e18 || cfg.positionSize > 100e18 || cfg.minSessionMargin == 0 ||
            (cfg.holdingFeePerParty != 0 && cfg.feeRecipient == address(0))
        ) revert ConfigurationError("book position, margin, or fee configuration is invalid");
        if (
            cfg.holdingFeePerParty != 0 &&
            (cfg.feeRecipient == cfg.longParty || cfg.feeRecipient == cfg.shortParty)
        ) revert ConfigurationError("fee recipient must be distinct from the two financial parties");
    }

    function readCallbackGas() internal view returns (uint64 closeGas, uint64 openGas) {
        closeGas = readUint64("AFTERHOURS_CLOSE_CALLBACK_GAS");
        openGas = readUint64("AFTERHOURS_OPEN_CALLBACK_GAS");
        if (
            closeGas < DEPLOYED_MIN_CALLBACK_GAS || openGas < DEPLOYED_MIN_CALLBACK_GAS ||
            closeGas > MAX_CALLBACK_GAS || openGas > MAX_CALLBACK_GAS
        ) revert ConfigurationError("callback gas must be between 300000 and 5000000");
    }

    function readInstrument() internal view returns (AfterhoursTypes.InstrumentKey memory instrument, bytes32 key) {
        instrument = AfterhoursTypes.InstrumentKey({
            venue: readLabel("AFTERHOURS_INSTRUMENT_VENUE"),
            marketId: readLabel("AFTERHOURS_INSTRUMENT_MARKET_ID"),
            issuerOrWrapperId: readLabel("AFTERHOURS_INSTRUMENT_ISSUER_OR_WRAPPER_ID"),
            underlyingId: readLabel("AFTERHOURS_INSTRUMENT_UNDERLYING_ID"),
            settlementAssetId: readLabel("AFTERHOURS_INSTRUMENT_SETTLEMENT_ASSET_ID")
        });
        key = AfterhoursTypes.instrumentHash(instrument);
        if (key == bytes32(0) || isPlaceholderBytes32(key)) {
            revert ConfigurationError("derived instrument key is zero or placeholder-like");
        }
        string memory expected = ENV.envOr("AFTERHOURS_INSTRUMENT_KEY", string(""));
        if (bytes(expected).length != 0 && readBytes32(expected) != key) {
            revert ConfigurationError("AFTERHOURS_INSTRUMENT_KEY does not match the five instrument labels");
        }
    }

    function readString(string memory name) internal view returns (string memory) {
        string memory value = ENV.envOr(name, string(""));
        if (bytes(value).length == 0) revert ConfigurationError(string.concat("missing ", name));
        return value;
    }

    function readUint(string memory name) internal view returns (uint256) {
        return ENV.parseUint(readString(name));
    }

    function readUint64(string memory name) internal view returns (uint64) {
        uint256 value = readUint(name);
        if (value > type(uint64).max) revert ConfigurationError(string.concat(name, " exceeds uint64"));
        return uint64(value);
    }

    function readBytes32(string memory value) internal pure returns (bytes32) {
        bytes memory raw = bytes(value);
        if (raw.length != 66 || raw[0] != "0" || raw[1] != "x") {
            revert ConfigurationError("bytes32 environment values must be exactly 0x plus 64 hexadecimal digits");
        }
        uint256 parsed = 0;
        for (uint256 i = 2; i < 66; i++) parsed = (parsed << 4) | uint256(hexNibble(raw[i]));
        return bytes32(parsed);
    }

    function referenceInstrumentKey(address session) internal view returns (bytes32) {
        (
            bytes32 venue,
            bytes32 marketId,
            bytes32 issuerOrWrapperId,
            bytes32 underlyingId,
            bytes32 settlementAssetId
        ) = ReferenceSession(session).instrument();
        return keccak256(abi.encode(venue, marketId, issuerOrWrapperId, underlyingId, settlementAssetId));
    }

    function readAddress(string memory name) internal view returns (address) {
        bytes memory raw = bytes(readString(name));
        if (raw.length != 42 || raw[0] != "0" || raw[1] != "x") {
            revert ConfigurationError(string.concat(name, " must be exactly 0x plus 40 hexadecimal digits"));
        }
        uint160 parsed = 0;
        for (uint160 i = 2; i < 42; i++) parsed = (parsed << 4) | uint160(hexNibble(raw[i]));
        address result = address(parsed);
        if (isPlaceholderAddress(result)) revert ConfigurationError(string.concat(name, " is zero or placeholder-like"));
        return result;
    }

    function readOptionalAddress(string memory name) internal view returns (address) {
        if (bytes(ENV.envOr(name, string(""))).length == 0) return address(0);
        return readAddress(name);
    }

    function readLabel(string memory name) internal view returns (bytes32) {
        string memory value = readString(name);
        bytes32 label = keccak256(bytes(value));
        if (isPlaceholderLabel(value) || isPlaceholderBytes32(label)) {
            revert ConfigurationError(string.concat(name, " is a placeholder label"));
        }
        return label;
    }

    function isPlaceholderAddress(address value) internal pure returns (bool) {
        if (value == address(0) || value == address(1) || value == address(0xBEEF) || value == address(0xDEAD)) {
            return true;
        }
        if (
            value == address(uint160(0x1234567890123456789012345678901234567890)) ||
            value == address(uint160(0xABcdEFABcdEFabcdEfAbCdefabcdeFABcDEFabCD))
        ) return true;
        uint160 numeric = uint160(value);
        uint8 first = uint8(numeric);
        for (uint256 i = 1; i < 20; i++) {
            if (uint8(numeric >> (i * 8)) != first) return false;
        }
        return true;
    }

    function isPlaceholderBytes32(bytes32 value) internal pure returns (bool) {
        if (value == bytes32(0)) return true;
        bytes memory raw = abi.encodePacked(value);
        for (uint256 i = 1; i < 32; i++) {
            if (raw[i] != raw[0]) return false;
        }
        return true;
    }

    function isPlaceholderLabel(string memory value) internal pure returns (bool) {
        string memory lower = toLower(value);
        bytes32 hash = keccak256(bytes(lower));
        return hash == keccak256("placeholder") || hash == keccak256("todo") ||
            hash == keccak256("tbd") || hash == keccak256("changeme") ||
            hash == keccak256("change_me") || hash == keccak256("set_me") ||
            hash == keccak256("fixme") || hash == keccak256("xxx") ||
            hash == keccak256("0x") || hash == keccak256("0x0");
    }

    function hexNibble(bytes1 value) private pure returns (uint8) {
        uint8 byteValue = uint8(value);
        if (byteValue >= 0x30 && byteValue <= 0x39) return byteValue - 0x30;
        if (byteValue >= 0x41 && byteValue <= 0x46) return byteValue - 0x37;
        if (byteValue >= 0x61 && byteValue <= 0x66) return byteValue - 0x57;
        revert ConfigurationError("environment value contains a non-hexadecimal character");
    }

    function toLower(string memory value) private pure returns (string memory) {
        bytes memory raw = bytes(value);
        for (uint256 i = 0; i < raw.length; i++) {
            uint8 character = uint8(raw[i]);
            if (character >= 0x41 && character <= 0x5A) raw[i] = bytes1(character + 0x20);
        }
        return string(raw);
    }
}
