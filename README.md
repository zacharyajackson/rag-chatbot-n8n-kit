# rag-chatbot-n8n-kit

A small kit for building a retrieval-augmented chatbot on n8n + OpenAI. Bring a CSV of FAQs, run two scripts, paste two Code nodes into n8n — you have a working webhook chatbot with a keyword fallback that keeps the common path cheap and fast.

## What's in the box

```
.
├── scripts/
│   ├── build_kb.py            # CSV → JSONL knowledge base
│   └── create_assistant.py    # Uploads JSONL, creates a vector store + Assistant
├── n8n/
│   ├── assistant-chat.code.js # Assistants API chat (LLM path)
│   ├── keyword-search.code.js # Synonym-expanded keyword match (fast path)
│   └── workflow.json          # Minimal Webhook → Code → Respond scaffold
├── examples/
│   └── sample-kb.csv          # 8 rows you can run end-to-end immediately
└── docs/
    ├── architecture.md
    └── n8n-setup.md
```

## Quick start

```bash
pip install -r requirements.txt
cp .env.example .env.local        # add OPENAI_API_KEY

python scripts/build_kb.py --input examples/sample-kb.csv --output build/kb.jsonl
python scripts/create_assistant.py --file build/kb.jsonl --name "Demo Bot"
```

Then in n8n: set `OPENAI_API_KEY` and `ASSISTANT_ID` env vars, import `n8n/workflow.json`, and paste in `assistant-chat.code.js`. See [docs/n8n-setup.md](./docs/n8n-setup.md) for details.

## CSV format

```csv
intent_key,question,answer,category
HOURS_GENERAL,What are your business hours?,We're open Mon-Fri 9-6 ET.,scheduling
```

Required columns: `intent_key`, `question`, `answer`. Any additional columns become metadata on the chunk.

## Why two retrieval paths

The kit ships both a keyword search and an LLM-backed assistant because they have different cost profiles:

| Path | Latency | Cost | Best for |
|------|---------|------|----------|
| `keyword-search.code.js` | <10ms | $0 | "What are your hours?", "Where are you located?" |
| `assistant-chat.code.js` | 1–3s | $$ | Novel or compositional questions |

Route by confidence — if the keyword scorer returns a match above `MIN_SCORE` (default 18), respond with the static answer. Otherwise hand off to the Assistant. See [`docs/architecture.md`](./docs/architecture.md) for the wiring.

## Why this exists

This kit was extracted from a production festival chatbot handling ~50k conversations across one weekend. The two-path retrieval pattern was the difference between a $40 OpenAI bill and a $2000 one — and it dropped p50 latency from ~1.5s to ~80ms on the common questions. Now it's a template you can drop on any FAQ-shaped knowledge base.

## License

MIT — see [LICENSE](./LICENSE).
