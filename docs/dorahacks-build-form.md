# DoraHacks Build form: Afterhours

Prepared copy only. The owner has selected Afterhours in the Build selector; this agent has not submitted it.

## Name

Afterhours

## Brief description

A safety check for trading across blockchains: the next round waits until the last is settled, unpaid losses are covered, and enough funds are available.

## Tags

DeFi, Cross-chain, Reactive Network, Smart Contracts, Infrastructure

Choose the closest available tags if DoraHacks uses different labels.

## Logo

Use the default Letter option with A.

## Team info

Afterhours combines smart contract engineering, frontend development, and automated testing around one goal: making it clear when a trading system is ready to continue after a round ends.

Add the actual builder profiles separately. Team size and member names have not been confirmed.

## Build description

## The problem

A trading round should be finished before the next one starts. That gets harder when the instructions and the money live on different blockchains.

A close message can arrive late, arrive twice, or be followed by an open message before settlement is complete. Starting again too early can carry unpaid losses into the next round or leave a trade without enough money behind it.

Afterhours makes those checks part of the contract workflow.

## How it works

Afterhours uses Reactive to coordinate a trading round across Base Sepolia and Unichain Sepolia.

1. A contract on Base publishes the instruction to close the round.
2. Reactive requests settlement on Unichain.
3. The Unichain contract settles the trade and sends back a receipt.
4. The next round waits for the required settlement confirmation, covered losses, and sufficient funds.

The recovery example makes this concrete: if a round ends with 5 tokens unpaid and only 3 are repaid, the remaining 2 still block the next round. Covering that debt is one step. Both sides also need enough funds for the next trade.

The original settlement receipt stays unchanged after repayment. A separate update records whether the system is ready to continue.

## What you can explore

- Follow a recorded close-and-open cycle across all three networks, with links to the transactions.
- Step through examples involving partial repayment, insufficient funds, duplicate messages, conflicting closes, and an early request to reopen.
- Inspect the balances and the reason an action was blocked at each step.
- Watch the narrated walkthrough or explore the dashboard without connecting a wallet.

The recovery examples replay checkpoints produced by Solidity tests. The dashboard labels them separately from public testnet transactions.

## Tech stack

The contracts use Solidity, Foundry, and OpenZeppelin. Reactive Lasna coordinates the workflow between Base Sepolia and Unichain Sepolia.

The frontend uses React, TypeScript, and Vite. Vitest and Playwright cover the interface, alongside contract tests for settlement, accounting, and recovery.

## What has been demonstrated

An earlier version completed a recorded close-and-open cycle across the three public testnets. The repository contains the contract addresses, transaction hashes, and timing report.

The current source adds fixed settlement receipts and recovery checks tied to the specific round that closed. Those newer features are demonstrated through local contract tests and recorded recovery examples; the older public transactions do not establish their deployment.

Afterhours is a prototype for one matched trading pair, using test tokens and an authorized source of test events.

## Links

GitHub Repo: https://github.com/tommycet/afterhours-reactive-omni

Video: https://afterhours-omni.surge.sh/demo/afterhours-demo-narrated.mp4

Website: https://afterhours-omni.surge.sh/

X: Leave blank unless the owner supplies an actual project or personal profile.

LinkedIn: Leave blank unless the owner supplies an actual project or personal profile.

Other: https://github.com/tommycet/afterhours-reactive-omni/blob/main/SUBMISSION.md

## Contact info

Enter the owner's real email address or Telegram handle. No confirmed contact has been supplied.

## Link status

The current website, permanent watch page, MP4, captions and transcript returned HTTP 200 and matched the verified local release on December 2, 2026. The full public MP4 matches SHA256 fe5da0d7771318eb0521f7bd9de5bd4ef1236bb2a582e68c2a2c6c64f0e3668a (10,254,390 bytes), with HTTP 206 seeking. The form no longer depends on a temporary tunnel. Source-release verification is recorded in docs/submission-ready-2026-12-02.md.
