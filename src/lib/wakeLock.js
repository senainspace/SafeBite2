// Keep the screen on while connected to the station. When the iPhone auto-locks,
// iOS suspends the browser and the Bluetooth link drops (about every minute).
import { dbg } from './debug.js';

let lock = null;
let wanted = false;

async function request() {
  if (!wanted || lock || document.visibilityState !== 'visible') return;
  if (!('wakeLock' in navigator)) { dbg('wake lock not supported: set Auto-Lock to Never'); return; }
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
    dbg('screen kept on');
  } catch (e) {
    dbg('wake lock failed', e);
  }
}

// the lock is released when the page is hidden: take it again when it is shown
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', request);

export function keepScreenOn(on) {
  wanted = on;
  if (on) request();
  else if (lock) { lock.release().catch(() => {}); lock = null; }
}
