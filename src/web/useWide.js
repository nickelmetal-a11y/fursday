import { useEffect, useState } from 'react';

// Computer-sized screens get the website layout (top bar, wide pages).
// Phones and small tablets keep the app layout. jsdom has no matchMedia, so tests stay on the app layout.
export const WIDE_QUERY = '(min-width: 960px)';

const read = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : false);

export default function useWide() {
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    on();
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, []);
  return wide;
}
