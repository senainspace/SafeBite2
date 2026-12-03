// On-screen event log for testing on the phone (Bluefy has no developer console).
// Shown when the address contains ?debug
export const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

const lines = [];
const listeners = new Set();

export function dbg(...parts) {
  const t = new Date();
  const time = t.toTimeString().slice(0, 8) + '.' + String(t.getMilliseconds()).padStart(3, '0');
  const text = parts.map(p => (p instanceof Error ? `${p.name}: ${p.message}` : typeof p === 'object' ? JSON.stringify(p) : String(p))).join(' ');
  console.log('[SafeBite]', text);
  if (!DEBUG) return;
  lines.push(time + ' ' + text);
  if (lines.length > 60) lines.shift();
  listeners.forEach(fn => fn([...lines]));
}

export function subscribe(fn) {
  listeners.add(fn);
  fn([...lines]);
  return () => listeners.delete(fn);
}
