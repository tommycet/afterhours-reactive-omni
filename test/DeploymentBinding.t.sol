// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { SessionBook } from "../src/destination/SessionBook.sol";
import { MockUSD } from "../src/destination/MockUSD.sol";

/// @notice Local authorization test, not evidence of a public cross-chain delivery.
contract DeploymentBindingTest is Test {
    function testCanBindCoordinatorWithoutDestinationBytecode() external {
        SessionBook book = new SessionBook(SessionBook.Config({
            deployer: address(this),
            callbackProxy: address(0xCAFE),
            collateral: address(new MockUSD("Afterhours test dollar", "aUSDT")),
            longParty: address(0xA11CE),
            shortParty: address(0xB0B),
            feeRecipient: address(0),
            instrumentKey: keccak256("deployment-binding-fixture"),
            reactiveChainId: 5_318_007,
            originChainId: 84_532,
            originEmitter: address(0x1234),
            positionSize: 100e18,
            minSessionMargin: 20e18,
            holdingFeePerParty: 0
        }));
        address coordinator = address(0xBEEF);
        assertEq(coordinator.code.length, 0, "destination must not require Lasna bytecode");

        book.bindCoordinator(coordinator);

        assertEq(book.coordinator(), coordinator);
    }
}
