# Current-source public recovery preflight — 2026-12-02

**Decision: do not start the fresh deployment from the observed Lasna signer balance.** The current-source coordinator alone estimates at **0.3747968 REACT**, against **0.023956899994039569 REACT** available: an estimated **0.350839900005960431 REACT shortfall before configuration, reserve funding or execution**. This is a fresh public-state check, not a reused historical balance. No transaction was signed or sent. Existing November deployments cannot execute the current readiness extension.

Scope: read source, scripts and public manifests; public JSON-RPC reads and `eth_estimateGas` simulations; write only this note and isolated evidence JSON. No `.env` contents, keys, keystores or password material was read. The already-completed 94-test pass and eight-receipt audit were not repeated. Research method: the pinned `/tmp/afterhours-judging-skills/installed/research/SKILL.md` requires primary-source findings in a repository Markdown note; this delegated research uses repository source and public RPCs.

## Evidence files

All paths below are relative to `.scratch/submission-ready-20261202/`:

- `recovery-public-state.json`: timestamped chain IDs, fixed block numbers/hashes, balances, both historical contract sets, raw public bytecode and ABI probes.
- `recovery-deployment-estimate.json`: exact current coordinator artifact/source checks; three read-only deployment estimates; code-deposit lower-bound arithmetic.
- `recovery-fund-check.json`: actual repository fund-check result, exit **1**, using the documented historical reserve thresholds.
- `recovery-provider-parameters.json`: current provider fee/gas parameters and read-only `depositTo(address)` estimates on both networks.

## Actual current funding and identity

Initial snapshot: **2026-12-02 20:36:10.834 UTC**. Public RPCs and pinned blocks:

| Role | RPC | Chain ID | Snapshot block |
|---|---|---:|---:|
| Origin | `https://base-sepolia-rpc.publicnode.com` | 84532 | 66609511 |
| Reactive | `https://lasna-rpc.rnk.dev/` | 5318007 | 9801413 |
| Destination | `https://sepolia.unichain.org` | 1301 | 69391341 |

Block hashes and timestamps are retained in the raw JSON. The Base alternative was chain-ID checked; do not fall back to the blocked `https://sepolia.base.org` endpoint or change the chain ID.

The known deployer/reporter/coordinator-owner/long address is `0x076f908462543ff08840293115f4fbc6b5eb6956`. The distinct short party is `0x011bedb42f9de966cdc192adb516456a8fe9fa20`. These are public roles, not newly discovered wallet material. The runbook describes separate signing roles; the accepted manifests currently assign several roles to the same first address. New automation must respect the actual chosen addresses rather than silently invent separate parties.

| Role/network | Native units | Exact wei |
|---|---:|---:|
| Origin deployer/reporter, Base | 0.029968983210356490 ETH | 29968983210356490 |
| Coordinator deployer/owner, Lasna | 0.023956899994039569 REACT | 23956899994039569 |
| Destination deployer/long, Unichain | 0.024995148563258186 ETH | 24995148563258186 |
| Short party, Unichain | 0.004999462997922039 ETH | 4999462997922039 |

These are spendable account balances, distinct from protocol reserves. Neither Base nor Unichain has an observed zero-native-balance blocker; an exact total multi-transaction fee budget was not certified for those chains.

Provider accounting at the fixed initial blocks, for **both** public manifests:

| Manifest | Target | Provider-held reserve | Provider debt |
|---|---|---:|---:|
| `config/deployments.json` | Lasna `0xB56FB1a83B224241A823a83B85eC05336ac34d43` | 0.035245 REACT | 0 |
| `config/deployments.20261123.json` | Lasna `0x47ba1994186C66E5Dc291E0078e40a658baAa875` | 0.030000 REACT | 0 |
| `config/deployments.json` | Unichain `0xA96F6f5EC5cc649Abf623399a017BD08cB63BCAA` | 0.004998838084850000 ETH | 0 |
| `config/deployments.20261123.json` | Unichain `0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5` | 0.004996884361100000 ETH | 0 |

