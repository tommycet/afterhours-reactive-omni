# AFTERHOURS modern frontend redesign

Kind: software; a static, read-only cross-chain settlement explorer for protocol reviewers and hackathon judges.

Deal: split hero; graphite-safety-orange because a neutral graphite workbench suits receipt inspection and safety orange marks explicit actions/state; Schibsted Grotesk + JetBrains Mono; sharp radius; nav-centre (nav-cards re-dealt because no photograph cards fit); footer-dark; close-type; dark-band on the evidence explorer; solid buttons; dots mark; liquid-type on the protocol transition statement; no shader, scene, carousel, stock imagery, or additional effect.

## Product and reader

- Audience: Reactive Omni Buildathon judges and protocol reviewers who need to understand the mechanism and verify public evidence quickly.
- Primary task: inspect the accepted close-4/open-5 settlement and its six receipts.
- Primary action, identical in nav/hero/close: `Inspect accepted proof` → `#paired-scheduled-proof`.
- Secondary hero action: `See all five sessions` → `#evidence`.
- Product truth: three public testnets, five selectable sessions, exact artifact-derived accounting, local EIP-712 construction, no wallet/sign/submit/execute behavior.
- Voice: technical-dry with proof. Exact nouns, values, filenames and qualifications; no adoption, production, latency, finality, or winning claims.

## Modern visual system

- Grounds: graphite `#18191b`, surface `#222427`, ink `#eff0f1`, muted `#9c9ea3`, orange `#ff4a1f`; inverse evidence band `#eff0f1` with `#18191b` ink.
- Orange is limited to the primary action, focus, links and small state marks. No gradients, glass, glow, violet, decorative blobs, logo walls, or generic dashboard widgets.
- Typography: Schibsted Grotesk 400 display and 400/500 text; JetBrains Mono 400/500 only for hashes, bytes, chain IDs and JSON. Body copy 16px minimum, labels 13px/500 sentence case, UI metadata 12px minimum, no 8–11px operational text and no tracked uppercase eyebrows.
- Layout: one 1280px wrap, 80px desktop/24px phone gutters, 12-column grid, equal edges. Body copy maximum 62 characters. Sections use Taste's exact 1H/2H boxes and `.g2`/`.g2m` where required; content is cut/recomposed rather than shrunk.
- Surfaces: one hairline and one radius family; no card-in-card text, nested dashboard frames, repeated metric strips, or section-border rhythm.
- Motion: dealt hero entrance, standard hover/press/focus layer, and liquid-type only on the protocol statement. Stable hero evidence at rest; reduced motion and phones retain complete readable content.

## Screen plan

1. `#top`, 1H: split hero; h1 `Cross-chain settlement explorer for protocol reviewers`; 15–30 word mechanism lead; two actions; stable product window showing close-4 and open-5 across the three networks; dock six-receipt, 382s/600s and safe-only facts.
2. `#paired-scheduled-proof`, 2H `.g2`: h2 `Accepted settlement receipts`; group 1 the exact six-stage route and deltas; group 2 exact accounting, operator-inclusive 382s/600s safe-only qualification, and the two paired-order receipts.
3. `#evidence`, 2H `.g2 ground-inverse`: h2 `Five public sessions`; full app-frame with five keyboard-selectable sessions, selected receipt/accounting detail, source validation, and artifact-level provider readings; group 2 `#rail` retains the subordinate historical close-1/open-2 route, 898s/120s FAILED observation and six receipts.
4. `#order-lab`, 1H desktop/2H phone: h2 `Local EIP-712 order builder`; readable field-versus-payload split, local-only copy/reset controls and explicit validity caveats; no transaction mutation controls.
5. `#protocol`, 2H `.g2`: h2 `Signed intent to enforced settlement` with liquid-type; group 1 cutoff/callback/transition rules and exact accounting invariant; group 2 `#lifecycle` signed-intent/acknowledged-enforcement comparison, exact parent and open-5 acknowledgement link.
6. `#deployments`, 2H `.g2`: h2 `Contracts and claim limits`; group 1 three public deployments and 451,468/900,000 gas meter; group 2 `#limits` all seven existing limits and documentation link.
7. `footer.closing`, 1H: close-type primary action, evidence/docs/contracts directory, testnet/no-latency qualification.

