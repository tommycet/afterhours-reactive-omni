// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AfterhoursFixture} from "./helpers/AfterhoursFixture.sol";
import {AfterhoursTypes} from "../src/shared/AfterhoursTypes.sol";
import {SessionBook} from "../src/destination/SessionBook.sol";
import {IReactive} from "@reactive/interfaces/IReactive.sol";
import {AbstractPayer} from "@reactive/base/AbstractPayer.sol";

contract SessionBookTest is AfterhoursFixture {
    function _encode(AfterhoursTypes.CallbackEnvelope memory e) internal pure returns (bytes memory) {
        return abi.encode(e);
    }

    function _tombstoned(bytes32 digest) internal view returns (bool) {
        (, bool tombstoned,,,,,,,,) = book.orderRecords(digest);
        return tombstoned;
    }

    function _assertActiveBeforeClose() internal view {
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        assertEq(book.currentSession(), 1);
        assertEq(book.currentRound(), 1);
        assertEq(book.entryBasis(), 100e18);
        assertEq(book.orderCutoff(), CUTOFF_1);
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.feeClaim(), 0);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        assertEq(book.outstandingDeficit(), 0);
        book.assertAccounting();
    }

    // -----------------------------------------------------------------
    // Conservation, partial/multi-payer coverage, zero-equity partition
    // -----------------------------------------------------------------

    function testCloseWithDeficitAndCoverage() public {
        _openSessionOne();
        _submitPairedOrders();
        _closeSessionOne(205e18);

        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.feeClaim(), 0);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        assertEq(usd.balanceOf(address(book)), 200e18);
        book.assertAccounting();

        vm.prank(longParty);
        vm.expectRevert(SessionBook.OutstandingDeficit.selector);
        book.withdrawMargin(1);

        address payerA = address(0xA11);
        address payerB = address(0xB22);
        _mintAndApprove(payerA, 2e18);
        _mintAndApprove(payerB, 3e18);

        vm.prank(payerA);
        vm.expectRevert(SessionBook.ExcessCoverage.selector);
        book.coverDeficit(0);

        vm.prank(payerA);
        book.coverDeficit(2e18);
        assertEq(book.outstandingDeficit(), 3e18);
        assertEq(book.accountedEscrow(), 202e18);
        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.feeClaim(), 0);
        assertEq(usd.balanceOf(payerA), 0);
        book.assertAccounting();

        vm.prank(payerB);
        vm.expectRevert(SessionBook.ExcessCoverage.selector);
        book.coverDeficit(4e18);

        vm.prank(payerB);
        book.coverDeficit(3e18);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(book.accountedEscrow(), 205e18);
        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.feeClaim(), 0);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(usd.balanceOf(address(book)), 205e18);
        book.assertAccounting();

        vm.prank(shortParty);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawMargin(1);

        vm.prank(longParty);
        book.withdrawMargin(205e18);
        assertEq(book.longClaim(), 0);
        assertEq(book.shortClaim(), 0);
        assertEq(book.accountedEscrow(), 0);
        assertEq(usd.balanceOf(address(book)), 0);
        assertEq(usd.balanceOf(longParty), 205e18);
        book.assertAccounting();
    }

    function testFeeClaimIsWithdrawableAfterCoverage() public {
        _deploy(5e18, MIN_MARGIN);
        _openSessionOne();
        _submitPairedOrders();
        _closeSessionOne(205e18);

        assertEq(book.longClaim(), 200e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.feeClaim(), 5e18);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        book.assertAccounting();

        vm.prank(FEE);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawFees(1);

        address payerA = address(0xA11);
        address payerB = address(0xB22);
        _mintAndApprove(payerA, 2e18);
        _mintAndApprove(payerB, 3e18);

        vm.prank(payerA);
        book.coverDeficit(2e18);
        assertEq(book.outstandingDeficit(), 3e18);
        assertEq(book.accountedEscrow(), 202e18);
        assertEq(book.feeClaim(), 5e18);
        assertEq(book.longClaim(), 200e18);
        book.assertAccounting();

        vm.prank(payerB);
        book.coverDeficit(3e18);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(book.accountedEscrow(), 205e18);
        assertEq(book.feeClaim(), 5e18);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        book.assertAccounting();

        vm.prank(intruder);
        vm.expectRevert(SessionBook.Unauthorized.selector);
        book.withdrawFees(1);

        vm.prank(FEE);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawFees(6e18);

        vm.prank(FEE);
        book.withdrawFees(5e18);
        assertEq(book.feeClaim(), 0);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(usd.balanceOf(FEE), 5e18);
        assertEq(usd.balanceOf(address(book)), 200e18);
        book.assertAccounting();

        vm.prank(longParty);
        book.withdrawMargin(200e18);
        assertEq(book.longClaim(), 0);
        assertEq(book.shortClaim(), 0);
        assertEq(book.accountedEscrow(), 0);
        assertEq(usd.balanceOf(address(book)), 0);
        book.assertAccounting();
    }

    function testFeeWithdrawalBlockedWhileSessionActive() public {
        _deploy(5e18, MIN_MARGIN);
        _openSessionOne();
        _submitPairedOrders();
        _closeSessionOne(100e18);

        assertEq(book.longClaim(), 95e18);
        assertEq(book.shortClaim(), 95e18);
        assertEq(book.feeClaim(), 10e18);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));

        _reopenSessionTwo();
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        assertEq(book.currentSession(), 2);
        assertEq(book.feeClaim(), 10e18);
        book.assertAccounting();

        vm.prank(FEE);
        vm.expectRevert(SessionBook.InvalidPhase.selector);
        book.withdrawFees(1);

        assertEq(book.feeClaim(), 10e18);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        book.assertAccounting();
    }

    function testDirectDonationIsNotSpendable() public {
        _openSessionOne();
        _submitPairedOrders();
        _closeSessionOne(205e18);

        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(book.accountedEscrow(), 200e18);

        usd.mint(address(this), 7e18);
        usd.transfer(address(book), 7e18);

        assertEq(usd.balanceOf(address(book)), 207e18);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.feeClaim(), 0);
        assertEq(book.outstandingDeficit(), 5e18);
        book.assertAccounting();

        book.coverDeficit(5e18);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(book.accountedEscrow(), 205e18);
        assertEq(usd.balanceOf(address(book)), 212e18);
        book.assertAccounting();

        vm.prank(longParty);
        book.withdrawMargin(205e18);
        assertEq(book.accountedEscrow(), 0);
        assertEq(book.longClaim(), 0);
        assertEq(usd.balanceOf(address(book)), 7e18);
        book.assertAccounting();

        vm.prank(longParty);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawMargin(1);

        vm.prank(shortParty);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawMargin(1);

        vm.prank(FEE);
        vm.expectRevert(SessionBook.InsufficientClaim.selector);
        book.withdrawFees(1);
    }

    function testNativeFundsCanBeSentDirectlyAndRetained() public {
        uint256 amount = 0.01 ether;
        uint256 before = address(book).balance;
        vm.deal(intruder, amount);

        vm.prank(intruder);
        (bool ok,) = address(book).call{value: amount}("");

        assertTrue(ok);
        assertEq(address(book).balance, before + amount);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        book.assertAccounting();
    }

    function testOnlyProviderCanInvokePay() public {
        vm.deal(address(book), 1 ether);
        uint256 before = address(book).balance;

        vm.prank(longParty);
        vm.expectRevert(
            abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, longParty, CALLBACK_PROXY_BLUE)
        );
        book.pay(1);

        assertEq(address(book).balance, before);
    }

    function testProviderCanPayZeroWithoutTransfer() public {
        assertEq(address(book._SERVICE_PROVIDER()), CALLBACK_PROXY_BLUE);
        assertEq(book.callbackProxy(), CALLBACK_PROXY_BLUE);

        vm.deal(address(book), 1 wei);
        uint256 providerBefore = CALLBACK_PROXY_BLUE.balance;

        vm.prank(CALLBACK_PROXY_BLUE);
        book.pay(0);

        assertEq(address(book).balance, 1 wei);
        assertEq(CALLBACK_PROXY_BLUE.balance, providerBefore);
    }

    function testProviderCanPayOneWeiFromDirectFunding() public {
        vm.deal(intruder, 1 wei);
        vm.prank(intruder);
        (bool funded,) = address(book).call{value: 1 wei}("");
        assertTrue(funded);

        uint256 providerBefore = CALLBACK_PROXY_BLUE.balance;

        vm.prank(CALLBACK_PROXY_BLUE);
        book.pay(1);

        assertEq(address(book).balance, 0);
        assertEq(CALLBACK_PROXY_BLUE.balance, providerBefore + 1);
    }

    // -----------------------------------------------------------------
    // Callback authentication, digest/subscriber/wrapper substitution, replay
    // -----------------------------------------------------------------

    function testCallbackGuardsAndReplay() public {
        _openSessionOne();
        _submitPairedOrders();

        IReactive.LogRecord memory closeEvidence;
        (closeEvidence,) = _submitClose(1, 205e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        require(closeKey != bytes32(0), "close not requested");

        AfterhoursTypes.CallbackEnvelope memory e =
            abi.decode(coordinator.callbackPayload(closeKey), (AfterhoursTypes.CallbackEnvelope));
        bytes memory body = _encode(e);
        assertEq(e.transitionKey, closeKey);
        assertEq(
            e.digest,
            AfterhoursTypes.payloadDigest(DEST_CHAIN, address(book), address(coordinator), e.payload)
        );

        vm.chainId(DEST_CHAIN);
        vm.warp(CUTOFF_1);

        vm.prank(intruder);
        vm.expectRevert(SessionBook.NotCallbackProxy.selector);
        book.onClose(address(coordinator), body);
        _assertActiveBeforeClose();

        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(abi.encodeWithSelector(SessionBook.NotCoordinator.selector, intruder));
        book.onClose(intruder, body);
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory badDigest;
        badDigest.transitionKey = e.transitionKey;
        badDigest.digest = bytes32(uint256(e.digest) ^ 1);
        badDigest.payload = e.payload;
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidDigest.selector);
        book.onClose(address(coordinator), _encode(badDigest));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory badTransition;
        badTransition.transitionKey = bytes32(uint256(e.transitionKey) ^ 1);
        badTransition.digest = e.digest;
        badTransition.payload = e.payload;
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidDigest.selector);
        book.onClose(address(coordinator), _encode(badTransition));
        _assertActiveBeforeClose();

        AfterhoursTypes.Payload memory wrongInstrument =
            abi.decode(abi.encode(e.payload), (AfterhoursTypes.Payload));
        wrongInstrument.instrumentKey = keccak256("WRONG_INSTRUMENT");
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidAction.selector);
        book.onClose(address(coordinator), _encode(_envelope(wrongInstrument)));
        _assertActiveBeforeClose();

        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidAction.selector);
        book.onOpen(address(coordinator), body);
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory zeroPrice = _envelope(_closePayload(1, 2, 0));
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidPrice.selector);
        book.onClose(address(coordinator), _encode(zeroPrice));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory future = _envelope(
            _payload(
                1,
                2,
                AfterhoursTypes.ACTION_CLOSE,
                205e18,
                100e18,
                CUTOFF_1 + 301,
                CUTOFF_1,
                AfterhoursTypes.CLOSE_SCHEDULED
            )
        );
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.FutureEvidence.selector);
        book.onClose(address(coordinator), _encode(future));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory wrongBasis = _envelope(
            _payload(
                1,
                2,
                AfterhoursTypes.ACTION_CLOSE,
                205e18,
                101e18,
                CUTOFF_1,
                CUTOFF_1,
                AfterhoursTypes.CLOSE_SCHEDULED
            )
        );
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidTransition.selector);
        book.onClose(address(coordinator), _encode(wrongBasis));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory wrongCutoff = _envelope(
            _payload(
                1,
                2,
                AfterhoursTypes.ACTION_CLOSE,
                205e18,
                100e18,
                CUTOFF_1,
                CUTOFF_1 + 1,
                AfterhoursTypes.CLOSE_SCHEDULED
            )
        );
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidCutoff.selector);
        book.onClose(address(coordinator), _encode(wrongCutoff));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory wrongRound = _envelope(_closePayload(1, 3, 205e18));
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidSession.selector);
        book.onClose(address(coordinator), _encode(wrongRound));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory wrongSession = _envelope(_closePayload(2, 2, 205e18));
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidSession.selector);
        book.onClose(address(coordinator), _encode(wrongSession));
        _assertActiveBeforeClose();

        AfterhoursTypes.CallbackEnvelope memory badReason =
            _envelope(_payload(1, 2, AfterhoursTypes.ACTION_CLOSE, 205e18, 100e18, CUTOFF_1, CUTOFF_1, 0));
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InvalidTransition.selector);
        book.onClose(address(coordinator), _encode(badReason));
        _assertActiveBeforeClose();

        vm.warp(CUTOFF_1 - 1);
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.CloseTooEarly.selector);
        book.onClose(address(coordinator), body);
        _assertActiveBeforeClose();

        vm.warp(CUTOFF_1);
        IReactive.LogRecord memory firstAck = _deliverClose(closeKey);
        assertFalse(_ackData(firstAck).replayed);
        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(book.currentRound(), 2);
        assertTrue(book.processed(closeKey));
        assertEq(book.lastCloseTransitionKey(), closeKey);
        assertEq(book.lastCloseAckProof(), e.digest);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        book.assertAccounting();

        IReactive.LogRecord memory replayAck = _deliverClose(closeKey);
        assertTrue(_ackData(replayAck).replayed);
        assertEq(book.longClaim(), 205e18);
        assertEq(book.shortClaim(), 0);
        assertEq(book.accountedEscrow(), 200e18);
        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(book.currentRound(), 2);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.PAUSED_INSOLVENT));
        book.assertAccounting();

        AfterhoursTypes.CallbackEnvelope memory conflicting = _envelope(_closePayload(1, 2, 206e18));
        assertEq(conflicting.transitionKey != closeKey, true);
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.TransitionConflict.selector);
        book.onClose(address(coordinator), _encode(conflicting));
        assertEq(book.longClaim(), 205e18);
        assertEq(book.outstandingDeficit(), 5e18);
        assertEq(book.currentRound(), 2);
        assertTrue(book.processed(closeKey));
        book.assertAccounting();
    }

    function testInstrumentSubstitutionRejected() public {
        _openSessionOne();
        _submitPairedOrders();

        bytes32[4] memory substituted = [
            keccak256(
                abi.encode(
                    keccak256("OTHER_VENUE"),
                    instrument.marketId,
                    instrument.issuerOrWrapperId,
                    instrument.underlyingId,
                    instrument.settlementAssetId
                )
            ),
            keccak256(
                abi.encode(
                    instrument.venue,
                    keccak256("OTHER_MARKET"),
                    instrument.issuerOrWrapperId,
                    instrument.underlyingId,
                    instrument.settlementAssetId
                )
            ),
            keccak256(
                abi.encode(
                    instrument.venue,
                    instrument.marketId,
                    keccak256("OTHER_ISSUER_OR_WRAPPER"),
                    instrument.underlyingId,
                    instrument.settlementAssetId
                )
            ),
            keccak256(
                abi.encode(
                    instrument.venue,
                    instrument.marketId,
                    instrument.issuerOrWrapperId,
                    instrument.underlyingId,
                    keccak256("OTHER_SETTLEMENT_ASSET")
                )
            )
        ];

        for (uint256 i; i < substituted.length; ++i) {
            assertTrue(substituted[i] != instrumentKey);
            AfterhoursTypes.Payload memory p = _payload(
                1,
                2,
                AfterhoursTypes.ACTION_CLOSE,
                205e18,
                100e18,
                CUTOFF_1,
                CUTOFF_1,
                AfterhoursTypes.CLOSE_SCHEDULED
            );
            p.instrumentKey = substituted[i];
            vm.chainId(DEST_CHAIN);
            vm.prank(CALLBACK_PROXY_BLUE);
            vm.expectRevert(SessionBook.InvalidAction.selector);
            book.onClose(address(coordinator), _encode(_envelope(p)));
            _assertActiveBeforeClose();
        }

        AfterhoursTypes.Order memory o = _order(true);
        o.instrumentKey = substituted[0];
        bytes memory signature = _signOrder(o, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidOrder.selector);
        book.submitOrder(o, signature);
    }

    // -----------------------------------------------------------------
    // Late order / cutoff, scheduled half pair tombstone, exact-unmatched recovery
    // -----------------------------------------------------------------

    function testOrderCutoffBlocksLateOrder() public {
        _openSessionOne();

        vm.warp(CUTOFF_1 - 1);
        AfterhoursTypes.Order memory longOrder = _order(true);
        _submitOrder(longOrder, PK_LONG);
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertFalse(book.paired(AfterhoursTypes.orderSlot(1, 1)));
        book.assertAccounting();

        vm.warp(CUTOFF_1 + 1);
        AfterhoursTypes.Order memory shortOrder = _order(false);
        bytes memory shortSig = _signOrder(shortOrder, PK_SHORT);
        vm.chainId(DEST_CHAIN);
        vm.prank(shortParty);
        vm.expectRevert(SessionBook.OrderNotActive.selector);
        book.submitOrder(shortOrder, shortSig);

        assertFalse(book.paired(AfterhoursTypes.orderSlot(1, 1)));
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.feeClaim(), 0);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        book.assertAccounting();
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
    }

    function testFreezeCutoffTombstonesExactUnmatchedRecovery() public {
        _openSessionOne();

        AfterhoursTypes.Order memory longOrder = _order(true);
        _submitOrder(longOrder, PK_LONG);
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        book.assertAccounting();

        vm.warp(CUTOFF_1);
        book.freezeCutoff();

        bytes32 slot = AfterhoursTypes.orderSlot(1, 1);
        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CUTOFF));
        assertTrue(_tombstoned(book.hashOrder(longOrder)));
        assertEq(book.unmatchedRecoverable(slot, longParty), MARGIN);
        assertEq(book.unmatchedRecoverable(slot, shortParty), 0);
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        book.assertAccounting();

        vm.prank(shortParty);
        vm.expectRevert(SessionBook.InvalidPhase.selector);
        book.withdrawMargin(1);

        vm.prank(longParty);
        book.withdrawMargin(MARGIN);
        assertEq(book.longClaim(), 0);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.accountedEscrow(), MARGIN);
        assertEq(usd.balanceOf(longParty), 100e18);
        book.assertAccounting();

        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidPhase.selector);
        book.withdrawMargin(1);

        AfterhoursTypes.Order memory late = _order(false);
        bytes memory lateSig = _signOrder(late, PK_SHORT);
        vm.chainId(DEST_CHAIN);
        vm.prank(shortParty);
        vm.expectRevert(SessionBook.OrderNotActive.selector);
        book.submitOrder(late, lateSig);

        IReactive.LogRecord memory closeEvidence;
        (closeEvidence,) = _submitClose(1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        IReactive.LogRecord memory ack = _deliverClose(closeKey);
        assertFalse(_ackData(ack).replayed);

        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(book.longClaim(), 0);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.feeClaim(), 0);
        assertEq(book.accountedEscrow(), MARGIN);
        assertEq(book.outstandingDeficit(), 0);
        assertEq(book.currentRound(), 2);
        book.assertAccounting();
    }

    function testScheduledHalfPairClosesWithoutDebit() public {
        _openSessionOne();

        AfterhoursTypes.Order memory longOrder = _order(true);
        _submitOrder(longOrder, PK_LONG);

        IReactive.LogRecord memory closeEvidence;
        (closeEvidence,) = _submitClose(1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey = coordinator.closeForSession(1);
        IReactive.LogRecord memory ack = _deliverClose(closeKey);
        assertFalse(_ackData(ack).replayed);

        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.feeClaim(), 0);
        assertEq(book.accountedEscrow(), 2 * MARGIN);
        assertEq(book.outstandingDeficit(), 0);
        assertTrue(book.processed(closeKey));
        book.assertAccounting();

        vm.prank(longParty);
        book.withdrawMargin(MARGIN);
        vm.prank(shortParty);
        book.withdrawMargin(MARGIN);
        assertEq(book.accountedEscrow(), 0);
        assertEq(usd.balanceOf(address(book)), 0);
        book.assertAccounting();
    }

    function testOrderAuthorizationRejectsWrongPartySideNonceSignatureAndStaleEpoch() public {
        _openSessionOne();

        AfterhoursTypes.Order memory validLong = _order(true);
        validLong.nonce = 1;
        _submitOrder(validLong, PK_LONG);

        AfterhoursTypes.Order memory wrongNonce = _order(true);
        wrongNonce.nonce = 1;
        bytes memory wrongNonceSig = _signOrder(wrongNonce, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.NonceUsed.selector);
        book.submitOrder(wrongNonce, wrongNonceSig);

        AfterhoursTypes.Order memory wrongParty = _order(true);
        wrongParty.party = intruder;
        wrongParty.nonce = 3;
        bytes memory wrongPartySig = _signOrder(wrongParty, PK_INTRUDER);
        vm.chainId(DEST_CHAIN);
        vm.prank(intruder);
        vm.expectRevert(SessionBook.InvalidOrder.selector);
        book.submitOrder(wrongParty, wrongPartySig);

        AfterhoursTypes.Order memory wrongSide = _order(true);
        wrongSide.side = AfterhoursTypes.SIDE_SHORT;
        wrongSide.nonce = 4;
        bytes memory wrongSideSig = _signOrder(wrongSide, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidOrder.selector);
        book.submitOrder(wrongSide, wrongSideSig);

        AfterhoursTypes.Order memory wrongSignature = _order(true);
        wrongSignature.nonce = 5;
        bytes memory wrongSignatureSig = _signOrder(wrongSignature, PK_INTRUDER);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidOrder.selector);
        book.submitOrder(wrongSignature, wrongSignatureSig);

        AfterhoursTypes.Order memory invalidLimit = _order(false);
        invalidLimit.limitPrice = int256(uint256(book.entryBasis())) + 1;
        invalidLimit.nonce = 6;
        bytes memory invalidLimitSig = _signOrder(invalidLimit, PK_SHORT);
        vm.chainId(DEST_CHAIN);
        vm.prank(shortParty);
        vm.expectRevert(SessionBook.InvalidLimit.selector);
        book.submitOrder(invalidLimit, invalidLimitSig);

        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        book.assertAccounting();

        IReactive.LogRecord memory closeEvidence;
        (closeEvidence,) = _submitClose(1, 100e18, CUTOFF_1, CUTOFF_1, AfterhoursTypes.CLOSE_SCHEDULED);
        _feed(closeEvidence);
        bytes32 closeKey1 = coordinator.closeForSession(1);
        IReactive.LogRecord memory closeAck1 = _deliverClose(closeKey1);
        _feed(closeAck1);

        _reopenSessionTwo();

        AfterhoursTypes.Order memory staleEpoch = _order(true);
        staleEpoch.sessionId = 1;
        staleEpoch.nonce = 7;
        bytes memory staleEpochSig = _signOrder(staleEpoch, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidOrder.selector);
        book.submitOrder(staleEpoch, staleEpochSig);

        AfterhoursTypes.Order memory staleNonce = _order(true);
        staleNonce.nonce = 1;
        bytes memory staleNonceSig = _signOrder(staleNonce, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.NonceUsed.selector);
        book.submitOrder(staleNonce, staleNonceSig);

        AfterhoursTypes.Order memory wrongExpiry = _order(true);
        wrongExpiry.expiry = CUTOFF_1;
        wrongExpiry.nonce = 8;
        bytes memory wrongExpirySig = _signOrder(wrongExpiry, PK_LONG);
        vm.chainId(DEST_CHAIN);
        vm.prank(longParty);
        vm.expectRevert(SessionBook.InvalidOrder.selector);
        book.submitOrder(wrongExpiry, wrongExpirySig);

        AfterhoursTypes.Order memory session2Long = _order(true);
        session2Long.nonce = 11;
        _submitOrder(session2Long, PK_LONG);

        AfterhoursTypes.Order memory session2Short = _order(false);
        session2Short.nonce = 12;
        _submitOrder(session2Short, PK_SHORT);

        assertTrue(book.paired(AfterhoursTypes.orderSlot(2, 3)));
        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        book.assertAccounting();
    }

    function testUnderMarginedOpenRetry() public {
        _openSessionOne();
        _submitPairedOrders();
        _closeSessionOne(100e18);

        assertEq(book.longClaim(), MARGIN);
        assertEq(book.shortClaim(), MARGIN);

        vm.prank(longParty);
        book.withdrawMargin(60e18);
        assertEq(book.longClaim(), 40e18);
        assertEq(book.accountedEscrow(), 140e18);

        IReactive.LogRecord memory openEvidence;
        (openEvidence,) = _submitOpen(2, book.lastClosePrice(), OPEN_2, CUTOFF_2);
        _feed(openEvidence);
        bytes32 openKey = coordinator.openForSession(2);
        require(openKey != bytes32(0), "no second open transition");

        bytes memory body = coordinator.callbackPayload(openKey);
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY_BLUE);
        vm.expectRevert(SessionBook.InsufficientMargin.selector);
        book.onOpen(address(coordinator), body);

        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.CLOSED));
        assertEq(book.currentSession(), 1);
        assertEq(book.longClaim(), 40e18);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.accountedEscrow(), 140e18);
        assertFalse(coordinator.journalOf(openKey).acknowledged);
        book.assertAccounting();

        _mintAndApprove(longParty, 10e18);
        vm.prank(longParty);
        book.depositMargin(10e18);
        assertEq(book.longClaim(), MIN_MARGIN);
        assertEq(book.accountedEscrow(), 150e18);

        vm.chainId(REACTIVE_CHAIN);
        coordinator.retryCallback(openKey);
        IReactive.LogRecord memory openAck = _deliverOpen(openKey);
        _feed(openAck);

        assertEq(uint8(book.phase()), uint8(AfterhoursTypes.Phase.ACTIVE));
        assertEq(book.currentSession(), 2);
        assertEq(book.currentRound(), 3);
        assertEq(book.entryBasis(), 100e18);
        assertEq(book.longClaim(), MIN_MARGIN);
        assertEq(book.shortClaim(), MARGIN);
        assertEq(book.accountedEscrow(), 150e18);
        assertTrue(book.processed(openKey));
        assertTrue(coordinator.journalOf(openKey).acknowledged);
        book.assertAccounting();
    }
}
