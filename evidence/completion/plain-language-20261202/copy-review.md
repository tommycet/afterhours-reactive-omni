# Plain-language frontend revision — December 2, 2026

The overview, network diagram, recovery drawing, guided replay, recorded failure examples,
round summaries and page metadata now explain the workflow in everyday language.

- “Deficit” becomes “money still owed” or “unpaid debt”.
- “Margin” becomes “funds for the next round”.
- “Callback” becomes “request”; “acknowledgement” becomes “confirmation”.
- “Claims” and “escrow” become the trader balances and money held by the book.
- The main headline is “Finish the old round. Then start the next.”
- The failure example shows plain action labels; original actions and method calls remain under “Technical action”.
- Main round summaries use familiar language; exact session/round IDs, hashes and amounts remain in technical records.
- Missing optional evidence still displays an explicit incomplete-record message.

This pass changes presentation. Contract code, receipt hashes, trace data, evidence validation and recovery matching rules are preserved.
The technical detail disclosures keep their exact data and developer terminology.

Verified the rendered overview contains none of ACK, acknowledgement, callback, deficit,
margin, escrow, lineage, solvency, canonical, ordinal or digest. Desktop/phone screenshots
were inspected. No horizontal overflow at 1440, 1024, 390 or 320 pixels; no page errors.

Validation: 144 frontend tests, TypeScript, production build and all 13 Chromium browser cases passed. The browser cases retain exact receipt links and reject modified proof data. The checks include keyboard controls, reduced motion, mobile navigation and recovery status.
