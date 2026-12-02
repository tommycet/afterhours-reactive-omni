# Public operator runbook — Base Sepolia → Reactive Lasna → Unichain Sepolia

Source-exact procedure for the chosen deployment: Base Sepolia `84532` origin fixture → Reactive Lasna `5318007` coordinator → Unichain Sepolia `1301` book. Every command is an existing repository command or a verified Foundry/cast form against these contracts. Addresses and hashes appear as `<PLACEHOLDER>`; substitute only values recorded in accepted public receipts (`evidence/live/*.json`, `config/deployments.json`) — never a fixture, anvil run or memory.

**Evidence status.** Three RPC-verified deployments and the historical session-1 → session-2 structural close → destination acknowledgement → next-open sequence are accepted in `evidence/live/public-loop.json`. The six canonical receipts, exact destination acknowledgements (`replayed=false`, deficit `0`), binding, reserve, and lineage checks passed. That report is `STRUCTURAL_ONLY`: negative independent-chain block-header deltas make latency unmeasurable, so latency/budget fields are `null`; no safe/finalized claim is made for that artifact. The separate 2026-11-25 session-4 → session-5 paired scheduled loop is accepted as measured and safe-gated in `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json`; finalized is not claimed. Section 9 reproduces both read-only verifications.

## 1. Pinned identity and roles

| Item | Value / source |
|---|---|
| Chain IDs | `84532` origin, `5318007` Reactive, `1301` destination — pinned in `script/DeployConfig.sol`; conflicting overrides revert |
| Unichain callback proxy | `0x775c9B990ADe401060B78D0e98684eEf8d2466C1` (`DeployConfig.UNICHAIN_CALLBACK_PROXY`) |
| Lasna system contract | `0x8888888888888888888888888888888888888888` (`DeployConfig.LASNA_SYSTEM`) |
| Callback gas bounds | `300000..5000000` per action; Reactive tx gas cap `900000` (`config/chains.json`) |
| Instrument | `AFTERHOURS_INSTRUMENT_*` labels → one `instrumentKey`, identical on all three contracts |
| Roles | `AFTERHOURS_DEPLOYER`, `AFTERHOURS_ORIGIN_REPORTER`, `AFTERHOURS_REACTIVE_OWNER`, `AFTERHOURS_LONG_PARTY`, `AFTERHOURS_SHORT_PARTY` (`.env.example`) |

Long and short must be distinct addresses (the book reverts `InvalidConfiguration` otherwise) and each signs only its own side. Deployer, coordinator owner, reporter and the two parties are separate signing roles.

## 2. Encrypted keystore — no printed secrets

```sh
cast wallet import afterhours-test --interactive   # deployer key (hidden prompt)
cast wallet import afterhours-owner --interactive  # coordinator owner key
```

One keystore per signing role; never `--private-key` and never keys in `.env`. Forge/cast read the keystore by name (`--account NAME`) and the keystore password from a local file (`--password-file PATH`) whose path and content are never echoed or committed. `.env` holds public `AFTERHOURS_*` values only; RPC bearer tokens stay out of `.env`, traces and shell history.

## 3. Configuration and read-only preflight

```sh
cp .env.example .env                      # public addresses only; keep uncommitted
bun tools/fund-check.ts --print-config    # fails on missing/zero/placeholder/mismatched config
make build
for s in DeployBase DeployReactive DeployUnichain BindBookCoordinator ConfigureReactive; do
  forge script "script/$s.s.sol:$s" --sig 'check()' --offline; done
```

`check()` prints configuration only; a passing check proves no bytecode, balance, delivery or finality.

## 4. Deployment, binding and configuration order (five writes)

Run in this exact order, one transaction at a time, keeping each hash and receipt. Every `forge script` below adds `--rpc-url "$BASE_RPC" | "$REACTIVE_RPC" | "$UNICHAIN_RPC" --broadcast --account afterhours-test --password-file /path/to/password-file`:

