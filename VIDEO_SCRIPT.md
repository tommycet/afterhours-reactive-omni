# AFTERHOURS narrated demo

Approved by the owner on December 2, 2026. Continuous capture of the production app with actual navigation and clicks. The controls display saved contract-test results; they do not execute transactions. The public run shown is an earlier deployment.

Voice: generic en-GB-RyanNeural, -8%; AI-generated narration, no impersonation. Speech is measured before recording; cursor movement and clicks follow the measured word boundaries. No background music. Captions and a transcript accompany the MP4.

## Recorded sequence

### 0.59s — overview

Here's the problem Afterhours handles. When trading runs across different blockchains, asking to close a round doesn't mean it's finished. Starting the next one too soon can leave money unresolved.

### 15.91s — networks

Base announces the change. Reactive passes the instruction along. Unichain updates the balances and confirms the result. The next round waits for that confirmation.

### 30.87s — local-test

Let me show you where that matters. This is a recorded contract test, so clicking through it doesn't send money or create transactions.

### 41.64s — missing-money

The round has closed, but five test dollars are still owed. Trading pauses. The system keeps that shortfall visible instead of pretending everything is fine.

### 55.08s — partial-payment

Now we pay three. That helps, but two are still missing. So trading stays closed.

### 64.71s — debt-cleared

Let's pay the rest. The debt's gone. But notice, trading is still closed. One trader doesn't yet have enough money for the next round.

### 77.69s — request

We add the missing funds. Reactive now has the records it needs and asks to open. An opening request still isn't an open market.

### 89.55s — trading-resumes

The trading book checks the money again when the request arrives. This time it passes, and the next round opens. That final check matters if someone withdraws money while the request is travelling.

### 107.26s — public-proof

There's also a public test-network run you can inspect. These six transaction records show round four closing and round five opening across the three networks. Each link opens the original transaction.

### 124.04s — honest-timing

That run took three hundred and eighty-two seconds, including three hundred and seventy-six seconds of manual work. So this demonstrates the handoff, not a six-second speed claim.

### 137.56s — closing

The newer recovery flow is tested locally. Those public transactions show the earlier deployment. The idea is simple: finish the old round, pay what's owed, check the funds, then start the next.

## Reproduce

Requirements: Bun dependencies, Playwright Chromium, Python 3 with Pillow, ffmpeg/ffprobe, Tesseract for encoded-pixel checks, and uv for optional voice regeneration. The measured voice clips are retained for offline rendering. A network connection is needed only to regenerate speech.

```sh
uv run --with edge-tts python web/scripts/narrate-demo.py
bun run build
bun run preview --host 127.0.0.1 --port 4173
# In another terminal:
node web/scripts/record-narrated-demo.mjs
python3 web/scripts/render-narrated-demo.py
python3 web/scripts/verify-narrated-demo.py
```

`DEMO_URL` changes the production preview address. `DEMO_WORK_DIR` changes the absolute capture directory (default: `/root/.hermes/cache/scratch/afterhours-narrated`). Keep that directory through rendering and pixel checks. Chromium/encoder versions can change the output bytes; the manifests identify the actual build, evidence, scene clock, voice inputs and finished artifact.

See [production research](evidence/demo/narrated/research.md), [approved storyboard](evidence/demo/narrated/storyboard.json), and [narrated recording manifest](evidence/demo/recording-manifest-narrated.json). The previous captioned still-frame cut remains available separately; this continuous narrated version supersedes it.
