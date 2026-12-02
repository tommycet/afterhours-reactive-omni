// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { SessionMath } from "../src/destination/SessionMath.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";

contract SessionMathTest is Test {
    function testGoldenDeficit() public pure {
        SessionMath.CloseResult memory r = SessionMath.applyClose(
            100, 100, 1e18, 100, 205, 0, 0, 200
        );
        assertEq(r.longClaim, 205);
        assertEq(r.shortClaim, 0);
        assertEq(r.feeClaim, 0);
        assertEq(r.totalClaims, 205);
        assertEq(r.deficit, 5);
        assertEq(r.totalClaims, 200 + r.deficit);
    }

    function testFeeClaimIsConserved() public pure {
        SessionMath.CloseResult memory r = SessionMath.applyClose(
            100, 100, 1e18, 100, 205, 5, 0, 200
        );
        assertEq(r.longClaim, 200);
        assertEq(r.shortClaim, 0);
        assertEq(r.feeClaim, 5);
        assertEq(r.totalClaims, 205);
        assertEq(r.deficit, 5);
        assertEq(r.totalClaims, 200 + r.deficit);
    }

    function testSolventOppositePnl() public pure {
        SessionMath.CloseResult memory r = SessionMath.applyClose(
            100, 100, 1e18, 100, 80, 0, 0, 200
        );
        assertEq(r.longClaim, 80);
        assertEq(r.shortClaim, 120);
        assertEq(r.feeClaim, 0);
        assertEq(r.deficit, 0);
        assertEq(r.totalClaims, 200);
    }

    function testSymmetricRounding(uint256 size, uint256 basis, uint256 closePrice) public pure {
        size = bound(size, AfterhoursTypes.MIN_POSITION_SIZE, AfterhoursTypes.MAX_POSITION_SIZE);
        basis = bound(basis, 1, 1e9);
        closePrice = bound(closePrice, 1, 1e9);
        int256 direct = SessionMath.change(int256(size), int256(basis), int256(closePrice));
        int256 opposite = SessionMath.change(int256(size), int256(closePrice), int256(basis));
        assertEq(direct, -opposite);
    }

    function testConservationFuzz(uint256 basis, uint256 closePrice, uint256 fee) public pure {
        basis = bound(basis, 1, 1e9);
        closePrice = bound(closePrice, 1, 1e9);
        fee = bound(fee, 0, 1000);
        SessionMath.CloseResult memory r = SessionMath.applyClose(
            1e6, 1e6, 1e18, int256(basis), int256(closePrice), fee, 0, 2e6
        );
        assertEq(r.totalClaims, r.longClaim + r.shortClaim + r.feeClaim);
        assertEq(r.totalClaims, 2e6 + r.deficit);
        assertLe(r.feeClaim, fee * 2);
    }
}
