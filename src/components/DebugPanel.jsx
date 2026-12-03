import { useEffect, useState } from 'react';
import { subscribe } from '../lib/debug.js';

export default function DebugPanel() {
  const [lines, setLines] = useState([]);
  const [open, setOpen] = useState(true);
  useEffect(() => subscribe(setLines), []);
  return (
    <div className={'debug' + (open ? ' open' : '')}>
      <button onClick={() => setOpen(!open)}>{open ? 'Günlüğü gizle' : 'Günlük'}</button>
      {open && <pre>{lines.slice().reverse().join('\n') || 'Henüz olay yok'}</pre>}
    </div>
  );
}
