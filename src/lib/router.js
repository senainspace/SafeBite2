import { useEffect, useState } from 'react';

// Hash routing (#Home, #Profiles ...): works on GitHub Pages and the back button works.
export function go(id, replace = false) {
  const hash = '#' + id;
  if (location.hash === hash) return;
  if (replace) location.replace(hash);
  else location.hash = hash;
}

export function useHash() {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}
