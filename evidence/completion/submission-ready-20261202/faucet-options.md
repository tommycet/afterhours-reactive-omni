# Official Lasna test-lREACT funding options — 2026-12-02

**A direct, permissionless testnet-ETH exchange is available using the project's existing Base Sepolia balance.** The official faucet accepts a normal payable `request(address)` transaction on Base Sepolia and asynchronously pays the named recipient on Lasna. No HTTP claim, login, captcha or wallet-connection website is part of that contract route. **No claim, signing, transaction submission or wallet connection was performed during this research.** The funding procedure below is for the parent/operator, who owns network writes.

## Primary sources and exact URLs

Current official documentation, fetched 2026-12-02:

1. Funding procedure: https://dev.reactive.network/reactive-mainnet#get-testnet-react
2. Explicit-recipient CLI procedure: https://dev.reactive.network/reactive-mainnet#terminal-request
3. Delivery troubleshooting: https://dev.reactive.network/debugging#testnet-react-not-received
4. Official source repository: https://github.com/Reactive-Network/testnet-faucet
5. Pinned source README: https://github.com/Reactive-Network/testnet-faucet/blob/6b69f5be8a330d544f37055c0a1324d2ca4fd904/README.md
6. Pinned origin faucet implementation: https://github.com/Reactive-Network/testnet-faucet/blob/6b69f5be8a330d544f37055c0a1324d2ca4fd904/src/faucet/ReactiveFaucetL1.sol
7. Pinned Lasna payout implementation: https://github.com/Reactive-Network/testnet-faucet/blob/6b69f5be8a330d544f37055c0a1324d2ca4fd904/src/faucet/ReactiveFaucet.sol

The source repository was discovered from the public Reactive-Network organization API, not a guessed faucet service URL. The website links to its official documentation source at https://github.com/Reactive-Network/reactive-docs/tree/main/content/reactive-mainnet.mdx . Source inspection uses the exact pinned faucet revision above. No claim is made that GitHub source alone proves byte-for-byte correspondence with every deployed faucet; live getters and simulations are recorded separately.

## Supported routes and costs

| Source network | Chain ID | Official origin faucet | Result |
|---|---:|---|---|
| Base Sepolia | 84532 | `0x2afaFD298b23b62760711756088F75B7409f5967` | Native lREACT on Lasna 5318007 |
| Ethereum Sepolia | 11155111 | `0x9b9BB25f1A81078C544C829c5EB7822d747Cf434` | Native lREACT on Lasna 5318007 |

Unichain Sepolia is not listed as a funding origin for this faucet. These are testnet assets; no paid mainnet token purchase or bridge is required. The exchange consumes source-chain **test ETH plus its source transaction fee**, so it is not a zero-value, gasless drip.

The public docs state **1 test ETH → 100 lREACT**. The live Lasna payout contracts independently report `exchangeRate=1000000`; their source divides by `EXCHANGE_RATE_FACTOR=10000`, confirming the same ratio. `receive()` uses the source sender as recipient; `request(address)` allows an explicit Lasna recipient. The latter is preferable for exact public-role attribution.

## Exact limits: live state overrides the documentation's advertised cap

The current docs advertise a maximum of 5 test ETH per request and 500 lREACT, with excess not rewarded. **The Base origin contract's actual `max_payout()` at 20:43:32 UTC is only `1000000000000000000` wei = 1 test ETH.** Consequently the observed Base route is capped at **1 test ETH → 100 lREACT** per request, despite the larger Lasna payout ceiling. Amounts proposed below are far below either limit.

The origin source implements `_request(receiver,value)` as:

- Clamp the event amount to `min(value,max_payout)`.
- Require that clamped amount to be greater than zero.
- Emit `PaymentRequest(receiver,amount)`.

There is no sender allowlist, login proof, captcha, address-history mapping, cooldown, daily quota, owner-only request modifier or minimum whole-token amount in that source. Its smallest positive accepted event amount is one wei, subject to the live cap. Owner-only operations are withdrawal and updating the cap, not requesting. The payout implementation adds a pause gate, maximum output, sufficient balance plus gas reserve, authorized system caller and a successful recipient transfer. This establishes source-level permissionless access; it does not promise transport uptime or absence of service-side throttling. No documented per-hour/day rate limit was found in the cited official procedure or implementations. The Ethereum origin's live input cap was not queried, so do not certify its advertised 5-ETH cap from these findings.

The code clamps rather than refunds excess, so use the live origin cap and do not send the documentation maximum without rechecking it. The discrepancy is retained explicitly rather than silently treating docs as a live read.

## Live read-only feasibility for this project

Evidence: `faucet-base-readonly.json`, observed **2026-12-02T20:42:44.387Z**, Base block **66611478**, hash `0x7f25937e6d3f6349a3debbca924793a9d290d43fcaef5e45876de8c1d93712fc`.

- Verified RPC: `https://base-sepolia-rpc.publicnode.com`, `eth_chainId=84532`.
- Known public project signer/Lasna recipient: `0x076f908462543ff08840293115f4fbc6b5eb6956`.
- Its Base balance remains **0.029968983210356490 test ETH**.
- Official Base faucet contains **1,534 bytes** of runtime code. The raw code/hash is retained.
- Read-only `eth_call` succeeds and `eth_estimateGas` returns **25,938 gas** for payable `request(address)` to that recipient with each proposed input below.
- Base `eth_gasPrice` quote: **6,000,000 wei/gas**. Multiplying the estimate gives **155,628,000,000 wei = 0.000000155628 test ETH** execution gas. A Base L1 data fee and any transaction fee cap/headroom are additional; this is not an exact all-in mined fee quote.

