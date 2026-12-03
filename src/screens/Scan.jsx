import { go } from '../lib/router.js';
import { dbg } from '../lib/debug.js';
import { Btn, Hero, Photo, Plate, Row } from '../components/ui.jsx';

/* Camera: the system camera opens only from a user tap (label for the file input) */
export function Camera({ onPhoto, item }) {
  return (
    <section className="screen dark">
      <Hero h={110} variant="clear" title="Fotoğraf çek" onBack={() => go('Home')} />
      <div className="cam">
        <div className="frame">
          <i className="tl" /><i className="tr" /><i className="bl" /><i className="br" />
          <Plate size={240} />
        </div>
        {item && <div className="pill ok">Ürün algılandı</div>}
        <div className="small">{item ? 'Çekmek için düğmeye dokun' : 'Barkodu yakından çek, çerçeveyi doldursun'}</div>
      </div>
      <div className="shutter-wrap">
        <label className="shutter" htmlFor="photoInput" aria-label="Çek" onClick={() => dbg('shutter tapped')} />
        <input
          id="photoInput" className="vh" type="file" accept="image/*" capture="environment"
          onChange={e => {
            const file = e.target.files && e.target.files[0];
            dbg('camera input change, file:', file ? 'yes' : 'none');
            e.target.value = '';
            if (file) onPhoto(file);
          }}
        />
      </div>
    </section>
  );
}

/* Waiting after the photo: preparing -> sending over Bluetooth -> station checks */
const ORDER = ['prep', 'send', 'wait'];

export function Scanning({ scan, photoUrl, onCancel }) {
  const { phase, pct } = scan;
  const reconnecting = phase === 'reconnect';
  const at = ORDER.indexOf(reconnecting ? 'send' : phase);     // current step
  const state = n => (n < at ? 'done' : n === at ? 'active' : 'todo');
  const headline = {
    prep: 'Fotoğraf hazırlanıyor',
    send: `Gönderiliyor · %${pct}`,
    reconnect: 'Bağlantı koptu, yeniden bağlanılıyor',
    wait: 'İstasyon barkodu okuyor',
  }[phase];
  // overall bar: preparing 0-10 %, sending 10-80 %, checking 80-100 %
  const overall = phase === 'prep' ? 5 : phase === 'wait' ? 100 : 10 + Math.round(pct * 0.7);

  const steps = [
    { icon: 'i-camera', title: 'Fotoğraf hazırlanıyor', sub: ['Tamamlandı', 'Küçültülüyor', ''] },
    { icon: 'i-bt', title: 'İstasyona gönderiliyor',
      sub: ['Tamamlandı', reconnecting ? 'Yeniden bağlanınca tekrar gönderilecek' : `Bluetooth · %${pct}`, 'Bekliyor'] },
    { icon: 'i-barcode', title: 'Alerjenler kontrol ediliyor', sub: ['Tamamlandı', 'Barkod okunuyor, ürün aranıyor', 'Bekliyor'] },
  ];
  const colors = { done: '#1F7A5C', active: '#E89B45', todo: undefined };
  const idx = { done: 0, active: 1, todo: 2 };

  return (
    <section className="screen" style={{ '--over': '48px' }}>
      <Hero h={250} title="Kontrol ediliyor" onBack={onCancel}>
        <div className="hero-sub big" aria-live="polite">{headline}<span className="loading-dots" aria-hidden="true" /></div>
        <div className="hero-img">
          <div className={'scan-photo' + (reconnecting ? ' paused' : '')}>
            <Photo url={photoUrl} size={160} />
            <i className="scan-line" aria-hidden="true" />
          </div>
        </div>
      </Hero>
      <div className="sheet has-img gap-top">
        <div className="bar" role="progressbar" aria-valuenow={overall} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: overall + '%' }} />
        </div>
        {steps.map((st, n) => {
          const k = state(n);
          return (
            <Row key={st.icon} className={'step ' + k} color={colors[k]} icon={k === 'done' ? 'i-ok' : st.icon}
              title={st.title} sub={st.sub[idx[k]] || 'Bekliyor'} />
          );
        })}
        <div className="grow" />
        <Btn soft onClick={onCancel}>İPTAL</Btn>
      </div>
    </section>
  );
}
