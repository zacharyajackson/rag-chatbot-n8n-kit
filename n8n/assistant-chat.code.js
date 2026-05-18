/**
 * n8n Code Node — OpenAI Assistants chat with vector-store retrieval.
 *
 * Place between a Webhook node (input) and a Respond to Webhook node (output).
 * Expects request body `{ chatInput, sessionId? }`.
 *
 * Configure:
 *   1. Set OPENAI_API_KEY in your n8n environment.
 *   2. Replace ASSISTANT_ID below with the value from assistant_config.json.
 *   3. (Optional) Configure session-to-thread persistence via a database node
 *      and pass the thread_id into this node instead of creating one each call.
 */

const ASSISTANT_ID = $env.ASSISTANT_ID || 'asst_REPLACE_ME';
const OPENAI_API_KEY = $env.OPENAI_API_KEY;
const POLL_INTERVAL_MS = 750;
const POLL_TIMEOUT_MS = 30_000;

if (!OPENAI_API_KEY) {
  return [{ json: { error: 'OPENAI_API_KEY not set', reply: 'Service unavailable.' } }];
}

const payload = $json.body?.[0] || $json.body || $json;
const userMessage = (payload.chatInput || payload.message || '').toString().trim();
const sessionId = payload.sessionId || 'anonymous';

if (!userMessage) {
  return [{ json: { reply: 'Hi! What can I help you with?', sessionId } }];
}

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${OPENAI_API_KEY}`,
  'OpenAI-Beta': 'assistants=v2',
};

async function openai(path, init = {}) {
  const res = await fetch(`https://api.openai.com/v1${path}`, { ...init, headers });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI ${res.status}: ${err}`);
  }
  return res.json();
}

const thread = await openai('/threads', { method: 'POST', body: JSON.stringify({}) });

await openai(`/threads/${thread.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({ role: 'user', content: userMessage }),
});

let run = await openai(`/threads/${thread.id}/runs`, {
  method: 'POST',
  body: JSON.stringify({ assistant_id: ASSISTANT_ID }),
});

const deadline = Date.now() + POLL_TIMEOUT_MS;
while (['queued', 'in_progress'].includes(run.status) && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  run = await openai(`/threads/${thread.id}/runs/${run.id}`);
}

if (run.status !== 'completed') {
  return [{ json: { error: `run status: ${run.status}`, reply: 'Sorry, I had trouble answering that.', sessionId } }];
}

const messages = await openai(`/threads/${thread.id}/messages?order=desc&limit=1`);
const reply = messages.data?.[0]?.content?.[0]?.text?.value || 'No response.';

return [{ json: { reply, sessionId, threadId: thread.id } }];
