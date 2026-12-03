import { ALLERGEN, prettyTag } from '../lib/data.js';
import { go } from '../lib/router.js';
import { Btn, Hero, Icon, Photo, Row } from '../components/ui.jsx';

// All text is rendered by React, so product names are HTML-escaped automatically.
// Safety: never say "güvenli" (safe).

function Stat({ label, value }) {
  return <div><small>{label}</small><strong>{value}</strong></div>;
}

const lower = ids => ids.map(id => ALLERGEN[id].label.toLocaleLowerCase('tr')).join(', ');
const done = () => go('Home');

function Shell({ variant, title, photoUrl, children }) {
  return (
    <section className="screen" style={{ '--over': '38px' }}>
      <Hero h={210} variant={variant} title={title} onBack={done}>
        <div className="hero-img"><Photo url={photoUrl} size={140} /></div>
      </Hero>
      <div className="sheet has-img">{children}</div>
    </section>
  );
}

export function Allergic({ result, profile, photoUrl, onDetails }) {
  const parts = [];
  if (result.found.length) parts.push('İçerir: ' + lower(result.found));
  if (result.trace.length) parts.push('Eser miktarda içerebilir: ' + lower(result.trace));
  return (
    <Shell variant="red" title="Alerjen var" photoUrl={photoUrl}>
      <h2 className="center-text">{result.name || 'Bilinmeyen ürün'}</h2>
      <div className="sub-center">Paketli ürün</div>
      <div className="stats red">
        {result.found.map(id => <Stat key={id} label={ALLERGEN[id].label} value="İçerir" />)}
        {result.trace.map(id => <Stat key={id} label={ALLERGEN[id].label} value="Eser" />)}
      </div>
      <Row color="#A8261A" icon="i-warn" title={`${profile.name} için uygun değil`} sub={parts.join(' · ')} />
      <Row color="#1F7A5C" icon="i-barcode" title="Ürün bilgisi" sub="İçindekiler ve tüm alerjenler"
        onClick={onDetails}><span className="chev"><Icon id="i-chev" /></span></Row>
      <div className="grow" />
      <Btn onClick={done}>TAMAM</Btn>
      <Btn soft onClick={onDetails}>ÜRÜN DETAYI</Btn>
    </Shell>
  );
}

export function NoMatch({ result, profile, photoUrl, onDetails }) {
  const listed = result.listed.length
    ? 'Listelenen alerjenler: ' + result.listed.map(prettyTag).join(', ')
    : 'Listelenen alerjen yok';
  const traces = result.traces.length ? ' · Eser: ' + result.traces.map(prettyTag).join(', ') : '';
  return (
    <Shell title="Eşleşme yok" photoUrl={photoUrl}>
      <h2 className="center-text">{result.name || 'Bilinmeyen ürün'}</h2>
      <div className="sub-center">Paketli ürün</div>
      <div className="stats green">
        {profile.allergens.map(id => <Stat key={id} label={ALLERGEN[id].label} value="Listede yok" />)}
      </div>
      <Row color="#1F7A5C" icon="i-ok" title="Alerjenlerinden hiçbiri listelenmemiş" sub={listed + traces} />
      <Row color="#E89B45" icon="i-warn" title="Etiketi kontrol et" sub="Ürün bilgisi eksik olabilir" />
      <div className="grow" />
      <Btn onClick={done}>TAMAM</Btn>
      <Btn soft onClick={onDetails}>ÜRÜN DETAYI</Btn>
    </Shell>
  );
}

export function Unverified({ result, photoUrl }) {
  return (
    <Shell variant="amber" title="Doğrulanamadı" photoUrl={photoUrl}>
      <h2 className="center-text">Kontrol edilemedi</h2>
      <div className="sub-center">Sorun olmadığını varsayma</div>
      <div className="stats amber"><Stat label="Durum" value="Doğrulanmadı" /></div>
      <Row color="#E89B45" icon="i-barcode" title={result.title} sub={result.sub} />
      <Row color="#E89B45" icon="i-warn" title="Etiketi kendin oku" sub="Alerjen bilgisi doğrulanmadı" />
      <div className="grow" />
      <Btn onClick={() => go('Camera')}>TEKRAR DENE</Btn>
      <Btn soft onClick={done}>GERİ</Btn>
    </Shell>
  );
}