The newer historical coordinator also holds **0.4504231 REACT as its own native balance**, and its book holds **0.01 ETH**. These are not owner funds or provider reserves. `AbstractPayer.pay(uint256)` permits only the service provider; no owner withdrawal is exposed by these contracts. Do not count these balances toward a new deployment or assume they can be swept. Historical reserves likewise belong to those exact deployed payer addresses.

Actual repository command, run with an empty inherited environment to avoid accidental configuration injection or dotenv reads:

```sh
env -i PATH="$PATH" /usr/bin/node tools/fund-check.ts \
  --config config/deployments.20261123.json \
  --origin-rpc https://base-sepolia-rpc.publicnode.com \
  --react-rpc https://lasna-rpc.rnk.dev/ \
  --dest-rpc https://sepolia.unichain.org \
  --require-reserves \
  --min-react-reserve-wei 150000000000000000 \
  --min-callback-reserve-wei 4000000000000000
```

Result: **fails only the historical Lasna provider-reserve threshold**: 0.03 versus 0.15 REACT, a **0.12 REACT** shortfall for that historical threshold. Zero debt and the 0.004 ETH callback threshold pass. These thresholds come from `docs/public-testnet-20261123.md`; they are not a sufficient new-recovery budget. A new deployment needs its own populated manifest and explicit native/collateral/reserve thresholds; `fund-check` does not price fresh deployments and omitted account thresholds merely observe those accounts.

## Lasna deployment estimate and bounded reserve planning

`eth_estimateGas` on Lasna at **20:37:21 UTC** returns **3,346,400 gas** for the exact current coordinator creation artifact, owner, canonical system, chain IDs and historical origin address as constructor arguments. All nine artifact metadata source keccak hashes match the current files; the source SHA-256 values are in the estimate JSON. The same result was returned for the real owner, a synthetic-balance state override, and a funded historical-contract-address simulation. None deploys anything. A fresh origin argument and final gas choices must be re-estimated before signing.

At the independently observed **112,000,000,000 wei/gas**:

- Estimated creation fee: **374796800000000000 wei = 0.3747968 REACT**.
- Estimated creation-only missing funding: **350839900005960431 wei = 0.350839900005960431 REACT**.
- Conservative diagnostic independent of constructor cost: the 14,796-byte runtime requires 2,959,200 code-deposit gas; at that quote even code deposit alone costs 0.3314304 REACT and exceeds the signer balance by 0.307473500005960431 REACT.

The shortfall above excludes `configureDestination`, deposit transaction fees, future `react` charges and retries. Do not treat funding that amount alone as a complete run budget.

Current provider parameters, read at **20:38:30 UTC**, are:

| Provider | `_gasPriceCoeffPer1000()` | `_extraGas()` | `_maxChargeGas()` |
|---|---:|---:|---:|
| Lasna system | 1000 | 100000 | 50000 |
| Unichain proxy | 1100 | 80000 | 50000 |

Funding routes: `SYSTEM.depositTo(newCoordinator)` on Lasna; **`CALLBACK_PROXY.depositTo(newBook)` on Unichain**. Both forms succeeded in read-only estimation against known historical targets (35,043 and 35,149 gas respectively for a 0.001 native-unit simulated deposit). Direct native transfers raise payer balances but do not establish provider reserves or settle pre-existing debt. The public runbook's direct-book-transfer instruction therefore does not by itself satisfy its own `fund-check --require-reserves` gate. Sources: `tools/fund-check.ts:reserveCheck`; `vendor/reactive-lib-omni/src/base/AbstractPayer.sol`; primary provider documentation retained in `research/economy-docs.txt` and `research/callback-contracts-docs.txt`.

