/**
 * In-browser stand-in for the FastAPI backend, used by the static demo build
 * (VITE_DEMO_MODE=true). It answers the same endpoints as the real API with
 * sample data, so the UI code paths are identical. Nothing leaves the browser.
 */
import {
  DEMO_USER, KNOWLEDGE, seedDocuments, seedUsers, type KnowledgeEntry,
} from './data';

type Lang = 'en' | 'hi' | 'pa';

const LANG_NAMES: Record<Lang, string> = { en: 'English', hi: 'Hindi', pa: 'Punjabi' };
const PROVIDER_MODELS: Record<string, string> = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4o-mini',
  granite: 'ibm/granite-3-8b-instruct',
};

const now = () => new Date().toISOString();
const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// State (kept in memory; a page reload starts fresh from the seed data)
// ---------------------------------------------------------------------------
const users: any[] = seedUsers();
const documents: any[] = seedDocuments();
const sessions: any[] = [];
const messages: Record<string, any[]> = {};
const feedback: Record<string, number> = {};
const audit: any[] = [];
let extraQueries = 0;
let extraTokens = 0;

function logEvent(event_type: string, latency_ms = 0, token_count = 0, metadata: any = {}) {
  audit.unshift({
    id: uid('ev'), user_id: DEMO_USER.id, event_type, latency_ms, token_count, metadata, timestamp: now(),
  });
}

// ---------------------------------------------------------------------------
// Retrieval + "generation"
// ---------------------------------------------------------------------------
function detectLanguage(text: string): Lang {
  if (/[਀-੿]/.test(text)) return 'pa';
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  return 'en';
}

function retrieve(question: string): KnowledgeEntry | null {
  const q = question.toLowerCase();
  let best: KnowledgeEntry | null = null;
  let bestScore = 0;
  for (const entry of KNOWLEDGE) {
    let score = 0;
    for (const k of entry.keywords) if (new RegExp(`\\b${k}s?\\b`).test(q)) score += k.length;
    for (const k of entry.localKeywords ?? []) if (question.includes(k)) score += k.length;
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}

const NOT_FOUND: Record<Lang, string> = {
  en: "I couldn't find anything about that in your documents, so I won't guess. Try asking about paid leave, remote work, travel allowances, expense claims, vendor payment terms or password requirements.",
  hi: 'आपके दस्तावेज़ों में इस बारे में कोई जानकारी नहीं मिली, इसलिए मैं अनुमान नहीं लगाऊँगा। छुट्टी, यात्रा भत्ते या घर से काम के बारे में पूछकर देखें।',
  pa: 'ਤੁਹਾਡੇ ਦਸਤਾਵੇਜ਼ਾਂ ਵਿੱਚ ਇਸ ਬਾਰੇ ਕੋਈ ਜਾਣਕਾਰੀ ਨਹੀਂ ਮਿਲੀ, ਇਸ ਲਈ ਮੈਂ ਅੰਦਾਜ਼ਾ ਨਹੀਂ ਲਗਾਵਾਂਗਾ। ਛੁੱਟੀ, ਯਾਤਰਾ ਭੱਤੇ ਜਾਂ ਘਰੋਂ ਕੰਮ ਬਾਰੇ ਪੁੱਛ ਕੇ ਦੇਖੋ।',
};

function buildAnswer(question: string) {
  const lang = detectLanguage(question);
  const entry = retrieve(question);
  const liveDocs = new Set(documents.filter((d) => d.status === 'completed').map((d) => d.id));
  const sources = (entry?.sources ?? []).filter((s) => liveDocs.has(s.doc));

  if (!entry || sources.length === 0) {
    return { text: NOT_FOUND[lang], translation: null, chunks: [], lang };
  }
  const text = entry.answer[lang] ?? entry.answer.en;
  return {
    text,
    translation: lang === 'en' ? null : entry.canonical,
    chunks: sources.map((s, i) => ({
      chunk_id: `chunk_${s.doc}_${s.page}_${i}`,
      document_id: s.doc,
      page: s.page,
      text: s.text,
    })),
    lang,
  };
}

const estimateTokens = (text: string) => Math.max(1, Math.round(text.length / 3.2)) + 600;

function addMessage(sessionId: string, msg: any) {
  (messages[sessionId] ??= []).push({ id: uid('msg'), session_id: sessionId, created_at: now(), feedback_rating: null, tokens_used: 0, response_time_ms: 0, ...msg });
  const s = sessions.find((x) => x.id === sessionId);
  if (s) s.updated_at = now();
}

/** Streams an answer word by word, then stores it, like the SSE endpoint. */
export async function* demoStream(sessionId: string, content: string, provider: string): AsyncGenerator<string> {
  const started = performance.now();
  addMessage(sessionId, { sender: 'user', content });
  await sleep(450 + Math.random() * 350); // "retrieval + reranking"

  const answer = buildAnswer(content);
  const words = answer.text.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 2) {
    yield words.slice(i, i + 2).join('');
    await sleep(18 + Math.random() * 30);
  }

  const latency = Math.round(performance.now() - started);
  const tokens = estimateTokens(content + answer.text);
  addMessage(sessionId, {
    sender: 'ai',
    content: answer.text,
    query_translation: answer.translation,
    retrieved_chunks: answer.chunks,
    tokens_used: tokens,
    response_time_ms: latency,
    llm_provider: provider,
    llm_model: PROVIDER_MODELS[provider] ?? provider,
  });
  extraQueries += 1;
  extraTokens += tokens;
  logEvent('query', latency, tokens, { llm_provider: provider, stream: true, chunks_retrieved: answer.chunks.length, language: LANG_NAMES[answer.lang] });
}

