// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { console2 } from "forge-std/console2.sol";
import { Vm } from "forge-std/Vm.sol";
import { IReactive } from "@reactive/interfaces/IReactive.sol";
import { ReferenceSession } from "../../src/origin/ReferenceSession.sol";
import { SessionBook } from "../../src/destination/SessionBook.sol";
import { MockUSD } from "../../src/destination/MockUSD.sol";
import { SessionMath } from "../../src/destination/SessionMath.sol";
import { SessionContinuityReactive } from "../../src/reactive/SessionContinuityReactive.sol";
import { MockSystem } from "../../src/mocks/MockSystem.sol";
import { AfterhoursTypes } from "../../src/shared/AfterhoursTypes.sol";

/// @notice Adversarial interleaving producer for the canonical AFTERHOURS contracts.
/// @dev Every economic effect below executes against the deployed Solidity contracts.
///      The only extra code is deterministic evidence construction, observation and
///      assertion emission. This contract deliberately has no economic state machine.
///
///      Marker protocol (one console2 line each, consumed by harness/run.ts):
///        AH1|META|{"scenario":{...},"canonical":{...}}
///        AH1|SNAPSHOT|initial|<Snapshot>
///        AH1|SNAPSHOT|final|<Snapshot>
///        AH1|STEP|<Step>
///        AH1|ASSERT|<Assertion>
///        AH1|DONE|{"status":"complete","steps":"N","assertions":"M"}
///      Integers are decimal strings. Hash/address fields are lowercase 0x strings or
///      null. All steps are local-harness; logRecord/confidence stay null because a local
///      Foundry run has no public-chain provenance and the harness never invents it.
contract InterleavingsTest is Test {
    uint256 internal constant BASE_CHAIN = 84532;
    uint256 internal constant REACTIVE_CHAIN = 5_318_007;
    uint256 internal constant DEST_CHAIN = 1301;

    address internal constant SYSTEM = address(0x8888888888888888888888888888888888888888);
    address internal constant CALLBACK_PROXY = address(0xB00B1E);
    address internal constant FEE_RECIPIENT = address(0xFEE);
    address internal constant INTRUDER = address(0xBAD);

    uint256 internal constant PK_LONG = 0xA11CE;
    uint256 internal constant PK_SHORT = 0xB0B;
    uint256 internal constant POSITION = 1e18;
    uint256 internal constant MARGIN = 100e18;
    uint256 internal constant MIN_SESSION_MARGIN = 50e18;
    uint256 internal constant HOLDING_FEE = 0;

    uint256 internal constant T0 = 1_700_000_000;
    uint256 internal constant CUTOFF_1 = T0 + 3_600;
    uint256 internal constant OPEN_2 = T0 + 3_700;
    uint256 internal constant CUTOFF_2 = T0 + 7_300;
    uint256 internal constant GAP_CLOSE_AT = CUTOFF_1 + 900;

    uint256 internal constant WRONG_CHAIN = 1;
    bytes32 internal constant WRONG_INSTRUMENT = keccak256("AFTERHOURS_WRONG_WRAPPER");
    uint256 internal constant REACTIVE_TX_GAS_CAP = 900_000;

    bytes4 internal constant SEL_ORIGIN_OPEN = bytes4(keccak256("submitOpen(uint64,int256,uint256,uint256)"));
    bytes4 internal constant SEL_ORIGIN_CLOSE =
        bytes4(keccak256("submitClose(uint64,int256,uint256,uint256,uint8)"));
    bytes4 internal constant SEL_ORIGIN_RECOVER = bytes4(keccak256("recoverSession(bytes32)"));
    bytes4 internal constant SEL_REACT = bytes4(
        keccak256(
            "react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256))"
        )
    );
    bytes4 internal constant SEL_BOOK_ON_CLOSE = bytes4(keccak256("onClose(address,bytes)"));
    bytes4 internal constant SEL_BOOK_ON_OPEN = bytes4(keccak256("onOpen(address,bytes)"));
    bytes4 internal constant SEL_BOOK_SUBMIT_ORDER = bytes4(
        keccak256("submitOrder((uint256,address,address,bytes32,uint64,uint64,int256,uint8,int256,uint256,uint256),bytes)")
    );
    bytes4 internal constant SEL_BOOK_FREEZE = bytes4(keccak256("freezeCutoff()"));
    bytes4 internal constant SEL_BOOK_DEPOSIT_FOR = bytes4(keccak256("depositMarginFor(address,uint256)"));
    bytes4 internal constant SEL_BOOK_DEPOSIT = bytes4(keccak256("depositMargin(uint256)"));
    bytes4 internal constant SEL_BOOK_COVER = bytes4(keccak256("coverDeficit(uint256)"));
    bytes4 internal constant SEL_BOOK_WITHDRAW = bytes4(keccak256("withdrawMargin(uint256)"));
    bytes4 internal constant SEL_BOOK_WITHDRAW_FEES = bytes4(keccak256("withdrawFees(uint256)"));
    bytes4 internal constant SEL_COORD_RETRY = bytes4(keccak256("retryCallback(bytes32)"));
    bytes4 internal constant SEL_COORD_RESUME = bytes4(keccak256("resumeOpenAfterCoverage(uint64)"));
    bytes4 internal constant SEL_NOT_AUTHORIZED = bytes4(keccak256("NotAuthorized(address,address)"));

    address internal longParty;
    address internal shortParty;

    ReferenceSession internal origin;
    MockUSD internal usd;
    SessionBook internal book;
    SessionContinuityReactive internal coordinator;
    MockSystem internal system;

    AfterhoursTypes.InstrumentKey internal instrument;
    bytes32 internal instrumentKey;

    bool internal _markersEnabled;
    uint256 internal _stepSeq;
    uint256 internal _assertSeq;
    uint256 internal _seed;
    uint256 internal _randSeq;
    uint256 internal _reactSeq;
    string internal _activeScenario;

    string internal _selectedScenario;
    string internal _selectedTestFunction;

    mapping(bytes4 => string) private _selectorNames;

    struct SnapBoundary {
        uint8 phase;
        uint64 currentSession;
        uint64 currentRound;
        uint256 orderCutoff;
        uint256 entryBasis;
        uint256 longClaim;
        uint256 shortClaim;
        uint256 feeClaim;
        uint256 accountedEscrow;
        uint256 outstandingDeficit;
        uint256 tokenBalance;
        bool nextLongMarginReady;
        bool nextShortMarginReady;
    }

    function _instrument() internal pure returns (AfterhoursTypes.InstrumentKey memory) {
        return AfterhoursTypes.InstrumentKey({
            venue: keccak256("NYSE_REFERENCE_FIXTURE"),
            marketId: keccak256("AAPL_REFERENCE"),
            issuerOrWrapperId: keccak256("ISSUER_ONE"),
            underlyingId: keccak256("ISIN_US0378331005"),
            settlementAssetId: keccak256("MOCK_USD_18")
        });
    }

    function _bookConfig() internal view returns (SessionBook.Config memory) {
        return SessionBook.Config({
            deployer: address(this),
            callbackProxy: CALLBACK_PROXY,
            collateral: address(usd),
            longParty: longParty,
            shortParty: shortParty,
            feeRecipient: FEE_RECIPIENT,
            instrumentKey: instrumentKey,
            reactiveChainId: REACTIVE_CHAIN,
            originChainId: BASE_CHAIN,
            originEmitter: address(origin),
            positionSize: POSITION,
            minSessionMargin: MIN_SESSION_MARGIN,
            holdingFeePerParty: HOLDING_FEE
        });
    }

    function setUp() public {
        _seed = vm.envOr("AH_SEED", uint256(0xA17E));
        _markersEnabled = vm.envOr("AH_TRACE_MARKERS", false);
        _selectedScenario = vm.envOr("AH_SCENARIO_ID", string(""));
        _selectedTestFunction = vm.envOr("AH_TEST_FUNCTION", string(""));

        instrument = _instrument();
        instrumentKey = AfterhoursTypes.instrumentHash(instrument);
        longParty = vm.addr(PK_LONG);
        shortParty = vm.addr(PK_SHORT);

        vm.chainId(BASE_CHAIN);
        vm.warp(T0);
        origin = new ReferenceSession(address(this), instrument);

        vm.chainId(REACTIVE_CHAIN);
        MockSystem template = new MockSystem();
        vm.etch(SYSTEM, address(template).code);
        system = MockSystem(payable(SYSTEM));
        coordinator = new SessionContinuityReactive(
            address(this),
            BASE_CHAIN,
            address(origin),
            instrumentKey,
            DEST_CHAIN,
            SYSTEM,
            500_000,
            500_000,
            0
        );

        vm.chainId(DEST_CHAIN);
        usd = new MockUSD("Afterhours USD", "aUSD");
        book = new SessionBook(_bookConfig());
        book.bindCoordinator(address(coordinator));
        coordinator.configureDestination(address(book), 500_000, 500_000);

        usd.mint(address(this), 1_000e18);
        usd.approve(address(book), type(uint256).max);
        book.depositMarginFor(longParty, MARGIN);
        book.depositMarginFor(shortParty, MARGIN);

        _allowSelectors();
    }

    // ---------------------------------------------------------------------
    // Fixed selector allowlist
    // ---------------------------------------------------------------------

    function _allowSelectors() internal {
        _allow(SEL_ORIGIN_OPEN, "ReferenceSession.submitOpen(uint64,int256,uint256,uint256)");
        _allow(SEL_ORIGIN_CLOSE, "ReferenceSession.submitClose(uint64,int256,uint256,uint256,uint8)");
        _allow(SEL_ORIGIN_RECOVER, "ReferenceSession.recoverSession(bytes32)");
        _allow(SEL_REACT, "SessionContinuityReactive.react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256))");
        _allow(SEL_BOOK_ON_CLOSE, "SessionBook.onClose(address,bytes)");
        _allow(SEL_BOOK_ON_OPEN, "SessionBook.onOpen(address,bytes)");
        _allow(SEL_BOOK_SUBMIT_ORDER, "SessionBook.submitOrder((uint256,address,address,bytes32,uint64,uint64,int256,uint8,int256,uint256,uint256),bytes)");
        _allow(SEL_BOOK_FREEZE, "SessionBook.freezeCutoff()");
        _allow(SEL_BOOK_DEPOSIT_FOR, "SessionBook.depositMarginFor(address,uint256)");
        _allow(SEL_BOOK_DEPOSIT, "SessionBook.depositMargin(uint256)");
        _allow(SEL_BOOK_COVER, "SessionBook.coverDeficit(uint256)");
        _allow(SEL_BOOK_WITHDRAW, "SessionBook.withdrawMargin(uint256)");
        _allow(SEL_BOOK_WITHDRAW_FEES, "SessionBook.withdrawFees(uint256)");
        _allow(SEL_COORD_RETRY, "SessionContinuityReactive.retryCallback(bytes32)");
        _allow(SEL_COORD_RESUME, "SessionContinuityReactive.resumeOpenAfterCoverage(uint64)");
    }

    function _allow(bytes4 selector_, string memory signature) internal {
        _selectorNames[selector_] = signature;
    }
    function _chainName(bytes4 selector_) internal pure returns (string memory) {
        if (selector_ == SEL_ORIGIN_OPEN || selector_ == SEL_ORIGIN_CLOSE || selector_ == SEL_ORIGIN_RECOVER) {
            return "base-sepolia";
        }
        if (selector_ == SEL_REACT || selector_ == SEL_COORD_RETRY || selector_ == SEL_COORD_RESUME) return "reactive-lasna";
        return "unichain-sepolia";
    }


    function _actionName(bytes4 selector_) internal view returns (string memory) {
        string memory signature = _selectorNames[selector_];
        if (bytes(signature).length == 0) revert("harness: selector not allowlisted");
        return string.concat(signature, " [", _hex4(selector_), "]");
    }

    function _hex4(bytes4 value) internal pure returns (string memory) {
        bytes memory out = new bytes(10);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = 0; i < 4; ++i) {
            uint8 byteValue = uint8(value[i]);
            out[2 + i * 2] = _nibble(byteValue >> 4);
            out[3 + i * 2] = _nibble(byteValue & 0x0f);
        }
        return string(out);
    }

    function _hex32(bytes32 value) internal pure returns (string memory) {
        bytes memory out = new bytes(66);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = 0; i < 32; ++i) {
            uint8 byteValue = uint8(value[i]);
            out[2 + i * 2] = _nibble(byteValue >> 4);
            out[3 + i * 2] = _nibble(byteValue & 0x0f);
        }
        return string(out);
    }

    function _hexUint(uint256 value) internal pure returns (string memory) {
        bytes memory digits = new bytes(64);
        for (uint256 i = 0; i < 64; ++i) {
            digits[63 - i] = _nibble(uint8(value & 0x0f));
            value >>= 4;
        }
        uint256 start;
        while (start < 63 && digits[start] == bytes1("0")) {
            ++start;
        }
        bytes memory out = new bytes(2 + 64 - start);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = start; i < 64; ++i) {
            out[2 + i - start] = digits[i];
        }
        return string(out);
    }

    function _nibble(uint8 value) internal pure returns (bytes1) {
        if (value < 10) return bytes1(uint8(48) + value);
        return bytes1(uint8(87) + value);
    }

    // ---------------------------------------------------------------------
    // Snapshot, step and assertion markers
    // ---------------------------------------------------------------------

    function _capture() internal view returns (SnapBoundary memory s) {
        s.phase = uint8(book.phase());
        s.currentSession = book.currentSession();
        s.currentRound = book.currentRound();
        s.orderCutoff = book.orderCutoff();
        s.entryBasis = book.entryBasis();
        s.longClaim = book.longClaim();
        s.shortClaim = book.shortClaim();
        s.feeClaim = book.feeClaim();
        s.accountedEscrow = book.accountedEscrow();
        s.outstandingDeficit = book.outstandingDeficit();
        s.tokenBalance = usd.balanceOf(address(book));
        s.nextLongMarginReady = s.longClaim >= book.minSessionMargin() && s.outstandingDeficit == 0;
        s.nextShortMarginReady = s.shortClaim >= book.minSessionMargin() && s.outstandingDeficit == 0;
    }

    function _snapshotJson(SnapBoundary memory s) internal pure returns (string memory) {
        return string.concat(
            "{",
            '"phase":"', _phaseName(s.phase), '",',
            '"currentSession":"', vm.toString(uint256(s.currentSession)), '",',
            '"currentRound":"', vm.toString(uint256(s.currentRound)), '",',
            '"orderCutoff":"', vm.toString(s.orderCutoff), '",',
            '"entryBasis":"', vm.toString(s.entryBasis), '",',
            '"longClaim":"', vm.toString(s.longClaim), '",',
            '"shortClaim":"', vm.toString(s.shortClaim), '",',
            '"feeClaim":"', vm.toString(s.feeClaim), '",',
            '"accountedEscrow":"', vm.toString(s.accountedEscrow), '",',
            '"outstandingDeficit":"', vm.toString(s.outstandingDeficit), '",',
            '"tokenBalance":"', vm.toString(s.tokenBalance), '",',
            '"nextLongMarginReady":', _jsonBool(s.nextLongMarginReady), ',',
            '"nextShortMarginReady":', _jsonBool(s.nextShortMarginReady),
            "}"
        );
    }

    function _phaseName(uint8 phase_) internal pure returns (string memory) {
        string[7] memory names = [
            "UNOPENED",
            "ACTIVE",
            "CUTOFF",
            "CLOSED",
            "PAUSED_INSOLVENT",
            "DISPUTED",
            "DIVERGED"
        ];
        if (phase_ >= names.length) return "UNKNOWN";
        return names[phase_];
    }

    function _jsonBool(bool value) internal pure returns (string memory) {
        return value ? "true" : "false";
    }

    function _jsonKey(bytes32 value) internal pure returns (string memory) {
        if (value == bytes32(0)) return "null";
        return string.concat('"', _hex32(value), '"');
    }

    function _begin(
        string memory id,
        string memory title,
        string memory narrative,
        string memory testFunction
    ) internal {
        if (_markersEnabled) {
            require(
                keccak256(bytes(_selectedScenario)) == keccak256(bytes(id)),
                "harness: scenario not allowlisted for this canonical test"
            );
            require(
                keccak256(bytes(_selectedTestFunction)) == keccak256(bytes(testFunction)),
                "harness: canonical test selector mismatch"
            );
        }
        _stepSeq = 0;
        _reactSeq = 0;
        _activeScenario = id;
        _assertSeq = 0;
        string memory scenarioJson = string.concat(
            '{"id":"',
            id,
            '","title":"',
            title,
            '","narrative":"',
            narrative,
            '","provenance":"AUTHORIZED_FIXTURE"}'
        );
        string memory canonicalJson = string.concat(
            '{"testPath":"test/integration/Interleavings.t.sol","testFunction":"',
            testFunction,
            '","seed":"',
            _hexUint(_seed),
            '"}'
        );
        _mark(
            "META",
            string.concat(
                '{"seed":"',
                _hexUint(_seed),
                '","scenario":',
                scenarioJson,
                ',"canonical":',
                canonicalJson,
                ',"initial":"initial","final":"final","steps":"steps","assertions":"assertions"}'
            )
        );
    }

    function _mark(string memory kind, string memory json) internal {
        if (!_markersEnabled) return;
        console2.log(string.concat("AH1|", kind, "|", json));
    }

    function _markInitial() internal {
        if (!_markersEnabled) return;
        _mark("SNAPSHOT", string.concat("initial|", _snapshotJson(_capture())));
    }

    function _markFinal() internal {
        if (!_markersEnabled) return;
        _mark("SNAPSHOT", string.concat("final|", _snapshotJson(_capture())));
    }

    function _done() internal {
        if (!_markersEnabled) return;
        _mark(
            "DONE",
            string.concat(
                '{"status":"complete","steps":"',
                vm.toString(_stepSeq),
                '","assertions":"',
                vm.toString(_assertSeq),
                '"}'
            )
        );
    }

    function _step(
        bytes4 selector_,
        string memory label,
        string memory status,
        bytes32 transitionKey,
        bytes32 payloadDigest,
        int256 callbackOrdinal,
        SnapBoundary memory before
    ) internal {
        if (!_markersEnabled) return;
        _stepSeq++;
        string memory ordinalJson = callbackOrdinal < 0
            ? "null"
            : string.concat('"', vm.toString(uint256(callbackOrdinal)), '"');
        _mark(
            "STEP",
            string.concat(
                '{"id":"',
                vm.toString(_stepSeq),
                '","label":"',
                label,
                '","action":"',
                _actionName(selector_),
                '","status":"',
                status,
                '","chain":"',
                _chainName(selector_), '","transitionKey":',
                _jsonKey(transitionKey),
                ',"payloadDigest":',
                _jsonKey(payloadDigest),
                ',"callbackRequestOrdinal":',
                ordinalJson,
                ',"logRecord":null,"confidence":null,"before":',
                _snapshotJson(before),
                ',"after":',
                _snapshotJson(_capture()),
                "}"
            )
        );
    }

    function _assertJson(
        string memory expression,
        string memory expected,
        string memory observed,
        bool passed
    ) internal {
        if (!_markersEnabled) return;
        _assertSeq++;
        _mark(
            "ASSERT",
            string.concat(
                '{"expression":"',
                expression,
                '","expected":"',
                expected,
                '","observed":"',
                observed,
                '","passed":',
                _jsonBool(passed),
                "}"
            )
        );
    }

    function _assertEq(string memory expression, uint256 expected, uint256 observed) internal {
        _assertJson(expression, vm.toString(expected), vm.toString(observed), expected == observed);
        assertEq(observed, expected, expression);
    }

    function _assertEqInt(string memory expression, int256 expected, int256 observed) internal {
        _assertJson(expression, vm.toString(expected), vm.toString(observed), expected == observed);
        assertEq(observed, expected, expression);
    }

    function _assertEqHex(string memory expression, bytes32 expected, bytes32 observed) internal {
        _assertJson(expression, _hex32(expected), _hex32(observed), expected == observed);
        assertEq(observed, expected, expression);
    }

    function _assertTrue(string memory expression, bool value) internal {
        _assertJson(expression, "true", _jsonBool(value), value);
        assertTrue(value, expression);
    }

    function _assertFalse(string memory expression, bool value) internal {
        _assertJson(expression, "false", _jsonBool(value), !value);
        assertFalse(value, expression);
    }

    function _assertConservation(string memory label) internal {
        _assertEq(
            string.concat(label, ".sumClaims"),
            book.accountedEscrow() + book.outstandingDeficit(),
            book.longClaim() + book.shortClaim() + book.feeClaim()
        );
        _assertEq(
            string.concat(label, ".tokenBacking"),
            book.accountedEscrow(),
            usd.balanceOf(address(book))
        );
    }

    // ---------------------------------------------------------------------
    // Independent arithmetic: signed direct mulDiv, not the book's own view
    // ---------------------------------------------------------------------

    function _referenceChange(int256 size, int256 entry, int256 close) internal pure returns (int256) {
        int256 difference = close - entry;
        return (difference * size) / int256(AfterhoursTypes.PRICE_SCALE);
    }

    function _referenceClose(
        uint256 longMargin,
        uint256 shortMargin,
        int256 size,
        int256 entry,
        int256 close,
        uint256 holdingFee,
        uint256 existingFee,
        uint256 backing
    ) internal pure returns (uint256 longClaim_, uint256 shortClaim_, uint256 feeClaim_, uint256 deficit_) {
        int256 move = _referenceChange(size, entry, close);
        int256 longEquity = int256(longMargin) + move;
        int256 shortEquity = int256(shortMargin) - move;
        uint256 longFee;
        uint256 shortFee;
        (longClaim_, longFee) = _referencePayoff(longEquity, holdingFee);
        (shortClaim_, shortFee) = _referencePayoff(shortEquity, holdingFee);
        feeClaim_ = existingFee + longFee + shortFee;
        uint256 total = longClaim_ + shortClaim_ + feeClaim_;
        if (total > backing) deficit_ = total - backing;
    }

    function _referencePayoff(int256 equity, uint256 holdingFee)
        internal
        pure
        returns (uint256 claim, uint256 fee)
    {
        if (equity <= 0) return (0, 0);
        claim = uint256(equity);
        fee = claim < holdingFee ? claim : holdingFee;
        claim -= fee;
    }

    function _assertCloseArithmetic(
        string memory label,
        uint256 longBefore,
        uint256 shortBefore,
        uint256 entry,
        int256 closePrice,
        uint256 feeBefore,
        uint256 backingBefore
    ) internal {
        (uint256 expectedLong, uint256 expectedShort, uint256 expectedFee, uint256 expectedDeficit) =
            _referenceClose(
                longBefore,
                shortBefore,
                int256(book.positionSize()),
                int256(entry),
                closePrice,
                book.holdingFeePerParty(),
                feeBefore,
                backingBefore
            );
        SessionMath.CloseResult memory math = SessionMath.applyClose(
            longBefore,
            shortBefore,
            int256(book.positionSize()),
            int256(entry),
            closePrice,
            book.holdingFeePerParty(),
            feeBefore,
            backingBefore
        );
        _assertEq(string.concat(label, ".reference.longClaim"), expectedLong, book.longClaim());
        _assertEq(string.concat(label, ".reference.shortClaim"), expectedShort, book.shortClaim());
        _assertEq(string.concat(label, ".reference.feeClaim"), expectedFee, book.feeClaim());
        _assertEq(string.concat(label, ".reference.deficit"), expectedDeficit, book.outstandingDeficit());
        _assertEq(string.concat(label, ".mathVsReference.longClaim"), math.longClaim, expectedLong);
        _assertEq(string.concat(label, ".mathVsReference.shortClaim"), math.shortClaim, expectedShort);
        _assertEq(string.concat(label, ".mathVsReference.feeClaim"), math.feeClaim, expectedFee);
        _assertEq(string.concat(label, ".mathVsReference.deficit"), math.deficit, expectedDeficit);
    }

    function _assertAcknowledgement(
        string memory label,
        IReactive.LogRecord memory record,
        uint64 sessionId,
        uint64 roundId,
        bool replayed,
        uint256 expectedLong,
        uint256 expectedShort,
        uint256 expectedFee,
        uint256 expectedEscrow,
        uint256 expectedDeficit
    ) internal {
        AfterhoursTypes.AcknowledgementData memory ack =
            abi.decode(record.data, (AfterhoursTypes.AcknowledgementData));
        _assertEq(string.concat(label, ".sessionId"), sessionId, ack.sessionId);
        _assertEq(string.concat(label, ".roundId"), roundId, ack.roundId);
        _assertEq(string.concat(label, ".longClaim"), expectedLong, ack.longClaim);
        _assertEq(string.concat(label, ".shortClaim"), expectedShort, ack.shortClaim);
        _assertEq(string.concat(label, ".feeClaim"), expectedFee, ack.feeClaim);
        _assertEq(string.concat(label, ".accountedEscrow"), expectedEscrow, ack.accountedEscrow);
        _assertEq(string.concat(label, ".outstandingDeficit"), expectedDeficit, ack.outstandingDeficit);
        _assertJson(
            string.concat(label, ".replayed"),
            _jsonBool(replayed),
            _jsonBool(ack.replayed),
            replayed == ack.replayed
        );
        assertEq(replayed, ack.replayed, string.concat(label, ".replayFlag"));
    }

    // ---------------------------------------------------------------------
    // Canonical evidence construction and mechanism-level delivery
    // ---------------------------------------------------------------------

    function _submitOpen(
        uint64 sessionId,
        int256 price,
        uint256 effectiveAt,
        uint256 cutoff,
        bytes32 salt
    ) internal returns (IReactive.LogRecord memory record, bytes32 digest) {
        vm.chainId(BASE_CHAIN);
        vm.warp(effectiveAt);
        vm.recordLogs();
        digest = origin.submitOpen(sessionId, price, effectiveAt, cutoff);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        record = _entryToRecord(entries[0], BASE_CHAIN, salt, 0);
    }

    function _submitClose(
        uint64 sessionId,
        int256 price,
        uint256 effectiveAt,
        uint256 cutoff,
        bytes32 salt
    ) internal returns (IReactive.LogRecord memory record, bytes32 digest) {
        return _submitCloseWithReason(
            sessionId, price, effectiveAt, cutoff, AfterhoursTypes.CLOSE_SCHEDULED, salt
        );
    }

    function _submitCloseWithReason(
        uint64 sessionId,
        int256 price,
        uint256 effectiveAt,
        uint256 cutoff,
        uint8 closeReason,
        bytes32 salt
    ) internal returns (IReactive.LogRecord memory record, bytes32 digest) {
        vm.chainId(BASE_CHAIN);
        vm.warp(effectiveAt);
        vm.recordLogs();
        digest = origin.submitClose(sessionId, price, effectiveAt, cutoff, closeReason);
        Vm.Log[] memory entries = vm.getRecordedLogs();
        record = _entryToRecord(entries[0], BASE_CHAIN, salt, 0);
    }

    function _entryToRecord(
        Vm.Log memory entry,
        uint256 chainId_,
        bytes32 salt,
        uint256 logIndex_
    ) internal view returns (IReactive.LogRecord memory record) {
        require(entry.topics.length == 4, "origin SessionAction initially topics");
        record = IReactive.LogRecord({
            chainId: chainId_,
            contractAddress: entry.emitter,
            topic0: uint256(entry.topics[0]),
            topic1: uint256(entry.topics[1]),
            topic2: uint256(entry.topics[2]),
            topic3: uint256(entry.topics[3]),
            data: entry.data,
            blockNumber: block.number,
            opCode: 4,
            blockHash: uint256(keccak256(abi.encode("afterhours-local-block", salt))),
            txHash: uint256(keccak256(abi.encode("afterhours-local-tx", salt))),
            logIndex: logIndex_
        });
    }

    function _feed(IReactive.LogRecord memory record) internal {
        uint256 gasBefore = gasleft();
        vm.chainId(REACTIVE_CHAIN);
        vm.prank(SYSTEM);
        coordinator.react(record);
        uint256 used = gasBefore - gasleft();
        _reactSeq++;
        if (record.chainId == BASE_CHAIN) {
            _budgetMarker("origin", used);
        } else if (record.chainId == DEST_CHAIN) {
            _budgetMarker("destination-acknowledgement", used);
        } else {
            _budgetMarker("reverted-or-reordered-evidence", used);
        }
        assertLe(used, REACTIVE_TX_GAS_CAP, "reactive react() exceeds 900k execution cap");
    }


    function _budgetMarker(string memory source, uint256 used) internal {
        if (!_markersEnabled) return;
        _mark(
            "BUDGET",
            string.concat(
                '{"scenario":"',
                _activeScenario,
                '","operation":"SessionContinuityReactive.react","source":"',
                source,
                '","ordinal":"',
                vm.toString(_reactSeq),
                '","gasUsed":"',
                vm.toString(used),
                '","executionCap":"',
                vm.toString(REACTIVE_TX_GAS_CAP),
                '","withinCap":',
                _jsonBool(used <= REACTIVE_TX_GAS_CAP),
                ',"provenance":"AUTHORIZED_FIXTURE"}'
            )
        );
    }

    function _deliverOpen(bytes32 transition, bytes32 salt)
        internal
        returns (IReactive.LogRecord memory ack)
    {
        bytes memory body = coordinator.callbackPayload(transition);
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        vm.prank(CALLBACK_PROXY);
        book.onOpen(address(coordinator), body);
        ack = _captureAck(salt);
    }

    function _deliverClose(bytes32 transition, bytes32 salt)
        internal
        returns (IReactive.LogRecord memory ack)
    {
        bytes memory body = coordinator.callbackPayload(transition);
        vm.chainId(DEST_CHAIN);
        vm.recordLogs();
        vm.prank(CALLBACK_PROXY);
        book.onClose(address(coordinator), body);
        ack = _captureAck(salt);
    }

    function _captureAck(bytes32 salt) internal view returns (IReactive.LogRecord memory record) {
        Vm.Log[] memory logs_ = vm.getRecordedLogs();
        for (uint256 i; i < logs_.length; ++i) {
            Vm.Log memory entry = logs_[i];
            if (entry.emitter == address(book) && entry.topics.length == 4) {
                if (entry.topics[0] != AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC) continue;
                return IReactive.LogRecord({
                    chainId: DEST_CHAIN,
                    contractAddress: address(book),
                    topic0: uint256(entry.topics[0]),
                    topic1: uint256(entry.topics[1]),
                    topic2: uint256(entry.topics[2]),
                    topic3: uint256(entry.topics[3]),
                    data: entry.data,
                    blockNumber: block.number,
                    opCode: 4,
                    blockHash: uint256(keccak256(abi.encode("afterhours-local-ack-block", salt))),
                    txHash: uint256(keccak256(abi.encode("afterhours-local-ack-tx", salt))),
                    logIndex: i
                });
            }
        }
        revert("canonical acknowledgement missing");
    }

    function _expectRevert(
        address target,
        bytes memory callData,
        bytes4 expectedSelector,
        string memory expression
    ) internal returns (bytes4 observedSelector) {
        (bool ok, bytes memory returndata) = target.call(callData);
        _assertJson(
            string.concat(expression, ".reverted"),
            "true",
            _jsonBool(!ok),
            !ok
        );
        assertTrue(!ok, string.concat(expression, ".reverted"));
        observedSelector = bytes4(0);
        if (returndata.length >= 4) {
            assembly {
                observedSelector := mload(add(returndata, 0x20))
            }
        }
        _assertEq(
            string.concat(expression, ".selector"),
            uint256(uint32(expectedSelector)),
            uint256(uint32(observedSelector))
        );
    }

    function _conflictingCloseRecord(
        uint64 sessionId,
        uint64 roundId,
        int256 price,
        int256 basis,
        uint256 effectiveAt,
        uint256 cutoff,
        bytes32 parentDigest
    ) internal view returns (IReactive.LogRecord memory record) {
        AfterhoursTypes.Payload memory payload = AfterhoursTypes.Payload({
            instrumentKey: instrumentKey,
            sessionId: sessionId,
            roundId: roundId,
            actionKind: AfterhoursTypes.ACTION_CLOSE,
            price: price,
            basis: basis,
            effectiveAt: effectiveAt,
            orderCutoff: cutoff,
            closeReason: AfterhoursTypes.CLOSE_SCHEDULED
        });
        bytes32 digest = AfterhoursTypes.recordDigest(BASE_CHAIN, address(origin), payload, parentDigest);
        bytes32 evidence = keccak256(abi.encode("afterhours-conflict-evidence", digest));
        record = IReactive.LogRecord({
            chainId: BASE_CHAIN,
            contractAddress: address(origin),
            topic0: uint256(origin.SESSION_ACTION_TOPIC()),
            topic1: uint256(instrumentKey),
            topic2: uint256(sessionId),
            topic3: AfterhoursTypes.ACTION_CLOSE,
            data: abi.encode(
                roundId,
                price,
                basis,
                effectiveAt,
                cutoff,
                AfterhoursTypes.CLOSE_SCHEDULED,
                digest,
                evidence,
                parentDigest
            ),
            blockNumber: block.number,
            opCode: 4,
            blockHash: uint256(keccak256(abi.encode("afterhours-conflict-block", digest))),
            txHash: uint256(keccak256(abi.encode("afterhours-conflict-tx", digest))),
            logIndex: 0
        });
    }

    // ---------------------------------------------------------------------
    // Shared canonical session operations
    // ---------------------------------------------------------------------

    function _activateSessionOne(int256 price)
        internal
        returns (bytes32 openKey, IReactive.LogRecord memory openRecord, bytes32 openProof)
    {
        SnapBoundary memory before = _capture();
        (openRecord, openProof) = _submitOpen(1, price, T0, CUTOFF_1, keccak256("afterhours-open-1"));
        _step(
            SEL_ORIGIN_OPEN,
            "commit authorized session 1 open record",
            "observed",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );

        before = _capture();
        _feed(openRecord);
        openKey = coordinator.openForSession(1);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(openKey);
        _step(
            SEL_REACT,
            "feed session 1 open evidence; request open callback",
            "requested",
            openKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );

        before = _capture();
        IReactive.LogRecord memory ack = _deliverOpen(openKey, keccak256("afterhours-open-1-ack"));
        _step(
            SEL_BOOK_ON_OPEN,
            "deliver open callback to destination",
            "acknowledged",
            openKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertTrue("session1.opened.active", book.phase() == AfterhoursTypes.Phase.ACTIVE);
        _assertEq("session1.opened.sessionId", 1, book.currentSession());
        _assertEq("session1.opened.roundId", 1, book.currentRound());
        _assertEq("session1.opened.entryBasis", uint256(price), book.entryBasis());

        before = _capture();
        _feed(ack);
        _step(
            SEL_REACT,
            "journal open acknowledgement with provenance",
            "reconciled",
            openKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertEq("session1.opened.acknowledgedOpenCount", 1, coordinator.acknowledgedOpenCount());
        _assertConservation("session1.opened");
    }

    function _pairSessionOne() internal returns (bytes32 longOrderDigest, bytes32 shortOrderDigest) {
        SnapBoundary memory before = _capture();
        longOrderDigest = _submitOrder(true, 101, int256(book.entryBasis()));
        _step(
            SEL_BOOK_SUBMIT_ORDER,
            "submit long side order for current pair round",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        before = _capture();
        shortOrderDigest = _submitOrder(false, 102, int256(book.entryBasis()));
        _step(
            SEL_BOOK_SUBMIT_ORDER,
            "submit opposite short order; complete matched pair",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        _assertTrue("session1.pair.complete", book.paired(AfterhoursTypes.orderSlot(1, 1)));
        _assertConservation("session1.pair");
    }

    function _requestCloseOne(int256 closePrice, bytes32 salt)
        internal
        returns (bytes32 closeKey, IReactive.LogRecord memory closeRecord, bytes32 closeProof)
    {
        SnapBoundary memory before = _capture();
        (closeRecord, closeProof) = _submitClose(1, closePrice, CUTOFF_1, CUTOFF_1, salt);
        _step(
            SEL_ORIGIN_CLOSE,
            "commit authorized scheduled close record at order cutoff",
            "observed",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );

        before = _capture();
        _feed(closeRecord);
        closeKey = coordinator.closeForSession(1);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(closeKey);
        _step(
            SEL_REACT,
            "feed close evidence to coordinator; request close callback",
            "requested",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
    }

    function _deliverPairedClose(
        string memory label,
        bytes32 closeKey,
        int256 closePrice,
        bytes32 salt
    ) internal returns (IReactive.LogRecord memory ack) {
        uint256 longBefore = book.longClaim();
        uint256 shortBefore = book.shortClaim();
        uint256 entry = book.entryBasis();
        uint256 feeBefore = book.feeClaim();
        uint256 escrowBefore = book.accountedEscrow();
        SnapBoundary memory before = _capture();
        ack = _deliverClose(closeKey, salt);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(closeKey);
        _step(
            SEL_BOOK_ON_CLOSE,
            "deliver close callback; atomically settle pair",
            "acknowledged",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertCloseArithmetic(label, longBefore, shortBefore, entry, closePrice, feeBefore, escrowBefore);
        _assertConservation(string.concat(label, ".settled"));
    }

    function _feedCloseAck(bytes32 closeKey, IReactive.LogRecord memory ack, string memory label)
        internal
    {
        SnapBoundary memory before = _capture();
        _feed(ack);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(closeKey);
        _step(
            SEL_REACT,
            "journal destination close acknowledgement",
            "reconciled",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertEq(string.concat(label, ".acknowledgedCloseCount"), 1, coordinator.acknowledgedCloseCount());
    }


    function _order(bool longSide, uint256 nonce) internal view returns (AfterhoursTypes.Order memory o) {
        o.chainId = DEST_CHAIN;
        o.book = address(book);
        o.party = longSide ? longParty : shortParty;
        o.instrumentKey = instrumentKey;
        o.sessionId = book.currentSession();
        o.roundId = book.currentRound();
        o.size = int256(POSITION);
        o.side = longSide ? AfterhoursTypes.SIDE_LONG : AfterhoursTypes.SIDE_SHORT;
        o.limitPrice = int256(book.entryBasis());
        o.nonce = nonce;
        o.expiry = book.orderCutoff();
    }

    function _orderSignature(AfterhoursTypes.Order memory o, bool longSide)
        internal
        returns (bytes memory signature)
    {
        bytes32 digest = book.hashOrder(o);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(longSide ? PK_LONG : PK_SHORT, digest);
        signature = abi.encodePacked(r, s, v);
    }

    function _submitOrder(bool longSide, uint256 nonce, int256 limitPrice)
        internal
        returns (bytes32 orderDigest)
    {
        vm.chainId(DEST_CHAIN);
        AfterhoursTypes.Order memory o = _order(longSide, nonce);
        o.limitPrice = limitPrice;
        bytes memory signature = _orderSignature(o, longSide);
        vm.prank(o.party);
        orderDigest = book.submitOrder(o, signature);
    }

    function _rand(uint256 domain) internal returns (uint256) {
        _randSeq++;
        return uint256(keccak256(abi.encode("AFTERHOURS_BOUNDED_RANDOM", _seed, _randSeq, domain)));
    }

    function _randomWithdrawExcess(address party, bool longSide) internal {
        if (book.outstandingDeficit() != 0 || book.phase() != AfterhoursTypes.Phase.CLOSED) return;
        uint256 claim = longSide ? book.longClaim() : book.shortClaim();
        if (claim <= MIN_SESSION_MARGIN) return;
        uint256 excess = claim - MIN_SESSION_MARGIN;
        uint256 quantum = _rand(3) % ((excess / 1e18) + 1);
        uint256 amount = quantum * 1e18;
        if (amount == 0) return;
        SnapBoundary memory before = _capture();
        vm.prank(party);
        book.withdrawMargin(amount);
        _step(
            SEL_BOOK_WITHDRAW,
            longSide ? "bounded random long excess withdrawal" : "bounded random short excess withdrawal",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
    }

    function _randomTopUp(bool longSide) internal {
        uint256 claim = longSide ? book.longClaim() : book.shortClaim();
        if (claim >= MIN_SESSION_MARGIN) return;
        uint256 amount = MIN_SESSION_MARGIN - claim;
        SnapBoundary memory before = _capture();
        book.depositMarginFor(longSide ? longParty : shortParty, amount);
        _step(
            SEL_BOOK_DEPOSIT_FOR,
            longSide ? "bounded random long margin top-up" : "bounded random short margin top-up",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
    }

    function _submitAndFeedSecondOpen(
        int256 price,
        uint256 openTime,
        uint256 cutoff,
        bytes32 salt
    ) internal returns (bytes32 openKey, IReactive.LogRecord memory openRecord) {
        SnapBoundary memory before = _capture();
        bytes32 proof;
        (openRecord, proof) = _submitOpen(2, price, openTime, cutoff, salt);
        _step(
            SEL_ORIGIN_OPEN,
            "commit authorized session 2 open record before its acknowledgement turn",
            "observed",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        before = _capture();
        _feed(openRecord);
        openKey = coordinator.openForSession(2);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(openKey);
        _step(
            SEL_REACT,
            journal.requested ? "feed second open evidence and request stored callback" : "hold early second open without callback",
            journal.requested ? "requested" : "observed",
            openKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
    }

    function _journalOpenAck(bytes32 openKey, IReactive.LogRecord memory ack, string memory label)
        internal
    {
        SnapBoundary memory before = _capture();
        _feed(ack);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(openKey);
        _step(
            SEL_REACT,
            "journal second open acknowledgement",
            "reconciled",
            openKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertTrue(string.concat(label, ".journalAcknowledged"), journal.acknowledged);
        _assertConservation(label);
    }

    function testGoldenSettlement() public {
        _begin(
            "golden-settlement",
            "Golden pair settlement and conserved recovery",
            "Canonical session one opens at 100 with two opposing orders, closes at 205 at the scheduled cutoff, conserves the deficit through atomic settlement, then covers and withdraws exactly.",
            "testGoldenSettlement"
        );
        _markInitial();
        _activateSessionOne(100e18);
        _pairSessionOne();
        (bytes32 closeKey, , ) = _requestCloseOne(205e18, keccak256("golden-close-evidence"));
        IReactive.LogRecord memory closeAck =
            _deliverPairedClose("golden", closeKey, 205e18, keccak256("golden-close-ack"));
        _assertEq("golden.longClaim", 205e18, book.longClaim());
        _assertEq("golden.shortClaim", 0, book.shortClaim());
        _assertEq("golden.feeClaim", 0, book.feeClaim());
        _assertEq("golden.accountedEscrow", 200e18, book.accountedEscrow());
        _assertEq("golden.deficit", 5e18, book.outstandingDeficit());
        _assertTrue("golden.insolventPhase", book.phase() == AfterhoursTypes.Phase.PAUSED_INSOLVENT);
        _assertFalse("golden.withdrawReturnClaimCreditedToShort", book.shortClaim() != 0);

        SnapBoundary memory before = _capture();
        vm.prank(longParty);
        _expectRevert(
            address(book),
            abi.encodeWithSelector(SEL_BOOK_WITHDRAW, uint256(1)),
            SessionBook.OutstandingDeficit.selector,
            "golden.withdrawDuringDeficit"
        );
        _step(
            SEL_BOOK_WITHDRAW,
            "reject withdrawal while deficit remains",
            "unresolved",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        _feedCloseAck(closeKey, closeAck, "golden.closeAckFeed");
        _assertAcknowledgement("golden.closeAck", closeAck, 1, 2, false, 205e18, 0, 0, 200e18, 5e18);

        uint256 payerBefore = usd.balanceOf(address(this));
        before = _capture();
        book.coverDeficit(2e18);
        _step(
            SEL_BOOK_COVER,
            "third-party cover of first two deficit units",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        _assertEq("golden.partialCover.payerDelta", payerBefore - usd.balanceOf(address(this)), 2e18);
        _assertEq("golden.partialCover.deficit", 3e18, book.outstandingDeficit());
        _assertEq("golden.partialCover.escrow", 202e18, book.accountedEscrow());
        _assertEq("golden.partialCover.longClaim", 205e18, book.longClaim());
        _assertEq("golden.partialCover.shortClaim", 0, book.shortClaim());
        _assertConservation("golden.partialCover");

        before = _capture();
        _expectRevert(
            address(book),
            abi.encodeWithSelector(SEL_BOOK_COVER, 4e18),
            SessionBook.ExcessCoverage.selector,
            "golden.overCoverage"
        );
        _step(
            SEL_BOOK_COVER,
            "reject over-coverage rather than mint a payer claim",
            "unresolved",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );

        before = _capture();
        book.coverDeficit(3e18);
        _step(
            SEL_BOOK_COVER,
            "complete coverage without changing either party claim",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        _assertEq("golden.covered.deficit", 0, book.outstandingDeficit());
        _assertEq("golden.covered.escrow", 205e18, book.accountedEscrow());
        _assertEq("golden.covered.longClaim", 205e18, book.longClaim());
        _assertEq("golden.covered.shortClaim", 0, book.shortClaim());
        _assertTrue("golden.covered.solventPhase", book.phase() == AfterhoursTypes.Phase.CLOSED);
        _assertConservation("golden.covered");

        before = _capture();
        vm.prank(longParty);
        book.withdrawMargin(205e18);
        _step(
            SEL_BOOK_WITHDRAW,
            "withdraw settled long claim in closed state",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        _assertEq("golden.withdraw.longClaim", 0, book.longClaim());
        _assertEq("golden.withdraw.escrow", 0, book.accountedEscrow());
        _assertEq("golden.withdraw.tokenBacking", 0, usd.balanceOf(address(book)));
        _assertConservation("golden.withdraw");
        _markFinal();
        _done();
    }

    function testEarlyOpen() public {
        _begin(
            "early-open",
            "Early open evidence waits for the close acknowledgement",
            "Second-session evidence arrives after a close request but before its destination acknowledgement. The coordinator stores it without a callback, re-fed evidence cannot advance it, and one open callback issues only after close acknowledgement.",
            "testEarlyOpen"
        );
        _markInitial();
        _activateSessionOne(100e18);
        _pairSessionOne();
        (bytes32 closeKey, , ) = _requestCloseOne(100e18, keccak256("early-close-1"));
        (bytes32 openTwoKey, IReactive.LogRecord memory earlyOpenRecord) =
            _submitAndFeedSecondOpen(100e18, OPEN_2, CUTOFF_2, keccak256("early-open-2"));
        SessionContinuityReactive.Journal memory pending = coordinator.journalOf(openTwoKey);
        _assertEq("early-open.callbackCount.beforeCloseAck", 2, system.callbackCount());
        _assertFalse("early-open.storedNotRequested", pending.requested);
        _assertEq("early-open.pendingDepth", coordinator.pendingOpenCount(), 1);
        _assertFalse("early-open.bookAdvanced", book.currentSession() == 2);
        _assertTrue(
            "early-open.noCallbackDelivery",
            pending.callbackRequests == 0 && !pending.acknowledged
                && book.currentSession() == 1 && book.currentRound() == 1
        );

        SnapBoundary memory before = _capture();
        _feed(earlyOpenRecord);
        _step(
            SEL_REACT,
            "duplicate early open evidence is evidence-replayed only",
            "observed",
            openTwoKey,
            pending.digest,
            0,
            before
        );
        _assertEq("early-open.callbackCount.afterDuplicate", 2, system.callbackCount());
        _assertEq("early-open.callbackRequests.afterDuplicate", coordinator.journalOf(openTwoKey).callbackRequests, 0);
        _assertEq("early-open.pendingDepth.afterDuplicate", coordinator.pendingOpenCount(), 1);

        IReactive.LogRecord memory closeAck =
            _deliverPairedClose("early", closeKey, 100e18, keccak256("early-close-ack"));
        _feedCloseAck(closeKey, closeAck, "early.closeAckFeed");
        pending = coordinator.journalOf(openTwoKey);
        _assertTrue("early-open.requestedAfterCloseAck", pending.requested);
        _assertEq("early-open.callbackRequestsAfterCloseAck", 1, pending.callbackRequests);
        _assertEq("early-open.callbackCountAfterCloseAck", 3, system.callbackCount());
        _assertEq("early-open.pendingDepth.afterCloseAck", 0, coordinator.pendingOpenCount());
        _assertTrue("early-open.callbackQueryableAfterCloseAck", coordinator.callbackPayload(openTwoKey).length > 0);

        before = _capture();
        IReactive.LogRecord memory secondOpenAck = _deliverOpen(openTwoKey, keccak256("early-open-2-ack"));
        _step(
            SEL_BOOK_ON_OPEN,
            "deliver the exactly-one post-acknowledgement open callback",
            "acknowledged",
            openTwoKey,
            pending.digest,
            int256(uint256(pending.callbackRequests)),
            before
        );
        _assertEq("early-open.book.session", 2, book.currentSession());
        _assertEq("early-open.book.round", 3, book.currentRound());
        _assertEq("early-open.book.basis", 100e18, book.entryBasis());
        _assertTrue("early-open.book.active", book.phase() == AfterhoursTypes.Phase.ACTIVE);
        _journalOpenAck(openTwoKey, secondOpenAck, "early-open.reopen.ack");
        _assertEq("early-open.acknowledgedOpenCount", 2, coordinator.acknowledgedOpenCount());
        _assertConservation("early-open.final");
        _markFinal();
        _done();
    }


    function testScheduledHalfPair() public {
        _begin(
            "scheduled-half-pair",
            "Scheduled cutoff with a half-pair",
            "Only the long side submitted. Replayed close evidence, an invalid callback sender, and a retried stored callback cannot create a short position or PnL transfer. Cutoff freezes stale orders and records the unmatched recoverable long.",
            "testScheduledHalfPair"
        );
        _markInitial();
        _activateSessionOne(100e18);
        SnapBoundary memory before = _capture();
        bytes32 halfLongDigest = _submitOrder(true, 201, 100e18);
        _step(
            SEL_BOOK_SUBMIT_ORDER,
            "submit only the long side of the scheduled pair",
            "requested",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        (
            bool halfLongExists,
            bool halfLongTombstoned,
            address halfLongParty,
            uint8 halfLongSide,
            ,
            ,
            ,
            ,
            ,
        ) = book.orderRecords(halfLongDigest);
        _assertTrue("half.long.isLong", halfLongExists && halfLongParty == longParty && halfLongSide == AfterhoursTypes.SIDE_LONG);
        _assertFalse("half.partyPairIncomplete", book.paired(AfterhoursTypes.orderSlot(1, 1)));
        _assertEq("half.unmatchedLongBeforeClose", 0, book.unmatchedRecoverable(AfterhoursTypes.orderSlot(1, 1), longParty));

        (bytes32 closeKey, IReactive.LogRecord memory closeRecord, ) =
            _requestCloseOne(200e18, keccak256("half-close-1"));
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(closeKey);
        _assertEq("half.evidence.callbackCount", 2, system.callbackCount());

        before = _capture();
        _feed(closeRecord);
        _step(
            SEL_REACT,
            "reordered duplicate close evidence cannot request a second close",
            "replayed",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertEq("half.duplicate.callbackCount", 2, system.callbackCount());

        before = _capture();
        bytes memory callbackBody = coordinator.callbackPayload(closeKey);
        _expectRevert(
            address(book),
            abi.encodeWithSelector(SEL_BOOK_ON_CLOSE, address(coordinator), callbackBody),
            SessionBook.NotCallbackProxy.selector,
            "half.invalidCallbackSender.selector"
        );
        _step(
            SEL_BOOK_ON_CLOSE,
            "invalid callback sender rejected before settlement",
            "unresolved",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertEq("half.invalidSender.claimsUntouched", 100e18, book.longClaim());

        before = _capture();
        coordinator.retryCallback(closeKey);
        journal = coordinator.journalOf(closeKey);
        _step(
            SEL_COORD_RETRY,
            "retry the stored close callback without changing its economics",
            "requested",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertEq("half.retry.callbackRequests", 2, journal.callbackRequests);
        _assertEq("half.retry.callbackCount", 3, system.callbackCount());

        bytes32 slot = AfterhoursTypes.orderSlot(1, 1);
        vm.warp(GAP_CLOSE_AT);
        before = _capture();
        book.freezeCutoff();
        _step(
            SEL_BOOK_FREEZE,
            "freeze unmatched side and equal remaining deposits at cutoff",
            "reconciled",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );
        _assertEq("half.freeze.longClaim", 100e18, book.longClaim());
        _assertEq("half.freeze.shortClaim", 100e18, book.shortClaim());

        before = _capture();
        IReactive.LogRecord memory closeAck = _deliverClose(closeKey, keccak256("half-close-ack"));
        journal = coordinator.journalOf(closeKey);
        _step(
            SEL_BOOK_ON_CLOSE,
            "close the unpaired round with no PnL transfer",
            "acknowledged",
            closeKey,
            journal.digest,
            int256(uint256(journal.callbackRequests)),
            before
        );
        _assertEq("half.noPnL.longClaim", 100e18, book.longClaim());
        _assertEq("half.noPnL.shortClaim", 100e18, book.shortClaim());
        _assertEq("half.fee.feeClaim", 0, book.feeClaim());
        _assertEq("half.noPnL.escrow", 200e18, book.accountedEscrow());
        _assertEq("half.noPnL.deficit", 0, book.outstandingDeficit());
        _assertEq("half.tokenBacking", 200e18, usd.balanceOf(address(book)));
        _assertTrue("half.unmatched.isLong", halfLongParty == longParty && halfLongSide == AfterhoursTypes.SIDE_LONG);
        _assertEq("half.unmatched.margin", 100e18, book.unmatchedRecoverable(slot, longParty));
        _assertFalse("half.pairStillIncomplete", book.paired(slot));
        _assertTrue("half.phase.closed", book.phase() == AfterhoursTypes.Phase.CLOSED);
        _assertConservation("half.noPnL");

        before = _capture();
        AfterhoursTypes.Order memory staleLong = _order(true, 202);
        bytes memory staleSignature = _orderSignature(staleLong, true);
        vm.prank(longParty);
        _expectRevert(
            address(book),
            abi.encodeWithSelector(SEL_BOOK_SUBMIT_ORDER, staleLong, staleSignature),
            SessionBook.OrderNotActive.selector,
            "half.staleAtCutoff.selector"
        );
        _step(
            SEL_BOOK_SUBMIT_ORDER,
            "late order at cutoff cannot increase the recoverable side",
            "unresolved",
            bytes32(0),
            bytes32(0),
            -1,
            before
        );

        _assertEq("half.freeze.unmatchedLongMargin", 100e18, book.unmatchedRecoverable(slot, longParty));
        (, halfLongTombstoned, , , , , , , , ) = book.orderRecords(halfLongDigest);
        _assertTrue("half.freeze.tombstone", halfLongTombstoned);
        _assertFalse("half.freeze.slotPaired", book.paired(slot));
        _assertConservation("half.freeze");

        _feedCloseAck(closeKey, closeAck, "half.closeAckFeed");
        _markFinal();
        _done();
    }

    function _logPayload(IReactive.LogRecord memory record)
        internal
        pure
        returns (AfterhoursTypes.Payload memory p, bytes32 parentDigest)
    {
        bytes32 recordDigest;
        bytes32 evidenceKey;
        (
            p.roundId,
            p.price,
            p.basis,
            p.effectiveAt,
            p.orderCutoff,
            p.closeReason,
            recordDigest,
            evidenceKey,
            parentDigest
        ) = abi.decode(record.data, (uint64, int256, int256, uint256, uint256, uint8, bytes32, bytes32, bytes32));
        p.instrumentKey = bytes32(record.topic1);
        p.sessionId = uint64(record.topic2);
        p.actionKind = uint8(record.topic3);
    }

    function _conflictingClose(
        IReactive.LogRecord memory closeRecord,
        int256 conflictingPrice,
        bytes32 salt
    ) internal pure returns (IReactive.LogRecord memory c) {
        c = closeRecord;
        (AfterhoursTypes.Payload memory p, bytes32 parentDigest) = _logPayload(closeRecord);
        p.price = conflictingPrice;
        bytes32 recordDigest = AfterhoursTypes.recordDigest(c.chainId, c.contractAddress, p, parentDigest);
        bytes32 evidenceKey = _syntheticEvidence(recordDigest, salt);
        c.blockHash = uint256(keccak256(abi.encode("afterhours-conflicting-block", salt)));
        c.txHash = uint256(keccak256(abi.encode("afterhours-conflicting-tx", salt)));
        c.logIndex = closeRecord.logIndex + 1;
        c.data = abi.encode(
            p.roundId,
            p.price,
            p.basis,
            p.effectiveAt,
            p.orderCutoff,
            p.closeReason,
            recordDigest,
            evidenceKey,
            parentDigest
        );
    }

    function _syntheticEvidence(bytes32 digest, bytes32 extra) internal pure returns (bytes32) {
        return keccak256(abi.encode("afterhours-conflicting-evidence", digest, extra));
    }

    function _payloadDigestForLog(IReactive.LogRecord memory record) internal view returns (bytes32) {
        (AfterhoursTypes.Payload memory p, ) = _logPayload(record);
        return AfterhoursTypes.payloadDigest(DEST_CHAIN, address(book), address(coordinator), p);
    }

    function testConflictingClose() public {
        _begin(
            "conflicting-close",
            "Every conflict stays disputed until explicit recovery",
            "After normal close settlement, another same-action close record with a different valid record digest, price and evidence identity is checked by the coordinator. It keeps the close disputed and prevents the deferred second open from requesting a callback.",
            "testConflictingClose"
        );
        _markInitial();
        _activateSessionOne(100e18);
        _pairSessionOne();
        (bytes32 closeKey, IReactive.LogRecord memory closeRecord, ) =
            _requestCloseOne(100e18, keccak256("conflict-base-close"));
        IReactive.LogRecord memory closeAck =
            _deliverPairedClose("conflict.base", closeKey, 100e18, keccak256("conflict-base-close-ack"));
        _feedCloseAck(closeKey, closeAck, "conflict.baseAckFeed");

        SessionContinuityReactive.Journal memory closeJournal = coordinator.journalOf(closeKey);
        SnapBoundary memory before = _capture();
        IReactive.LogRecord memory conflictOne =
            _conflictingClose(closeRecord, 250e18, keccak256("conflict-one"));
        _feed(conflictOne);
        bytes32 conflictKeyOne = _payloadDigestForLog(conflictOne);
        _step(
            SEL_REACT,
            "feed conflicting close identity with 250 price and distinct evidence",
            "disputed",
            closeKey,
            conflictKeyOne,
            int256(uint256(closeJournal.callbackRequests)),
            before
        );
        SessionContinuityReactive.Journal memory disputed = coordinator.journalOf(closeKey);
        _assertTrue("conflict.close.conflicted", disputed.conflicted);
        _assertTrue("conflict.close.acknowledgementRetainedNotOverwritten", disputed.acknowledged);
        _assertEq("conflict.close.status", uint256(SessionContinuityReactive.JournalStatus.DISPUTED), uint256(disputed.status));
        _assertEq("conflict.close.callbackRequestsUnchanged", closeJournal.callbackRequests, disputed.callbackRequests);
        _assertConservation("conflict.afterFirst");

        (bytes32 openTwoKey, ) =
            _submitAndFeedSecondOpen(100e18, OPEN_2, CUTOFF_2, keccak256("conflict-open-2"));
        _assertFalse("conflict.open.noCallbackDelivery", coordinator.journalOf(openTwoKey).requested);
        _assertEq("conflict.open.pendingDepth", 1, coordinator.pendingOpenCount());
        _assertFalse("conflict.open.neverAdvanced", book.currentSession() == 2);
        _assertEq("conflict.open.callbackRequests", 0, coordinator.journalOf(openTwoKey).callbackRequests);

        for (uint8 i = 1; i <= 7; i++) {
            before = _capture();
            _expectRevert(
                address(coordinator),
                abi.encodeWithSelector(SEL_COORD_RETRY, closeKey),
                SessionContinuityReactive.NotRetryable.selector,
                string.concat("conflict.retryBlocked.", vm.toString(i))
            );
            _step(
                SEL_COORD_RETRY,
                "acknowledged conflicting close remains non-retryable and disputed",
                "disputed",
                closeKey,
                disputed.digest,
                int256(uint256(disputed.callbackRequests)),
                before
            );
        }
        _assertEq("conflict.retry.callbackRequestsUnchanged", 1, coordinator.journalOf(closeKey).callbackRequests);
        _assertTrue("conflict.retry.stillConflicted", coordinator.journalOf(closeKey).conflicted);
        _assertEq("conflict.retry.closeClaim", 100e18, book.longClaim());
        _assertEq("conflict.retry.escrow", 200e18, book.accountedEscrow());
        _assertEq("conflict.callbackCount", 2, system.callbackCount());
        _assertEq("conflict.book.session", 1, book.currentSession());
        _assertEq("conflict.book.round", 2, book.currentRound());
        _assertConservation("conflict.final");
        _markFinal();
        _done();
    }

    function testUnderMarginedReopen() public {
        _begin("under-margined-reopen", "Margin blocks reopen and failed callbacks emit no acknowledgement", "Both parties withdraw above the legal maximum so only 49 remains each. The second-open callback is authorized but reverts with InsufficientMargin. Re-feeding close acknowledgement does not bypass the gate. Exact one-unit top-ups restore readiness.", "testUnderMarginedReopen");
        _markInitial();
        _activateSessionOne(100e18);
        _pairSessionOne();
        (bytes32 closeKey, , ) = _requestCloseOne(100e18, keccak256("under-close-1"));
        IReactive.LogRecord memory closeAck = _deliverPairedClose("under", closeKey, 100e18, keccak256("under-close-1-ack"));
        _feedCloseAck(closeKey, closeAck, "under.closeAckFeed");
        SnapBoundary memory before = _capture();
        uint256 longTokensBefore = usd.balanceOf(longParty);
        vm.prank(longParty);
        book.withdrawMargin(51e18);
        _step(SEL_BOOK_WITHDRAW, "long withdraws exactly excess-plus-one", "reconciled", bytes32(0), bytes32(0), -1, before);
        before = _capture();
        uint256 shortTokensBefore = usd.balanceOf(shortParty);
        vm.prank(shortParty);
        book.withdrawMargin(51e18);
        _step(SEL_BOOK_WITHDRAW, "short withdraws exactly excess-plus-one", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertEq("under.withdraw.longTokenDelta", 51e18, usd.balanceOf(longParty) - longTokensBefore);
        _assertEq("under.withdraw.shortTokenDelta", 51e18, usd.balanceOf(shortParty) - shortTokensBefore);
        _assertEq("under.withdraw.escrow", 98e18, book.accountedEscrow());
        _assertEq("under.withdraw.longRemaining", 49e18, book.longClaim());
        _assertEq("under.withdraw.shortRemaining", 49e18, book.shortClaim());
        _assertConservation("under.withdraw");

        (bytes32 openTwoKey, ) = _submitAndFeedSecondOpen(100e18, OPEN_2, CUTOFF_2, keccak256("under-open-2"));
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(openTwoKey);
        bytes memory body = coordinator.callbackPayload(openTwoKey);
        bytes32 nextSlot = AfterhoursTypes.orderSlot(2, 3);
        before = _capture();
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY);
        _expectRevert(address(book), abi.encodeWithSelector(SEL_BOOK_ON_OPEN, address(coordinator), body), SessionBook.InsufficientMargin.selector, "under.firstFailedOpen.selector");
        _step(SEL_BOOK_ON_OPEN, "under-margined second-open callback reverts atomically", "unresolved", openTwoKey, journal.digest, 1, before);
        _assertEq("under.failedOpen.session", 1, book.currentSession());
        _assertEq("under.failedOpen.round", 2, book.currentRound());
        _assertEq("under.failedOpen.basis", 100e18, book.entryBasis());
        _assertEq("under.failedOpen.cutoff", CUTOFF_1, book.orderCutoff());
        _assertFalse("under.failedOpen.processed", book.processed(openTwoKey));
        _assertFalse("under.failedOpen.matchedPair", book.paired(nextSlot));

        vm.recordLogs();
        _feed(closeAck);
        Vm.Log[] memory duplicateAckLogs = vm.getRecordedLogs();
        _assertEq("under.retry.reordersNoNewCallback", 1, coordinator.journalOf(openTwoKey).callbackRequests);
        _assertEq("under.retry.pendingDepth", 0, coordinator.pendingOpenCount());
        _assertEq("under.retry.stillRequested", uint256(SessionContinuityReactive.JournalStatus.REQUESTED), uint256(coordinator.journalOf(openTwoKey).status));
        before = _capture();
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY);
        _expectRevert(address(book), abi.encodeWithSelector(SEL_BOOK_ON_OPEN, address(coordinator), body), SessionBook.InsufficientMargin.selector, "under.secondFailedOpen.selector");
        _step(SEL_BOOK_ON_OPEN, "repeated authorized callback fails without an acknowledgement event", "unresolved", openTwoKey, journal.digest, 1, before);
        uint256 emittedAcknowledgements;
        for (uint256 logIndex; logIndex < duplicateAckLogs.length; logIndex++) {
            if (
                duplicateAckLogs[logIndex].topics.length == 4 &&
                duplicateAckLogs[logIndex].emitter == address(book) &&
                duplicateAckLogs[logIndex].emitter == address(book) &&
                duplicateAckLogs[logIndex].topics[0] == AfterhoursTypes.ACKNOWLEDGEMENT_TOPIC
            ) emittedAcknowledgements++;
        }
        _assertEq("under.failedOpen.noAcknowledgementEvents", 0, emittedAcknowledgements);

        before = _capture();
        book.depositMarginFor(longParty, 1e18);
        _step(SEL_BOOK_DEPOSIT_FOR, "deposit one exact missing long unit", "reconciled", bytes32(0), bytes32(0), -1, before);
        before = _capture();
        book.depositMarginFor(shortParty, 1e18);
        _step(SEL_BOOK_DEPOSIT_FOR, "deposit one exact missing short unit", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertEq("under.deposits.long", 50e18, book.longClaim());
        _assertEq("under.deposits.short", 50e18, book.shortClaim());
        _assertEq("under.deposits.escrow", 100e18, book.accountedEscrow());
        _assertConservation("under.deposits");
        before = _capture();
        coordinator.retryCallback(openTwoKey);
        journal = coordinator.journalOf(openTwoKey);
        _step(SEL_COORD_RETRY, "explicit callback retry after real margin restoration", "requested", openTwoKey, journal.digest, int256(uint256(journal.callbackRequests)), before);
        _assertEq("under.retry.callbackRequests", 2, journal.callbackRequests);
        before = _capture();
        IReactive.LogRecord memory openAck = _deliverOpen(openTwoKey, keccak256("under-open-2-ack"));
        _step(SEL_BOOK_ON_OPEN, "same callback now succeeds after exact top-ups", "acknowledged", openTwoKey, journal.digest, int256(uint256(journal.callbackRequests)), before);
        _assertEq("under.reopened.session", 2, book.currentSession());
        _assertEq("under.reopened.round", 3, book.currentRound());
        _assertTrue("under.reopened.active", book.phase() == AfterhoursTypes.Phase.ACTIVE);
        _journalOpenAck(openTwoKey, openAck, "under.reopened.ack");
        _assertConservation("under.final");
        _markFinal();
        _done();
    }

    function testPartialCoverage() public {
        _begin("partial-coverage", "Partial coverage cannot restore reopening or withdrawable collateral", "A 100 to 205 close leaves long 205, short zero and deficit five. The winner cannot withdraw while a deficit remains. Covering three units reduces deficit but does not create payer claims or restore the deferred open. Full coverage enables withdrawal; exact short margin and an explicit owner resume then restore the next open.", "testPartialCoverage");
        _markInitial();
        _activateSessionOne(100e18);
        _pairSessionOne();
        (bytes32 closeKey, , ) = _requestCloseOne(205e18, keccak256("partial-close-1"));
        IReactive.LogRecord memory closeAck = _deliverPairedClose("partial", closeKey, 205e18, keccak256("partial-close-1-ack"));
        _feedCloseAck(closeKey, closeAck, "partial.closeAckFeed");
        _assertEq("partial.close.long", 205e18, book.longClaim());
        _assertEq("partial.close.short", 0, book.shortClaim());
        _assertEq("partial.close.deficit", 5e18, book.outstandingDeficit());
        _assertEq("partial.close.escrow", 200e18, book.accountedEscrow());
        SnapBoundary memory before = _capture();
        uint256 longTokensBefore = usd.balanceOf(longParty);
        vm.prank(longParty);
        _expectRevert(
            address(book),
            abi.encodeWithSelector(SEL_BOOK_WITHDRAW, uint256(156e18)),
            SessionBook.OutstandingDeficit.selector,
            "partial.withdrawDuringDeficit.selector"
        );
        _step(SEL_BOOK_WITHDRAW, "winning withdrawal is locked until the entire deficit is covered", "unresolved", bytes32(0), bytes32(0), -1, before);
        _assertEq("partial.withdrawDuringDeficit.long", 205e18, book.longClaim());
        _assertEq("partial.withdrawDuringDeficit.short", 0, book.shortClaim());
        _assertEq("partial.withdrawDuringDeficit.deficit", 5e18, book.outstandingDeficit());
        _assertEq("partial.withdrawDuringDeficit.escrow", 200e18, book.accountedEscrow());
        _assertEq("partial.withdrawDuringDeficit.noTokenTransfer", 0, longTokensBefore - usd.balanceOf(longParty));
        _assertConservation("partial.withdrawDuringDeficit");

        (bytes32 openTwoKey, ) = _submitAndFeedSecondOpen(205e18, OPEN_2, CUTOFF_2, keccak256("partial-open-2"));
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(openTwoKey);
        bytes memory body = coordinator.callbackPayload(openTwoKey);
        before = _capture();
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY);
        _expectRevert(address(book), abi.encodeWithSelector(SEL_BOOK_ON_OPEN, address(coordinator), body), SessionBook.InvalidPhase.selector, "partial.openDuringDeficit.selector");
        _step(SEL_BOOK_ON_OPEN, "withheld open callback remains blocked by deficit even if invoked", "unresolved", openTwoKey, journal.digest, 0, before);
        _assertFalse("partial.blocked.notProcessed", book.processed(openTwoKey));
        uint256 payerBefore = usd.balanceOf(address(this));
        before = _capture();
        book.coverDeficit(3e18);
        _step(SEL_BOOK_COVER, "cover three of five deficit units", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertEq("partial.coverThree.payer", 3e18, payerBefore - usd.balanceOf(address(this)));
        _assertEq("partial.coverThree.longUnchanged", 205e18, book.longClaim());
        _assertEq("partial.coverThree.shortUnchanged", 0, book.shortClaim());
        _assertEq("partial.coverThree.deficit", 2e18, book.outstandingDeficit());
        _assertEq("partial.coverThree.escrow", 203e18, book.accountedEscrow());
        _assertTrue("partial.coverThree.paused", book.phase() == AfterhoursTypes.Phase.PAUSED_INSOLVENT);
        _assertConservation("partial.coverThree");
        before = _capture();
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY);
        _expectRevert(address(book), abi.encodeWithSelector(SEL_BOOK_ON_OPEN, address(coordinator), body), SessionBook.InvalidPhase.selector, "partial.openAfterCoverage.selector");
        _step(SEL_BOOK_ON_OPEN, "partial coverage leaves the withheld callback blocked", "unresolved", openTwoKey, journal.digest, 0, before);
        before = _capture();
        book.coverDeficit(2e18);
        _step(SEL_BOOK_COVER, "cover the exact residual deficit", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertEq("partial.coverAll.deficit", 0, book.outstandingDeficit());
        _assertEq("partial.coverAll.long", 205e18, book.longClaim());
        _assertEq("partial.coverAll.short", 0, book.shortClaim());
        _assertEq("partial.coverAll.escrow", 205e18, book.accountedEscrow());
        _assertConservation("partial.coverAll");
        before = _capture();
        vm.prank(longParty);
        book.withdrawMargin(155e18);
        _step(SEL_BOOK_WITHDRAW, "withdraw excess long collateral only after exact full coverage", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertEq("partial.withdrawAfterCoverage.long", 50e18, book.longClaim());
        _assertEq("partial.withdrawAfterCoverage.escrow", 50e18, book.accountedEscrow());
        _assertConservation("partial.withdrawAfterCoverage");
        before = _capture();
        vm.chainId(DEST_CHAIN);
        vm.prank(CALLBACK_PROXY);
        _expectRevert(address(book), abi.encodeWithSelector(SEL_BOOK_ON_OPEN, address(coordinator), body), SessionBook.InsufficientMargin.selector, "partial.openAtZeroDeficit.selector");
        _step(SEL_BOOK_ON_OPEN, "zero deficit alone does not bypass under-margin checks", "unresolved", openTwoKey, journal.digest, 0, before);
        before = _capture();
        vm.recordLogs();
        book.depositMarginFor(shortParty, 50e18);
        Vm.Log[] memory readinessLogs = vm.getRecordedLogs();
        IReactive.LogRecord memory ready;
        for (uint256 i; i < readinessLogs.length; ++i) {
            if (readinessLogs[i].emitter == address(book) && readinessLogs[i].topics.length == 4
                && readinessLogs[i].topics[0] == AfterhoursTypes.ECONOMIC_READINESS_TOPIC)
                ready = _entryToRecord(readinessLogs[i], DEST_CHAIN, keccak256("partial-ready"), i);
        }
        _step(SEL_BOOK_DEPOSIT_FOR, "restore the missing short minimum without creating payer claims", "reconciled", bytes32(0), bytes32(0), -1, before);
        before = _capture();
        _feed(ready);
        journal = coordinator.journalOf(openTwoKey);
        _step(SEL_REACT, "join the close-bound readiness revision and request the open automatically", "requested", openTwoKey, journal.digest, int256(uint256(journal.callbackRequests)), before);
        before = _capture();
        IReactive.LogRecord memory openAck = _deliverOpen(openTwoKey, keccak256("partial-open-2-ack"));
        _step(SEL_BOOK_ON_OPEN, "open the next session once conservation and margin both hold", "acknowledged", openTwoKey, journal.digest, int256(uint256(journal.callbackRequests)), before);
        _assertEq("partial.reopened.long", 50e18, book.longClaim());
        _assertEq("partial.reopened.short", 50e18, book.shortClaim());
        _assertEq("partial.reopened.escrow", 100e18, book.accountedEscrow());
        _assertEq("partial.reopened.deficit", 0, book.outstandingDeficit());
        _assertEq("partial.reopened.session", 2, book.currentSession());
        _assertEq("partial.reopened.round", 3, book.currentRound());
        _journalOpenAck(openTwoKey, openAck, "partial.reopened.ack");
        _assertConservation("partial.final");
        _markFinal();
        _done();
    }

    function testReplay() public {
        _begin("replay", "Same-book replay is idempotent; cross-book replay cannot settle twice", "After session two opens, replaying session one's exact close produces a replayed acknowledgement and cannot roll back the new session. Reordering original evidence changes no acknowledgement counts. A separately deployed book rejects the original book-bound envelope, and its EIP712 order digest differs.", "testReplay");
        _markInitial();
        (, IReactive.LogRecord memory openOneRecord, ) = _activateSessionOne(100e18);
        _pairSessionOne();
        (bytes32 closeKey, IReactive.LogRecord memory closeRecord, ) = _requestCloseOne(100e18, keccak256("replay-close-1"));
        IReactive.LogRecord memory closeAck = _deliverPairedClose("replay", closeKey, 100e18, keccak256("replay-close-1-ack"));
        _feedCloseAck(closeKey, closeAck, "replay.closeAckFeed");
        (bytes32 openTwoKey, ) = _submitAndFeedSecondOpen(100e18, OPEN_2, CUTOFF_2, keccak256("replay-open-2"));
        SnapBoundary memory before = _capture();
        IReactive.LogRecord memory openAck = _deliverOpen(openTwoKey, keccak256("replay-open-2-ack"));
        SessionContinuityReactive.Journal memory openTwoJournal = coordinator.journalOf(openTwoKey);
        _step(SEL_BOOK_ON_OPEN, "advance to session two before replaying the old close", "acknowledged", openTwoKey, openTwoJournal.digest, 1, before);
        _journalOpenAck(openTwoKey, openAck, "replay.secondOpen.ack");
        _assertEq("replay.reopened.long", 100e18, book.longClaim());
        _assertEq("replay.reopened.short", 100e18, book.shortClaim());

        uint256 callbackCountBeforeReplays = system.callbackCount();
        before = _capture();
        IReactive.LogRecord memory replayAck = _deliverClose(closeKey, keccak256("replay-close-repeat-ack"));
        _step(SEL_BOOK_ON_CLOSE, "same-book close callback replay does not settle again", "replayed", closeKey, coordinator.journalOf(closeKey).digest, 1, before);
        _assertAcknowledgement("replay.repeatAck", replayAck, 1, 2, true, 100e18, 100e18, 0, 200e18, 0);
        _assertEq("replay.repeat.session", 2, book.currentSession());
        _assertEq("replay.repeat.round", 3, book.currentRound());
        _assertEq("replay.repeat.long", 100e18, book.longClaim());
        _assertEq("replay.repeat.short", 100e18, book.shortClaim());
        _assertConservation("replay.replayed");
        before = _capture();
        _feed(replayAck);
        _step(SEL_REACT, "replayed acknowledgement remains idempotent in coordinator", "replayed", closeKey, coordinator.journalOf(closeKey).digest, 1, before);
        _assertEq("replay.closeAckCount", 1, coordinator.acknowledgedCloseCount());
        _assertEq("replay.openAckCount", 2, coordinator.acknowledgedOpenCount());

        before = _capture();
        _feed(closeRecord);
        _step(SEL_REACT, "close evidence delivered after acknowledgement is reordered replay", "replayed", closeKey, coordinator.journalOf(closeKey).digest, 1, before);
        before = _capture();
        bytes32 openOneKey = coordinator.openForSession(1);
        _feed(openOneRecord);
        _step(SEL_REACT, "initial open evidence replay does not regress the ordering journal", "replayed", openOneKey, coordinator.journalOf(openOneKey).digest, 1, before);
        _assertEq("replay.reordered.callbackCount", callbackCountBeforeReplays, system.callbackCount());

        vm.chainId(DEST_CHAIN);
        SessionBook mirror = new SessionBook(_bookConfig());
        mirror.bindCoordinator(address(coordinator));
        bytes memory body = coordinator.callbackPayload(closeKey);
        before = _capture();
        vm.prank(CALLBACK_PROXY);
        _expectRevert(address(mirror), abi.encodeWithSelector(SEL_BOOK_ON_CLOSE, address(coordinator), body), SessionBook.InvalidDigest.selector, "replay.crossBookDigest.selector");
        _step(SEL_BOOK_ON_CLOSE, "cross-book replay fails book-bound digest validation", "unresolved", closeKey, coordinator.journalOf(closeKey).digest, 1, before);
        _assertEq("replay.mirror.currentSession", 0, mirror.currentSession());
        _assertEq("replay.mirror.currentRound", 0, mirror.currentRound());
        _assertEq("replay.mirror.escrow", 0, mirror.accountedEscrow());
        _assertTrue("replay.mirror.unopened", mirror.phase() == AfterhoursTypes.Phase.UNOPENED);
        AfterhoursTypes.Order memory originalOrder = _order(true, 500);
        AfterhoursTypes.Order memory mirrorOrder = originalOrder;
        mirrorOrder.book = address(mirror);
        _assertTrue("replay.order.domainDiffersAcrossBooks", book.hashOrder(originalOrder) != mirror.hashOrder(mirrorOrder));

        vm.chainId(REACTIVE_CHAIN);
        IReactive.LogRecord memory badEmitter = closeRecord;
        badEmitter.contractAddress = address(0xBAD);
        vm.prank(SYSTEM);
        _expectRevert(address(coordinator), abi.encodeWithSelector(SEL_REACT, badEmitter), SessionContinuityReactive.InvalidSource.selector, "replay.invalidEmitter.selector");
        IReactive.LogRecord memory badOpcode = closeRecord;
        badOpcode.opCode = 3;
        vm.prank(SYSTEM);
        _expectRevert(address(coordinator), abi.encodeWithSelector(SEL_REACT, badOpcode), SessionContinuityReactive.InvalidSource.selector, "replay.invalidOpcode.selector");
        IReactive.LogRecord memory unknownChain = closeRecord;
        unknownChain.chainId = 777;
        vm.prank(SYSTEM);
        _expectRevert(address(coordinator), abi.encodeWithSelector(SEL_REACT, unknownChain), SessionContinuityReactive.InvalidSource.selector, "replay.unknownChain.selector");
        _expectRevert(address(coordinator), abi.encodeWithSelector(SEL_REACT, closeRecord), SEL_NOT_AUTHORIZED, "replay.invalidSystemSender.selector");
        _assertConservation("replay.final");
        _markFinal();
        _done();
    }

    function testGapReopen() public {
        _begin("gap-reopen", "Freeze an unscheduled pre-cutoff gap and reopen at the new basis", "The paired round is frozen at the scheduled cutoff; a late order is rejected. Canonical unscheduled close evidence at an effective time 900 seconds before cutoff is then accepted without changing its economic time. A second open establishes a new basis by the same acknowledged path.", "testGapReopen");
        _markInitial();
        (, IReactive.LogRecord memory originOpenRecord, ) = _activateSessionOne(100e18);
        _pairSessionOne();
        SnapBoundary memory before = _capture();
        vm.warp(CUTOFF_1);
        book.freezeCutoff();
        _step(SEL_BOOK_FREEZE, "freeze the active matched round at order cutoff", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertTrue("gap.freeze.cutoffPhase", book.phase() == AfterhoursTypes.Phase.CUTOFF);
        vm.warp(CUTOFF_1 + 7 seconds);
        before = _capture();
        AfterhoursTypes.Order memory late = _order(true, 777);
        bytes memory lateSignature = _orderSignature(late, true);
        vm.prank(longParty);
        _expectRevert(address(book), abi.encodeWithSelector(SEL_BOOK_SUBMIT_ORDER, late, lateSignature), SessionBook.OrderNotActive.selector, "gap.lateOrder.selector");
        _step(SEL_BOOK_SUBMIT_ORDER, "reject order seven seconds after cutoff freeze", "unresolved", bytes32(0), bytes32(0), -1, before);

        uint256 gapEffectiveAt = CUTOFF_1 - 900;
        before = _capture();
        (IReactive.LogRecord memory closeRecord, ) = _submitCloseWithReason(1, 65e18, gapEffectiveAt, CUTOFF_1, AfterhoursTypes.CLOSE_UNSCHEDULED, keccak256("gap-close-1"));
        (AfterhoursTypes.Payload memory gapPayload, bytes32 decodedParent) = _logPayload(closeRecord);
        (AfterhoursTypes.Payload memory originOpenPayload, ) = _logPayload(originOpenRecord);
        _step(SEL_ORIGIN_CLOSE, "commit authorized unscheduled pre-cutoff close", "observed", bytes32(0), bytes32(0), -1, before);
        _assertEq("gap.evidence.effectiveAt", gapEffectiveAt, gapPayload.effectiveAt);
        _assertEq("gap.evidence.parentProofMatchesOpen", uint256(AfterhoursTypes.recordDigest(BASE_CHAIN, address(origin), originOpenPayload, bytes32(0))), uint256(decodedParent));
        _assertTrue("gap.evidence.closesBeforeNextOpen", OPEN_2 > gapEffectiveAt);
        before = _capture();
        _feed(closeRecord);
        bytes32 closeKey = coordinator.closeForSession(1);
        SessionContinuityReactive.Journal memory closeJournal = coordinator.journalOf(closeKey);
        _step(SEL_REACT, "request unscheduled close callback with stored payload", "requested", closeKey, closeJournal.digest, 1, before);
        IReactive.LogRecord memory closeAck = _deliverPairedClose("gap", closeKey, 65e18, keccak256("gap-close-1-ack"));
        _assertEq("gap.settled.long", 65e18, book.longClaim());
        _assertEq("gap.settled.short", 135e18, book.shortClaim());
        _assertEq("gap.settled.deficit", 0, book.outstandingDeficit());
        _assertTrue("gap.settled.closed", book.phase() == AfterhoursTypes.Phase.CLOSED);
        _feedCloseAck(closeKey, closeAck, "gap.closeAckFeed");
        (bytes32 openTwoKey, ) = _submitAndFeedSecondOpen(65e18, OPEN_2, CUTOFF_2, keccak256("gap-open-2"));
        before = _capture();
        IReactive.LogRecord memory openAck = _deliverOpen(openTwoKey, keccak256("gap-open-2-ack"));
        SessionContinuityReactive.Journal memory openJournal = coordinator.journalOf(openTwoKey);
        _step(SEL_BOOK_ON_OPEN, "reopen only after the acknowledged gap close", "acknowledged", openTwoKey, openJournal.digest, 1, before);
        _assertEq("gap.reopen.session", 2, book.currentSession());
        _assertEq("gap.reopen.round", 3, book.currentRound());
        _assertEq("gap.reopen.basis", 65e18, book.entryBasis());
        _assertEq("gap.reopen.long", 65e18, book.longClaim());
        _assertEq("gap.reopen.short", 135e18, book.shortClaim());
        _journalOpenAck(openTwoKey, openAck, "gap.reopen.ack");
        _assertConservation("gap.final");
        _markFinal();
        _done();
    }

    function _feedCloseAckExpected(
        bytes32 closeKey,
        IReactive.LogRecord memory ack,
        string memory label,
        uint256 expectedCount
    ) internal {
        SnapBoundary memory before = _capture();
        _feed(ack);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(closeKey);
        _step(SEL_REACT, "journal bounded random close acknowledgement", "reconciled", closeKey, journal.digest, int256(uint256(journal.callbackRequests)), before);
        _assertEq(string.concat(label, ".acknowledgedCloseCount"), expectedCount, coordinator.acknowledgedCloseCount());
    }

    function _openRandomSession(
        uint64 sessionId,
        int256 price,
        uint256 openTime,
        uint256 cutoff,
        uint256 expectedOpenAcks
    ) internal returns (bytes32 openKey, IReactive.LogRecord memory openAck) {
        string memory label = string.concat("random.open.", vm.toString(sessionId));
        SnapBoundary memory before = _capture();
        (IReactive.LogRecord memory openRecord, ) = _submitOpen(sessionId, price, openTime, cutoff, keccak256(abi.encode("random-open-evidence", sessionId)));
        _step(SEL_ORIGIN_OPEN, "bound random session open record", "observed", bytes32(0), bytes32(0), -1, before);
        before = _capture();
        _feed(openRecord);
        openKey = coordinator.openForSession(sessionId);
        SessionContinuityReactive.Journal memory journal = coordinator.journalOf(openKey);
        _step(SEL_REACT, "request bounded random open callback", "requested", openKey, journal.digest, 1, before);
        before = _capture();
        openAck = _deliverOpen(openKey, keccak256(abi.encode("random-open-ack", sessionId)));
        _step(SEL_BOOK_ON_OPEN, "open bounded random canonical session", "acknowledged", openKey, journal.digest, 1, before);
        _assertEq(string.concat(label, ".session"), sessionId, book.currentSession());
        _assertEq(string.concat(label, ".round"), uint256(sessionId) * 2 - 1, book.currentRound());
        _assertEq(string.concat(label, ".basis"), uint256(price), book.entryBasis());
        _assertEq(string.concat(label, ".orderCutoff"), cutoff, book.orderCutoff());
        before = _capture();
        _feed(openAck);
        _step(SEL_REACT, "journal bounded random open acknowledgement", "reconciled", openKey, journal.digest, 1, before);
        _assertEq(string.concat(label, ".acknowledgedOpenCount"), expectedOpenAcks, coordinator.acknowledgedOpenCount());
        _assertConservation(label);
    }

    function testBoundedDeterministicRandom() public {
        _begin("bounded-random", "Bounded deterministic random close, reopen and coverage cycle", "Three canonical paired rounds use a seeded direction and magnitude in [-65,+100] tokens. Scheduled and unscheduled close choices are bounded, arithmetic is independently recomputed, withdrawals are capped at actual excess, coverage is partial and bounded, and every next open meets the real margin gate.", "testBoundedDeterministicRandom");
        _markInitial();
        _activateSessionOne(100e18);
        int256 entry = 100e18;
        uint64 sessionId = 1;
        while (sessionId <= 3) {
            string memory label = string.concat("random.", vm.toString(sessionId));
            _assertTrue(string.concat(label, ".boundedCycle"), sessionId <= 3);
            _pairSessionOneForRandom(sessionId);
            uint256 openTime = T0 + (uint256(sessionId) - 1) * 3_700;
            uint256 cutoff = openTime + 3_600;
            uint256 effectiveAt = sessionId == 2 ? cutoff - 900 : cutoff;
            uint8 reason = sessionId == 2 ? AfterhoursTypes.CLOSE_UNSCHEDULED : AfterhoursTypes.CLOSE_SCHEDULED;
            int256 delta = int256(_rand(91) % 166) - 65;
            int256 closePrice = entry + delta * 1e18;
            _assertTrue(string.concat(label, ".boundedPrice"), closePrice > 0 && uint256(closePrice) <= AfterhoursTypes.MAX_PRICE);
            _assertTrue(string.concat(label, ".boundedDirection"), delta >= -65 && delta <= 100);

            SnapBoundary memory before = _capture();
            (IReactive.LogRecord memory closeRecord, ) = _submitCloseWithReason(sessionId, closePrice, effectiveAt, cutoff, reason, keccak256(abi.encode("random-close-evidence", sessionId)));
            (AfterhoursTypes.Payload memory closePayload, ) = _logPayload(closeRecord);
            _step(SEL_ORIGIN_CLOSE, "bounded random scheduled or unscheduled close evidence", "observed", bytes32(0), bytes32(0), -1, before);
            _assertEq(string.concat(label, ".closeReason"), reason, closePayload.closeReason);
            _assertTrue(string.concat(label, ".cutoffRelation"), reason == AfterhoursTypes.CLOSE_SCHEDULED || closePayload.effectiveAt < closePayload.orderCutoff);
            before = _capture();
            _feed(closeRecord);
            bytes32 closeKey = coordinator.closeForSession(sessionId);
            SessionContinuityReactive.Journal memory closeJournal = coordinator.journalOf(closeKey);
            _step(SEL_REACT, "request bounded random close callback", "requested", closeKey, closeJournal.digest, 1, before);
            IReactive.LogRecord memory closeAck = _deliverPairedClose(label, closeKey, closePrice, keccak256(abi.encode("random-close-ack", sessionId)));
            _feedCloseAckExpected(closeKey, closeAck, label, sessionId);

            _randomWithdrawExcess(longParty, true);
            _randomWithdrawExcess(shortParty, false);
            _assertConservation(string.concat(label, ".afterRandomWithdrawal"));
            uint256 coverRound;
            while (book.outstandingDeficit() != 0) {
                coverRound++;
                _assertTrue(string.concat(label, ".coverageBounded"), coverRound <= POSITION / 1e18);
                uint256 deficitBefore = book.outstandingDeficit();
                uint256 amount = 1 + (_rand(coverRound + 13) % deficitBefore);
                uint256 longBefore = book.longClaim();
                uint256 shortBefore = book.shortClaim();
                uint256 payerBefore = usd.balanceOf(address(this));
                before = _capture();
                book.coverDeficit(amount);
                _step(SEL_BOOK_COVER, "bounded random exact partial coverage", "reconciled", bytes32(0), bytes32(0), -1, before);
                _assertEq(string.concat(label, ".coverage.payer"), amount, payerBefore - usd.balanceOf(address(this)));
                _assertEq(string.concat(label, ".coverage.deficit"), deficitBefore - amount, book.outstandingDeficit());
                _assertEq(string.concat(label, ".coverage.longUnchanged"), longBefore, book.longClaim());
                _assertEq(string.concat(label, ".coverage.shortUnchanged"), shortBefore, book.shortClaim());
                _assertConservation(string.concat(label, ".coverage"));
            }
            _assertEq(string.concat(label, ".postCoverage.deficit"), 0, book.outstandingDeficit());
            _assertConservation(string.concat(label, ".postCoverage"));

            if (sessionId < 3) {
                _randomTopUp(true);
                _randomTopUp(false);
                _assertEq(string.concat(label, ".topup.deficit"), 0, book.outstandingDeficit());
                _assertTrue(string.concat(label, ".topup.longReady"), book.longClaim() >= MIN_SESSION_MARGIN);
                _assertTrue(string.concat(label, ".topup.shortReady"), book.shortClaim() >= MIN_SESSION_MARGIN);
                _openRandomSession(sessionId + 1, closePrice, openTime + 3_700, cutoff + 3_700, sessionId + 1);
            }
            entry = closePrice;
            sessionId++;
        }

        _withdrawRemainder(longParty, true);
        _withdrawRemainder(shortParty, false);
        _assertEq("random.final.long", 0, book.longClaim());
        _assertEq("random.final.short", 0, book.shortClaim());
        _assertEq("random.final.fee", 0, book.feeClaim());
        _assertEq("random.final.deficit", 0, book.outstandingDeficit());
        _assertEq("random.final.escrow", 0, book.accountedEscrow());
        _assertEq("random.final.tokenBalance", 0, usd.balanceOf(address(book)));
        _assertConservation("random.final");
        _markFinal();
        _done();
    }

    function _pairSessionOneForRandom(uint64 sessionId) internal {
        SnapBoundary memory before = _capture();
        _submitOrder(true, 1_000 + uint256(sessionId) * 2, int256(book.entryBasis()));
        _step(SEL_BOOK_SUBMIT_ORDER, "bounded random canonical long order", "reconciled", bytes32(0), bytes32(0), -1, before);
        before = _capture();
        _submitOrder(false, 1_000 + uint256(sessionId) * 2 + 1, int256(book.entryBasis()));
        _step(SEL_BOOK_SUBMIT_ORDER, "bounded random opposite short order", "reconciled", bytes32(0), bytes32(0), -1, before);
        bytes32 slot = AfterhoursTypes.orderSlot(sessionId, uint64(sessionId * 2 - 1));
        _assertTrue("random.pair.isComplete", book.paired(slot));
        _assertConservation("random.pair");
    }

    function _withdrawRemainder(address party, bool longSide) internal {
        uint256 amount = longSide ? book.longClaim() : book.shortClaim();
        if (amount == 0) return;
        SnapBoundary memory before = _capture();
        vm.prank(party);
        book.withdrawMargin(amount);
        _step(SEL_BOOK_WITHDRAW, "bounded random final recovery of remaining claim", "reconciled", bytes32(0), bytes32(0), -1, before);
        _assertConservation("random.finalRemainder");
    }

}
