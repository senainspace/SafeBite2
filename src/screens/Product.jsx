import { ALLERGEN, prettyTag } from '../lib/data.js';
import { Btn, Hero, Photo, Row } from '../components/ui.jsx';

// Product page: everything the station knows about the last scanned product.
// The verdict itself comes from evaluate(); this page only shows details.
// All text is rendered by React (escaped). Never says "güvenli" (safe).

function Tags({ tags, mine, empty }) {
  if (!tags.length) return <div className="muted xs">{empty}</div>;
  return (
    <div className="tag-list">
      {tags.map(t => (
        <span key={t} className={'tag' + (mine.has(t) ? ' mine' : '')}>{prettyTag(t)}</span>
      ))}
    </div>
  );
}

// "*süt tozu*" marks allergens in Open Food Facts texts: show them in bold
function Ingredients({ text }) {
  const parts = text.split(/\*([^*]{1,60})\*/g);
  return <p className="ingredients">{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</p>;
}

export default function Product({ result, profile, photoUrl, info, onBack, onRetry }) {
  const allergic = result.screen === 'Result';
  // tags of the profile's allergens, to highlight them
  const mine = new Set(profile.allergens.flatMap(id => ALLERGEN[id].tags));
  const d = info.data;
  const meta = [d?.brand, d?.quantity].filter(Boolean).join(' · ');
  const names = ids => ids.map(id => ALLERGEN[id].label.toLocaleLowerCase('tr')).join(', ');

  let ingredients;
  if (info.state === 'loading') ingredients = <div className="muted xs">İstasyondan alınıyor<span className="loading-dots" /></div>;
  else if (info.state === 'offline') ingredients = <div className="muted xs">İçindekileri görmek için istasyona bağlan.</div>;
  else if (info.state === 'error') {
    ingredients = (
      <div className="muted xs">
        İçindekiler alınamadı. <button className="link" onClick={onRetry}>Tekrar dene</button>
      </div>
    );
  } else if (d?.ingredients) ingredients = <Ingredients text={d.ingredients} />;
  else ingredients = <div className="muted xs">Bu ürün için içindekiler bilgisi yok.</div>;

  return (
    <section className="screen" style={{ '--over': '38px' }}>
      <Hero h={190} variant={allergic ? 'red' : undefined} title="Ürün detayı" onBack={onBack}>
        <div className="hero-img"><Photo url={photoUrl} size={120} /></div>
      </Hero>
      <div className="sheet has-img product">
        <h2 className="center-text">{result.name || 'Bilinmeyen ürün'}</h2>
        <div className="sub-center">
          {meta && <>{meta}<br /></>}
          {result.code ? `Barkod ${result.code}` : 'Paketli ürün'}
        </div>

        {allergic
          ? <Row color="#A8261A" icon="i-warn" title={`${profile.name} için uygun değil`}
              sub={[result.found.length && 'İçerir: ' + names(result.found),
                result.trace.length && 'Eser: ' + names(result.trace)].filter(Boolean).join(' · ')} />
          : <Row color="#1F7A5C" icon="i-ok" title="Alerjenlerinden hiçbiri listelenmemiş"
              sub="Etiketi yine de kontrol et" />}

        <div className="section">
          <div className="title sm">Alerjenler</div>
          <Tags tags={result.listed} mine={mine} empty="Listelenen alerjen yok" />
        </div>
        <div className="section">
          <div className="title sm">Eser miktarda içerebilir</div>
          <Tags tags={result.traces} mine={mine} empty="Belirtilmemiş" />
        </div>
        <div className="section">
          <div className="title sm">İçindekiler</div>
          {ingredients}
        </div>
        <div className="muted xs note">
          Bilgiler Open Food Facts'ten gelir ve eksik olabilir. Yemeden önce paketin üzerindeki etiketi kontrol et.
        </div>
        <Btn onClick={onBack}>GERİ</Btn>
      </div>
    </section>
  );
}