// ---------------------------------------------------------------------------
// Seed conversations (built with the same answer logic as live questions)
// ---------------------------------------------------------------------------
function seedConversation(title: string, questions: string[], hoursAgo: number) {
  const id = uid('sess');
  const t = new Date(Date.now() - hoursAgo * 3600_000).toISOString();
  sessions.push({ id, user_id: DEMO_USER.id, title, created_at: t, updated_at: t });
  questions.forEach((q, i) => {
    const a = buildAnswer(q);
    const created = new Date(Date.now() - hoursAgo * 3600_000 + i * 90_000).toISOString();
    (messages[id] ??= []).push(
      { id: uid('msg'), session_id: id, sender: 'user', content: q, created_at: created, tokens_used: 0, response_time_ms: 0 },
      {
        id: uid('msg'), session_id: id, sender: 'ai', content: a.text, query_translation: a.translation,
        retrieved_chunks: a.chunks, tokens_used: estimateTokens(q + a.text), response_time_ms: 1600 + i * 270,
        llm_provider: 'gemini', llm_model: PROVIDER_MODELS.gemini, created_at: created,
        feedback_rating: i === 0 ? 1 : null,
      },
    );
  });
}
seedConversation('Leave policy questions', ['How many days of paid leave do new employees get?', 'क्या छुट्टी अगले साल में ले जा सकते हैं?'], 2);
seedConversation('Travel reimbursement', ['What is the daily allowance for business travel?', 'What is the deadline for submitting expense claims?'], 26);
seedConversation('Vendor contract review', ['What are the payment terms for vendors?'], 50);
for (let i = 0; i < 14; i++) {
  const type = ['query', 'query', 'cache_hit', 'feedback', 'upload'][i % 5];
  audit.push({
    id: uid('ev'), user_id: users[i % users.length].id, event_type: type,
    latency_ms: type === 'query' ? 1400 + ((i * 337) % 1500) : 0,
    token_count: type === 'query' ? 900 + ((i * 131) % 900) : 0,
    metadata: type === 'query' ? { llm_provider: ['gemini', 'openai'][i % 2], chunks_retrieved: 5, language: ['English', 'Hindi', 'Punjabi'][i % 3] } : { source: 'web' },
    timestamp: new Date(Date.now() - (i + 1) * 47 * 60_000).toISOString(),
  });
}

// ---------------------------------------------------------------------------
// REST-style router
// ---------------------------------------------------------------------------
class DemoHttpError extends Error {}

const docOut = (d: any) => {
  const { sizes: _s, chunks: _c, ...rest } = d;
  return rest;
};

function activity() {
  const base = [312, 405, 388, 496, 471, 604, 0];
  return base.map((events, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { day, events: i === 6 ? 538 + extraQueries : events };
  });
}

