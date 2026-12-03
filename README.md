# AFTERHOURS

**Finish the old round. Then start the next.**

AFTERHOURS is a prototype for trading systems that run across blockchains. It keeps the next round closed until the previous round has settled, unpaid losses are covered, and both traders have enough money for the next trade.

[Open the demo](https://afterhours-omni.surge.sh/) · [Watch the 2:34 walkthrough](https://afterhours-omni.surge.sh/demo/) · [Inspect the transactions](#public-testnet-evidence) · [Integrator guide](docs/integrator-guide.md)

[![AFTERHOURS overview showing the close instruction, Reactive coordination, and settlement confirmation across three test networks](web/public/demo/afterhours-demo-narrated-poster.jpg)](https://afterhours-omni.surge.sh/demo/)

**Project status:** built for the Reactive Omni Buildathon, using test tokens and an authorized source of test events. The November public transactions prove the earlier close/open workflow. The current immutable-receipt and recovery-readiness extensions are covered by local contract tests; those older transactions do not prove deployment of the extensions. See [verification and evidence](evidence/completion/verification.md).

## Why this exists

Sending a request to close a trade does not mean the trade has settled. Across chains, messages can arrive late, arrive twice, or arrive in a different order. Starting another round too early can carry unpaid losses forward or leave a trade without enough funds behind it.

AFTERHOURS turns “are we ready to continue?” into an explicit contract workflow. It is intended for protocol engineers evaluating how to coordinate a financial session across chains.

## How it works

The current source separates instructions, coordination, and the trading book:

```mermaid
flowchart LR
    Origin["Base Sepolia<br/>Publish close and open instructions"]
    Reactive["Reactive Lasna<br/>Track settlement and request callbacks"]
    Book["Unichain Sepolia<br/>Settle trades and check funds"]
    Origin -->|Origin events| Reactive
    Reactive -->|Callback requests| Book
    Book -->|Acknowledgement and readiness events| Reactive
```

1. **Close the round.** The Base contract publishes a close instruction. Reactive requests settlement on Unichain.
2. **Confirm what happened.** The Unichain book settles the matched pair and emits an acknowledgement. Reactive records that result separately from its callback request.
3. **Check whether the next round can open.** The current recovery extension combines the exact close acknowledgement, the next-open instruction, and a separate update about debt and available margin. The book checks its own balances again when the open callback arrives.

Reactive does real coordination work: it keeps the event journal, joins related records, rejects conflicting evidence, and controls when a callback may be requested. Repayment and margin deposits remain explicit funding actions. A first valid readiness update can release an open request; later transport retries are bounded and require explicit recovery.

The original settlement receipt stays unchanged after repayment. A separate readiness record describes the repaired state. [Read the contract-level mechanism](docs/recovery-mechanism.md).

## Try the demo

The [hosted application](https://afterhours-omni.surge.sh/) works without a wallet. Its controls inspect recorded results and send no transactions.

- **Guided replay:** follow the recorded public close-and-open cycle and open the transaction links.
- **What can go wrong:** step through early opens, partial repayment, missing margin, conflicting closes, and duplicate messages.
- **Balances and evidence:** inspect the state before and after each action, the Solidity test that produced it, and the raw record.

For a concrete local example, a round closes with **5 MockUSD unpaid**. Paying 3 leaves 2 unpaid. Paying the remaining 2 clears the debt, but the next round still waits for the short trader's missing margin. Once the funds and required records are present, Reactive can request the next open.

These recovery examples replay checkpoints produced by the Solidity tests. The app labels them separately from public testnet evidence and verifies their source manifest before loading them.

Prefer a video? The [narrated walkthrough](https://afterhours-omni.surge.sh/demo/) is **154.246 seconds**, with captions and a transcript. [Direct MP4](https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4) · [Transcript](evidence/demo/narrated/transcript.md) · [Recording manifest](evidence/demo/recording-manifest-narrated.json). Narration is AI-generated with a generic voice.

## Public testnet evidence

The accepted November 25, 2026 recording follows **session 4 closing into session 5 opening**. These are the six forward transactions:

| Stage | Network | Transaction |
|---|---|---|
| Close instruction | Base Sepolia | [`0x07a9…59c8`](https://sepolia.basescan.org/tx/0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8) |
| Close callback request | Reactive Lasna | [`0x7560…d8b5`](https://lasna.reactscan.net/tx/0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5) |
| Close callback and acknowledgement | Unichain Sepolia | [`0x3e85…af73`](https://sepolia.uniscan.xyz/tx/0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73) |
| Next-open instruction | Base Sepolia | [`0x70c0…b8b8`](https://sepolia.basescan.org/tx/0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8) |
| Open callback request | Reactive Lasna | [`0x3134…f2b`](https://lasna.reactscan.net/tx/0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b) |
| Open callback and acknowledgement | Unichain Sepolia | [`0x6b54…5334`](https://sepolia.uniscan.xyz/tx/0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334) |

The [execution report](evidence/live/20261125/paired-cutoff/execution-report.md) correlates the receipts, events, payload identities, and final accounting. The book finished at session 5, round 9, with zero outstanding deficit. A separate [ACK-return supplement](evidence/live/20261130/ack-return.md) retains the two Lasna transactions that recorded the returning acknowledgements. They supplement the six transactions above.

### Timing

The full recorded cycle took **382 seconds, including 376 seconds of operator work** between the close acknowledgement and the next-open instruction. The close leg took 3 seconds; the open leg also took 3 seconds. Those segments do not establish a measured six-second full loop.

The measurement uses independent chain block-header timestamps at one-second granularity. The destination acknowledgements were observed safe, not finalized. The report's 600-second threshold was a manual-rehearsal budget. This is one observed run, without a synchronized benchmark, percentile measurement, or latency guarantee. [Measured JSON](evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json).

### Recorded deployment

| Contract | Network / chain ID | Address |
|---|---|---|
| `ReferenceSession` | Base Sepolia / `84532` | [`0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0`](https://sepolia.basescan.org/address/0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0) |
| `SessionContinuityReactive` | Reactive Lasna / `5318007` | [`0x47ba1994186C66E5Dc291E0078e40a658baAa875`](https://lasna.reactscan.net/address/0x47ba1994186C66E5Dc291E0078e40a658baAa875) |
| `SessionBook` | Unichain Sepolia / `1301` | [`0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5`](https://sepolia.uniscan.xyz/address/0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5) |
| `MockUSD` | Unichain Sepolia / `1301` | [`0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d`](https://sepolia.uniscan.xyz/address/0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d) |

[Deployment manifest](config/deployments.20261123.json) · [Earlier structural-loop report](docs/public-testnet-20261123.md). These addresses identify the recorded deployment, not a deployment of the current recovery extension.

## Local verification

### Run the interface

For the interface, install Git and Bun. From a new checkout:

```sh
git clone https://github.com/tommycet/afterhours-reactive-omni.git
cd afterhours-reactive-omni
bun install --frozen-lockfile
bun run dev
```

Open <http://127.0.0.1:5173>. The included recordings work without an RPC endpoint, private key, or local contract deployment. Run the app through the development server or HTTPS; its integrity checks need Web Crypto and do not support opening the HTML directly from disk.

### Run contract and frontend checks

Protocol checks additionally need Make, Node.js, and Foundry, with `forge` on your `PATH`. The verified environment used **Bun 1.4.5, Node.js 26.13.0, and Foundry 1.10.0**. `foundry.toml` pins Solidity **0.8.29**.

```sh
# Fetch the pinned OpenZeppelin, forge-std, and Reactive Omni dependencies.
make deps

# Build contracts, run Foundry tests, reproduce nine canonical scenarios,
# and check receipt correlation and timing.
make test-local

# Check the frontend and produce web/dist.
bun run typecheck
bun run test
bun run build
```

Dependency installation needs network access. The local checks use fixtures and require no signing credentials, faucet funds, or public testnet RPC.

To focus on the current recovery extension:

```sh
forge test --match-contract 'ReadinessRecoveryTest|ReceiptSemanticsTest|RecoveryBudgetBoundaryTest' -vv
node --test tools/recovery-budget.test.mjs
```

For browser tests:

```sh
bun run test:e2e:install
bun run test:e2e
```

The browser suite builds and serves the production app on port `4173`. See the [acceptance map](docs/acceptance.md) for test-to-requirement coverage. Retained verification includes **94 Solidity tests, 144 frontend tests, and 13 browser cases against the hosted app**; see the [dated verification record and logs](evidence/completion/verification.md) for their exact scope.

## Repository map

| Path | What to find |
|---|---|
| [`src/origin/`](src/origin/) | Authorized source of open/close instructions |
| [`src/reactive/`](src/reactive/) | Reactive event journal, sequencing, and callback requests |
| [`src/destination/`](src/destination/) | Settlement, balances, deficit coverage, and margin checks |
| [`test/`](test/) | Foundry unit and integration tests |
| [`harness/`](harness/) | Canonical Solidity scenario runner |
| [`web/`](web/) | React, TypeScript, and Vite evidence console |
| [`tools/`](tools/) | Receipt verification, timing, trace serving, and release tools |
| [`fixtures/`](fixtures/) and [`evidence/`](evidence/) | Local test recordings and separately retained public receipts |

## Documentation

| Start here when you want to… | Read |
|---|---|
| Adapt the workflow to another protocol | [Integrator guide](docs/integrator-guide.md) |
| Understand immutable receipts, readiness, and retries | [Recovery mechanism](docs/recovery-mechanism.md) |
| Inspect accounting and protocol structure | [Architecture](docs/afterhours/ARCHITECTURE.md) |
| Map failure cases to executable tests | [Acceptance map](docs/acceptance.md) |
| Understand acknowledgement and finality limits | [Finality boundaries](docs/finality.md) |
| Plan a funded public run | [Operator runbook](docs/public-operator-runbook.md) |
| Check the test evidence and its scope | [Verification record](evidence/completion/verification.md) |

## Scope and limits

- **One matched pair and test collateral.** This is a fixed-session prototype with an authorized reference fixture. It has no production market feed, general matching engine, or liquidation system.
- **Confirmation and funds are separate checks.** A readiness observation does not lock collateral. A withdrawal can make a later open fail; the destination checks funds again when the callback executes.
- **Acknowledgement is not finality.** “Safe” in the recorded report is a post-run RPC observation, not a runtime finality gate. Origin parent lineage is checked separately; the destination does not compare parent-digest bytes.
- **Accounting balance does not mean solvency.** The invariant `longClaim + shortClaim + feeClaim = accountedEscrow + outstandingDeficit` includes unpaid debt. Reopening still requires zero deficit and sufficient margin.
- **Current recovery remains locally evidenced.** A fresh public deployment, recovery run, and matching recovery-aware verifier remain outstanding. The older public route does not establish those newer features.
- **No validated adoption or speed advantage.** The repository demonstrates a bounded engineering workflow. It does not establish production readiness, customer demand, or latency superiority.

## Contributing

For bugs, [open an issue](https://github.com/tommycet/afterhours-reactive-omni/issues) with reproduction steps, expected and actual behavior, and the relevant test or evidence record.

For changes:

1. Add or update a Foundry test for settlement or recovery behavior. Keep the Solidity contracts as the source of accounting results.
2. Regenerate affected recordings with `make harness` when changing canonical scenarios; keep local fixtures distinct from public transaction evidence.
3. Run the applicable checks above. Include interface tests for UI behavior, and describe any change to a documented claim or trust assumption.

## Acknowledgements

Built with [Reactive Omni](https://github.com/Reactive-Network/reactive-lib-omni), [OpenZeppelin](https://github.com/OpenZeppelin/openzeppelin-contracts), Foundry, React, TypeScript, and Vite.

Acknowledgement and recovery patterns have prior art in [IBC](https://github.com/cosmos/ibc/blob/main/spec/core/ics-004-channel-and-packet-semantics/README.md), [Pact](https://github.com/PhiBao/pact), [Bell](https://github.com/CryptoZephyr/bell), and [Tidewater](https://github.com/Jean-Regis-M/tidewater). AFTERHOURS focuses on their composition with financial-session accounting, immutable close history, and bounded callback requests.

## License

[MIT](LICENSE).