1. **Base — origin.** `DeployBase` deploys `ReferenceSession(reporter, instrument)` → `<ORIGIN_SESSION>`.
2. **Lasna — coordinator.** `DeployReactive` deploys `SessionContinuityReactive(owner, 84532, <ORIGIN_SESSION>, instrumentKey, 1301, system, closeGas, openGas, maxReactiveDebt)` → `<COORDINATOR>`; it subscribes to the origin `SessionAction` topic at construction. Current-source destination binding also subscribes to the exact book emitter's `Acknowledgement` and `EconomicReadiness` topics; verify these subscriptions for a new deployment.
3. **Unichain — book.** `DeployUnichain` deploys `MockUSD` (when `AFTERHOURS_DEPLOY_MOCK_COLLATERAL=true`; 18 decimals enforced) → `<MOCKUSD>`, then `SessionBook(Config{...})` → `<BOOK>` with proxy, parties, size, margin and fee config.
4. **Unichain — bind.** `BindBookCoordinator` calls `SessionBook.bindCoordinator(<COORDINATOR>)` from the book-deployer keystore; one-time, `AlreadyBound` afterwards.
5. **Lasna — configure.** `ConfigureReactive` calls `SessionContinuityReactive.configureDestination(<BOOK>, closeGas, openGas)`; the broadcast signer must equal `AFTERHOURS_REACTIVE_OWNER`. One-time; it subscribes to the destination `Acknowledgement` topic and runs the session-1 open request path, which fires only once stored lineage allows.

Capture each receipt from the Forge broadcast against the public RPC (read-only, fails closed):

```sh
bun tools/capture-deployment.ts --broadcast broadcast/DeployBase.s.sol/84532/run-latest.json \
  --rpc "$BASE_RPC" --chain-id 84532 --role origin --contract <ORIGIN_SESSION> \
  --deployer <DEPLOYER> --output evidence/live/base-origin-deployment.json
# repeat per chain with --role reactive|destination and the matching chain id
```

Then verify identities and bindings on-chain: `forge script script/CheckDeployment.s.sol:CheckDeployment --sig 'check()'` (forks all three chains; reverts on any mismatch).

## 5. Collateral: mint, approve, deposit

`MockUSD.mint(address,uint256)` is owner-only; 18 decimals; atomic units throughout. Mint to both parties:

```sh
cast send <MOCKUSD> "mint(address,uint256)" <LONG_PARTY> <MINT_ATOMIC> --rpc-url "$UNICHAIN_RPC" --account afterhours-test --password-file /path/to/password-file
cast send <MOCKUSD> "mint(address,uint256)" <SHORT_PARTY> <MINT_ATOMIC> ...  # same options
```

Each party, from its own keystore, approves exactly the book, then deposits:

```sh
cast send <MOCKUSD> "approve(address,uint256)" <BOOK> <AMOUNT_ATOMIC> --rpc-url "$UNICHAIN_RPC" --account afterhours-long --password-file /path/to/password-file
cast send <BOOK> "depositMargin(uint256)" <AMOUNT_ATOMIC> --rpc-url "$UNICHAIN_RPC" --account afterhours-long --password-file /path/to/password-file
# or, from any payer: cast send <BOOK> "depositMarginFor(address,uint256)" <PARTY> <AMOUNT> ...
```

`SessionBook._transferIn` checks the exact balance delta; a fee-on-transfer token reverts `TokenDeltaMismatch`. Before the destination open callback can succeed, both claims must hold at least `minSessionMargin` (`InsufficientMargin` otherwise).

## 6. Native payer reserves (two stages)

The coordinator pays Reactive (`react`) debt to the Lasna system contract from its system-contract reserve; the book pays callback debt to the Unichain callback proxy from its own native balance. A direct native transfer to `<COORDINATOR>` on Lasna credits only the coordinator's native balance; it does not credit the reserve or settle system debt. Fund the Lasna reserve with `SYSTEM.depositTo(<COORDINATOR>)`: the system contract settles outstanding debt first, then credits any remainder to the coordinator's reserve.