export async function demoRequest(endpoint: string, options: RequestInit = {}): Promise<any> {
  const method = (options.method ?? 'GET').toUpperCase();
  const [path, query = ''] = endpoint.split('?');
  const params = new URLSearchParams(query);
  const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
  await sleep(120 + Math.random() * 180); // feel like a network round trip
  let m: RegExpMatchArray | null;

  // --- auth ---
  if (path === '/auth/login' && method === 'POST') {
    return { access_token: 'demo-token', token_type: 'bearer', user: { ...DEMO_USER, email: body?.email || DEMO_USER.email } };
  }
  if (path === '/auth/register' && method === 'POST') {
    DEMO_USER.full_name = body?.full_name || DEMO_USER.full_name;
    return { ...DEMO_USER, email: body?.email };
  }

  // --- documents ---
  if (path === '/documents/' && method === 'GET') return documents.map(docOut);
  if (path === '/documents/upload' && method === 'POST') {
    const file = (body as FormData).get('file') as File;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['pdf', 'docx', 'txt'].includes(ext)) throw new DemoHttpError('Unsupported file type. Allowed extensions: pdf, docx, txt');
    if (file.size > 15 * 1024 * 1024) throw new DemoHttpError('File exceeds maximum size of 15MB.');
    let doc = documents.find((d) => d.name === file.name);
    if (doc) {
      doc.latest_version += 1;
      doc.status = 'processing';
      doc.updated_at = now();
      doc.sizes.push(file.size / (1024 * 1024));
      doc.chunks.push(0);
    } else {
      doc = {
        id: uid('doc'), user_id: DEMO_USER.id, name: file.name, file_type: ext, file_hash: uid('h'),
        latest_version: 1, status: 'processing', error_message: null, created_at: now(), updated_at: now(),
        sizes: [file.size / (1024 * 1024)], chunks: [0],
      };
      documents.unshift(doc);
    }
    logEvent('upload', 0, 0, { file: file.name });
    const target = doc;
    // Simulate OCR, chunking and indexing by the background worker
    setTimeout(() => {
      target.status = 'completed';
      target.chunks[target.chunks.length - 1] = Math.max(3, Math.round(file.size / 1800));
      target.updated_at = now();
    }, 5000);
    return docOut(doc);
  }
  if ((m = path.match(/^\/documents\/([^/]+)\/versions$/))) {
    const doc = documents.find((d) => d.id === m![1]);
    if (!doc) throw new DemoHttpError('Document not found.');
    return doc.sizes.map((size: number, i: number) => ({
      id: `${doc.id}-v${i + 1}`, document_id: doc.id, version_number: i + 1,
      file_path: '', file_size: Math.round(size * 1024 * 1024), chunk_count: doc.chunks[i],
      created_at: new Date(new Date(doc.created_at).getTime() + i * 86_400_000 * 3).toISOString(),
    })).reverse();
  }
  if ((m = path.match(/^\/documents\/([^/]+)$/)) && method === 'DELETE') {
    const i = documents.findIndex((d) => d.id === m![1]);
    if (i >= 0) documents.splice(i, 1);
    return null;
  }

  // --- chat ---
  if (path === '/chat/sessions' && method === 'GET') {
    return [...sessions].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }
  if (path === '/chat/sessions' && method === 'POST') {
    const s = { id: uid('sess'), user_id: DEMO_USER.id, title: body.title, created_at: now(), updated_at: now() };
    sessions.push(s);
    messages[s.id] = [];
    return s;
  }
  if ((m = path.match(/^\/chat\/sessions\/([^/]+)\/messages$/))) {
    return (messages[m[1]] ?? []).map((msg) => ({ ...msg, feedback_rating: feedback[msg.id] ?? msg.feedback_rating ?? null }));
  }
  if ((m = path.match(/^\/chat\/sessions\/([^/]+)$/)) && method === 'DELETE') {
    const i = sessions.findIndex((s) => s.id === m![1]);
    if (i >= 0) sessions.splice(i, 1);
    delete messages[m[1]];
    return null;
  }
  if ((m = path.match(/^\/chat\/messages\/([^/]+)\/feedback$/))) {
    feedback[m[1]] = body.rating;
    logEvent('feedback', 0, 0, { rating: body.rating });
    return { id: uid('fb'), message_id: m[1], rating: body.rating, comment: body.comment ?? null, created_at: now() };
  }

  // --- analytics ---
  if (path === '/analytics/dashboard') {
    const ratings = Object.values(feedback);
    const positive = 412 + ratings.filter((r) => r > 0).length;
    const negative = 58 + ratings.filter((r) => r < 0).length;
    return {
      total_users: 148 + users.length - 4,
      total_documents: 1200 + documents.length,
      total_queries: 18432 + extraQueries,
      daily_active_users: 63,
      avg_latency_ms: 2310,
      total_tokens_consumed: 24871390 + extraTokens,
      activity_chart: activity(),
      feedback_summary: { positive, negative, total: positive + negative },
    };
  }

  // --- admin ---
  if (path === '/admin/users') return users;
  if ((m = path.match(/^\/admin\/users\/([^/]+)\/role$/)) && method === 'PUT') {
    const u = users.find((x) => x.id === m![1]);
    if (!u) throw new DemoHttpError('User not found');
    if (u.id === DEMO_USER.id) throw new DemoHttpError('The demo account stays an admin so every screen remains visible.');
    u.role = params.get('role');
    return u;
  }
  if (path === '/admin/documents') return documents.map(docOut);
  if (path === '/admin/audit-logs') return audit.slice(0, 100);

  throw new DemoHttpError(`Not available in the demo: ${method} ${path}`);
}
