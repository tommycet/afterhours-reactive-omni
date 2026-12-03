# Public testnet replay — 2026-11-23

## Result

**PASS for the scoped three-chain replay.** Base Sepolia origin events were processed by Reactive Lasna, executed on Unichain Sepolia, and reconciled back on Lasna. The paired session settled from `100` to `205`, produced and covered a `5e18` deficit, withdrew the long claim, and opened the next session at `205` with fresh margins.

Machine-readable evidence: [`../evidence/live/20261123/summary.json`](https://github.com/tommycet/afterhours-reactive-omni/blob/main/evidence/live/20261123/summary.json). Raw receipts, event logs, typed orders, and timestamps are in [`../evidence/live/20261123/`](https://github.com/tommycet/afterhours-reactive-omni/tree/main/evidence/live/20261123/).

## 2026-11-25 follow-up — accepted paired scheduled cutoff

The 2026-11-23 replay remains historical evidence with three distinct paths: session 1 was scheduled but unpaired; session 2 was paired but used an early close and incurred a covered `5e18` deficit; session 3 used the owner-gated coverage resume. The new accepted observation is separate: the matched session-4 pair was closed at its scheduled cutoff (reason `1`, effective time and cutoff `1795598548`) and session 5 opened only after the exact close acknowledgement.

Canonical evidence: [`execution-report.md`](https://github.com/tommycet/afterhours-reactive-omni/blob/main/evidence/live/20261125/paired-cutoff/execution-report.md) and [`paired-scheduled-loop-measured.json`](https://github.com/tommycet/afterhours-reactive-omni/blob/main/evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json).

| Step | Chain | Accepted transaction | Transition |
|---:|---|---|---|
| 1 | Base Sepolia | `0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8` | Scheduled close 4, round 8 |
| 2 | Reactive Lasna | `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5` | Exact close callback request |
| 3 | Unichain Sepolia | `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73` | Exact non-replayed close acknowledgement; paired settlement |
| 4 | Base Sepolia | `0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8` | Open 5, round 9 |
| 5 | Reactive Lasna | `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b` | Exact open callback request |
| 6 | Unichain Sepolia | `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334` | Exact non-replayed open acknowledgement |

The measured artifact has `acceptedObservation=true`, `structuralOnly=false`, `requiredSafe=true`, and `requiredFinalized=false`. The safe gate passed for all six receipts; both Unichain acknowledgements had `safe.observed=true` and `finalized.observed=false` at observation, so no finalized claim is made. The complete close-4 → open-5 loop took `382s`, including the `376s` operator interval, and passed the explicit `600s` rehearsal budget. These are independent-chain block-header observations at one-second granularity, not an end-to-end percentile or latency SLA.

Final accounting was `ACTIVE` at session 5 / round 9, with claims `50e18` / `50e18`, escrow and book collateral `100e18`, and outstanding deficit `0`; `assertAccounting()` passed.

## Deployment

| Chain | Contract | Address | Deployment transaction |
|---|---|---|---|
| Base Sepolia (`84532`) | `ReferenceSession` | `0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0` | [`0xb1a8a37a…31d15`](https://sepolia.basescan.org/tx/0xb1a8a37aba72e58528e78f20b8e28cf5ac168cb56f195d90c6f3965775c31d15) |
| Reactive Lasna (`5318007`) | `SessionContinuityReactive` | `0x47ba1994186C66E5Dc291E0078e40a658baAa875` | [`0xd1af0ed1…4074c`](https://lasna.reactscan.net/tx/0xd1af0ed15e40e5cbabed9c9b652e9e7743a264223d1e7cfc91fdd3ed0224074c) |
| Unichain Sepolia (`1301`) | `SessionBook` | `0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5` | [`0xd585926f…3618f`](https://sepolia.uniscan.xyz/tx/0xd585926f6e81774db035ae45ac493f9ca168f8f66d71d2576393f7f4ff03618f) |
| Unichain Sepolia (`1301`) | `MockUSD` | `0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d` | [`0x2bec24d4…7494c`](https://sepolia.uniscan.xyz/tx/0x2bec24d44640e437ae449c40fdd7b2fc022921ad8bb8a1b96cb12021e4f7494c) |

Coordinator binding: [`0xf389f9a1…84855d`](https://lasna.reactscan.net/tx/0xf389f9a1c539ec329481dcb315a0da55cff4152cf37177777593b74e6e84855d). Destination configuration: [`0x767f8ac3…938c14`](https://lasna.reactscan.net/tx/0x767f8ac3215e43a1f568459a5f80f96db223e5d8c7c98c9b61526958ca938c14).

## Replay transactions

| Step | Base origin | Lasna request / reconciliation | Unichain execution |
|---|---|---|---|
| Open session 1 | [`0x65288c7b…edab2c`](https://sepolia.basescan.org/tx/0x65288c7b5090b1e8e0baa4c4846d5c1e85647a47382c558cdc0b7a9498edab2c) | request [`0xb243ba50…72c364`](https://lasna.reactscan.net/tx/0xb243ba50fcf9e97347660117b655f77f74cd389b20536cd3c3468e725472c364); ack [`0x46541f6c…bfb880`](https://lasna.reactscan.net/tx/0x46541f6c15cda2a6edd078b72952f4ac5cde28a101ec00b0099d3409e4bfb880) | [`0x923400f5…1c03dd`](https://sepolia.uniscan.xyz/tx/0x923400f51da543912cb1a12200e5266d3c12e9ed0e2e6351bc01bed7d41c03dd) |
| Scheduled close 1, unpaired | [`0x03774b93…80058da`](https://sepolia.basescan.org/tx/0x03774b930b4d0deb4b156206c5fc7d3b0b1431f481f1c8bb99139f95080058da) | request [`0x438cf4fe…05b4b`](https://lasna.reactscan.net/tx/0x438cf4fef953591a03565e2eb85c9ad5f250ee13387b505d985f6211aec05b4b); ack [`0x7cf9ca99…099457`](https://lasna.reactscan.net/tx/0x7cf9ca99969816d7b67544b5b91b9cac3dc50f6b52ba61a598aa66e15d099457) | [`0x483283eb…4751bb`](https://sepolia.uniscan.xyz/tx/0x483283eb885222c824010d910b6878087facd6ea4972a258e7b3fbedff4751bb) |
| Open session 2 | [`0x379b1b80…d4f583`](https://sepolia.basescan.org/tx/0x379b1b80c076baa77ff1053e3247bd3c66aab42033e3c43d7cec1a72a4d4f583) | request [`0x8788f935…a237cb`](https://lasna.reactscan.net/tx/0x8788f93587e9f92f9777f2db795ffba1d8ad78e034206029e401fa7404a237cb); ack [`0x48ee220f…18df1fb`](https://lasna.reactscan.net/tx/0x48ee220fc88a521ccced2936881c52ddd4ff63491e1ef64630bb35c9e18df1fb) | [`0xaff24012…d318c7`](https://sepolia.uniscan.xyz/tx/0xaff240124bc91f87f590bdf4beb94b5f0cb2fbcaecfa9f2519edee880dd318c7) |
| Matched orders, session 2 | — | — | long [`0xf2dcaca9…1ff2f80`](https://sepolia.uniscan.xyz/tx/0xf2dcaca98228164369ee97db64a9d71e3a70ef5302fed70be247e18b01ff2f80); short [`0xcf180859…07ec9c18e`](https://sepolia.uniscan.xyz/tx/0xcf180859b1a17b4689b8f2f5bf6ed5650ac16c8657994b1e501630007ec9c18e) |
| Early close 2 at `205` | [`0x4a06e7cb…a6c33a`](https://sepolia.basescan.org/tx/0x4a06e7cbaa2188cd9c85d6b361c12263ec615d4e8a61e611a1d8a8943ca6c33a) | request [`0x9ede88e3…b67562a`](https://lasna.reactscan.net/tx/0x9ede88e3f1118ee7363f8ec65c85645e819d7bd6b1f2647e6192c48d0b67562a); ack [`0x04dce90e…4652850b`](https://lasna.reactscan.net/tx/0x04dce90eaf6b239d05c8488b649378f3e779c8223cee7dc59dc976af4652850b) | [`0x7a6fd46d…1a6934fa`](https://sepolia.uniscan.xyz/tx/0x7a6fd46d16012458f189d3d8018f85c2c09442cb5e5ee05db3750cfc1a6934fa) |
| Cover `5e18`; withdraw `205e18` | — | — | cover [`0x86d02fde…ee34f1c4`](https://sepolia.uniscan.xyz/tx/0x86d02fde5b01df63e33f6393c7d941dd1170a94a3421a305231811feee34f1c4); withdrawal [`0x4e07ac66…cce0837f`](https://sepolia.uniscan.xyz/tx/0x4e07ac66ff4082664e0d85fb9c610d0e58899571f950efe15651c688cce0837f) |
| Fresh session-3 margins | — | — | long [`0x9414670e…d1288d`](https://sepolia.uniscan.xyz/tx/0x9414670e11dba721a71d6d82c8085f8708ac18657c9db5971fdb31aa43d1288d); short [`0xb2e15e58…a7521c3`](https://sepolia.uniscan.xyz/tx/0xb2e15e58d93f79d767625d238542630aefb92d892789ec6da1931e048a7521c3) |
| Open session 3 after coverage | [`0x220cfde0…a50bedf`](https://sepolia.basescan.org/tx/0x220cfde08dab3ae7ef25a7a245c162c3b59656c786bca6cdc9c5efaf8a50bedf) | resume/request [`0x2046ac63…733f0`](https://lasna.reactscan.net/tx/0x2046ac6391260817297bba0811fff5204b6f656b87497745c586008b532733f0); ack [`0x5effc059…d6f9ff`](https://lasna.reactscan.net/tx/0x5effc0592e080c88080d3bb44ce21ecb8e93a71042ff6b1252928dfd85d6f9ff) | [`0x8b4f8315…909b39`](https://sepolia.uniscan.xyz/tx/0x8b4f8315212e9f48ea53778643657772291dda7084d5c0a344628c374d909b39) |

## Observed execution and accounting

Session-2 close produced exactly:

| Field | Value |
|---|---:|
| Long claim | `205e18` |
| Short claim | `0` |
| Fee claim | `0` |
| Accounted escrow | `200e18` |
| Outstanding deficit | `5e18` |
| Phase | `PAUSED_INSOLVENT` |

At the 2026-11-23 observation, after coverage and withdrawal, fresh `50e18` deposits were made for each party. Session 3 had been explicitly released with `resumeOpenAfterCoverage(3)` and was `ACTIVE` at round `5`, basis `205e18`, with zero deficit. This is a historical state, superseded by the later sessions above.

| React execution | Gas used |
|---|---:|
| Open 1 | 395,909 |
| Close 1 | 416,245 |
| Open 2 | 451,468 |
| Close 2 | 425,673 |
| Open 3 resume-only transaction | 120,355 |

Maximum observed: **451,468**, below the **900,000** gate. The open-3 figure excludes origin-event processing because that occurred in a separate React transaction.

## Claim limits

- Session 1 missed its order cutoff. No orders were broadcast for it; it was closed unpaired at basis with zero deficit.
- Session 2 used the valid **unscheduled early-close** path, not a scheduled cutoff close. At the 2026-11-23 replay, scheduled-close behavior was covered by session 1 at zero deficit and by local canonical tests; the 2026-11-25 follow-up adds the paired scheduled session-4 close at zero deficit.
- Session 3 demonstrated the explicit owner-gated coverage resume path; it was not released automatically by a second close acknowledgement.
- Replay evidence was verified. The deployed UI had not been exercised **at the 2026-11-23 replay observation**; that limitation is historical and does not describe the current five-session UI.
- Public RPC `latest` reads occasionally lagged exact receipt blocks. Accounting claims were checked at receipt blocks when necessary.
- MockUSD and all native balances are testnet-only.

## Reproduce historical 2026-11-23 validation

From the repository root, with `BASE_RPC`, `REACTIVE_RPC`, and `UNICHAIN_RPC` set directly or through `.env`, the following reproduces the original replay checks. The inline `currentSession` and `currentRound` results are historical expectations for that observation, not current-state assertions; the accepted session-4 → session-5 observation ended at session 5 / round 9.

```bash
bash tools/verify-live-receipts.sh
# Independently verified successful receipts: 46

if [[ -f .env ]]; then set -a; source .env; set +a; fi
while IFS= read -r name; do unset "$name"; done < <(env | awk -F= '$1 ~ /^AFTERHOURS_/ {print $1}')
unset REACTIVE_SYSTEM CALLBACK_PROXY
node tools/fund-check.ts \
  --config config/deployments.20261123.json \
  --require-reserves \
  --min-react-reserve-wei 150000000000000000 \
  --min-callback-reserve-wei 4000000000000000

BOOK=0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5
cast call "$BOOK" 'currentSession()(uint64)' --rpc-url "$UNICHAIN_RPC" # 3
cast call "$BOOK" 'currentRound()(uint64)' --rpc-url "$UNICHAIN_RPC"   # 5
cast call "$BOOK" 'entryBasis()(int256)' --rpc-url "$UNICHAIN_RPC"     # 205e18
cast call "$BOOK" 'outstandingDeficit()(uint256)' --rpc-url "$UNICHAIN_RPC" # 0
```

The receipt verifier routes each transaction by its destination contract, checks remote hash and success status, normalizes decimal/hex block numbers, and compares the inclusion block.
