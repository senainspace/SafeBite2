// Real station over Web Bluetooth (Bluefy on iPhone, Chrome on Windows/Android).
// Same interface as MockStation:
//   connected, item, connect(), disconnect(), sendPhoto(bytes, onProgress, signal, profileId)
//   listProfiles(), saveProfile(encoded), deleteProfile(id)  -> Promise<encoded profiles>
//   callbacks: onState(present), onResult(jsonText), onProfiles(list), onDisconnect()
// Protocol: see pi/station_logic.py
import { dbg } from './debug.js';

export const SERVICE = '12345678-1234-5678-1234-56789abcdef0';
const STATE = '12345678-1234-5678-1234-56789abcdef1';    // Pi -> phone: "1" item, "0" none
const PHOTO = '12345678-1234-5678-1234-56789abcdef2';    // phone -> Pi: "S<size>[:<profile>]", then JPEG chunks
const RESULT = '12345678-1234-5678-1234-56789abcdef3';   // Pi -> phone: JSON result
const PROFILES = '12345678-1234-5678-1234-56789abcdef4'; // both: profile commands / list
const CHUNK = 180;
const PROFILE_TIMEOUT_MS = 6000;
const KEEPALIVE_MS = 15000;        // read the plate state now and then so the link never sits idle
const RETRY_DELAYS = [500, 1500, 3000, 6000]; // automatic reconnect after an unexpected drop

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const text = dataView => decoder.decode(new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength));
const write = (ch, data) => (ch.writeValueWithResponse ? ch.writeValueWithResponse(data) : ch.writeValue(data));

export function bluetoothAvailable() {
  return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth);
}

export class BleStation {
  constructor() {
    this.isMock = false;
    this.connected = false;
    this.item = false;
    this.device = null;
    this.chars = null;
    this.lines = [];               // profile notifications collected until {"end":n}
    this.pending = null;           // waiting profile request
    this.queue = Promise.resolve();
    this.onState = () => {};
    this.onResult = () => {};
    this.onProfiles = () => {};
    this.onDisconnect = () => {};
    this.onReconnecting = () => {};
    this.onReconnect = () => {};
    this.userClosed = false;
    this.busy = false;             // photo being written: no keep-alive reads meanwhile
    this.keepTimer = null;
    this._onGone = () => this._lost();
    this._onState = e => this._setItem(text(e.target.value).trim() === '1');
    this._onResult = e => this.onResult(text(e.target.value));
    this._onProfile = e => this._profileLine(text(e.target.value));
  }

  // Must be called from a user tap (browser rule for requestDevice).
  async connect() {
    if (!bluetoothAvailable()) {
      throw new Error('NO_BLUETOOTH');
    }
    this.userClosed = false;
    if (!this.device) {
      this.device = await navigator.bluetooth.requestDevice({
        // the name filter is a fallback in case the Pi does not advertise the service UUID
        filters: [{ services: [SERVICE] }, { name: 'SafeBite' }],
        optionalServices: [SERVICE],
      });
      this.device.addEventListener('gattserverdisconnected', this._onGone);
    }
    try {
      await this._setup();
    } catch (e) {
      // failed half way: start clean next time (the user may pick another device)
      this._cleanup();
      try { this.device.gatt.disconnect(); } catch (_) { /* ignore */ }
      this.device.removeEventListener('gattserverdisconnected', this._onGone);
      this.device = null;
      throw e;
    }
  }

  // GATT connection + characteristics + notifications (also used for reconnecting).
  async _setup() {
    const server = await this.device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    const [state, photo, result] = await Promise.all(
      [STATE, PHOTO, RESULT].map(u => service.getCharacteristic(u)));
    // older ble.py has no profile characteristic: the app still works, profiles stay local
    const profiles = await service.getCharacteristic(PROFILES).catch(() => null);
    this.chars = { state, photo, result, profiles };

    state.addEventListener('characteristicvaluechanged', this._onState);
    result.addEventListener('characteristicvaluechanged', this._onResult);
    await state.startNotifications();
    await result.startNotifications();
    if (profiles) {
      profiles.addEventListener('characteristicvaluechanged', this._onProfile);
      await profiles.startNotifications();
    }

    this.connected = true;
    // current plate state (an item may already be on it)
    this._setItem(text(await state.readValue()).trim() === '1', true);
    this._startKeepAlive();
  }

  // Resolves true when connected again (automatic reconnect), false if it gave up.
  waitReconnect() {
    if (this.connected) return Promise.resolve(true);
    if (!this.retrying) return Promise.resolve(false);
    return new Promise(resolve => {
      const t = setInterval(() => {
        if (this.connected) { clearInterval(t); resolve(true); }
        else if (!this.retrying) { clearInterval(t); resolve(false); }
      }, 200);
    });
  }

  _startKeepAlive() {
    clearInterval(this.keepTimer);
    this.keepTimer = setInterval(async () => {
      if (!this.connected || !this.chars || this.busy || this.pending) return;
      try {
        // also catches a lost "item" notification
        this._setItem(text(await this.chars.state.readValue()).trim() === '1');
      } catch (e) {
        dbg('keep-alive read failed', e);
      }
    }, KEEPALIVE_MS);
  }

