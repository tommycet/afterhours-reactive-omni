// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { IERC20Metadata } from "@openzeppelin/token/ERC20/extensions/IERC20Metadata.sol";
import { SessionBook } from "../src/destination/SessionBook.sol";
import { MockUSD } from "../src/destination/MockUSD.sol";
import { DeployConfig } from "./DeployConfig.sol";

contract DeployUnichain is Script {
    function check() external view returns (address deployer, address collateral, bytes32 instrumentKey) {
        DeployConfig.BookEnv memory cfg = DeployConfig.readBook();
        DeployConfig.assertPinnedOverrides(DeployConfig.DESTINATION_CHAIN_ID);
        console2.log("role: Unichain Sepolia destination book (configuration only)");
        console2.log("expected chain id", DeployConfig.DESTINATION_CHAIN_ID);
        console2.log("deployer", cfg.deployer);
        console2.log("long party", cfg.longParty);
        console2.log("short party", cfg.shortParty);
        console2.log("deploy MockUSD", cfg.deployMockCollateral);
        if (!cfg.deployMockCollateral) console2.log("collateral", cfg.collateral);
        console2.log("callback proxy", DeployConfig.UNICHAIN_CALLBACK_PROXY);
        console2.log("position size", cfg.positionSize);
        console2.log("minimum margin", cfg.minSessionMargin);
        console2.log("holding fee per party", cfg.holdingFeePerParty);
        console2.logBytes32(cfg.instrumentKey);
        return (cfg.deployer, cfg.collateral, cfg.instrumentKey);
    }

    function run() external returns (SessionBook book) {
        DeployConfig.BookEnv memory cfg = DeployConfig.readBook();
        DeployConfig.requireChain(DeployConfig.DESTINATION_CHAIN_ID);
        DeployConfig.assertPinnedOverrides(DeployConfig.DESTINATION_CHAIN_ID);
        string memory proxyOverride = vm.envOr("CALLBACK_PROXY", string(""));
        if (
            bytes(proxyOverride).length != 0 &&
            DeployConfig.readAddress("CALLBACK_PROXY") != DeployConfig.UNICHAIN_CALLBACK_PROXY
        ) revert DeployConfig.ConfigurationError("CALLBACK_PROXY is not the pinned Unichain proxy");

        vm.startBroadcast(cfg.deployer);
        address collateral = cfg.collateral;
        if (cfg.deployMockCollateral) {
            collateral = address(new MockUSD(cfg.mockName, cfg.mockSymbol));
        } else if (collateral.code.length == 0) {
            revert DeployConfig.ConfigurationError("injected collateral has no code on Unichain");
        }
        if (IERC20Metadata(collateral).decimals() != 18) {
            revert DeployConfig.ConfigurationError("book collateral must use 18 decimals");
        }
        SessionBook.Config memory bookConfig = SessionBook.Config({
            deployer: cfg.deployer,
            callbackProxy: DeployConfig.UNICHAIN_CALLBACK_PROXY,
            collateral: collateral,
            longParty: cfg.longParty,
            shortParty: cfg.shortParty,
            feeRecipient: cfg.feeRecipient,
            instrumentKey: cfg.instrumentKey,
            reactiveChainId: DeployConfig.REACTIVE_CHAIN_ID,
            originChainId: DeployConfig.ORIGIN_CHAIN_ID,
            originEmitter: cfg.originEmitter,
            positionSize: cfg.positionSize,
            minSessionMargin: cfg.minSessionMargin,
            holdingFeePerParty: cfg.holdingFeePerParty
        });
        book = new SessionBook(bookConfig);
        vm.stopBroadcast();

        if (
            address(book).code.length == 0 || book.deployer() != cfg.deployer ||
            book.callbackProxy() != DeployConfig.UNICHAIN_CALLBACK_PROXY ||
            address(book.collateral()) != collateral || book.longParty() != cfg.longParty ||
            book.shortParty() != cfg.shortParty || book.instrumentKey() != cfg.instrumentKey ||
            book.reactiveChainId() != DeployConfig.REACTIVE_CHAIN_ID ||
            book.originChainId() != DeployConfig.ORIGIN_CHAIN_ID ||
            book.originEmitter() != cfg.originEmitter || book.positionSize() != cfg.positionSize ||
            book.holdingFeePerParty() != cfg.holdingFeePerParty || book.coordinator() != address(0)
        ) revert DeployConfig.ConfigurationError("destination deployment postcondition failed");
        console2.log("AFTERHOURS_BOOK", address(book));
        console2.log("AFTERHOURS_COLLATERAL", address(book.collateral()));
        console2.log("NOTE: deployUnichain.check/destination; coordinator not bound until BindBookCoordinator");
    }
}
