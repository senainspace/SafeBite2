// Fake station (open the app with ?mock). Same interface as BleStation.

const sleep = ms => new Promise(r => setTimeout(r, ms));

// The fake "Pi database" survives reloads, like the real one.
function loadPi() {
  try { return JSON.parse(localStorage.getItem('sb.mockPi')) || []; } catch (e) { return []; }
}
function savePi(list) {
  try { localStorage.setItem('sb.mockPi', JSON.stringify(list)); } catch (e) { /* ignore */ }
}

export const MOCK_RESULTS = {
  allergic:   { label: 'Alerjen var (süt, kabuklu yemiş)', data: { s: 'ok', c: '8690526095417', n: 'Kakaolu fındık kreması', a: ['milk', 'nuts'], t: ['soybeans'] } },
  trace:      { label: 'Eser miktar (iz)',                 data: { s: 'ok', c: '8690526069500', n: 'Yulaf ezmesi', a: ['gluten'], t: ['nuts', 'milk'] } },
  nomatch:    { label: 'Eşleşme yok (sadece gluten)',      data: { s: 'ok', c: '8690504017301', n: 'Kraker <b>test</b>', a: ['gluten', 'mustard'], t: [] } },
  empty:      { label: 'Alerjen bilgisi boş',              data: { s: 'ok', n: 'Maden suyu', a: [], t: [] } },
  no_barcode: { label: 'Barkod okunamadı',                 data: { s: 'no_barcode' } },
  not_found:  { label: 'Ürün veritabanında yok',           data: { s: 'not_found', n: '8690000000000' } },
  unverified: { label: 'Pi hatası (doğrulanamadı)',        data: { s: 'unverified' } },
  badjson:    { label: 'Bozuk JSON',                       raw: '{"s":"ok","n":"Bro' },
  silent:     { label: 'Cevap yok (zaman aşımı)',          silent: true },
};

export class MockStation {
  constructor() {
    this.isMock = true;
    this.waitReconnect = async () => this.connected;
    this.connected = false;
    this.item = false;
    this.next = 'allergic';
    this.profiles = loadPi();        // stands in for the Pi's SQLite table
    this.onState = () => {};
    this.onResult = () => {};
    this.onProfiles = () => {};
    this.onDisconnect = () => {};
  }

  async connect() {
    await sleep(900);
    this.connected = true;
    this.onState(this.item);
  }

  disconnect() {
    if (!this.connected) return;
    this.connected = false;
    this.onDisconnect();
  }

  hasProfiles() { return this.connected; }

  setItem(present) {
    this.item = present;
    if (this.connected) this.onState(present);
  }

  async sendPhoto(bytes, onProgress, signal) {
    const CHUNK = 180;
    const total = bytes.length;
    let sent = 0;
    while (sent < total) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (!this.connected) throw new Error('Disconnected');
      sent = Math.min(total, sent + CHUNK);
      onProgress(Math.round((sent / total) * 100));
      if (Math.round(sent / CHUNK) % 6 === 0) await sleep(12);
    }
    const r = MOCK_RESULTS[this.next];
    if (r.silent) return;
    setTimeout(() => {
      if (this.connected) this.onResult(r.raw || JSON.stringify(r.data));
    }, 1200);
  }

  async _answer() {
    await sleep(150);
    if (!this.connected) throw new Error('Disconnected');
    return this.profiles.map(p => ({ ...p }));
  }
  listProfiles() { return this._answer(); }
  async productInfo(code) {
    await sleep(400);
    if (!this.connected) throw new Error('Disconnected');
    if (code === '8690504017301') return { found: true, brand: '', quantity: '', ingredients: '' };
    return {
      found: true, brand: 'Örnek <i>marka</i>', quantity: '50 g',
      ingredients: 'Şeker, bitkisel yağ (palm), *fındık* (%13), yağsız *süt tozu*, kakao tozu, '
        + 'emülgatör (*soya* lesitini), aroma verici. ' + 'Uzun metin denemesi. '.repeat(12),
    };
  }
  saveProfile(p) {
    if (this.connected) savePi(this.profiles = [...this.profiles.filter(x => x.i !== p.i), { ...p }]);
    return this._answer();
  }
  deleteProfile(id) {
    if (this.connected) savePi(this.profiles = this.profiles.filter(x => x.i !== id));
    return this._answer();
  }
}
