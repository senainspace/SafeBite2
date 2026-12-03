import { go } from '../lib/router.js';

// Icons live in the SVG sprite in index.html
export function Icon({ id, size = 22 }) {
  return <svg width={size} height={size} aria-hidden="true"><use href={'#' + id} /></svg>;
}

export function Plate({ size }) {
  return <svg className="plate" width={size} height={size} aria-hidden="true"><use href="#plate" /></svg>;
}

export function Photo({ url, size }) {
  return url
    ? <img className="photo" src={url} alt="Çektiğin fotoğraf" width={size} height={size} />
    : <span className="photo" style={{ width: size, height: size }} />;
}

export function Btn({ soft, children, ...rest }) {
  return <button className={'btn' + (soft ? ' soft' : '')} {...rest}>{children}</button>;
}

export function Tick({ on }) {
  return <span className={'tick' + (on ? ' on' : '')}><Icon id="i-check" size={14} /></span>;
}

// Coloured header with back button. `variant`: red | amber | clear
export function Hero({ h, variant, title, onBack, right, children }) {
  return (
    <header className={'hero' + (variant ? ' ' + variant : '')} style={{ '--h': h + 'px' }}>
      <div className="topbar">
        <button className="back" onClick={onBack} aria-label="Geri"><Icon id="i-back" /></button>
        <h1>{title}</h1>
        <div className="slot">{right}</div>
      </div>
      {children}
    </header>
  );
}

export function Row({ color, icon, title, sub, className = '', onClick, children, ...rest }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={'row' + (onClick ? ' tap ' : ' ') + className} onClick={onClick} {...rest}>
      <div className="ico" style={color ? { background: color } : undefined}><Icon id={icon} /></div>
      <div className="txt"><b>{title}</b><span>{sub}</span></div>
      {children}
    </Tag>
  );
}

const NAV = [
  { id: 'Home', label: 'Ana sayfa', icon: 'i-grid' },
  { id: 'Profiles', label: 'Profiller', icon: 'i-user' },
  { id: 'Connect', label: 'İstasyon', icon: 'i-bt' },
];

export function Nav({ active }) {
  return (
    <nav className="nav">
      {NAV.map(it => (
        <button key={it.id} className={it.id === active ? 'on' : ''} onClick={() => go(it.id)} aria-label={it.label}>
          <Icon id={it.icon} />{it.id === active ? it.label : null}
        </button>
      ))}
    </nav>
  );
}
