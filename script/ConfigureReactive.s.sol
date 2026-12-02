// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { SessionContinuityReactive } from "../src/reactive/SessionContinuityReactive.sol";
import { DeployConfig } from "./DeployConfig.sol";

contract ConfigureReactive is Script {
    function check() external view returns (SessionContinuityReactive coordinator, address book, address owner) {
        DeployConfig.ReactiveEnv memory cfg = DeployConfig.readReactive();
        coordinator = SessionContinuityReactive(payable(DeployConfig.readAddress("AFTERHOURS_COORDINATOR")));
        book = DeployConfig.readAddress("AFTERHOURS_BOOK");
        owner = cfg.owner;
        DeployConfig.assertPinnedOverrides(DeployConfig.REACTIVE_CHAIN_ID);
        console2.log("Reactive configure (configuration only)", address(coordinator));
        console2.log("book", book);
        console2.log("required owner signer", owner);
        console2.log("close callback gas", cfg.closeGas);
        console2.log("open callback gas", cfg.openGas);
    }

    function run() external returns (SessionContinuityReactive coordinator) {
        DeployConfig.ReactiveEnv memory cfg = DeployConfig.readReactive();
        address book = DeployConfig.readAddress("AFTERHOURS_BOOK");
        coordinator = SessionContinuityReactive(payable(DeployConfig.readAddress("AFTERHOURS_COORDINATOR")));
        DeployConfig.requireChain(DeployConfig.REACTIVE_CHAIN_ID);
        DeployConfig.assertPinnedOverrides(DeployConfig.REACTIVE_CHAIN_ID);
        if (address(coordinator).code.length == 0) {
            revert DeployConfig.ConfigurationError("coordinator has no code at the supplied Lasna address");
        }
        if (coordinator.owner() != cfg.owner) {
            revert DeployConfig.ConfigurationError("owner environment does not match coordinator");
        }
        address current = coordinator.book();
        if (current == book) {
            if (
                coordinator.closeCallbackGasLimit() != cfg.closeGas ||
                coordinator.openCallbackGasLimit() != cfg.openGas
            ) revert DeployConfig.ConfigurationError("bound destination uses different immutable report gas settings");
            console2.log("destination already configured; no transaction required");
            return coordinator;
        }
        if (current != address(0)) revert DeployConfig.ConfigurationError("coordinator is bound to a different book");
        uint256 snapshot = vm.snapshotState();
        vm.prank(cfg.owner);
        coordinator.configureDestination(book, cfg.closeGas, cfg.openGas);
        if (coordinator.book() != book) revert DeployConfig.ConfigurationError("simulated configuration failed");
        if (!vm.revertToStateAndDelete(snapshot)) revert DeployConfig.ConfigurationError("failed to restore preflight snapshot");

        vm.startBroadcast(cfg.owner);
        coordinator.configureDestination(book, cfg.closeGas, cfg.openGas);
        vm.stopBroadcast();
        if (coordinator.book() != book) revert DeployConfig.ConfigurationError("destination binding postcondition failed");
        console2.log("AFTERHOURS_BOOK", address(coordinator.book()));
        console2.log("destination subscribed; public callback delivery is not proved by deployment");
    }
}
