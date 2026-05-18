/**
 * n8n Code Node — keyword + synonym search fallback.
 *
 * Cheaper and zero-latency alternative to LLM retrieval. Useful as either:
 *   (a) a fallback when the Assistant API is rate-limited or unavailable, or
 *   (b) a fast first-pass to route obvious intents without burning tokens.
 *
 * Returns the highest-scoring intent if confidence is above MIN_SCORE,
 * otherwise returns { match: null } and the caller can hand off to the LLM.
 *
 * The KB rows come from a previous node (e.g. read from CSV/Postgres).
 * Expected input shape:
 *   $input.all() → [{ json: { intent_key, question, answer, ...metadata } }]
 *
 * Request:
 *   $json.body?.[0]?.chatInput  (the user message)
 */

const MIN_SCORE = 18;

const SYNONYMS = {
  who: ['person', 'people', 'staff', 'team', 'contact'],
  when: ['time', 'schedule', 'date', 'day'],
  where: ['location', 'place', 'venue', 'address'],
  cost: ['price', 'pricing', 'fee', 'charge', 'amount'],
  buy: ['purchase', 'order', 'get'],
  cancel: ['refund', 'return', 'undo'],
  help: ['support', 'assistance', 'issue', 'problem'],
};

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be', 'been',
  'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
  'should', 'i', 'you', 'we', 'they', 'me', 'us', 'them', 'my', 'your', 'our',
  'tell', 'about', 'show', 'find', 'know', 'please',
]);

function normalize(word) {
  return word.toLowerCase().replace(/(ies|es|s|ing|ed)$/, '').replace(/[^a-z0-9]/g, '');
}

function expand(word) {
  const out = new Set([word]);
  for (const syn of SYNONYMS[word] || []) out.add(syn);
  for (const [base, syns] of Object.entries(SYNONYMS)) {
    if (syns.includes(word)) out.add(base);
  }
  return [...out];
}

function tokenize(input) {
  const words = input
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));

  const phrases = [];
  for (let i = 0; i < words.length - 1; i++) {
    phrases.push(`${words[i]} ${words[i + 1]}`);
    if (i < words.length - 2) phrases.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  return { words, phrases };
}

function score(text, words, phrases) {
  const lower = text.toLowerCase();
  const normalLower = normalize(lower);
  let total = 0;

  for (const phrase of phrases) {
    if (lower.includes(phrase)) total += 20;
  }

  for (const word of words) {
    const expansions = expand(word);
    for (const candidate of expansions) {
      if (lower.includes(candidate)) total += 10;
      if (normalLower.includes(normalize(candidate))) total += 6;
    }
  }
  return total;
}

const payload = $json.body?.[0] || $json.body || $json;
const userMessage = (payload.chatInput || payload.message || '').toString().trim();

if (!userMessage) {
  return [{ json: { match: null, reason: 'empty input' } }];
}

const { words, phrases } = tokenize(userMessage);
const rows = $input.all().map((item) => item.json);

let best = null;
let bestScore = 0;
for (const row of rows) {
  const haystack = [row.question, row.answer, row.intent_key].filter(Boolean).join(' ');
  const s = score(haystack, words, phrases);
  if (s > bestScore) {
    bestScore = s;
    best = row;
  }
}

if (!best || bestScore < MIN_SCORE) {
  return [{ json: { match: null, score: bestScore, reason: 'no confident match' } }];
}

return [{ json: { match: best, score: bestScore } }];
