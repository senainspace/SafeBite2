import { useState } from 'react';
import { MOCK_RESULTS } from '../lib/mockStation.js';

// Controls for the fake station (step 1 only)
export default function DemoPanel({ station, item }) {
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState(station.next);
  return (
    <aside className="demo">
      <button className="demo-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>Demo</button>
      {open && (
        <div className="demo-body">
          <b>Sahte istasyon</b>
          <label>
            <input type="checkbox" checked={item} onChange={e => station.setItem(e.target.checked)} />
            Plakada ürün
          </label>
          <label>
            Sonraki sonuç
            <select value={next} onChange={e => { station.next = e.target.value; setNext(e.target.value); }}>
              {Object.entries(MOCK_RESULTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <button onClick={() => station.disconnect()}>Bağlantıyı kopar</button>
        </div>
      )}
    </aside>
  );
}
