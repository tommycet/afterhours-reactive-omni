# AFTERHOURS: exact close4/open5 Lasna ACK returns

**Result: both exact ACK returns verified from public Lasna RPC.**
Collected 2026-11-30T10:53:48.500Z via `https://lasna-rpc.rnk.dev/`; `eth_chainId` returned `0x512577` (5318007).

| Transition | Lasna ACK block | Lasna transaction | Receipt | Lasna log index |
|---|---:|---|---|---:|
| close4 / round8 / action2 | 9206807 (`0x8c7c17`) | `0x2339f13b99a8ed344bfbad92152b19e45b1858b2badc8d9ab6fb83da28a3371c` | `0x1` | 1 |
| open5 / round9 / action1 | 9207162 (`0x8c7d7a`) | `0x2b56e7ebb42fe6131ce299058ad3dd6c5b55e7ef5b62f1f3aec6d6be6d75d4e3` | `0x1` | 1 |

Emitter: `0x47ba1994186C66E5Dc291E0078e40a658baAa875` (configured coordinator). Both decoded events have `replayed=false`, `conflicted=false`; all 17 per-match checks in `result.json` passed. Each ACK is two Lasna blocks after its recorded request.

## Exact identities and source references

**close4**
- transitionKey: `0x9feca0548b749749d566c170842bb68562c132a95032ca8c10acc0a2f53c8619`
- payloadDigest: `0xe15d43a692e8dc0a74402e1d0c42043036e2f23045c629b54e53d9de40cd1312`
- Lasna block hash: `0x331a89fedc790524753702bea2ef8c6c01ec650b7462a497a1c54ab3f68c6956`
- Event source txHash: `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73`
- Event source block: 68746131; source log index: 1
- Event source block hash: `0x68797ffba906dd1e224b3bca743f61980a8b948b5bd14d2d79eaa83f554fd427`

**open5**
- transitionKey: `0x0a84c19ee0c9364d190c5a11b0ccb5575d43597697c01f04a26c800788f2e1b1`
- payloadDigest: `0x192ec4142f2eb8f4d09f390135c6038ef7a1cdd5868eeb90df2958318bbff91e`
- Lasna block hash: `0x5f8a1babc458e3b9af6be17ac282a8c2b532f1440cf1aa97625a5241a3213b02`
- Event source txHash: `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334`
- Event source block: 68746510; source log index: 0
- Event source block hash: `0x2468c687b0cd84643a58c397304090437924cc743d9042ae85d9cf3b2dfcb07f`

All source references above exactly match `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json`. The event's `txHash` field references the destination callback transaction, not the Lasna transaction containing the event.

## Reproduction and evidence

`result.json` contains the full actual artifact ABI, raw RPC requests/responses, both raw logs, decoded fields, successful receipts, transactions, canonical block headers, and individual verification checks.

ABI confirmed against `src/reactive/SessionContinuityReactive.sol:80-92` and `out/SessionContinuityReactive.sol/SessionContinuityReactive.json`:

```text
AcknowledgementRecorded(bytes32,bytes32,uint8,uint64,uint64,bool,bool,bytes32,uint256,bytes32,uint256)
```

Topic0: `0x4a0f61485605c882e70b11497d1214dc7049343c99d03cd3afef310912c20863`

Exact bounded log query (1001 inclusive blocks; returned exactly two matching logs):

```json
{"jsonrpc":"2.0","id":3,"method":"eth_getLogs","params":[{"address":"0x47ba1994186C66E5Dc291E0078e40a658baAa875","fromBlock":"0x8c7c15","toBlock":"0x8c7ffd","topics":["0x4a0f61485605c882e70b11497d1214dc7049343c99d03cd3afef310912c20863",["0x9feca0548b749749d566c170842bb68562c132a95032ca8c10acc0a2f53c8619","0x0a84c19ee0c9364d190c5a11b0ccb5575d43597697c01f04a26c800788f2e1b1"]]}]}
```

For each Lasna transaction above, issued `eth_getTransactionReceipt` and `eth_getTransactionByHash`, each with params `["<exact Lasna transaction hash>"]`. Issued `eth_getBlockByNumber` with `["0x8c7c17",false]` and `["0x8c7d7a",false]`; both block hashes match the corresponding receipt and event. Full exact calls are preserved in `result.json.calls`.

The Solidity `_onAcknowledgement` implementation at lines 438-488 checks the destination chain/book, transition request, payload digest/action, session and round before journal acknowledgement and emission. `replayed=false` excludes its duplicate-emission path for both observed events.

## Scope / limitations

No repository files modified; no `.env`/keys read; no funding or transaction submission. Public RPC calls only used read methods. No new safe/finalized assertion is made. Destination receipts were not independently re-fetched (Lasna-only query scope); their identifiers were matched against the canonical evidence. Lasna header timestamps are one second earlier than the destination callback timestamps in that evidence, so no cross-chain wall-clock latency claim is made. No RPC blocker encountered.
Parent independently re-fetched both Lasna receipts from the public RPC and confirmed success status, exact block hash and one matching coordinator event per transaction. This is a separate November 30 evidence supplement; it does not modify the accepted six forward receipts or their timing/finality fields.
