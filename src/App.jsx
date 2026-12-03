import { useEffect, useRef, useState } from 'react';
import { ALLERGENS, GUEST, decodeProfile, encodeProfile, newProfileId } from './lib/data.js';
import { loadActiveId, loadDeleted, loadProfiles, saveLocal } from './lib/storage.js';
import { evaluate, parseResult } from './lib/evaluate.js';
import { shrinkPhoto } from './lib/photo.js';
import { MockStation } from './lib/mockStation.js';
import { BleStation } from './lib/bleStation.js';
import { go, useHash } from './lib/router.js';
import Welcome from './screens/Welcome.jsx';
import Product from './screens/Product.jsx';
import { Allergens, Profiles, Spice } from './screens/ProfileScreens.jsx';
import { Connect, Home } from './screens/Station.jsx';
import { Camera, Scanning } from './screens/Scan.jsx';
import { Allergic, NoMatch, Unverified } from './screens/Results.jsx';
import DemoPanel from './components/DemoPanel.jsx';
import DebugPanel from './components/DebugPanel.jsx';
import { DEBUG, dbg } from './lib/debug.js';
import { keepScreenOn } from './lib/wakeLock.js';

const SCREENS = ['Main', 'Allergens', 'Spice', 'Connect', 'Home', 'Camera', 'Scanning',
  'Result', 'NoMatch', 'Unverified', 'Profiles', 'Product'];
const NEEDS_STATION = ['Home', 'Camera', 'Scanning'];
// When the station reports an item ("1"), these screens jump to the camera screen.
// Not while editing a profile, sending a photo or already on the camera.
const TRIGGER_FROM = ['Home', 'Connect', 'Profiles', 'Result', 'NoMatch', 'Unverified', 'Product'];
// Add ?mock to the address to use the fake station (demo panel) instead of Bluetooth.
const USE_MOCK = new URLSearchParams(location.search).has('mock');
const RESULT_SCREENS = ['Result', 'NoMatch', 'Unverified'];
const TIMEOUT_MS = 20000;

// Decide which screen may be shown (e.g. no station -> back to Station screen).
function guard(id, s) {
  if (!SCREENS.includes(id)) return s.hasProfiles ? 'Connect' : 'Main';
  // while reconnecting, a running scan stays on screen (the photo is sent again)
  if (NEEDS_STATION.includes(id) && !s.connected && !(id === 'Scanning' && s.scan && s.reconnecting)) return 'Connect';
  if (id === 'Scanning' && !s.scan) return s.connected ? 'Home' : 'Connect';
  if (RESULT_SCREENS.includes(id) && (!s.result || s.result.screen !== id)) return s.connected ? 'Home' : 'Connect';
  if ((id === 'Allergens' || id === 'Spice') && !s.draft) return 'Profiles';
  if (id === 'Product' && !(s.result && (s.result.screen === 'Result' || s.result.screen === 'NoMatch'))) {
    return s.connected ? 'Home' : 'Connect';
  }
  return id;
}

