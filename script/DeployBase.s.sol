// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { ReferenceSession } from "../src/origin/ReferenceSession.sol";
import { DeployConfig } from "./DeployConfig.sol";

/// @dev Wallet material belongs to forge's CLI wallet options, never to AFTERHOURS_* variables.
contract DeployBase is Script {
    function check() external view returns (address deployer, address reporter, bytes32 instrumentKey) {
        DeployConfig.OriginEnv memory cfg = DeployConfig.readOrigin();
        DeployConfig.assertPinnedOverrides(DeployConfig.ORIGIN_CHAIN_ID);
        console2.log("role: Base Sepolia origin fixture (configuration only; no transaction)");
        console2.log("expected chain id", DeployConfig.ORIGIN_CHAIN_ID);
        console2.log("deployer", cfg.deployer);
        console2.log("reporter", cfg.reporter);
        console2.log("instrument key:");
        console2.logBytes32(cfg.instrumentKey);
        return (cfg.deployer, cfg.reporter, cfg.instrumentKey);
    }

    function run() external returns (ReferenceSession originSession) {
        DeployConfig.OriginEnv memory cfg = DeployConfig.readOrigin();
        DeployConfig.requireChain(DeployConfig.ORIGIN_CHAIN_ID);
        DeployConfig.assertPinnedOverrides(DeployConfig.ORIGIN_CHAIN_ID);
        vm.startBroadcast(cfg.deployer);
        originSession = new ReferenceSession(cfg.reporter, cfg.instrument);
        vm.stopBroadcast();
        if (
            address(originSession).code.length == 0 || originSession.reporter() != cfg.reporter ||
            DeployConfig.referenceInstrumentKey(address(originSession)) != cfg.instrumentKey
        ) revert DeployConfig.ConfigurationError("origin deployment postcondition failed");
        console2.log("AFTERHOURS_ORIGIN_SESSION", address(originSession));
        console2.log("AFTERHOURS_ORIGIN_REPORTER", originSession.reporter());
        console2.logBytes32(DeployConfig.referenceInstrumentKey(address(originSession)));
    }
}
