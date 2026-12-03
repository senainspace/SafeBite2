import { ALLERGEN } from './data.js';

// Safety rules:
// - no barcode, product not found, empty allergen data, profile without
//   allergens or any error  -> Unverified
// - never "safe" ("güvenli"): a clean result says "none of your allergens listed"
// - a "may contain" (trace) match is also a warning

function tagList(x) {
  return Array.isArray(x)
    ? x.filter(s => typeof s === 'string' && s).map(s => s.toLowerCase().replace(/^[a-z]{2}:/, ''))
    : [];
}

const unverified = (title, sub) => ({ screen: 'Unverified', title, sub });

export function evaluate(r, profile) {
  if (!r || typeof r !== 'object') return unverified('Kontrol edilemedi', 'İstasyondan beklenmeyen veri geldi');
  const name = typeof r.n === 'string' ? r.n : '';

  switch (r.s) {
    case 'ok': break;
    case 'no_barcode': return unverified('Barkod okunamadı', 'Barkodu yakından ve net çekip tekrar dene');
    case 'not_found': return unverified('Ürün bulunamadı', name ? `${name} barkodu veritabanında yok` : 'Veritabanında yok');
    case 'timeout': return unverified('İstasyon cevap vermedi', 'Bağlantıyı kontrol edip tekrar dene');
    case 'send_error': return unverified('Fotoğraf gönderilemedi', 'Gönderirken bağlantı koptu');
    case 'photo_error': return unverified('Fotoğraf okunamadı', 'Fotoğrafı tekrar çek');
    case 'bad_data': return unverified('Kontrol edilemedi', 'İstasyondan beklenmeyen veri geldi');
    default: return unverified('Kontrol edilemedi', 'İstasyon bu ürünü kontrol edemedi');
  }

  const a = tagList(r.a);
  const t = tagList(r.t);
  if (!profile.allergens.length) return unverified('Profilde alerjen yok', 'Ürünleri kontrol etmek için alerjenlerini ekle');
  if (!a.length && !t.length) return unverified('Alerjen bilgisi yok', 'Bu ürün için alerjen bilgisi bulunmuyor');

  const hit = (id, list) => ALLERGEN[id].tags.some(tag => list.includes(tag));
  const found = profile.allergens.filter(id => hit(id, a));
  const trace = profile.allergens.filter(id => !found.includes(id) && hit(id, t));
  // code + full lists are kept for the product page
  const code = typeof r.c === 'string' && /^\d{6,14}$/.test(r.c) ? r.c : '';
  if (found.length || trace.length) return { screen: 'Result', name, code, found, trace, listed: a, traces: t };
  return { screen: 'NoMatch', name, code, listed: a, traces: t };
}

export function parseResult(text) {
  try { return JSON.parse(text); } catch (e) { return { s: 'bad_data' }; }
}