A serialized one-close happy path with partial cover, full cover and margin top-up has ten expected subscribed Reactive inputs: initial origin open/ACK (2), origin close/ACK/readiness (3), next origin open (1), three repair readiness observations (3), and final open ACK (1). At the 900,000 execution cap and quoted 100,000 surcharge, **1.12 REACT** is an illustrative ten-input cap-priced reserve at the observed 112 gwei. It is a planning calculation, not an execution forecast or fixed future price. Actual billed gas, validator gas price, duplicate notifications, reverts or owner retries alter the cost. Bound allowed retries and total spend explicitly before authorizing a run.

## Source/ABI drift and what must be fresh

Both historical deployment sets have current chain code, but their coordinators are **12,153 bytes** versus **14,796 bytes** for current source; their books are **15,734 bytes** versus **16,862 bytes** for current source. Both historical coordinators' `readinessOf(bytes32)` calls revert with empty data and both books' `economicReadinessVersion()` calls revert. New readiness method selectors are absent from their bytecode. Raw current runtime hashes are retained in `recovery-public-state.json`; existence is not asserted as source correspondence.

Current-source identities:

| File | SHA-256 |
|---|---|
| `src/destination/SessionBook.sol` | `7debff347a3996a4b1658372a93b2074c49d1e81dee2ac3c2bc48429af758b9e` |
| `src/reactive/SessionContinuityReactive.sol` | `8ddede03b32ffd06fc13733fd101d5be1768f6621f91b12ce217efb4fe081e3c` |
| `src/shared/AfterhoursTypes.sol` | `be24e40d602f8c96c648415d9a8267af246212fae49bb7c6943738835f7f0e2c` |

Working-tree HEAD is `9802777b2359ce5cc20eea05e0814d27c5409ea3`, dirty. The current hashes, not HEAD alone, identify the candidate.

The **book and coordinator must be newly deployed**, because bindings are one-time and current source adds immutable receipt snapshots, readiness events/subscriptions, version/conflict processing and readiness-gated request release. A fresh origin is also the straightforward required lineage reset for a new session-1 proof: existing origins are already at session 2/round 3 and session 5/round 9; a fresh coordinator rejects an origin that skips its session-1 history, and a fresh book starts at session 0. Existing origin bytecode is 3,759 bytes (matching current artifact length), but that does not reset its state. Replaying old origin history is a different experiment with old cutoffs and is not the planned fresh run.

MockUSD can be reused if its identity, 18 decimals and owner are rechecked. The newer historical token `0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d` has **205 MockUSD** in the known payer address, **zero** in the short address, and its owner is the known deployer. A single payer may use `depositMarginFor` for both parties. For the concrete 100/100 initial margin, 5 coverage and 50 short-margin repair case, total funding is **255 MockUSD**, so **50 MockUSD additional mint** is required if reusing this balance. Existing claims in the active historical book are separate locked accounting and must not be counted. Alternatively deploy a fresh MockUSD and mint the full 255. No mint occurred during this preflight.

### Callback gas must match current source

Do not silently reuse the historical **350,000 open / 600,000 close** values. The actual Unichain proxy currently reserves 80,000 + 50,000 gas before forwarding; 350,000 leaves approximately 220,000. The retained current-source cold proxy test reports 295,955 gas for open, 362,957 for positive-deficit close and 59,149 for replay under a 500,000 frame with 100,000 reserved. That local model does not certify actual provider delivery, but it makes historical 350,000 an unsafe unverified assumption for new receipt storage. A concrete candidate is **500,000 open / 600,000 close**, followed by new source-exact simulation and actual receipt checks. The existing scripts accept it; update only the new run's public config. Source: `evidence/completion/verification.md:Gas scope`, `evidence/completion/gas-model.txt`, `test/integration/ReceiptSemantics.t.sol`, `script/DeployConfig.sol:readCallbackGas`.

## Exact deployment and recovery sequence

All writes below belong to the parent/operator. Existing script `check()` functions are configuration checks, not chain-readiness proof. Do not let Forge auto-load a stale private environment or expose signing options in captured logs.

