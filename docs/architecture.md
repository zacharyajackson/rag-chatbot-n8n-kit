# Architecture

The kit composes a low-latency keyword fallback with OpenAI's Assistants API for retrieval-augmented chat. Both paths are wired in n8n so the workflow can route by confidence:

```
Webhook ─┬─► keyword-search.code.js ─► match found? ─► Respond
         │                              │
         │                              └─ no match
         │                                 │
         └────────────────────────────────►► assistant-chat.code.js ─► Respond
```

## Why two retrieval paths

LLM-only chat is expensive per turn and slow for trivial questions ("what are your hours?"). Routing high-confidence keyword matches to a static answer keeps cost and latency near zero for the common case, and reserves the LLM for genuinely novel questions.

The keyword scorer uses:

- A small synonym dictionary (`SYNONYMS`) for query expansion.
- A stopword list to drop low-signal tokens.
- Bigram and trigram phrase matching for higher confidence on multi-word intents.
- A normalizer that strips common suffixes (`-s`, `-es`, `-ing`, `-ed`).

A score above `MIN_SCORE` short-circuits the LLM. Otherwise, the request is handed off to the Assistant.

## Knowledge base pipeline

```
CSV (intent_key, question, answer) ──► build_kb.py ──► kb.jsonl
                                                          │
                                                          ▼
                                                  create_assistant.py
                                                          │
                                                          ▼
                                        OpenAI file → vector store → Assistant
```

The CSV is the source of truth. Re-run `build_kb.py` and `create_assistant.py` to refresh the Assistant's grounding when the CSV changes.

## State

The example workflow creates a fresh thread per request. For multi-turn conversations, persist `sessionId → threadId` in a database (Postgres, Supabase, Airtable) and pass the existing `threadId` to the assistant-chat node instead of creating a new thread each time.

## Costs

- `text-embedding-3-small`: ~$0.02 per 1M input tokens
- `gpt-4o-mini` (default Assistant model): ~$0.15 in / $0.60 out per 1M tokens

For a knowledge base of a few hundred FAQ rows, the one-time embedding cost is well under $0.01. Per-turn cost depends entirely on conversation length.