## Frozen behavior and evidence contract

- Keep all accepted/historical hashes, blocks, receipt indices, deltas, accounting values, parent lineage, chain IDs, contract addresses, deployment links, documentation links, safe/finalized wording, and seven limits.
- Keep `hero-close-4`, `hero-open-5`, `paired-scheduled-*`, `public-stage-*`, `session-receipt-*`, `public-evidence-*`, `provider-reserve-*`, and `public-deployment-*` hooks.
- Session 4 remains default; all five sessions and keyboard tab behavior remain. Remove the selected-panel remount so tab switches do not refetch the artifact.
- Preserve fail-closed parser/loading/error/recovery behavior and all source/byte/SHA trace validation. Do not mount dormant trace-console components.
- OrderLab keeps exact EIP-712 types/domain/initial values, side-party mapping, field labels, copy and reset. Reset copy becomes `Reset order fields`; no `sample/example` wording.

## Shared implementation selectors

- New shell: `.hero--split`, `.hero__window`, `.hero-route`, `.proof-route`, `.proof-summary`, `.proof-orders`, `.app-frame`, `.evidence-history`, `.protocol-transition`, `.record-limits`.
- Existing evidence hooks remain: `.session-explorer`, `.session-tabs`, `.session-panel`, `.evidence-envelope`, `.session-console`, `.receipt-link-grid > a`, `.session-accounting`, `.provider-reading-grid`.
- Existing order hooks remain: `.order-lab-shell`, `.order-controls`, `.order-fields`, `.payload-panel`.
- `App.tsx` owns section wrappers and headings; active components own their internal semantic markup; `styles.css` is the only page-CSS owner.

## Accessibility and responsive requirements

- Skip link is the first child inside the fixed header wrap; `main#main-content` remains the target. One owner for nav open/close and one for session selection.
- Every control named and at least 44px; visible immediate focus; mobile menu focus trap, Escape, inert background and focus return retained.
- Receipt/request/acknowledgement links remain keyboard reachable and open the exact explorer URL. Provider readings remain explicitly artifact-level.
- Copy success and failure are announced through `aria-live` without fake transaction success.
- Verify 1440×900, 1024×768, 820×1180, 768×1024, 390×844 and 320px overflow/tap/collision behavior. No clipped hero, sideways scroll, hidden open-5 state, or unreadable microtype.

## Execution slices

1. Shell slice: `web/src/App.tsx`, `web/index.html`, vendored liquid-type runtime. Recompose IA/copy/hero/sections while preserving data constants and hooks.
2. Visual slice: `web/src/styles.css` only. Replace the current microtype/nested-panel system with the dealt tokens and responsive screen compositions.
3. Active-component slice: `web/src/components/PublicEvidence.tsx`, `web/src/components/OrderLab.tsx` and focused component tests. Improve semantics/disclosures/announcements without changing evidence or payload behavior.
4. Root integration: `web/tests/demo.spec.ts`, `web/tests/explorer.test.tsx`, any required contract updates, full checks, Taste scripts, rendered screenshot critique and fixes.

## Verification gate

1. Root `bun run typecheck`, `bun run test`, `bun run build`, `bun run test:e2e` once after integration; focused regressions only for changed behavior.
2. Taste copy-lint, consistency (1440/1024/820/768/390), layout check (all five viewports), screenshots, moments check and perf; rebuild before every gate run.
3. Inspect hero, accepted route, selected Session 4/2/1, provider disclosure, order editing/copy/reset, mobile nav, loading/error/recovery and reduced motion in the built site.
4. Independent design/code review; resolve valid findings. Record the hackathon UI screenshot rubric with evidence for every score below 3.
5. Final Jevify `judge_batch` on the completed redesign evidence; inspect all flagged/uncertain units. Never infer a verdict from an HTTP failure.
6. Rebuild affected demo/docs, deploy the verified static build, verify the public surface, update clean export and handoff.
