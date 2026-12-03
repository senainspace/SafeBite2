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

/* Sending photo: progress, cancel */
export function Scanning({ scan, photoUrl, onCancel }) {
  const sending = scan.phase === 'send' || scan.phase === 'reconnect';
  const reconnecting = scan.phase === 'reconnect';
  return (
    <section className="screen" style={{ '--over': '48px' }}>
      <Hero h={250} title="Kontrol ediliyor" onBack={onCancel}>
        <div className="hero-sub big">
          {reconnecting ? 'Bağlantı koptu, yeniden bağlanılıyor...'
            : sending ? `%${scan.pct} · Bluetooth ile gönderiliyor` : 'İstasyon kontrol ediyor'}
        </div>
        <div className="hero-img"><Photo url={photoUrl} size={160} /></div>
      </Hero>
      <div className="sheet has-img gap-top">
        <div className="bar"><div style={{ width: scan.pct + '%' }} /></div>
        <Row color="#1F7A5C" icon="i-ok" title="Fotoğraf çekildi" sub="Tamamlandı" />
        <Row color={sending ? '#E89B45' : '#1F7A5C'} icon="i-bt" title="İstasyona gönderiliyor"
          sub={reconnecting ? 'Yeniden bağlanınca tekrar gönderilecek'
            : sending ? `Devam ediyor · %${scan.pct}` : 'Tamamlandı'} />
        <Row color={sending ? undefined : '#E89B45'} icon="i-barcode" title="Alerjenler kontrol ediliyor"
          sub={sending ? 'Bekliyor' : 'Devam ediyor'} />
        <div className="grow" />
        <Btn soft onClick={onCancel}>İPTAL</Btn>
      </div>
    </section>
  );
}
