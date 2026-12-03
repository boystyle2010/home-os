import { useEffect, useState } from 'react';

const ORANGE = '#ff9f0a';

// Point at angle `deg` (0 = 12 o'clock) on a rounded square (superellipse) of
// half-size `r`, so the ticks follow the icon's shape like the iOS Clock icon.
function edge(deg, r) {
  const a = (deg * Math.PI) / 180;
  const s = Math.sin(a);
  const c = -Math.cos(a);
  const n = 5;
  const k = r / Math.pow(Math.abs(s) ** n + Math.abs(c) ** n, 1 / n);
  return [s, c, k];
}

// Ticks of the dial, drawn once.
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const hour = i % 5 === 0;
  const [s, c, k] = edge(i * 6, 45);
  const len = hour ? 9.5 : 4.5;
  const out = k - 1.5;
  return { hour, x1: 50 + s * out, y1: 50 + c * out, x2: 50 + s * (out - len), y2: 50 + c * (out - len) };
});

// Live analog Clock icon (iOS style): square dial with ticks along the rounded
// edge, big 12 / 3 / 6 / 9, white hands with a thin stem, and an orange second
// hand that sweeps with a CSS animation (cheap, no per-second render).
export function ClockIcon({ className = '', style }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(id);
  }, []);
  const sec = now.getSeconds() + now.getMilliseconds() / 1000;
  const min = now.getMinutes() + sec / 60;
  const hr = (now.getHours() % 12) + min / 60;
  // iOS hands: a thin stem from the centre, then a wide rounded bar.
  const hand = (deg, len, w) => (
    <g transform={`rotate(${deg} 50 50)`}>
      <line x1="50" y1="50" x2="50" y2="43" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="50" y1="44" x2="50" y2={50 - len} stroke="#fff" strokeWidth={w} strokeLinecap="round" />
    </g>
  );
  return (
    <div
      className={`ios-squircle relative shrink-0 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.28)] ${className}`}
      style={{ ...style, background: 'linear-gradient(180deg,#2a2a2c,#0f0f10)' }}
      data-builtin-icon="clock"
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
        {TICKS.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.hour ? '#fff' : 'rgba(255,255,255,0.5)'}
            strokeWidth={t.hour ? 2.6 : 1.1}
            strokeLinecap={t.hour ? 'round' : 'butt'}
          />
        ))}
        {[
          ['12', 50, 35.5],
          ['3', 71, 55.5],
          ['6', 50, 75.5],
          ['9', 29, 55.5],
        ].map(([n, x, y]) => (
          <text key={n} x={x} y={y} textAnchor="middle" fontSize="15" fontWeight="600" fill="#fff" fontFamily="system-ui, -apple-system, 'Helvetica Neue', sans-serif">
            {n}
          </text>
        ))}
        {hand(hr * 30, 23, 4.6)}
        {hand(min * 6, 37, 4)}
        <g className="clock-icon-sec" style={{ transformOrigin: '50px 50px', animationDelay: `-${sec}s` }}>
          <line x1="50" y1="59" x2="50" y2="10" stroke={ORANGE} strokeWidth="1.5" strokeLinecap="round" />
        </g>
        <circle cx="50" cy="50" r="3.1" fill={ORANGE} />
        <circle cx="50" cy="50" r="1.3" fill="#111" />
      </svg>
    </div>
  );
}