1. Pin source/artifact hashes and choose the new public config: chain IDs 84532/5318007/1301; same five-label instrument; distinct long/short; position `1e18`, minimum margin `50e18`, zero holding fee; candidate close gas 600000/open gas 500000; max provider debt zero. Choose cutoff from actual chain times with sufficient operator/transport allowance, strictly inside the origin's 31-day maximum. No latency target is asserted here.
2. After adequate funding, `DeployBase.run()` → `new ReferenceSession(reporter,instrument)`. Confirm deployment receipt/code, reporter and fresh session/round zero; propagate only its accepted address.
3. `DeployReactive.run()` → `new SessionContinuityReactive(owner,84532,newOrigin,instrumentKey,1301,SYSTEM,closeGas,openGas,0)`. Constructor subscribes to `SessionAction` at the exact origin/instrument.
4. `DeployUnichain.run()` → optionally `new MockUSD`, then `new SessionBook(Config)`. Reused collateral requires `AFTERHOURS_DEPLOY_MOCK_COLLATERAL=false`; fresh collateral requires no injected collateral address. Verify all party, collateral, origin and fee identities.
5. `BindBookCoordinator.run()` → `newBook.bindCoordinator(newCoordinator)` as book deployer. `ConfigureReactive.run()` → `newCoordinator.configureDestination(newBook,closeGas,openGas)` as coordinator owner. This subscribes to **both** exact-book `Acknowledgement` and instrument-filtered `EconomicReadiness`; no origin action may be submitted before binding/configuration and reserves are verified.
6. Deposit provider reserves at their two providers using `depositTo`. Mint only any missing collateral; approve exactly the new book for the planned 255e18 aggregate if one payer is used. `depositMarginFor(long,100e18)` and `depositMarginFor(short,100e18)` before the first callback. Capture every receipt. Run `fund-check` against the **new** accepted manifest, plus `CheckDeployment.check()` with Base's verified public alternative. The latter validates identities and accounting but not source correspondence or actual subscriptions.
7. Reporter `newOrigin.submitOpen(1,100e18,openTime,cutoff1)` using actual permitted timestamps. Retain origin `SessionAction`, Reactive `CallbackRequested` and destination `Acknowledgement(replayed=false)`; wait for the returning `AcknowledgementRecorded`. Confirm book ACTIVE/session1/round1 and both claims 100e18 before submitting orders.
8. Construct EIP-712 orders for domain `AFTERHOURS_BOOK`, version `1`, chain1301, **new book**, correct instrument/session1/round1/size1e18/side/nonce/expiry=cutoff1. Each party signs **and sends its own `submitOrder`** (`msg.sender == order.party`; there is no relayer shortcut). Confirm a complete pair; otherwise a close will not create the intended PnL/deficit.
9. Reporter `submitClose(1,205e18,closeTime,cutoff1,reason)`: scheduled reason1 only at/after the cutoff; if an early close is chosen it must use explicit unscheduled reason2 and precede cutoff. Retain the exact close origin/react/callback/ACK-return receipts. Expect immutable close ACK long205e18/short0/escrow200e18/deficit5e18, PAUSED_INSOLVENT, and readiness mask2.
10. Prequeue only one authorized `submitOpen(2,205e18,openTime2,cutoff2)` after `closeTime`, retaining the original payload. Wait for Reactive to store it and confirm **zero next-open requests** while readiness is incomplete. The required close ACK return must be observed, not inferred from the destination receipt.
11. Same funded approved payer: `newBook.coverDeficit(3e18)` → deficit2e18, mask2; then `coverDeficit(2e18)` → deficit0, CLOSED, mask11. Finally `depositMarginFor(short,50e18)` → mask15. Retain each exact-close identity/version and its Reactive processing receipt. The historical ACK remains deficit5e18; repair does not rewrite it.
12. Join semantics: `react` → `_onEconomicReadiness` / `_onAcknowledgement` / `_onOrigin` → `_tryRequestOpen(2)` releases **one initial** next-open request only when the exact unconflicted prior ACK, authorized next-open and latest mask15 readiness all exist. Capture `EconomicReadinessRecorded` and `CallbackRequested` from that transaction. No `resumeOpenAfterCoverage` call is needed for the successful join.
13. Wait for actual proxy delivery and destination `Acknowledgement(replayed=false)` for session2/round3; then ACK return. Confirm book ACTIVE, long205e18/short50e18/escrow255e18/deficit0, processed transition true, and `assertAccounting()` success. Readiness/request alone is not activation.
14. Record chain-specific receipt/block clocks and source hashes, provider reserves/debts before and after, cutoff margin and failures. Do not claim latency or finality from unrelated-chain timestamp subtraction. Preserve historical evidence as historical.

