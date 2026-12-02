# Public deployment and execution proof

This repository contains RPC-verified Base Sepolia, Reactive Lasna and Unichain Sepolia deployment receipts plus an accepted structural close → acknowledgement → next-open report. Exact addresses and hashes are in `README.md`, `config/deployments.json`, and `evidence/live/`. The report verifies inclusion, lineage, events, acknowledgements, accounting and zero provider debts; it does not certify latency or safe/finalized confidence. The sequence below is the reproduction procedure for a new funded deployment. The November public
receipts predate the current immutable-receipt/readiness extensions; a new source release is not
proof of their public execution. See [current recovery](recovery-mechanism.md) and
[completion verification](../evidence/completion/verification.md).

## Configuration

1. `cp .env.example .env` and keep the populated file uncommitted.
2. Populate the required `AFTERHOURS_*` public addresses/roles in the project environment. Wallet secrets are not environment variables. Register a testnet keystore with Foundry and pass it with `--account`; do not print, commit, or place a private key in `.env`.
3. Replace RPC URLs only with operator-controlled or first-party endpoints. Do not override a chain ID: Base Sepolia `84532`, Unichain Sepolia `1301`, and Reactive Lasna `5318007` are pinned unless a new public deployment is explicitly authorized.
4. Copy `config/deployments.template.json` to `config/deployments.json` only when accepted deployment transactions exist. Populate its addresses and transaction/block facts from the public receipts. Never fill hashes with a mock, candidate, anvil or another trace.
5. Run `bun tools/fund-check.ts --print-config` before every write. Missing, zero, placeholder-like, mismatched-chain or mismatched-chain-ID configuration must stop the run.

For every Forge command, select the wallet with your own Foundry `--account` option and network with the corresponding RPC from `.env`. The wallet's derived address must equal the configured deployer/owner address.

## Read-only dry runs

```bash
make build
bun tools/fund-check.ts --print-config
forge script script/DeployBase.s.sol:DeployBase --sig 'check()' --offline
forge script script/DeployReactive.s.sol:DeployReactive --sig 'check()' --offline
forge script script/DeployUnichain.s.sol:DeployUnichain --sig 'check()' --offline
forge script script/BindBookCoordinator.s.sol:BindBookCoordinator --sig 'check()' --offline
forge script script/ConfigureReactive.s.sol:ConfigureReactive --sig 'check()' --offline
```

A check prints configuration only. A successful check does not verify code, reserves, delivery, block confidence or finality.

## Three-network writes

Run the following in order and keep all transaction hashes and receipts:

1. Base Sepolia: deploy the reference reporter.

   ```bash
   forge script script/DeployBase.s.sol:DeployBase --rpc-url "$BASE_RPC" --broadcast --account afterhours-test
   ```

2. Reactive Lasna: deploy the coordinator with the accepted Base origin address and instrument key.

   ```bash
   forge script script/DeployReactive.s.sol:DeployReactive --rpc-url "$REACTIVE_RPC" --broadcast --account afterhours-test
   ```

3. Unichain Sepolia: deploy mock collateral or use the configured 18-decimal test collateral, then deploy the one-pair `SessionBook`.

   ```bash
   forge script script/DeployUnichain.s.sol:DeployUnichain --rpc-url "$UNICHAIN_RPC" --broadcast --account afterhours-test
   ```

4. Unichain: bind the destination book to the accepted Lasna coordinator. The destination cannot and must not inspect Lasna bytecode.

   ```bash
   forge script script/BindBookCoordinator.s.sol:BindBookCoordinator --rpc-url "$UNICHAIN_RPC" --broadcast --account afterhours-test
   ```

5. Lasna: configure the destination after all identities and gas settings are accepted. For current
   source, verify subscriptions to the exact book's `Acknowledgement` and `EconomicReadiness` events
   as well as the origin subscription; an older deployed coordinator does not acquire these changes.

   ```bash
   forge script script/ConfigureReactive.s.sol:ConfigureReactive --rpc-url "$REACTIVE_RPC" --broadcast --account afterhours-test
   ```

