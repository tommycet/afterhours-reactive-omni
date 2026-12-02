// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20Metadata} from "@openzeppelin/token/ERC20/extensions/IERC20Metadata.sol";
import {ReferenceSession} from "../src/origin/ReferenceSession.sol";
import {SessionContinuityReactive} from "../src/reactive/SessionContinuityReactive.sol";
import {SessionBook} from "../src/destination/SessionBook.sol";
import {DeployConfig} from "./DeployConfig.sol";

/// @dev Read-only three-fork state validator. It does not broadcast or write receipts.
contract CheckDeployment is Script {
    struct Expected {
        address originSession;
        address coordinator;
        address book;
        address collateral;
        address deployer;
        address reporter;
        address owner;
        address longParty;
        address shortParty;
        address feeRecipient;
        bytes32 instrumentKey;
        uint64 closeGas;
        uint64 openGas;
        uint256 maxReactiveDebt;
        uint256 positionSize;
        uint256 minSessionMargin;
        uint256 holdingFeePerParty;
    }

    function check() external returns (address originSession, address coordinator, address book) {
        return inspect();
    }

    function run() external returns (address originSession, address coordinator, address book) {
        return inspect();
    }

    function inspect() internal returns (address originSession, address coordinator, address book) {
        Expected memory expected;
        DeployConfig.ReactiveEnv memory reactive = DeployConfig.readReactive();
        expected.originSession = DeployConfig.readAddress("AFTERHOURS_ORIGIN_SESSION");
        expected.coordinator = DeployConfig.readAddress("AFTERHOURS_COORDINATOR");
        expected.book = DeployConfig.readAddress("AFTERHOURS_BOOK");
        expected.collateral = DeployConfig.readAddress("AFTERHOURS_COLLATERAL");
        expected.deployer = DeployConfig.readDeployer();
        expected.reporter = DeployConfig.readAddress("AFTERHOURS_ORIGIN_REPORTER");
        expected.owner = reactive.owner;
        expected.longParty = DeployConfig.readAddress("AFTERHOURS_LONG_PARTY");
        expected.shortParty = DeployConfig.readAddress("AFTERHOURS_SHORT_PARTY");
        expected.feeRecipient = DeployConfig.readOptionalAddress("AFTERHOURS_FEE_RECIPIENT");
        expected.instrumentKey = reactive.instrumentKey;
        expected.closeGas = reactive.closeGas;
        expected.openGas = reactive.openGas;
        expected.maxReactiveDebt = reactive.maxReactiveDebt;
        expected.positionSize = DeployConfig.readUint("AFTERHOURS_POSITION_SIZE");
        expected.minSessionMargin = DeployConfig.readUint("AFTERHOURS_MIN_SESSION_MARGIN");
        expected.holdingFeePerParty = DeployConfig.readUint("AFTERHOURS_HOLDING_FEE_PER_PARTY");
        DeployConfig.assertOptionalChainId("BASE_CHAIN_ID", DeployConfig.ORIGIN_CHAIN_ID);
        DeployConfig.assertOptionalChainId("REACTIVE_CHAIN_ID", 5318007);
        DeployConfig.assertOptionalChainId("UNICHAIN_CHAIN_ID", DeployConfig.DESTINATION_CHAIN_ID);

        vm.createSelectFork(vm.envOr("BASE_RPC", string("https://sepolia.base.org")));
        ReferenceSession originContract = ReferenceSession(expected.originSession);
        if (
            block.chainid != DeployConfig.ORIGIN_CHAIN_ID || expected.originSession.code.length == 0
                || DeployConfig.referenceInstrumentKey(expected.originSession) != expected.instrumentKey
                || originContract.reporter() != expected.reporter
        ) revert DeployConfig.ConfigurationError("origin chain, bytecode, reporter, or instrument mismatch");
        console2.log("Base origin reads OK, chain", block.chainid);

        vm.createSelectFork(vm.envOr("REACTIVE_RPC", string("https://lasna-rpc.rnk.dev/")));
        SessionContinuityReactive coordinatorContract =
            SessionContinuityReactive(payable(expected.coordinator));
        if (
            block.chainid != DeployConfig.REACTIVE_CHAIN_ID || expected.coordinator.code.length == 0
                || coordinatorContract.owner() != expected.owner
                || coordinatorContract.originChainId() != DeployConfig.ORIGIN_CHAIN_ID
                || coordinatorContract.originEmitter() != expected.originSession
                || coordinatorContract.instrumentKey() != expected.instrumentKey
                || coordinatorContract.destinationChainId() != DeployConfig.DESTINATION_CHAIN_ID
                || coordinatorContract.reactiveChainId() != DeployConfig.REACTIVE_CHAIN_ID
                || coordinatorContract.reactiveSystem() != DeployConfig.LASNA_SYSTEM
                || coordinatorContract.closeCallbackGasLimit() != expected.closeGas
                || coordinatorContract.openCallbackGasLimit() != expected.openGas
                || coordinatorContract.maxReactiveDebt() != expected.maxReactiveDebt
                || coordinatorContract.book() != expected.book
        ) {
            revert DeployConfig.ConfigurationError("Reactive chain, owner, addresses, instrument, gas, or debt mismatch");
        }
        console2.log("Lasna coordinator reads OK, chain", block.chainid);

        vm.createSelectFork(vm.envOr("UNICHAIN_RPC", string("https://sepolia.unichain.org")));
        SessionBook bookContract = SessionBook(payable(expected.book));
        if (
            block.chainid != DeployConfig.DESTINATION_CHAIN_ID || expected.book.code.length == 0
                || expected.collateral.code.length == 0
                || IERC20Metadata(expected.collateral).decimals() != 18
                || bookContract.deployer() != expected.deployer
                || bookContract.callbackProxy() != DeployConfig.UNICHAIN_CALLBACK_PROXY
                || address(bookContract.collateral()) != expected.collateral
                || bookContract.longParty() != expected.longParty
                || bookContract.shortParty() != expected.shortParty
                || bookContract.feeRecipient() != expected.feeRecipient
                || bookContract.instrumentKey() != expected.instrumentKey
                || bookContract.reactiveChainId() != DeployConfig.REACTIVE_CHAIN_ID
                || bookContract.originChainId() != DeployConfig.ORIGIN_CHAIN_ID
                || bookContract.originEmitter() != expected.originSession
                || bookContract.positionSize() != expected.positionSize
                || bookContract.minSessionMargin() != expected.minSessionMargin
                || bookContract.holdingFeePerParty() != expected.holdingFeePerParty
                || bookContract.coordinator() != expected.coordinator
        ) {
            revert DeployConfig.ConfigurationError("Unichain chain, code, parties, instrument, or binding mismatch");
        }
        bookContract.assertAccounting();
        console2.log("Unichain destination reads OK, chain", block.chainid);
        console2.log(
            "READ_ONLY_OK: public calls are matched to environment; no deployment receipts were invented"
        );
        return (expected.originSession, expected.coordinator, expected.book);
    }
}