  disconnect() {
    this.userClosed = true;
    if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); // fires _lost
    else this._lost();
  }

  hasProfiles() {
    return Boolean(this.connected && this.chars && this.chars.profiles);
  }

  async sendPhoto(bytes, onProgress, signal, profileId) {
    if (!this.connected || !this.chars) throw new Error('Not connected');
    const ch = this.chars.photo;
    const who = profileId && /^[A-Za-z0-9_-]{1,24}$/.test(profileId) && profileId !== 'guest' ? ':' + profileId : '';
    dbg('sending photo', bytes.length, 'bytes,', Math.ceil(bytes.length / CHUNK), 'chunks, write mode:', ch.writeValueWithResponse ? 'withResponse' : 'writeValue');
    const t0 = Date.now();
    this.busy = true;
    try {
      await write(ch, encoder.encode('S' + bytes.length + who));
      for (let i = 0; i < bytes.length; i += CHUNK) {
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        if (!this.connected) throw new Error('Disconnected');
        await write(ch, bytes.slice(i, i + CHUNK));
        if ((i / CHUNK) % 100 === 99) dbg('chunk', i / CHUNK + 1, 'at', ((Date.now() - t0) / 1000).toFixed(1), 's');
        onProgress(Math.round((Math.min(bytes.length, i + CHUNK) / bytes.length) * 100));
      }
    } finally {
      this.busy = false;
    }
    dbg('photo written in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  }

  /* ---------- profiles (stored in the Pi's SQLite database) ---------- */
  listProfiles() { return this._request('L'); }
  saveProfile(encoded) { return this._request('P' + JSON.stringify(encoded)); }
  deleteProfile(id) { return this._request('D' + id); }

  // Product page: brand, quantity, ingredients text (sent in pieces by the Pi).
  async productInfo(code) {
    if (!/^\d{6,14}$/.test(code || '')) throw new Error('Bad barcode');
    const list = await this._request('I' + code);
    // an older ble.py answers "I" with the profile list: no product details there
    if (list.kind !== 'i' || !list.length) throw new Error('NO_DETAILS');
    const [head, ...parts] = list;
    return {
      found: head.f === 1,
      brand: typeof head.b === 'string' ? head.b : '',
      quantity: typeof head.q === 'string' ? head.q : '',
      ingredients: parts.map(p => (typeof p.x === 'string' ? p.x : '')).join(''),
    };
  }

  // One command at a time; the Pi answers with the full list.
  _request(cmd) {
    const run = () => new Promise((resolve, reject) => {
      if (!this.hasProfiles()) { reject(new Error('NO_PROFILE_SUPPORT')); return; }
      const data = encoder.encode(cmd);
      if (data.length > CHUNK) { reject(new Error('Profile too long')); return; }
      const timer = setTimeout(() => {
        if (this.pending === req) { this.pending = null; reject(new Error('Profile timeout')); }
      }, PROFILE_TIMEOUT_MS);
      const req = {
        resolve: list => { clearTimeout(timer); resolve(list); },
        reject: err => { clearTimeout(timer); reject(err); },
      };
      this.pending = req;
      this.lines = [];
      write(this.chars.profiles, data).catch(e => {
        clearTimeout(timer);
        if (this.pending === req) this.pending = null;
        reject(e);
      });
    });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  _profileLine(line) {
    let o;
    try { o = JSON.parse(line); } catch (e) { return; }
    if (!o || typeof o !== 'object') return;
    if (typeof o.end !== 'number') { this.lines.push(o); return; }
    const list = this.lines;
    this.lines = [];
    if (list.length !== o.end) return;          // a notification was lost: wait for timeout / next list
    Object.defineProperty(list, 'kind', { value: o.k || 'profiles' }); // 'i' = product details
    if (this.pending) {
      const req = this.pending;
      this.pending = null;
      req.resolve(list);
    } else if (list.kind === 'profiles') {
      this.onProfiles(list);                    // another phone changed the profiles
    }
  }

  _setItem(present, force) {
    if (!force && present === this.item) return;
    this.item = present;
    this.onState(present);
  }

  _cleanup() {
    clearInterval(this.keepTimer);
    this.keepTimer = null;
    this.busy = false;
    if (this.chars) {
      this.chars.state.removeEventListener('characteristicvaluechanged', this._onState);
      this.chars.result.removeEventListener('characteristicvaluechanged', this._onResult);
      if (this.chars.profiles) this.chars.profiles.removeEventListener('characteristicvaluechanged', this._onProfile);
    }
    this.chars = null;
    this.lines = [];
    if (this.pending) { this.pending.reject(new Error('Disconnected')); this.pending = null; }
  }

  _lost() {
    const was = this.connected;
    this._cleanup();
    this.connected = false;
    this.item = false;
    if (!was || this.retrying) return;   // a failed reconnect attempt: _retry carries on
    if (this.userClosed || !this.device) { this.onDisconnect(); return; }
    this._retry();
  }

  // Unexpected drop: reconnect on our own (no user tap needed for a device chosen before).
  async _retry() {
    this.retrying = true;
    this.onReconnecting();
    for (const delay of RETRY_DELAYS) {
      await new Promise(r => setTimeout(r, delay));
      if (this.userClosed || !this.device) break;
      try {
        dbg('reconnecting...');
        await this._setup();
        this.retrying = false;
        dbg('reconnected');
        this.onReconnect();
        return;
      } catch (e) {
        dbg('reconnect failed', e);
        this._cleanup();
        this.connected = false;
      }
    }
    this.retrying = false;
    this.onDisconnect();
  }
}
