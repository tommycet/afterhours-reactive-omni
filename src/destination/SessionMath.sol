// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Math } from "@openzeppelin/utils/math/Math.sol";
import { AfterhoursTypes } from "../shared/AfterhoursTypes.sol";

library SessionMath {
    error NegativePosition();
    error SignedOverflow();

    struct CloseResult {
        uint256 longClaim;
        uint256 shortClaim;
        uint256 feeClaim;
        uint256 totalClaims;
        uint256 deficit;
    }

    function applyClose(
        uint256 longMargin,
        uint256 shortMargin,
        int256 size,
        int256 entryPrice,
        int256 closePrice,
        uint256 holdingFeePerParty,
        uint256 existingFeeClaim,
        uint256 backing
    ) internal pure returns (CloseResult memory r) {
        int256 move = change(size, entryPrice, closePrice);
        int256 longEquity = _toSigned(longMargin) + move;
        int256 shortEquity = _toSigned(shortMargin) - move;
        uint256 longFee;
        uint256 shortFee;
        (r.longClaim, longFee) = _positiveAfterFee(longEquity, holdingFeePerParty);
        (r.shortClaim, shortFee) = _positiveAfterFee(shortEquity, holdingFeePerParty);
        r.feeClaim = existingFeeClaim + longFee + shortFee;
        r.totalClaims = r.longClaim + r.shortClaim + r.feeClaim;
        if (r.totalClaims > backing) r.deficit = r.totalClaims - backing;
    }

    function change(int256 size, int256 entryPrice, int256 closePrice) internal pure returns (int256) {
        if (size < 0) revert NegativePosition();
        int256 difference = closePrice - entryPrice;
        uint256 magnitude = Math.mulDiv(_abs(size), _abs(difference), AfterhoursTypes.PRICE_SCALE);
        if (magnitude > uint256(type(int256).max)) revert SignedOverflow();
        return difference < 0 ? -int256(magnitude) : int256(magnitude);
    }

    function _positiveAfterFee(
        int256 equity,
        uint256 holdingFee
    ) private pure returns (uint256 claim, uint256 fee) {
        if (equity <= 0) return (0, 0);
        claim = uint256(equity);
        fee = claim < holdingFee ? claim : holdingFee;
        claim -= fee;
    }

    function _toSigned(uint256 value) private pure returns (int256) {
        if (value > uint256(type(int256).max)) revert SignedOverflow();
        return int256(value);
    }

    function _abs(int256 value) private pure returns (uint256) {
        return value < 0 ? uint256(-(value + 1)) + 1 : uint256(value);
    }
}
