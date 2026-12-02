// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { ReferenceSession } from "../src/origin/ReferenceSession.sol";
import { AfterhoursTypes } from "../src/shared/AfterhoursTypes.sol";
import { SessionRecord } from "../src/origin/SessionTypes.sol";

contract ReferenceSessionTest is Test {
    address constant REPORTER = address(0xA11);
    ReferenceSession origin;
    uint64 nowUtc = 1_700_000_000;

    function setUp() public {
        vm.warp(nowUtc);
        origin = new ReferenceSession(REPORTER, fixture());
    }

    function fixture() internal pure returns (AfterhoursTypes.InstrumentKey memory) {
        return AfterhoursTypes.InstrumentKey({
            venue: keccak256("NYSE_REFERENCE_FIXTURE"),
            marketId: keccak256("AAPL_REFERENCE"),
            issuerOrWrapperId: keccak256("ISSUER_ONE"),
            underlyingId: keccak256("ISIN_US0378331005"),
            settlementAssetId: keccak256("MOCK_USD_18")
        });
    }

    function _open(uint256 cutoff) internal returns (SessionRecord memory r) {
        vm.prank(REPORTER);
        origin.submitOpen(1, 100, nowUtc - 60, cutoff);
        r = origin.latest();
    }

    function testAuthorizedOpenAndClose() public {
        SessionRecord memory opened = _open(nowUtc + 3600);
        assertEq(opened.payload.actionKind, AfterhoursTypes.ACTION_OPEN);
        assertEq(opened.payload.roundId, 1);
        vm.warp(nowUtc + 3600);
        vm.prank(REPORTER);
        bytes32 closeDigest = origin.submitClose(
            1, 205, nowUtc + 3600, nowUtc + 3600, AfterhoursTypes.CLOSE_SCHEDULED
        );
        assertNotEq(closeDigest, opened.recordDigest);
        assertEq(origin.currentRound(), 2);
        assertEq(origin.lastActionKind(), AfterhoursTypes.ACTION_CLOSE);
        SessionRecord memory closed = origin.getRecord(closeDigest);
        assertEq(closed.parentDigest, opened.recordDigest);
        assertEq(closed.payload.basis, 100);
        assertEq(closed.payload.price, 205);
    }

    function testWrongReporterRejected() public {
        vm.prank(address(0xBAD));
        vm.expectRevert(ReferenceSession.Unauthorized.selector);
        origin.submitOpen(1, 100, nowUtc, nowUtc + 100);
    }

    function testZeroHugePriceAndInvalidTimesRejected() public {
        vm.startPrank(REPORTER);
        vm.expectRevert(ReferenceSession.InvalidPrice.selector);
        origin.submitOpen(1, 0, nowUtc, nowUtc + 100);
        vm.expectRevert(ReferenceSession.InvalidPrice.selector);
        origin.submitOpen(1, int256(AfterhoursTypes.MAX_PRICE) + 1, nowUtc, nowUtc + 100);
        vm.expectRevert(ReferenceSession.InvalidTime.selector);
        origin.submitOpen(1, 100, nowUtc + 301, nowUtc + 1000);
        vm.expectRevert(ReferenceSession.InvalidCutoff.selector);
        origin.submitOpen(1, 100, nowUtc, nowUtc);
        vm.stopPrank();
    }

    function testCannotSkipOrDuplicateSession() public {
        _open(nowUtc + 100);
        vm.startPrank(REPORTER);
        vm.expectRevert(ReferenceSession.InvalidSession.selector);
        origin.submitOpen(3, 100, nowUtc, nowUtc + 100);
        vm.expectRevert(ReferenceSession.InvalidSession.selector);
        origin.submitOpen(2, 103, nowUtc, nowUtc + 100);
        vm.stopPrank();
    }

    function testUnscheduledEarlyClose() public {
        SessionRecord memory opened = _open(nowUtc + 3600);
        vm.prank(REPORTER);
        bytes32 closeDigest = origin.submitClose(
            1, 110, nowUtc - 30, nowUtc + 3600, AfterhoursTypes.CLOSE_UNSCHEDULED
        );
        SessionRecord memory closed = origin.getRecord(closeDigest);
        assertEq(closed.payload.closeReason, AfterhoursTypes.CLOSE_UNSCHEDULED);
        assertLt(closed.payload.effectiveAt, opened.payload.orderCutoff);
        assertEq(closed.payload.basis, opened.payload.basis);
    }

    function testScheduledEarlyCloseRejected() public {
        _open(nowUtc + 3600);
        vm.prank(REPORTER);
        vm.expectRevert(ReferenceSession.InvalidCloseReason.selector);
        origin.submitClose(1, 100, nowUtc, nowUtc + 3600, AfterhoursTypes.CLOSE_SCHEDULED);
    }

    function testCloseMustUseOriginalCutoff() public {
        _open(nowUtc + 3600);
        vm.warp(nowUtc + 3600);
        vm.prank(REPORTER);
        vm.expectRevert(ReferenceSession.InvalidCutoff.selector);
        origin.submitClose(1, 100, nowUtc + 3600, nowUtc + 7200, AfterhoursTypes.CLOSE_SCHEDULED);
    }

    function testDuplicateCloseRejected() public {
        _open(nowUtc + 3600);
        vm.warp(nowUtc + 3600);
        vm.startPrank(REPORTER);
        origin.submitClose(1, 100, nowUtc + 3600, nowUtc + 3600, AfterhoursTypes.CLOSE_SCHEDULED);
        vm.expectRevert(ReferenceSession.InvalidSession.selector);
        origin.submitClose(1, 100, nowUtc + 3600, nowUtc + 3600, AfterhoursTypes.CLOSE_SCHEDULED);
        vm.stopPrank();
    }

    function testRecoveryIsByteIdenticalAndDoesNotAdvanceState() public {
        SessionRecord memory opened = _open(nowUtc + 100);
        bytes32 beforeDigest = origin.lastDigest();
        uint64 beforeRound = origin.currentRound();
        uint64 beforeSession = origin.currentSession();
        uint256 beforeSequence = origin.evidenceSequence();
        vm.startPrank(REPORTER);
        bytes32 evidence1 = origin.recoverSession(opened.recordDigest);
        SessionRecord memory recovered = origin.getRecord(opened.recordDigest);
        assertEq(keccak256(abi.encode(recovered.payload)), keccak256(abi.encode(opened.payload)));
        assertEq(recovered.recordDigest, opened.recordDigest);
        assertEq(recovered.parentDigest, opened.parentDigest);
        assertEq(origin.lastDigest(), beforeDigest);
        assertEq(origin.currentRound(), beforeRound);
        assertEq(origin.currentSession(), beforeSession);
        assertEq(origin.evidenceSequence(), beforeSequence + 1);
        bytes32 evidence2 = origin.recoverSession(opened.recordDigest);
        assertNotEq(evidence1, evidence2);
        vm.expectRevert(abi.encodeWithSelector(ReferenceSession.UnknownRecord.selector, bytes32(uint256(7))));
        origin.recoverSession(bytes32(uint256(7)));
        vm.stopPrank();
    }
}
