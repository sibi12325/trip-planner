// Anonymous logging of searches, results and errors, plus feedback.
// Only runs on the Cloudflare site (which has the /api endpoints). No names or IP addresses are stored.
const UID_KEY = 'tripPlanner.uid';
const RECENT_KEY = 'tripPlanner.recent';

export const enabled = typeof location !== 'undefined' && !/github\.io$|^localhost$|^127\./.test(location.hostname);

function uid() {
  let u = localStorage.getItem(UID_KEY);
  if (!u) {
    u = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).toLowerCase();
    localStorage.setItem(UID_KEY, u);
  }
  return u;
}

function remember(entry) {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    list.push({ ts: new Date().toISOString(), ...entry });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(-15)));
  } catch { /* storage full or blocked */ }
}

function post(path, body) {
  if (!enabled) return Promise.resolve(false);
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true })
    .then((r) => r.ok)
    .catch(() => false);
}

export function log(kind, data) {
  const entry = { kind, input: data.input ?? null, output: data.output ?? null, error: data.error ?? null };
  remember(entry);
  return post('/api/log', { uid: uid(), ...entry });
}

let timer = null;
let last = '';
// Log a search once the person stops changing things for a moment, and skip repeats.
export function logSearch(input, output) {
  const key = JSON.stringify(input);
  if (key === last) return;
  clearTimeout(timer);
  timer = setTimeout(() => { last = key; log('search', { input, output }); }, 2500);
}

export function logError(error, context) {
  const msg = error && error.stack ? String(error.stack) : String(error);
  return log('error', { error: msg.slice(0, 1800), input: context || null });
}

export function sendFeedback(message, state) {
  let recentLocal = [];
  try { recentLocal = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { /* ignore */ }
  return post('/api/feedback', { uid: uid(), message, state, recentLocal });
}

export function watchErrors() {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (e) => logError(e.error || e.message, { where: 'window', file: e.filename, line: e.lineno }));
  window.addEventListener('unhandledrejection', (e) => logError(e.reason, { where: 'promise' }));
}
