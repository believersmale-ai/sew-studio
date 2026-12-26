# Free professional Sewsiness assistant — review only

This candidate uses the existing company Cloudflare Workers Free account and currently approved fixed Gemma 4 26B model. It is independently OFF unless STUDIO_PROFESSIONAL_AI_ENABLED=true and STUDIO_PROFESSIONAL_AI_APPROVED_ACCOUNT exactly matches the approved account, and existing Cloudflare free gates pass. Existing microphone gate and fixed image/text providers must also pass. No AI Gateway, paid account, automatic fallback, subscription change, or paid provider is involved.

## User experience and authority

For general questions, Sewsiness can provide short domain-specific guidance about fabric and style, fitting technique, garment construction, costing principles, production planning, quality and Academy training. It cannot assess live records from its model context. For a model-suggested local operation, the model's narrative is replaced by a fixed explanation and the intent must match a fixed allowlist. The user reviews the canonical question, then manually sends it through the existing scoped assistant. Actual facts and action checks remain local. No automatic writes, messages, images or charges.

A user reviews the normalized generic question before sending, with current adult eligibility and either explicit per-question consent or current optional standing AI-text permission checked by the account/studio revision. During an explicitly started hands-free session, a separate automatic-turn consent and generic AI-text choice are needed; current versioned standing choices can replace repeated identical prompts, not the deliberate Start or browser permission. A small domain vocabulary blocks identifiers, all digits, unknown words, links and unsafe operations; this is a conservative filter, not a perfect PII detector (common words may also be names). No records, measurements, personal data, actual finances, preference history, audio or earlier messages are sent. No additional provider transcript or prompt storage in the app. No model training implied. Existing local typed/voice and garment Style Assist remain available. The combined review handles one turn at a time and waits the existing voice cooldown with the microphone off. Local facts and preferences are never included in professional model requests. Customer consent for garment briefs and explicit preference Save remain separate.

## Budget and limits

- Three general assistant requests per studio per UTC day, max 12 across the platform/day.
- Each attempt reserves 240 neurons under the same advisory lock as style images, text and cloud speech; it increments the existing global style text daily/monthly counters, including older same-day calls. Per-studio garment concept and sketch counters are untouched. Existing global text daily/monthly caps also apply. Failed/uncertain calls do not refund or retry; 60-second conservative lease and 10-second cooldown.
- Shared account cap 8,500 reserved neurons/day. Provider hard free plan ceiling 10,000/day. No paid upgrade; verify plan remains truly free and isolated from other chargeable uses before activation. Reservation is conservative, not exact provider invoiced usage. Remaining capacity may temporarily constrain another free tool; credits are not permanently consumed.
- Max 240 characters and 38 known words per question; max 16,000-byte model envelope; max 400 completion tokens; a single bounded 20-second provider request and 40KB response cap, no tool definitions, no streaming, store:false. Partial model output is not shown or executed. Model output is parsed, validated and rejected if malformed. Cloudflare JSON-mode supported-model docs do not explicitly list Gemma; no claim of guaranteed provider structured-output compliance, no automatic retry. Streaming is supported generally, but strict full reply validation must precede any presentation or action; streaming and full-duplex audio not included.

Official provider references (checked 2026-12-26):
- https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/ (Gemma 4 remains available on Workers Free)
- https://developers.cloudflare.com/workers-ai/platform/pricing/ (10,000 free neurons/day, fixed Gemma pricing and paid-only models)
- https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
- https://developers.cloudflare.com/workers-ai/features/json-mode/

Testing uses synthetic users, mocked provider, isolated PostgreSQL and local browser. No paid account, actual provider request, deployment or production data. Real response quality and actual Android device behavior require a separate approved controlled free verification.
