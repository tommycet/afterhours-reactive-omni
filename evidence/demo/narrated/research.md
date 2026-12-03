# Narrated demo production notes — 2026-12-02

The user approved the script and sequence before recording. The storyboard retains that approval. The demonstration uses the real production app and clicks through saved contract-test outcomes; it does not pretend these controls execute transactions. Historical public receipts and the newer local recovery flow remain explicitly distinguished.

Research informed these decisions:

- [ElevenLabs speech best practices](https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices): conversational punctuation, natural sentence structure, consistent voice and restrained speed changes. Tested three generic voices; selected en-GB-RyanNeural at -8% for a measured explanation. No voice cloning or impersonation.
- [Playwright video guidance](https://playwright.dev/docs/videos): set the recording dimensions deliberately and finish capture before processing output. This recorder uses Chromium's continuous compositor screencast rather than the former still-image montage, retaining timestamps and every emitted compositor frame.
- [TechSmith screencast guidance](https://www.techsmith.com/blog/how-to-make-a-screencast/): plan the narration and screen actions together; keep the recording focused on one clear task.
- [Microsoft speech synthesis](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-speech-synthesis): neural speech and boundary events. The installed edge-tts client provides the selected voice and measured word boundaries; no private API key is required.

Each speech clip is measured before recording. Actions are scheduled to its returned word boundaries. A visible cursor moves to actual controls before clicking. Production state is never injected or rewritten. The final audio timeline uses actual capture times, including natural pauses for navigation. Captions derive from measured speech boundaries. No background music competes with speech.

Verification covers browser errors, exact recovery states, all six transaction rows, the qualified 382-second measurement, media duration/format, full decoding, audio loudness and clipping, caption timing, and decoded output frames. AI-generated narration is disclosed in the transcript and artifact manifest.
