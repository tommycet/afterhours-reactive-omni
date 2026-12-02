// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console2} from "forge-std/Script.sol";
import {SessionContinuityReactive} from "../src/reactive/SessionContinuityReactive.sol";
import {DeployConfig} from "./DeployConfig.sol";

contract DeployReactive is Script {
    function check() external view returns (address deployer, address owner, bytes32 instrumentKey) {
        DeployConfig.ReactiveEnv memory cfg = DeployConfig.readReactive();
        DeployConfig.assertPinnedOverrides(DeployConfig.REACTIVE_CHAIN_ID);
        console2.log("role: Reactive Lasna coordinator (configuration only)");
        console2.log("expected chain id", DeployConfig.REACTIVE_CHAIN_ID);
        console2.log("deployer", cfg.deployer);
        console2.log("owner", cfg.owner);
        console2.log("origin session", cfg.originEmitter);
        console2.log("close/open callback gas", cfg.closeGas);
        console2.log("open callback gas", cfg.openGas);
        console2.log("max reactive debt", cfg.maxReactiveDebt);
        console2.log("system", DeployConfig.LASNA_SYSTEM);
        console2.log("reactive tx cap (900000) is a separate measured live gate, not proved here");
        console2.logBytes32(cfg.instrumentKey);
        return (cfg.deployer, cfg.owner, cfg.instrumentKey);
    }

    function run() external returns (SessionContinuityReactive coordinator) {
        DeployConfig.ReactiveEnv memory cfg = DeployConfig.readReactive();
        DeployConfig.requireChain(DeployConfig.REACTIVE_CHAIN_ID);
        DeployConfig.assertPinnedOverrides(DeployConfig.REACTIVE_CHAIN_ID);
        string memory systemOverride = vm.envOr("REACTIVE_SYSTEM", string(""));
        if (
            bytes(systemOverride).length != 0
                && vm.envOr("REACTIVE_SYSTEM", DeployConfig.LASNA_SYSTEM) != DeployConfig.LASNA_SYSTEM
        ) revert DeployConfig.ConfigurationError("REACTIVE_SYSTEM is not the canonical Lasna system");
        vm.startBroadcast(cfg.deployer);
        coordinator = new SessionContinuityReactive(
            cfg.owner,
            DeployConfig.ORIGIN_CHAIN_ID,
            cfg.originEmitter,
            cfg.instrumentKey,
            DeployConfig.DESTINATION_CHAIN_ID,
            DeployConfig.LASNA_SYSTEM,
            cfg.closeGas,
            cfg.openGas,
            cfg.maxReactiveDebt
        );
        vm.stopBroadcast();
        if (
            address(coordinator).code.length == 0 || coordinator.owner() != cfg.owner
                || coordinator.originChainId() != DeployConfig.ORIGIN_CHAIN_ID
                || coordinator.originEmitter() != cfg.originEmitter
                || coordinator.instrumentKey() != cfg.instrumentKey
                || coordinator.destinationChainId() != DeployConfig.DESTINATION_CHAIN_ID
                || coordinator.reactiveChainId() != DeployConfig.REACTIVE_CHAIN_ID
                || coordinator.reactiveSystem() != DeployConfig.LASNA_SYSTEM
                || coordinator.closeCallbackGasLimit() != cfg.closeGas
                || coordinator.openCallbackGasLimit() != cfg.openGas
                || coordinator.maxReactiveDebt() != cfg.maxReactiveDebt || coordinator.book() != address(0)
        ) revert DeployConfig.ConfigurationError("reactive deployment postcondition failed");
        console2.log("AFTERHOURS_COORDINATOR", address(coordinator));
        console2.log("owner", coordinator.owner());
        console2.log("close callback gas", coordinator.closeCallbackGasLimit());
        console2.log("open callback gas", coordinator.openCallbackGasLimit());
        console2.log("next: bind book owner-side, then ConfigureReactive with owner signer");
    }
}
