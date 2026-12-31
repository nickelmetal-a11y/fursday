import React, { useEffect, useState } from 'react';

// The last words of a heading change every couple of seconds ("a host", "a walker", ...).
// Only the words fade and rise a little (see .fw-tail in index.css); the sentence before them never moves.
// `active` is off under tests like PawTrails and WhatIsFursday, because the timer would leave pending updates.
export default function RotatingWords({ words, every = 2400, style, active = process.env.NODE_ENV !== 'test' }) {
  const [i, setI] = useState(0);
  const count = words.length;

  useEffect(() => {
    if (!active || count < 2) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setI(n => (n + 1) % count);
    }, every);
    return () => clearInterval(id);
  }, [active, count, every]);

  return <span key={i} className="fw-tail" style={style}>{words[i % count]}</span>;
}