| Source input | Expected lREACT at observed rate | Snapshot Base remainder after input + quoted execution gas | Scope |
|---:|---:|---:|---|
| 0.004 test ETH | 0.4 | 0.025968827582356490 | Covers the previously observed creation-only gap; inadequate as a full-run budget |
| 0.01 test ETH | 1 | 0.019968827582356490 | More headroom, but below the earlier illustrative ten-input cap reserve plus creation total |
| 0.02 test ETH | 2 | 0.009968827582356490 | Concrete feasible funding option for parent budget review; source balance remains for Base deployment/actions |

Remainders exclude the additional Base L1 data fee. These are simulated inputs, not submitted faucet requests or received funds. The 0.02 route would take the unchanged Lasna signer balance from the earlier snapshot to approximately **2.023956899994039569 lREACT** only after actual successful payout. Compared with the earlier 0.3747968-lREACT coordinator creation estimate and illustrative 1.12-lREACT ten-input cap reserve, that leaves approximately 0.529160099994039569 lREACT for configuration/reserve-deposit transaction fees and other allowance at those quotes. This arithmetic is a planning comparison, not a guaranteed total run cost or authorization to spend.

## Current official payout contract observations

`faucet-official-live-state.json`, observed **2026-12-02T20:43:32.400Z**; Lasna block **9801820**, hash `0x9e442104e5711715bdd15313d31697328fa14d589c8976b0a1f3c005dab75336`:

| Origin | Official README's Lasna payout contract | Paused | Native balance (wei) | System debt (wei) |
|---|---|---|---:|---:|
| Base | `0xA006550A38e355060e84B2a66aca2B90732f9e4D` | false | 97959407066030701064000 | 0 |
| Ethereum | `0x5cBC52A390E69D9193996AeBFB53F7b97DB6cf51` | false | 91777400085070990658500 | 0 |

Both have code, `max_payout=500e18`, `exchangeRate=1000000`, `gasReserve=10e18`, and zero provider reserves. Their native balances, inherited provider-payment behavior and zero debt are distinct observations; zero reserves do not imply an empty faucet. `chainId()` and `l1()` match their respective documented source chain/faucet. No payout was generated to test transport, and active subscription/delivery health has not been established by an actual request in this research.

## Parent-owned procedure, not executed

1. Re-read both chain IDs, Base signer's spendable balance, Base faucet `max_payout()`, Lasna faucet `paused()`, ratio, balance/gas reserve and provider debt before any write. Retain those observations.
2. Choose one explicit amount within the live cap and the authorized spend budget. The observed project Base balance makes 0.02 test ETH for 2 lREACT feasible without a new account or an external test-ETH faucet.
3. From the existing authorized Base signing workflow, send exactly one payable `request(address)` to `0x2afaFD298b23b62760711756088F75B7409f5967`, naming `0x076f908462543ff08840293115f4fbc6b5eb6956` as Lasna recipient. Use the existing Foundry account flow; official docs' inline private-key example is unnecessary. Do not disclose signing material. The equivalent command shape is provided for review only:

   ```sh
   cast send 0x2afaFD298b23b62760711756088F75B7409f5967 \
     'request(address)' 0x076f908462543ff08840293115f4fbc6b5eb6956 \
     --value 0.02ether \
     --rpc-url https://base-sepolia-rpc.publicnode.com \
     --account <EXISTING_AUTHORIZED_BASE_ACCOUNT>
   ```

4. Save the successful Base receipt and its exact `PaymentRequest(receiver,amount)` event. Then observe Lasna for the corresponding payout transaction and `Dispensed(receiver,amount)` event from the documented Base-route payout contract; verify actual recipient balance increase. The source models an asynchronous Reactive-triggered transfer, so a successful Base transaction alone is not receipt of lREACT.
5. If delivery is missing, retain the source receipt and inspect the official payout contract/system debt and Reactive trace. Do not blindly repeat a payment. Official troubleshooting acknowledges temporary delays of several minutes and points to its support channel; no contact was made and no timing guarantee is asserted here.
6. Only after confirmed funding, re-run the final deployment/reserve preflight. Faucet payout to a signer does not itself create the new coordinator's system-held reserve; reserve funding remains a separate parent-owned `SYSTEM.depositTo(newCoordinator)` step.

## Preserved files and limitations

- `faucet-official-mainnet.txt` / `.html`: current official procedure.
- `faucet-official-debugging.txt`: current troubleshooting text.
- `faucet-official-repos.json`, `faucet-official-source-tree.json`: discovery and pinned source identity.
- `faucet-source-README.md`, `faucet-source-src_faucet_ReactiveFaucetL1.sol`, `faucet-source-src_faucet_ReactiveFaucet.sol`: pinned first-party implementation.
- `faucet-sources-fetch.json`: retrieval metadata, including a **403** from the BaseScan code page. No explorer source-verification claim is made.
- `faucet-base-readonly.json`: successful read-only call/estimate results, raw bytecode and exact budget arithmetic inputs.
- `faucet-official-live-state.json`: live origin limit and Lasna provider/payout observations.

No secret/environment/wallet reads, faucet claims, forms, connections, outbound support messages or chain writes occurred. A fundable official route is established; actual payout remains unperformed.