6. Fund both Reactive reserves: Lasna coordinator native reserve for react debt and Unichain book native reserve for callback debt. Cover both parties' collateral and the required fresh margin for every staged session. Use only low testnet amounts; `docs/threat-model.md` assumes no production collateral.

7. Verify code, balances, chain IDs, configured gas, real debt and reserves with the populated manifest:

   ```bash
   bun tools/fund-check.ts --require-reserves
   forge script script/CheckDeployment.s.sol:CheckDeployment --sig 'check()'
   ```

`fund-check` reports code and balances only. It does not prove authorization or a delivered callback.

## One close/open loop

Each accepted transaction must be serialized between stages so the resulting hashes map to exact receipts rather than guessed event searches:

1. Reporter submits the Base origin open for round/session 1.
2. Both configured parties deposit the current minimum margin and consent to the exact instrument/session rules on Unichain.
3. Lasna sees the complete origin record and requests the destination open callback. Do not infer this; retain the triple receipt evidence.
4. The Unichain book accepts the exact open acknowledgement only from the authorized proxy.
5. Reporter submits the close at the plan's designated price.
6. Lasna requests the close callback.
7. The destination writes one acknowledgement and actual claim/deficit accounting.
8. The reporter may prequeue the authorized next-round open; it must not be treated as destination
   activation. Reactive waits for the exact prior close ACK. For a positive-deficit close, cover debt
   and restore minimum margins, retain the exact-close readiness revisions, and verify the
   unconflicted mask-15 join schedules one initial open request. Owner resume and generic open retry
   cannot bypass readiness and do not create a new payload. Retain the destination ACK separately.
9. For a new readiness proof, record nonzero settlement economics, the original immutable ACK,
   coverage/top-up receipts and readiness event versions/masks, the exact Reactive request, and the
   destination open ACK. Preserve failures, source hashes, reserves/debt and time observations. Do
   not relabel the old six-receipt zero-PnL run as this new experiment.

For the accepted structural proof, supply the six exact receipts. The measurement tool refuses partial/replayed/removed/malformed events and writes output only for a matching run. This public run used `--structural-only` because independent chain block-header clocks produced negative deltas; it certifies no duration, budget, safe or finalized label:

```bash
bun tools/measure.mjs \
  --close-origin-tx 0x3a6ee712fa0a3410312727715220249159c3f882ead69a8b328e76ff9a421a84 \
  --close-reactive-tx 0x84ce98759c6c51077fc819c793b365592ad3f327926f92da35c0649b89d9cf2b \
  --close-callback-tx 0xc4ff8ee254e469463d803ade21e45858131525bd55a9f4bec5109731ff5b01bf \
  --open-origin-tx 0x0b3943d89531ff2e2569e76948f4b69948b9b56cc51d0d611edfc6b4441305e1 \
  --open-reactive-tx 0xf92a2a72da3498bc927a000ce34ac24b1c14d75a6c37a8b4759d44de5b16d681 \
  --open-callback-tx 0x3162a0a56c544918205332cb04ed8bd0290e7c1fc9d7eee98912aceefd08f810 \
  --structural-only --output evidence/live/public-loop.json \
  --csv evidence/live/public-loop.csv --overwrite
```

Use `--require-safe` or `--require-finalized` only when those stronger RPC observations are actually available and required. Verify any websocket/TCP callback baseline separately, and never replace a public callback with fixture data.

## Stopping rules

Stop and preserve receipts, not just logs, if any hash is missing, RPC and receipts disagree, gas exceeds its immutable setting, funding is below reserve, an acknowledgement has different payload bytes, a deficit appears, or a new event produces no acknowledgement. Follow `docs/operator-runbook.md`; a recovery transaction must follow the exact stored transition and must never be described as a new delivery.

Link these receipts as public execution evidence only with their actual scope: the accepted structural loop, deployment manifest, explicit latency limitation, and absence of a finality claim are all retained.
