import { Btn, Plate } from '../components/ui.jsx';

export default function Welcome({ onCreate, onGuest }) {
  return (
    <section className="screen">
      <div className="welcome">
        <div className="brand">SafeBite</div>
        <Plate size={230} />
        <h1>Ne yediğini<br />bilerek ye</h1>
        <p className="muted">Ürünleri ve yemekleri alerjenlerine göre kontrol et.</p>
        <div className="dots"><i /><i /><i className="on" /></div>
      </div>
      <div className="actions">
        <Btn onClick={onCreate}>PROFİL OLUŞTUR</Btn>
        <Btn soft onClick={onGuest}>MİSAFİR OLARAK DEVAM ET</Btn>
      </div>
    </section>
  );
}
