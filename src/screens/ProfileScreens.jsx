import { useState } from 'react';
import { ALLERGENS, SPICE, GUEST, allergenText } from '../lib/data.js';
import { go } from '../lib/router.js';
import { Btn, Hero, Icon, Nav, Plate, Row, Tick } from '../components/ui.jsx';

/* Step 1: name + allergens */
export function Allergens({ draft, setDraft, onBack, onDelete }) {
  const [error, setError] = useState(false);
  const editing = Boolean(draft.id);

  const toggle = id => {
    const next = new Set(draft.allergens);
    if (next.has(id)) next.delete(id); else next.add(id);
    setDraft({ ...draft, allergens: next });
  };

  const next = () => {
    if (!draft.name.trim()) { setError(true); return; }
    setDraft({ ...draft, name: draft.name.trim() });
    go('Spice');
  };

  const del = editing && (
    <button className="back" onClick={onDelete} aria-label="Profili sil"><Icon id="i-trash" size={20} /></button>
  );

  return (
    <section className="screen">
      <Hero h={170} title={editing ? 'Profili düzenle' : 'Alerjenlerin'} onBack={onBack} right={del}>
        <div className="hero-sub">Adım 1 / 2 · Uygun olanların hepsini seç</div>
      </Hero>
      <div className="sheet">
        <label className="field">
          <span>Ad</span>
          <input
            type="text" maxLength={20} placeholder="Adın" autoComplete="off"
            value={draft.name}
            onChange={e => { setDraft({ ...draft, name: e.target.value }); setError(false); }}
          />
        </label>
        {error && <div className="error">Lütfen bir ad gir.</div>}
        <div className="chip-grid">
          {ALLERGENS.map(a => {
            const on = draft.allergens.has(a.id);
            return (
              <button key={a.id} className="chip" aria-pressed={on} onClick={() => toggle(a.id)}>
                <span className="aico" style={{ background: a.bg }}><Icon id={'a-' + a.id} size={23} /></span>
                <span className="lbl">{a.label}</span>
                <Tick on={on} />
              </button>
            );
          })}
        </div>
        <div className="grow" />
        <Btn onClick={next}>DEVAM</Btn>
      </div>
    </section>
  );
}

/* Step 2: spice tolerance, then save */
export function Spice({ draft, setDraft, onSave }) {
  return (
    <section className="screen">
      <Hero h={300} title="Acı toleransı" onBack={() => go('Allergens')}>
        <div className="center pt6"><Plate size={150} /></div>
      </Hero>
      <div className="sheet pt28">
        <div className="title">Ne kadar acı olabilir?</div>
        <div className="muted small">Acılı yemeklerde seni uyarırız.</div>
        <div className="list">
          {Object.entries(SPICE).map(([key, s]) => {
            const on = draft.spice === key;
            return (
              <Row key={key} color={s.color} icon="i-flame" title={s.label} sub={s.sub}
                className={on ? 'sel' : ''} aria-pressed={on}
                onClick={() => setDraft({ ...draft, spice: key })}>
                <Tick on={on} />
              </Row>
            );
          })}
        </div>
        <div className="grow" />
        <Btn onClick={onSave}>{draft.id ? 'KAYDET' : 'BAŞLA'}</Btn>
      </div>
    </section>
  );
}

/* Profiles: pick the active profile, edit, add */
export function Profiles({ profiles, activeId, onSelect, onEdit, onAdd }) {
  const all = [...profiles, GUEST];
  const activeExists = all.some(p => p.id === activeId);
  return (
    <section className="screen">
      <Hero h={170} title="Profiller" onBack={() => go('Home')}>
        <div className="hero-sub">Paylaşımlı istasyon: kim yiyor?</div>
      </Hero>
      <div className="sheet pt28">
        <div className="list">
          {all.map(p => {
            const on = p.id === activeId || (!activeExists && p.id === 'guest');
            const isGuest = p.id === 'guest';
            const sub = isGuest ? 'Alerjen seçilmedi'
              : `${allergenText(p, ', ')} · ${SPICE[p.spice].short}${p.dirty ? " · İstasyona kaydedilmedi" : ''}`;
            return (
              <div key={p.id} className={'row tap' + (on ? ' sel' : '')} role="button" tabIndex={0}
                aria-pressed={on} onClick={() => onSelect(p.id)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onSelect(p.id); }}>
                <div className="ico" style={{ background: isGuest ? '#E89B45' : '#1F7A5C' }}><Icon id="i-user" /></div>
                <div className="txt"><b>{p.name}</b><span>{sub}</span></div>
                {!isGuest && (
                  <button className="edit-btn" aria-label={p.name + ' düzenle'}
                    onClick={e => { e.stopPropagation(); onEdit(p); }}>
                    <Icon id="i-edit" size={18} />
                  </button>
                )}
                <Tick on={on} />
              </div>
            );
          })}
        </div>
        <div className="grow" />
        <Btn onClick={onAdd}>PROFİL EKLE</Btn>
      </div>
      <Nav active="Profiles" />
    </section>
  );
}
