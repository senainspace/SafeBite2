import { ALLERGEN, SPICE } from './data.js';

// Local copy of the profiles. The Pi's SQLite database is the real store;
// this copy lets the app work before connecting. Profiles changed offline are
// marked dirty (deletions go to `deleted`) and sent to the Pi on connect.
// localStorage can throw (private mode, blocked site data): always try/catch.
function get(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch (e) {
    return fallback;
  }
}
function set(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
}

function clean(p) {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || typeof p.name !== 'string') return null;
  return {
    id: p.id,
    name: p.name.slice(0, 20),
    allergens: Array.isArray(p.allergens) ? p.allergens.filter(a => ALLERGEN[a]) : [],
    spice: SPICE[p.spice] ? p.spice : 'mild',
    ...(p.dirty ? { dirty: true } : {}),
  };
}

export function loadProfiles() {
  const list = get('sb.profiles', []);
  return Array.isArray(list) ? list.map(clean).filter(Boolean) : [];
}
export function loadDeleted() {
  const list = get('sb.deleted', []);
  return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
}
export function loadActiveId() {
  // null = nothing chosen yet: the app then uses the first profile
  const id = get('sb.active', null);
  return typeof id === 'string' ? id : null;
}
export function saveLocal(profiles, deleted, activeId) {
  set('sb.profiles', profiles);
  set('sb.deleted', deleted);
  set('sb.active', activeId);
}