## Automation and evidence gaps to resolve before the run

- **No checked-in end-to-end public readiness runner exists.** The five deployment/binding/configuration scripts exist, as do `CheckDeployment`, `fund-check`, `capture-deployment`, historical receipt measurement, EIP-712 manual commands and local fixture recovery runners. `tools/run-recovery-budget.mjs` is explicitly local-only, uses a configured fixture proxy and is not a public-chain executor.
- **The current `tools/measure.mjs` cannot verify this new positive-deficit close.** `tools/lib/correlation.mjs:readDestinationAck` line133 rejects every nonzero ACK deficit, even after valid repair. Do not edit the original receipt or zero its deficit to pass. Build a separate recovery evidence verifier or explicitly version the parser with regression tests preserving the historical zero-deficit check. It must retain all three close economics, coverage/readiness revisions and joining transaction identity.
- The verifier must enforce canonical receipts/status/code/source identity; exact configured chain/emitter/instrument; close transition and payload digest; nonzero monotonic readiness versions; no equal-version conflicts; masks2→2→11→15 for this concrete path; initial request count0 before readiness and1 at join; immutable original ACK deficit5; repaired final economics; exact original next-open payload; and distinct accepted destination open ACK. Capture source hashes and the returning ACK separately.
- Pre-ready owner calls should be tested via read-only call/simulation if desired; broadcasting eight expected failures wastes gas and adds no happy-path transport evidence. After an actual failed delivery, use `retryCallback(transition)` or `resumeOpenAfterCoverage(sessionId)` only with current readiness and original stored bytes. Eight is the **total request cap including the initial request**, not eight extra retries. Do not run the local withdrawal/delivery-race experiment on public chain merely to reproduce a fixture.
- Polling must be bounded by the plan's remaining cutoff and an explicit spend/request allowance. For no ACK, stop, save receipts and inspect provider debt/failure events before considering a retry. Do not create a second origin open or extend an immutable cutoff in the runner. No invented fixed timing target is proposed.
- `capture-deployment` captures accepted deployment receipt identities; it does not establish runtime equivalence with current source. Verify creation input/runtime with immutables normalized and retain exact public config. The accepted `PUBLIC_PASS` gas metadata in old manifests is historical and must not be copied as a pass for new source.

## Minimal next actions for the parent

1. Treat Lasna funding as a concrete blocker: re-quote the exact final creation input and arrange authorized funding above the **0.350839900005960431 REACT creation-only gap**, plus separately budgeted configuration, reserve and execution charges. No faucet, funding or other network write was attempted here.
2. Prepare the source-exact runner/evidence verifier before spending, including the positive-deficit parser gap and current callback gas choices. Preserve old manifests and old public evidence; use a new dated manifest/directory only after accepted receipts exist.
3. Reuse the known owner-mintable MockUSD only if intentionally chosen, mint the missing 50 MockUSD, and stage both claims using `depositMarginFor`; secure both parties' own order signing/sending through the parent-owned workflow.
4. Only then execute the serialized sequence and publish the resulting scope honestly. Until completed, current readiness behavior remains locally verified source behavior; no fresh deployment or public recovery success is claimed by this report.
