# n8n setup

The kit ships two n8n Code nodes you paste into a workflow. The `n8n/workflow.json` is a minimal scaffold you can import as a starting point.

## 1. Provision the Assistant

```bash
pip install -r requirements.txt
cp .env.example .env.local   # add OPENAI_API_KEY

python scripts/build_kb.py --input examples/sample-kb.csv --output build/kb.jsonl
python scripts/create_assistant.py --file build/kb.jsonl --name "Demo Bot"
```

The second command writes `assistant_config.json` with the `assistant_id` you need next.

## 2. Configure n8n

In your n8n environment variables:

```
OPENAI_API_KEY=sk-...
ASSISTANT_ID=asst_...     # from assistant_config.json
```

## 3. Build the workflow

Import `n8n/workflow.json` to get a Webhook → Code → Respond scaffold. Replace the placeholder `jsCode` in the **Assistant Chat** node with the contents of `n8n/assistant-chat.code.js`.

For the routed pattern (keyword fallback + LLM), add a second Code node before the Assistant node and paste `n8n/keyword-search.code.js`. Wire an IF node after it on `{{ $json.match !== null }}` — true branch goes straight to Respond, false branch goes to the Assistant.

## 4. Test the webhook

```bash
curl -X POST https://YOUR-N8N/webhook/chat \
  -H 'Content-Type: application/json' \
  -d '{"chatInput":"what are your hours?","sessionId":"local-test"}'
```

Expected response shape:

```json
{ "reply": "We're open Monday through Friday from 9am to 6pm Eastern.", "sessionId": "local-test" }
```

## 5. Refresh the KB

When the CSV changes:

```bash
python scripts/build_kb.py --input my-kb.csv --output build/kb.jsonl
python scripts/create_assistant.py --file build/kb.jsonl --name "Demo Bot"
```

The new `assistant_id` will be different — update the n8n env var.