```sh
cast send <LASNA_SYSTEM> "depositTo(address)" <COORDINATOR> --value <REACT_WEI> \
  --rpc-url "$REACTIVE_RPC" --account afterhours-owner --password-file /path/to/password-file
```

Send native separately to `<BOOK>` on Unichain for callback funding. A successful direct Lasna transfer is not reserve proof; confirm reserve and debt with this read-only check (balances and code only, never permissions or delivery):

```sh
bun tools/fund-check.ts --require-reserves --min-react-reserve-wei <REACT_WEI> --min-callback-reserve-wei <CALLBACK_WEI> \
  [--min-owner-wei N --min-long-wei N --min-short-wei N --min-long-collateral N --min-short-collateral N]
```

`--timeout-ms` is bounded to 1..120000 per request; thresholds may come from `AFTERHOURS_*_RESERVE_WEI` / `_ATOMIC` environment variables instead of flags.

## 7. Origin lifecycle — open, close, next-open timestamps and cutoffs

Only the reporter (`onlyReporter`) writes the origin fixture, on Base:

```sh
cast send <ORIGIN_SESSION> "submitOpen(uint64,int256,uint256,uint256)" <SESSION_ID> <PRICE> <OPEN_TIME> <ORDER_CUTOFF> \
  --rpc-url "$BASE_RPC" --account afterhours-reporter --password-file /path/to/password-file
```

