// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console2} from "forge-std/Script.sol";
import {SessionBook} from "../src/destination/SessionBook.sol";
import {DeployConfig} from "./DeployConfig.sol";

contract BindBookCoordinator is Script {
    function check() external view returns (SessionBook book, address coordinator, address deployer) {
        book = SessionBook(payable(DeployConfig.readAddress("AFTERHOURS_BOOK")));
        coordinator = DeployConfig.readAddress("AFTERHOURS_COORDINATOR");
        deployer = DeployConfig.readDeployer();
        DeployConfig.assertPinnedOverrides(DeployConfig.DESTINATION_CHAIN_ID);
        console2.log("Unichain bind (configuration only)", address(book));
        console2.log("coordinator", coordinator);
        console2.log("required deployer signer", deployer);
    }

    function run() external returns (SessionBook book) {
        address signer = DeployConfig.readDeployer();
        address coordinator = DeployConfig.readAddress("AFTERHOURS_COORDINATOR");
        book = SessionBook(payable(DeployConfig.readAddress("AFTERHOURS_BOOK")));
        DeployConfig.requireChain(DeployConfig.DESTINATION_CHAIN_ID);
        DeployConfig.assertPinnedOverrides(DeployConfig.DESTINATION_CHAIN_ID);
        if (address(book).code.length == 0) {
            revert DeployConfig.ConfigurationError("book has no code at the supplied destination address");
        }
        if (book.deployer() != signer) {
            revert DeployConfig.ConfigurationError("broadcast signer must be book deployer");
        }
        address current = book.coordinator();
        if (current == coordinator) {
            console2.log("coordinator already bound; no transaction required");
            return book;
        }
        if (current != address(0)) {
            revert DeployConfig.ConfigurationError("book is bound to a different coordinator");
        }
        vm.startBroadcast(signer);
        book.bindCoordinator(coordinator);
        vm.stopBroadcast();
        if (book.coordinator() != coordinator) {
            revert DeployConfig.ConfigurationError("bind postcondition failed");
        }
        console2.log("bound Unichain book", address(book));
        console2.log("coordinator", coordinator);
    }
}
