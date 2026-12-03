import { ALLERGEN, SPICE, allergenText } from '../lib/data.js';
import { go } from '../lib/router.js';
import { Btn, Hero, Icon, Nav, Row } from '../components/ui.jsx';

/* Station: connect over Bluetooth */
export function Connect({ conn, onConnect, onDisconnect }) {
  const { connected, connecting, error } = conn;
  const pill = connecting ? ['Aranıyor', ' busy'] : connected ? ['Bağlı', ' ok'] : ['Bağlı değil', ''];
  return (
    <section className="screen">
      <Hero h={370} title="İstasyona bağlan" onBack={() => go('Main')}>
        <div className={'radar' + (connecting ? ' busy' : '')}>
          <div><div><Icon id="i-bt" size={44} /></div></div>
        </div>
        <div className="hero-sub">
          {connecting ? 'Yakındaki istasyon aranıyor...' : connected ? 'İstasyon bağlı' : 'İstasyonu bulmak için Bağlan’a dokun'}
        </div>
      </Hero>
      <div className="sheet pt28">
        <div className="title sm">İstasyon</div>
        <Row color="#1F7A5C" icon="i-bt" title="SafeBite" sub="Raspberry Pi · Bluetooth LE">
          <div className={'pill' + pill[1]}>{pill[0]}</div>
        </Row>
        <div className="muted xs">Telefonunu istasyonun yakınında tut.</div>
        {error && <div className="error">{error}</div>}
        <div className="grow" />
        <Btn onClick={onConnect} disabled={connecting}>
          {connecting ? 'BAĞLANIYOR...' : connected ? 'DEVAM' : 'BAĞLAN'}
        </Btn>
        {connected && <Btn soft onClick={onDisconnect}>BAĞLANTIYI KES</Btn>}
      </div>
      <Nav active="Connect" />
    </section>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
}

/* Home: status, active profile, take photo */
export function Home({ profile, item, last, onOpenLast }) {
  const lastSub = last && (last.screen === 'Result'
    ? 'Alerjen var · ' + [...last.found, ...last.trace].map(id => ALLERGEN[id].label).join(', ')
    : 'Alerjenlerinden hiçbiri listelenmemiş');
  return (
    <section className="screen">
      <div className="home-top">
        <div className="grow">
          <div className="muted small">Merhaba, {profile.name}</div>
          <h1>{greeting()}</h1>
        </div>
        <button className="avatar" onClick={() => go('Profiles')} aria-label="Profiller">
          {(profile.name.trim().charAt(0) || '?').toUpperCase()}
        </button>
      </div>
      <div className="quick">
        <button onClick={() => go('Camera')}><div style={{ background: '#E0766F' }}><Icon id="i-camera" /></div>Tara</button>
        <button onClick={() => go('Profiles')}><div style={{ background: '#E89B45' }}><Icon id="i-user" /></div>Profiller</button>
        <button onClick={() => go('Connect')}><div style={{ background: '#4FA98A' }}><Icon id="i-bt" /></div>İstasyon</button>
      </div>
      <div className="home-panel">
        <div className="status">
          <div className={'ring' + (item ? ' item' : '')}>{item ? 'Ürün' : 'Hazır'}</div>
          <div>
            <div className="title sm">{item ? 'Plakada ürün var' : 'İstasyon bağlı'}</div>
            <div className="xs">{item ? 'Barkodun fotoğrafını çek' : 'Plakaya bir ürün koy'}</div>
            <div className="xs b mt8">{allergenText(profile, ' · ')} · {SPICE[profile.spice].short}</div>
          </div>
        </div>
        <div className="sheet pt22">
          {last ? (
            <>
              <div className="title sm">Son taranan</div>
              <Row color={last.screen === 'Result' ? '#A8261A' : '#1F7A5C'} icon={last.screen === 'Result' ? 'i-warn' : 'i-ok'}
                title={last.name || 'Bilinmeyen ürün'} sub={lastSub} onClick={onOpenLast}>
                <span className="chev"><Icon id="i-chev" /></span>
              </Row>
              <Row color="#4FA98A" icon="i-leaf" title="Yeni ürün için plakaya koy" sub="Kamera ekranı kendiliğinden açılır" />
            </>
          ) : (
            <>
              <div className="title sm">Nasıl çalışır?</div>
              <Row color="#4FA98A" icon="i-leaf" title="1. Ürünü plakaya koy" sub="İstasyon algılar, kamera ekranı açılır" />
              <Row color="#E89B45" icon="i-camera" title="2. Barkodu çek" sub="Yakından ve net çek" />
            </>
          )}
          <div className="grow" />
          <Btn onClick={() => go('Camera')}>FOTOĞRAF ÇEK</Btn>
        </div>
      </div>
      <Nav active="Home" />
    </section>
  );
}