export default function App() {
  useHash(); // re-render on hash change
  // Read the hash directly: go() changes it synchronously, the hashchange event comes later.
  const hash = location.hash.slice(1);
  const stationRef = useRef(null);
  if (!stationRef.current) stationRef.current = USE_MOCK ? new MockStation() : new BleStation();
  const station = stationRef.current;

  const [profiles, setProfiles] = useState(loadProfiles);
  const [deleted, setDeleted] = useState(loadDeleted);   // deleted offline, not yet on the Pi
  const [activeId, setActiveId] = useState(loadActiveId);
  const [draft, setDraft] = useState(null);
  const [conn, setConn] = useState({ connected: false, connecting: false, error: '' });
  const [item, setItem] = useState(false);
  const [scan, setScan] = useState(null);          // { pct, phase: 'prep' | 'send' | 'reconnect' | 'wait' }
  const [result, setResult] = useState(null);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [info, setInfo] = useState({ code: null, state: 'none', data: null }); // product page details
  const [productFrom, setProductFrom] = useState('Home');

  // Active profile. 'guest' only when chosen; otherwise (new phone, or the chosen
  // profile is gone) the first saved profile is used instead of silently scanning as a guest.
  const profile = profiles.find(p => p.id === activeId)
    || (activeId === 'guest' ? GUEST : profiles[0] || GUEST);
  const screen = guard(hash, { connected: conn.connected, reconnecting: Boolean(conn.reconnecting), scan, result, draft, hasProfiles: profiles.length > 0 });

  // Refs so station callbacks and timers always see the latest values
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const connRef = useRef(conn);
  connRef.current = conn;
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;
  const deletedRef = useRef(deleted);
  deletedRef.current = deleted;
  const scanJob = useRef(null);                    // { ac, timer }

  useEffect(() => { if (screen !== hash) location.replace('#' + screen); }, [screen, hash]);
  useEffect(() => { dbg('screen', screen, hash !== screen ? `(asked ${hash || '-'})` : ''); }, [screen]);
  useEffect(() => { saveLocal(profiles, deleted, activeId); }, [profiles, deleted, activeId]);
  useEffect(() => { keepScreenOn(conn.connected || Boolean(conn.reconnecting)); }, [conn.connected, conn.reconnecting]);

  /* ---------- Scan ---------- */
  function stopScan(reason) {
    const job = scanJob.current;
    if (!job) return;
    dbg('scan stopped:', reason || 'done');
    job.ac.abort();
    clearTimeout(job.timer);
    scanJob.current = null;
    setScan(null);
  }

  function finish(raw) {
    const fromScanning = screenRef.current === 'Scanning';
    stopScan();
    const r = evaluate(raw, profileRef.current);
    dbg('result', JSON.stringify(raw), '->', r.screen);
    setResult(r);
    go(r.screen, fromScanning);
  }

  const photoRef = useRef(null);
  function changePhoto(blob) {
    if (photoRef.current) URL.revokeObjectURL(photoRef.current);
    photoRef.current = blob ? URL.createObjectURL(blob) : null;
    setPhotoUrl(photoRef.current);
  }

  async function handlePhoto(file) {
    dbg('photo picked', file.type || '?', Math.round(file.size / 1024) + ' KB');
    // Open the waiting screen at once, with the photo just taken
    stopScan();
    changePhoto(file);
    const job = { ac: new AbortController(), timer: null };
    scanJob.current = job;
    setScan({ pct: 0, phase: 'prep' });
    go('Scanning', true);

    let blob;
    try {
      blob = await shrinkPhoto(file);
      dbg('photo shrunk', Math.round(blob.size / 1024) + ' KB');
    } catch (e) {
      dbg('photo error', e);
      if (scanJob.current !== job) return;
      changePhoto(null);
      finish({ s: 'photo_error' });
      return;
    }
    if (scanJob.current !== job) return;       // cancelled while preparing
    changePhoto(blob);
    setScan({ pct: 0, phase: 'send' });

    const bytes = new Uint8Array(await blob.arrayBuffer());
    // If the link drops while sending, wait for the automatic reconnect and send again (twice at most).
    for (let attempt = 0; ; attempt++) {
      try {
        await station.sendPhoto(bytes, pct => {
          if (scanJob.current === job) setScan(s => (s && s.pct !== pct ? { ...s, pct } : s));
        }, job.ac.signal, profileRef.current.id);
        break;
      } catch (e) {
        dbg('send error', e, job.ac.signal.aborted ? '(cancelled)' : '');
        if (job.ac.signal.aborted || scanJob.current !== job) return;
        if (attempt < 2 && !station.connected) {
          setScan({ pct: 0, phase: 'reconnect' });
          const back = await station.waitReconnect();
          if (job.ac.signal.aborted || scanJob.current !== job) return;
          if (back) { dbg('sending photo again, attempt', attempt + 2); setScan({ pct: 0, phase: 'send' }); continue; }
        }
        finish({ s: 'send_error' });
        return;
      }
    }
    if (scanJob.current !== job) { dbg('photo sent but scan was cancelled'); return; }
    dbg('photo sent, waiting for result');
    setScan({ pct: 100, phase: 'wait' });
    job.timer = setTimeout(() => { if (scanJob.current === job) finish({ s: 'timeout' }); }, TIMEOUT_MS);
  }

  function cancelScan() {
    stopScan('cancel button');
    go('Home', true);
  }

  // Leaving the Scanning screen (back button etc.) cancels the scan
  useEffect(() => {
    if (screen !== 'Scanning' && scanJob.current && hash !== 'Scanning') stopScan('left screen: ' + screen);
  }, [screen, hash]);

  /* ---------- Station events ---------- */
  const handlers = useRef({});
  handlers.current = {
    onState(present) {
      dbg('plate', present ? '1 (item)' : '0 (empty)', 'on', screenRef.current, document.visibilityState);
      setItem(present);
      // Item placed: open the photo screen. The system camera itself needs one tap
      // (browsers never open it without a user gesture).
      if (present && connRef.current.connected && TRIGGER_FROM.includes(screenRef.current)
        && document.visibilityState === 'visible') {
        go('Camera');
      }
    },
    onResult(text) {
      dbg('result from Pi', text, scanJob.current ? '' : '(ignored: no scan waiting)');
      if (!scanJob.current) return;      // nobody is waiting: ignore
      finish(parseResult(text));
    },
    onProfiles(list) {                     // another phone changed the profiles
      applyList(list);
    },
    onReconnecting() {
      dbg('connection lost, reconnecting');
      // a photo being sent is kept and sent again after reconnecting (handlePhoto);
      // a scan waiting for the result is lost: the Pi's answer cannot arrive
      if (scanJob.current && scan?.phase === 'wait') finish({ s: 'send_error' });
      setItem(false);
      setConn({ connected: false, connecting: true, reconnecting: true, error: 'Bağlantı koptu, yeniden bağlanılıyor...' });
    },
    onReconnect() {
      setConn({ connected: true, connecting: false, error: '' });
      setItem(station.item);
      syncProfiles();
      if (screenRef.current === 'Connect') go(station.item ? 'Camera' : 'Home');
    },
    onDisconnect() {
      dbg('DISCONNECTED');
      stopScan('disconnected');
      setItem(false);
      // guard() moves station screens to Connect; a result stays visible (safety)
      setConn({ connected: false, connecting: false, error: 'Bağlantı koptu. Tekrar bağlan.' });
    },
  };
  useEffect(() => {
    station.onState = p => handlers.current.onState(p);
    station.onResult = t => handlers.current.onResult(t);
    station.onProfiles = l => handlers.current.onProfiles(l);
    station.onDisconnect = () => handlers.current.onDisconnect();
    station.onReconnecting = () => handlers.current.onReconnecting();
    station.onReconnect = () => handlers.current.onReconnect();
  }, [station]);

  async function connect() {
    if (station.connected) { go('Home'); return; }
    setConn({ connected: false, connecting: true, error: '' });
    try {
      await station.connect();
      setConn({ connected: true, connecting: false, error: '' });
      dbg('connected, profiles:', station.hasProfiles() ? 'yes' : 'no (old ble.py?)', 'item:', station.item);
      syncProfiles();
      // an item may already be on the plate
      if (screenRef.current === 'Connect') go(station.item ? 'Camera' : 'Home');
    } catch (e) {
      let error = 'Bağlanılamadı. İstasyon açık ve yakında mı?';
      if (e && e.name === 'NotFoundError') error = "İstasyon seçilmedi. Bağlan'a dokunup SafeBite'ı seç.";
      else if (e && e.message === 'NO_BLUETOOTH') error = "Bu tarayıcıda Bluetooth yok. iPhone'da uygulamayı Bluefy ile aç.";
      dbg('connect failed', e);
      setConn({ connected: false, connecting: false, error });
    }
  }

  /* ---------- Product page ---------- */
  async function loadInfo(force) {
    const code = result?.code;
    if (!code) { setInfo({ code: null, state: 'none', data: null }); return; }
    if (!force && info.code === code && info.state === 'ok') return;     // already here
    if (!station.connected) { setInfo({ code, state: 'offline', data: null }); return; }
    setInfo({ code, state: 'loading', data: null });
    try {
      const data = await station.productInfo(code);
      dbg('product details', code, data.ingredients.length, 'chars');
      setInfo(cur => (cur.code === code ? { code, state: 'ok', data } : cur));
    } catch (e) {
      dbg('product details failed', e);
      setInfo(cur => (cur.code === code ? { code, state: 'error', data: null } : cur));
    }
  }

  function openProduct(from) {
    setProductFrom(from);
    go('Product');
    loadInfo();
  }

  // connected again while the page waits for the station: load now
  useEffect(() => {
    if (screen === 'Product' && conn.connected && info.state === 'offline') loadInfo();
  }, [screen, conn.connected]); // eslint-disable-line react-hooks/exhaustive-deps

  function disconnect() {
    station.disconnect();
    setConn({ connected: false, connecting: false, error: '' });
  }

  /* ---------- Profiles (stored in the Pi's SQLite database) ---------- */
  // Merge a list from the Pi. Local edits not yet on the Pi (dirty) win,
  // except the ones in cleanIds that the Pi's list really contains (confirmed).
  // A profile the Pi did not store stays local and dirty: it is never dropped.
  function applyList(list, cleanIds = []) {
    const onPi = new Set(list.map(o => o && o.i));
    setProfiles(prev => {
      const keep = prev.filter(p => p.dirty && !(cleanIds.includes(p.id) && onPi.has(p.id)));
      const keepIds = new Set(keep.map(p => p.id));
      const fromPi = list.map(decodeProfile)
        .filter(p => p && !keepIds.has(p.id) && !deletedRef.current.includes(p.id));
      return [...fromPi, ...keep];
    });
  }

  function forgetDeleted(id) {
    deletedRef.current = deletedRef.current.filter(x => x !== id);
    setDeleted(deletedRef.current);
  }

  // On connect: send offline changes to the Pi, then take the Pi's list.
  async function syncProfiles() {
    if (!station.hasProfiles()) return;
    try {
      let list = null;
      for (const id of [...deletedRef.current]) {
        list = await station.deleteProfile(id);
        forgetDeleted(id);
      }
      const dirty = profilesRef.current.filter(p => p.dirty);
      for (const p of dirty) list = await station.saveProfile(encodeProfile(p));
      if (!list) list = await station.listProfiles();
      applyList(list, dirty.map(p => p.id));
      dbg('profiles synced:', list.length, 'on the Pi,', dirty.length, 'sent');
    } catch (e) {
      dbg('profile sync failed', e);
    }
  }

  function startDraft(p, from) {
    setDraft(p
      ? { id: p.id, name: p.name, allergens: new Set(p.allergens), spice: p.spice, from }
      : { id: null, name: '', allergens: new Set(), spice: 'mild', from });
    go('Allergens');
  }

  function saveDraft() {
    const p = {
      id: draft.id || newProfileId(),
      name: draft.name.trim().slice(0, 20),
      allergens: ALLERGENS.map(a => a.id).filter(id => draft.allergens.has(id)),
      spice: draft.spice,
      dirty: true,                         // until the Pi confirms it
    };
    setProfiles(list => (list.some(x => x.id === p.id) ? list.map(x => (x.id === p.id ? p : x)) : [...list, p]));
    setActiveId(p.id);
    if (station.hasProfiles()) {
      station.saveProfile(encodeProfile(p))
        .then(list => applyList(list, [p.id]))
        .catch(e => dbg('profile not saved on the Pi yet:', e));
    }
    const from = draft.from;
    setDraft(null);
    go(from === 'Profiles' ? 'Profiles' : station.connected ? 'Home' : 'Connect');
  }

  function deleteDraft() {
    if (!draft?.id || !confirm(`"${draft.name}" profili silinsin mi?`)) return;
    const id = draft.id;
    setProfiles(list => list.filter(p => p.id !== id));
    deletedRef.current = [...deletedRef.current, id];
    setDeleted(deletedRef.current);
    if (activeId === id) setActiveId(null);   // falls back to the first profile
    if (station.hasProfiles()) {
      station.deleteProfile(id)
        .then(list => { forgetDeleted(id); applyList(list); })
        .catch(e => dbg('profile not deleted on the Pi yet:', e));
    }
    setDraft(null);
    go('Profiles');
  }

  function draftBack() {
    const from = draft?.from || 'Main';
    setDraft(null);
    go(from);
  }

  /* ---------- Render ---------- */
  let view;
  switch (screen) {
    case 'Main':
      view = <Welcome
        onCreate={() => startDraft(null, 'Main')}
        onGuest={() => { setActiveId('guest'); go(station.connected ? 'Home' : 'Connect'); }} />;
      break;
    case 'Allergens':
      view = <Allergens draft={draft} setDraft={setDraft} onBack={draftBack} onDelete={deleteDraft} />;
      break;
    case 'Spice':
      view = <Spice draft={draft} setDraft={setDraft} onSave={saveDraft} />;
      break;
    case 'Connect':
      view = <Connect conn={conn} onConnect={connect} onDisconnect={disconnect} />;
      break;
    case 'Home':
      view = <Home profile={profile} item={item}
        last={result && (result.screen === 'Result' || result.screen === 'NoMatch') ? result : null}
        onOpenLast={() => openProduct('Home')} />;
      break;
    case 'Camera':
      view = <Camera onPhoto={handlePhoto} item={item} />;
      break;
    case 'Scanning':
      view = <Scanning scan={scan} photoUrl={photoUrl} onCancel={cancelScan} />;
      break;
    case 'Result':
      view = <Allergic result={result} profile={profile} photoUrl={photoUrl} onDetails={() => openProduct('Result')} />;
      break;
    case 'NoMatch':
      view = <NoMatch result={result} profile={profile} photoUrl={photoUrl} onDetails={() => openProduct('NoMatch')} />;
      break;
    case 'Product':
      view = <Product result={result} profile={profile} photoUrl={photoUrl} info={info}
        onBack={() => go(productFrom === 'Home' ? 'Home' : result.screen)} onRetry={() => loadInfo(true)} />;
      break;
    case 'Unverified':
      view = <Unverified result={result} photoUrl={photoUrl} />;
      break;
    case 'Profiles':
      view = <Profiles profiles={profiles} activeId={profile.id} onSelect={setActiveId}
        onEdit={p => startDraft(p, 'Profiles')} onAdd={() => startDraft(null, 'Profiles')} />;
      break;
    default:
      view = null;
  }

  return (
    <>
      <div className="app" key={screen}>{view}</div>
      {station.isMock && <DemoPanel station={station} item={item} />}
      {DEBUG && <DebugPanel />}
    </>
  );
}
