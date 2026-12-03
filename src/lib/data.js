// Order matters: profiles go to the Pi as a bit mask in this order
// (same list as ALLERGENS in pi/safebite_db.py).
// tags = canonical values the Pi sends in "a" / "t"
export const ALLERGENS = [
  { id: 'milk',      label: 'Süt',                 bg: '#DCEEFA', tags: ['milk'] },
  { id: 'gluten',    label: 'Gluten',              bg: '#FBEBC0', tags: ['gluten'] },
  { id: 'eggs',      label: 'Yumurta',             bg: '#FFF2C4', tags: ['eggs'] },
  { id: 'nuts',      label: 'Kabuklu yemiş',       bg: '#F0DCCB', tags: ['nuts'] },
  { id: 'peanuts',   label: 'Yer fıstığı',         bg: '#F6E2C8', tags: ['peanuts'] },
  { id: 'soy',       label: 'Soya',                bg: '#E3F1C8', tags: ['soybeans'] },
  { id: 'fish',      label: 'Balık',               bg: '#D5EFED', tags: ['fish'] },
  { id: 'shellfish', label: 'Kabuklu deniz ürünü', bg: '#FCDCD4', tags: ['crustaceans', 'molluscs'] },
  { id: 'sesame',    label: 'Susam',               bg: '#EFE9D2', tags: ['sesame-seeds'] },
  { id: 'celery',    label: 'Kereviz',             bg: '#D6EFDF', tags: ['celery'] },
];
export const ALLERGEN = Object.fromEntries(ALLERGENS.map(a => [a.id, a]));

// Other allergens the Pi may report (shown, not matched)
const OTHER_TAGS = {
  'mustard': 'Hardal', 'sulphur-dioxide-and-sulphites': 'Sülfit', 'lupin': 'Acı bakla',
  'crustaceans': 'Kabuklular', 'molluscs': 'Yumuşakçalar',
};

export const SPICE_KEYS = ['none', 'mild', 'hot'];
export const SPICE = {
  none: { label: 'Hiç',  sub: 'Acı yemem',           short: 'Acısız',    color: '#7FBF5B' },
  mild: { label: 'Az',   sub: 'Biraz acı olabilir',  short: 'Az acı',    color: '#F2A03D' },
  hot:  { label: 'Acı',  sub: 'Acıyı severim',       short: 'Acı sever', color: '#E0605A' },
};

export const GUEST = Object.freeze({ id: 'guest', name: 'Misafir', allergens: [], spice: 'mild' });

export function allergenText(p, sep) {
  return p.allergens.length ? p.allergens.map(a => ALLERGEN[a].label).join(sep) : 'Alerjen yok';
}

export function prettyTag(tag) {
  const known = ALLERGENS.find(a => a.tags.length === 1 && a.tags[0] === tag);
  if (known) return known.label;
  if (OTHER_TAGS[tag]) return OTHER_TAGS[tag];
  const s = tag.replace(/-/g, ' ');
  return s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
}

export function newProfileId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

/* Profile <-> compact form sent over Bluetooth: {i, n, a: bit mask, s: 0|1|2} */
export function encodeProfile(p) {
  return {
    i: p.id,
    n: p.name,
    a: ALLERGENS.reduce((mask, a, i) => (p.allergens.includes(a.id) ? mask | (1 << i) : mask), 0),
    s: Math.max(0, SPICE_KEYS.indexOf(p.spice)),
  };
}

export function decodeProfile(o) {
  if (!o || typeof o.i !== 'string' || typeof o.n !== 'string' || typeof o.a !== 'number') return null;
  return {
    id: o.i,
    name: o.n.slice(0, 20),
    allergens: ALLERGENS.filter((a, i) => o.a & (1 << i)).map(a => a.id),
    spice: SPICE_KEYS[o.s] || 'mild',
  };
}
