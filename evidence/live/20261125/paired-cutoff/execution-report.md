# Paired scheduled-cutoff execution report

Status: **ACCEPTED — paired scheduled close 4 → open 5, six exact receipts, measured and safe-gated**

Manifest: `config/deployments.20261123.json`  
Artifact directory: `evidence/live/20261125/paired-cutoff/`  
Position: `1000000000000000000`  
Basis for all transitions: `205000000000000000000`  
Minimum margin: `50000000000000000000` per party

## Verified preparatory transitions

|Transition|Origin transaction|Lasna automatic request|Unichain acknowledgement|Verified result|
|---|---|---|---|---|
|Scheduled close 3, round 6, cutoff/effective time `1795464725`, reason 1|`0x171976ce3d8b19f0ab22174572ae3da6a31997893cba59d3009bc031c796fbfa`|`0xcf6d045b90f882724e8a413d01c42aeb6efa674c0b062acc56ed0b57daea3f8e`|`0x315faaf2e947d9272ee2c49640809234f63c98f1808d6a5adbd8115a431a9bff`|Exact digest/transition correlation; successful canonical receipts; coordinator journal ACKNOWLEDGED, non-replayed and non-conflicted; destination CLOSED; claims 50e18/50e18; deficit 0|
|Open 4, round 7, effective time `1795597648`, cutoff `1795598548`|`0xc0dc8aa1aaa11b0e9e559d54b5e726409f39760ca9b44934858488e4a0ccb4d2`|`0xd85a7e97a5e5a383189d069558f59befd652711567870709e71bdb41cad7dd85`|`0x1d4f89a5d16cff9d78d244ee411f8445db0f7f7fa984efef129a3561dca0f3d2`|Exact digest/transition correlation; successful canonical receipts; destination ACTIVE at session 4 / round 7|

Receipts and selected logs are retained as `base-{close-3,open-4}.json`, `lasna-{close-3,open-4}-request{,-receipt}.json`, and `unichain-{close-3,open-4}-ack{,-receipt}.json`.

## Verified session-4 pair

|Leg|Transaction|Block timestamp|Cutoff|Result|
|---|---|---:|---:|---|
|Long, side 0, session 4 / round 7, size 1e18, nonce 2|`0x585f8b8d9353822c9c448273499119681e4beb5d46fccd7452a629d10fd79093`|`1795597888`|`1795598548`|Successful receipt; included strictly before cutoff|
|Short, side 1, session 4 / round 7, size 1e18, nonce 2|`0x04c55e4753024ec0115b0b77ba5da6c2d9cfd510d6d17db94dd4e517ec1a362c`|`1795597890`|`1795598548`|Successful receipt; included strictly before cutoff|

Computed order slot: `0x86c8b52032953dc53ed6c804ee38e7305e900daca9cbdc47d9352aca01e641a2`  
`paired(slot)` returned `true` in `pair-4-result.json`.

The order-signing command initially stopped on a post-write `orderSlot` view-call revert. Both order transactions had already succeeded; no order was resent. The slot was subsequently computed using the contract's hash formula and pair status was read successfully.

## Target six-receipt scheduled loop

|Step|Chain|Transaction|Verified identity|
|---:|---|---|---|
|1|Base Sepolia|`0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8`|Scheduled close 4, round 8, reason 1, price/basis 205e18, effective time and cutoff `1795598548`|
|2|Reactive Lasna|`0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5`|Exact close transition/payload digest; automatic request ordinal 1; callback gas 600000|
|3|Unichain Sepolia|`0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73`|Exact non-replayed close acknowledgement; paired settlement; claims 50e18/50e18; escrow 100e18; deficit 0|
|4|Base Sepolia|`0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8`|Open 5, round 9, price/basis 205e18; parent digest equals close-4 record digest|
|5|Reactive Lasna|`0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b`|Exact open transition/payload digest; automatic request ordinal 1; callback gas 350000|
|6|Unichain Sepolia|`0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334`|Exact non-replayed open acknowledgement; session 5 / round 9; claims 50e18/50e18; escrow 100e18; deficit 0|

Canonical accepted reports:

- `paired-scheduled-loop-measured.json` and `.csv`: `acceptedObservation=true`, `structuralOnly=false`, `requiredSafe=true`, `requiredFinalized=false`, 600-second explicit rehearsal budget passed.
- `paired-scheduled-loop-safe.json` and `.csv`: structural-only safe-gated cross-check.
- `paired-scheduled-loop.json` and `.csv`: initial structural-only cross-check.

## Timing observation

|Interval|Seconds|Operator work included|
|---|---:|---|
|Close 4 Base → Lasna|0|No|
|Close 4 Lasna → Unichain|3|No|
|Close 4 Unichain → open 5 Base|376|Yes|
|Open 5 Base → Lasna|0|No|
|Open 5 Lasna → Unichain|3|No|
|**Close 4 Base → open 5 Unichain**|**382**|Includes 376-second operator interval|

The 600-second operator-inclusive measurement envelope was selected to accommodate manual reopen work beyond the default 120-second cutoff, and it passed. It is not a protocol performance target. Values are independent-chain block-header observations at one-second granularity, not an end-to-end p50, a one-second claim, or a latency SLA.

## Accounting and confidence

- `accounting-final.json`: phase ACTIVE, session 5 / round 9, long claim 50e18, short claim 50e18, fee 0, accounted escrow 100e18, book collateral 100e18, outstanding deficit 0, minimum margin 50e18; `assertAccounting()` passed.
- Both Unichain acknowledgement receipts had `safe.observed=true` when the accepted measured/safe reports were assembled. The safe gate passed for all six receipts.
- `finalized.observed=false` for both Unichain acknowledgements at that observation; no finalized claim is made.
- The measured report recorded zero provider debt. Its Lasna coordinator reserve observation was zero after this run; further automatic Reactive callbacks require a new reserve top-up. Unichain callback reserve remained positive.

The six canonical receipts exclude the two order transactions, preparatory close-3/open-4 transitions, and Reactive acknowledgement-reconciliation transactions. All retained receipt/log files remain separate and no historical evidence was overwritten.
