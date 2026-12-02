# AFTERHOURS simple frontend correction

Kind: software; a static, read-only public-testnet settlement explorer.

## Goal

Make the default page immediately understandable and visually restrained. Use the hierarchy patterns of Linear, Vercel, and Stripe as references, not their code or assets. Keep every existing evidence and order-building capability available through native disclosures.

## File map

- `web/src/App.tsx`: five-section information architecture, concise copy, simple hero, disclosure boundaries.
- `web/src/styles.css`: one neutral visual system, readable type, responsive layouts, native disclosure styling.
- `web/src/components/PublicEvidence.tsx`: receipts/accounting/provider disclosure; loader and validation unchanged.
- `web/tests/demo.spec.ts`, `web/tests/explorer.test.tsx`, `web/tests/public-evidence.test.tsx`: updated interaction contracts.

## Default reading path

1. Hero: what AFTERHOURS does, two actions, a three-network close → relay → open visual, three proof facts.
2. Accepted proof: paired close and acknowledged next open; all six receipts and accounting behind one disclosure.
3. How it works: three plain-language steps; order builder and contract interface behind separate disclosures.
4. Sessions: five tabs and selected outcome; receipts/accounting/provider readings and historical route behind disclosures.
5. Deployments and limits: three network links and three scope facts; addresses, gas readings, and all limits behind disclosures.

## Visual references

- Linear: restrained navigation, generous negative space, clear product-first hero.
- Vercel: monochrome surfaces, crisp typography, direct actions.
- Stripe: layered complexity revealed progressively rather than presented all at once.

No gradients, dot grids, glow, dense console framing, microtype, decorative technical labels, or copied reference assets.

## Frozen behavior

Keep exact evidence bytes, hashes, accounting, timestamps, URLs, validation, session keyboard behavior, order payload semantics, test IDs, loading/error/recovery, and fail-closed behavior. Disclosure only changes visibility and the interaction needed to reveal content.

## Verification

- Root typecheck, unit tests, build, and browser suite.
- Open each disclosure before asserting its contents.
- Exercise session keyboard navigation, order editing/copy/reset, mobile navigation, and reduced motion.
- Inspect 1440×900 and 390×844 screenshots; check 320px overflow.
- Deploy only the verified production build and check the public URL.
