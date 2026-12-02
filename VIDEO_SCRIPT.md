# AFTERHOURS video storyboard

Target: **2:45**, 16:9, readable at 720p, with no background music under technical claims. Show no
private keys or wallet connection. This is a storyboard, not a claim that a video exists anywhere.

Canonical proof: `evidence/live/20261125/paired-cutoff/paired-scheduled-loop-measured.json`, with
`evidence/live/20261125/paired-cutoff/execution-report.md` as its companion report. Lead with that
accepted close-4/open-5 observation separately from current local recovery evidence. The November
public deployment predates immutable-receipt/readiness changes. A new website recording is not a new
chain run. See [recovery mechanism](docs/recovery-mechanism.md) and
[completion verification](evidence/completion/verification.md).

## 0:00-0:15 — Problem and invariant

**Visual:** Open the current static app at the hero, then cut briefly to **ACCOUNTING INVARIANT** in
the protocol section: `claims = accountedEscrow + outstandingDeficit`.

**Narration:** "An issuer-driven close on one chain can leave a cross-chain book racing stale orders.
AFTERHOURS makes the next session consume the exact close lineage, while destination accounting keeps
claims equal to accounted escrow plus any outstanding deficit."

## 0:15-0:30 — Authorized three-chain fixture

**Visual:** Keep **AUTHORIZED FIXTURE / PUBLIC TESTNET** visible. Show Base Sepolia origin → Reactive
Lasna coordinator → Unichain Sepolia book, then select **Inspect accepted proof**.

**Narration:** "This is an authorized reference fixture across three public testnets, not a live
equities feed. Base emits the transition, Reactive requests the bounded callback, and Unichain alone
acknowledges the economic transition."

## 0:30-1:15 — Accepted proof first: six exact receipts

**Visual:** In `#paired-scheduled-proof`, follow all six rows in order. Do not read the hashes aloud;
leave each exact hash on screen long enough to compare with the canonical artifact.

| Step | Evidence | Exact transaction |
|---|---|---|
| 1 | Base Sepolia scheduled close 4, round 8, reason 1 | `0x07a9f5d9c5df870bef8bb1674f957da51290663dc129d3e84561897f0b5559c8` |
| 2 | Reactive Lasna close-4 callback request | `0x756069f7033052f750b75f665f322318f37b90794fb6d04385a37fe29d77d8b5` |
| 3 | Unichain Sepolia close-4 destination acknowledgement | `0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73` |
| 4 | Base Sepolia open 5, round 9 | `0x70c01d80ca1725ec7127ee31623248af45c8972a47e6186773b9d4edbec4b8b8` |
| 5 | Reactive Lasna open-5 callback request | `0x3134d7b242f11b8aa06ea81b8a9676bb845ec22b2f97859c93fbaf7ec3e1bf2b` |
| 6 | Unichain Sepolia open-5 destination acknowledgement | `0x6b54be055ffc9391656d516b1749ae20d570be3b94c511586538234b53bf5334` |

**Narration:** "The accepted observation is session four's paired scheduled close into acknowledged
session five. Its two order receipts paired in round seven before cutoff; the six-receipt route starts
at the round-eight close. Each Lasna transaction is a callback request, not an acknowledgement. The
third and sixth receipts carry the destination acknowledgement events."

## 1:15-1:45 — Exact parent lineage and conserved accounting

**Visual:** Hold on **EXACT PARENT**, **SETTLEMENT CONTINUITY**, and the close-4/open-5 proof strip.
For the full digest, open the canonical JSON beside the app; do not substitute a compact display hash.

```text
scheduled close: session 4 / round 8 → acknowledged open: session 5 / round 9
open.parentDigest == close.recordDigest
0x624eac377eebe180ac24023798ac4fa398f56944c270f2485a345e39e3c19cd7

both destination acknowledgements:
replayed = false
longClaim = 50e18 · shortClaim = 50e18 · feeClaim = 0
accountedEscrow = 100e18 · outstandingDeficit = 0
50e18 + 50e18 + 0 = 100e18 + 0
```

**Narration:** "Open five names close four's record digest as its exact parent. Both destination
acknowledgements are non-replays. Fifty plus fifty in long and short claims, with zero fee, reconciles
to one hundred in accounted escrow plus zero deficit. That is continuity of economic state, not merely
a callback arriving."

## 1:45-2:10 — Receipt, measured envelope, and confidence

**Visual:** Open only the close-4 destination acknowledgement:
<https://sepolia.uniscan.xyz/tx/0x3e853c6cada991e24423008ca9afd3b9467ec5716161e2ff4a75ef8e213faf73>.
Match its hash to row three and show the `Acknowledgement` log. Return to the accepted-proof timing
panel and keep **382s / 600s / PASS** visible.

```text
0s + 3s + 376s operator work + 0s + 3s = 382s
600s explicit rehearsal envelope: PASS
safe gate: passed for all six receipts
Unichain acknowledgements: safe=true · finalized=false at observation
```

**Narration:** "The complete observation took three hundred eighty-two seconds, including three hundred
seventy-six seconds of operator work, and passed its explicit six-hundred-second rehearsal envelope.
This is one operator-inclusive block-header observation, not an end-to-end percentile or latency SLA.
Acceptance required safe observations, not finalized confirmation; no finalized claim is made."

## 2:10-2:28 — Current recovery versus historical deficit

**Visual:** Open **Why wait for readiness?** beside the local guided recovery. Keep its local-source
label visible. If showing Session 2/3 public receipts, identify their owner-assisted path as historical.

**Narration:** "The current local code keeps the original deficit ACK immutable. A separate close-bound
readiness revision joins the close ACK and authorized next open to schedule the first request. Owner
resume and open retry obey the same gate. The destination rechecks real balances and cutoff. This
extension has local test evidence; these older public receipts do not demonstrate it."

## 2:28-2:40 — Read-only evidence and local builder boundaries

**Visual:** Show **Open evidence JSON** and its note that the browser validates the configured operator
artifact without re-querying RPC or inferring finality. Then show **LOCAL TOOL / NO WALLET REQUIRED**.

**Narration:** "The evidence surface is read-only. The local lab only constructs and copies an EIP-712
order payload; it does not sign, submit, or execute. No wallet, private key, or new transaction is part
of this demonstration."

## 2:40-2:45 — Evidence-bounded close

**Visual:** End on the accepted close-4/open-5 proof, with the canonical artifact path visible.

**Narration:** "Six receipts, exact lineage, conserved accounting: accepted close four into open five."

No production deployment, adoption, asset-bridge, or latency-SLA claim. The generated updated MP4
and manifest remain local until actual host synchronization and byte verification. Record the real
published URL after that check, rather than inferring publication from this storyboard.