`submitOpen(uint64 sessionId,int256 openPrice,uint256 openTime,uint256 orderCutoff)`: `sessionId == currentSession + 1` (first is 1) and a later open requires the previous action to be a close; `openTime > 0` and at most `block.timestamp + 5 minutes` (a later open must also be strictly after the prior close's `effectiveAt`); `orderCutoff > openTime` and at most `openTime + 31 days`; price in `1..1e30`. Emits `SessionAction(...)`.

```sh
cast send <ORIGIN_SESSION> "submitClose(uint64,int256,uint256,uint256,uint8)" <SESSION_ID> <CLOSE_PRICE> <CLOSE_TIME> <ORDER_CUTOFF> <REASON> ...  # options as above
```

`submitClose(uint64 sessionId,int256 closePrice,uint256 closeTime,uint256 orderCutoff,uint8 closeReason)` must echo the open's exact `orderCutoff`; `closeTime` is after the open's `effectiveAt` and within `block.timestamp + 5 minutes`; reason `1` = scheduled (requires `closeTime >= orderCutoff`), `2` = unscheduled (requires `closeTime < orderCutoff`).

The **next open** (`sessionId + 1`) is gated on all three layers: origin requires a later `openTime`
than the prior close; Reactive requires the exact prior close ACK; destination `onOpen` checks next
session/round, `payload.price == lastClosePrice`, zero live deficit, minimum margins and cutoff.
For a positive-deficit ACK, current source additionally joins the authorized next-open record with
an authenticated unconflicted mask-15 `EconomicReadiness` revision bound to that close. Coverage
and margin repair do not alter the immutable ACK. The ready join requests the initial callback once;
it does not activate the destination. Owner resume and generic open retry cannot bypass readiness.
Keep the original open payload; never fabricate a second origin open. The older November deployment
and its owner-assisted historical recovery predate this extension. See [current recovery](recovery-mechanism.md)
and [completion verification](../evidence/completion/verification.md).

## 8. Destination orders — distinct long/short parties

Orders are EIP-712 typed data, domain `AFTERHOURS_BOOK` version `1`, chain `1301`, verifying contract `<BOOK>`, over `Order(chainId, book, party, instrumentKey, sessionId, roundId, size, side, limitPrice, nonce, expiry)`. Sign with the party's own keystore, then submit:

```sh
cast wallet sign --data --from-file order.json --account afterhours-long --password-file /path/to/password-file   # → <SIG>
cast send <BOOK> "submitOrder((uint256,address,address,bytes32,uint64,uint64,int256,uint8,int256,uint256,uint256),bytes)" \
  "(1301,<BOOK>,<LONG_PARTY>,<INSTRUMENT_KEY>,<SID>,<RID>,<SIZE>,0,<LIMIT>,<NONCE>,<EXPIRY>)" <SIG> \
  --rpc-url "$UNICHAIN_RPC" --account afterhours-long --password-file /path/to/password-file
```

`side` `0` = long, `1` = short; `size` must equal the immutable `positionSize`; `expiry` must equal `orderCutoff`; a long limit is at least `entryBasis`, a short limit at most it (`InvalidLimit`). `PairAlreadyFilled`/`NonceUsed` are not recoverable by editing local state. After `block.timestamp >= orderCutoff`, anyone may call `freezeCutoff()`; an unpaired half is tombstoned and only its party can withdraw up to `unmatchedRecoverable(slot, party)` while in `CUTOFF`. A paired slot settles only through the close callback.

## 9. Six transactions, exact receipts, bounded observation

Serialization is a protocol fact: the coordinator requests the destination open only after the close acknowledgement is recorded and the deficit is zero.

| # | Chain | Producer | Accepted transaction |
|---|---|---|---|
| 1 | Base | `submitClose` → `SessionAction` | `0x3a6ee712fa0a3410312727715220249159c3f882ead69a8b328e76ff9a421a84` |
| 2 | Lasna | system tx with coordinator `CallbackRequested` | `0x84ce98759c6c51077fc819c793b365592ad3f327926f92da35c0649b89d9cf2b` |
| 3 | Unichain | callback `onClose` → `Acknowledgement` | `0xc4ff8ee254e469463d803ade21e45858131525bd55a9f4bec5109731ff5b01bf` |
| 4 | Base | `submitOpen` (next session) → `SessionAction` | `0x0b3943d89531ff2e2569e76948f4b69948b9b56cc51d0d611edfc6b4441305e1` |
| 5 | Lasna | `CallbackRequested` for the open | `0xf92a2a72da3498bc927a000ce34ac24b1c14d75a6c37a8b4759d44de5b16d681` |
| 6 | Unichain | callback `onOpen` → `Acknowledgement` | `0x3162a0a56c544918205332cb04ed8bd0290e7c1fc9d7eee98912aceefd08f810` |

Reproduce the accepted structural run (the tool sends nothing; it fails on partial/replayed/mismatched events and overwrites only the explicitly named prior artifacts):

```sh
bun tools/measure.mjs --close-origin-tx 0x3a6ee712fa0a3410312727715220249159c3f882ead69a8b328e76ff9a421a84 \
  --close-reactive-tx 0x84ce98759c6c51077fc819c793b365592ad3f327926f92da35c0649b89d9cf2b \
  --close-callback-tx 0xc4ff8ee254e469463d803ade21e45858131525bd55a9f4bec5109731ff5b01bf \
  --open-origin-tx 0x0b3943d89531ff2e2569e76948f4b69948b9b56cc51d0d611edfc6b4441305e1 \
  --open-reactive-tx 0xf92a2a72da3498bc927a000ce34ac24b1c14d75a6c37a8b4759d44de5b16d681 \
  --open-callback-tx 0x3162a0a56c544918205332cb04ed8bd0290e7c1fc9d7eee98912aceefd08f810 \
  --structural-only --output evidence/live/public-loop.json --csv evidence/live/public-loop.csv --overwrite
```

It re-verifies bindings, payload/transition digests, configured gas, session `1 → 2` continuity and `open.parentDigest == close.recordDigest`. `--structural-only` still requires all six receipts and acknowledgements but writes latency/budget as `null` because independent chain clocks cannot certify them. Without that flag, negative cross-chain deltas fail closed. `--require-safe` / `--require-finalized` remain separate RPC-confidence gates and were not claimed for this run.

### Accepted measured session 4 → session 5 reproduction

The 2026-11-25 paired scheduled run used the following six exact receipts. The accepted measured reproduction uses `--require-safe` with an explicit budget and the new output paths:

```sh
bun tools/measure.mjs --config config/deployments.20261123.json --chains config/chains.json \
  --close-origin-tx 0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8 \
  --close-reactive-tx 0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5 \
  --close-callback-tx 0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73 \
  --open-origin-tx 0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8 \
  --open-reactive-tx 0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b \
  --open-callback-tx 0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334 \
  --budget-seconds 600 --require-safe \
  --output evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json \
  --csv evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.csv --overwrite
```

The accepted artifact has `acceptedObservation=true`, `structuralOnly=false`, `requiredSafe=true`, and `requiredFinalized=false`. The complete loop was `382s`, including `376s` of operator work, and passed the explicit `600s` rehearsal budget. The safe gate passed for all six receipts; both Unichain acknowledgements had `safe.observed=true` and `finalized.observed=false` at observation. No finalized claim is made, and independent-chain block-header timings at one-second granularity are not an end-to-end percentile or SLA. Final accounting was session 5 / round 9 with zero deficit. The Lasna coordinator reserve was zero after this run and requires a top-up before further automatic Reactive callbacks.

## 10. What each stage proves — never overclaim

- A Base `SessionAction` receipt proves the origin record only; nothing about Lasna.
- A Lasna `CallbackRequested` event (or any Reactive-side inclusion) proves the coordinator requested a callback. **It is never destination acknowledgement.**
- Only a successful Unichain receipt containing the exact `Acknowledgement` log is destination acceptance; `replayed == true` marks a replay with no new economics.
- Acceptance is not finality: safe/finalized labels are RPC observations; `lastCloseAckProof` is the accepted payload digest, not an inclusion proof.
- Read state, do not infer: `cast call <COORDINATOR> "closeForSession(uint64)(bytes32)" <SID> --rpc-url "$REACTIVE_RPC"` then `journalOf(bytes32)`; on Unichain `phase()`, `outstandingDeficit()`, `currentSession()`, `assertAccounting()`.

## 11. Stop and error semantics

Stop and preserve receipts (not just logs) if: a hash is missing, receipts and RPC disagree, used callback gas exceeds the immutable limit, funding falls below reserve, an acknowledgement carries different payload bytes, a deficit appears, or an event produces no acknowledgement. Broadcast failure ⇒ no on-chain effect; fix configuration and rerun the same script; never describe an unfilled or replaced broadcast as a delivery.

- `retryCallback(transitionKey)` is owner-only and shares an eight-total-request cap with the initial request and resume. It is refused once acknowledged or conflicted; positive-deficit open recovery also requires current unconflicted readiness. It replays the stored transition, never a new payload.
- `TransitionConflict` blocks recovery. `PAUSED_INSOLVENT` blocks withdrawals and the next open; `coverDeficit(amount)` accepts a positive amount no greater than the deficit (`ExcessCoverage` otherwise). Full cover may still leave margin insufficient. Current-source ready evidence schedules the first callback; later delivery failure requires bounded explicit recovery, not an automatic retry guarantee.
- `DIVERGED` is entered only by `declareDiverged(hash)` and, if chosen, exited only by `safeCloseAfterDivergence()`; that is not a close acknowledgement and cannot by itself enable a later open.
- `recoverSession(digest)` re-emits identical economics under a fresh evidence key; it is not a second settlement.

Failure playbooks: `docs/operator-runbook.md`. Finality semantics: `docs/finality.md`. Deployment evidence rules: `docs/deployment.md`. Local-only reproduction (Foundry/Echidna/Slither; none of it public evidence): `docs/reproducibility.md`.
