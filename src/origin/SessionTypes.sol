// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AfterhoursTypes } from "../shared/AfterhoursTypes.sol";

struct SessionRecord {
    AfterhoursTypes.Payload payload;
    bytes32 parentDigest;
    bytes32 recordDigest;
}
