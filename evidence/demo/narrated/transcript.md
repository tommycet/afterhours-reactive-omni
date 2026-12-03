# AFTERHOURS — narrated demo

AI-generated narration: generic en-GB-RyanNeural voice. Screen capture uses the real production app, recorded tests and historical public receipts.

## 0.60s — overview

Here's the problem Afterhours handles. When trading runs across different blockchains, asking to close a round doesn't mean it's finished. Starting the next one too soon can leave money unresolved.

## 15.93s — networks

Base announces the change. Reactive passes the instruction along. Unichain updates the balances and confirms the result. The next round waits for that confirmation.

## 30.88s — local-test

Let me show you where that matters. This is a recorded contract test, so clicking through it doesn't send money or create transactions.

## 41.65s — missing-money

The round has closed, but five test dollars are still owed. Trading pauses. The system keeps that shortfall visible instead of pretending everything is fine.

## 55.09s — partial-payment

Now we pay three. That helps, but two are still missing. So trading stays closed.

## 64.72s — debt-cleared

Let's pay the rest. The debt's gone. But notice, trading is still closed. One trader doesn't yet have enough money for the next round.

## 77.70s — request

We add the missing funds. Reactive now has the records it needs and asks to open. An opening request still isn't an open market.

## 89.56s — trading-resumes

The trading book checks the money again when the request arrives. This time it passes, and the next round opens. That final check matters if someone withdraws money while the request is travelling.

## 107.47s — public-proof

There's also a public test-network run you can inspect. These six transaction records show round four closing and round five opening across the three networks. Each link opens the original transaction.

## 124.27s — honest-timing

That run took three hundred and eighty-two seconds, including three hundred and seventy-six seconds of manual work. So this demonstrates the handoff, not a six-second speed claim.

## 137.78s — closing

The newer recovery flow is tested locally. Those public transactions show the earlier deployment. The idea is simple: finish the old round, pay what's owed, check the funds, then start the next.
