import { useEffect, useState } from 'react';

const ORANGE = '#ff9f0a';

// Live analog Clock icon (iOS style): hour and minute hands follow the time, the
// orange second hand sweeps with a CSS animation (cheap, no per-second render).
export function ClockIcon({ className = '', style }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  const sec = now.getSeconds() + now.getMilliseconds() / 1000;
  const min = now.getMinutes() + sec / 60;
  const hr = (now.getHours() % 12) + min / 60;
  const hand = (deg, len, w, color, extra = {}) => (
    <line x1="50" y1="54" x2="50" y2={50 - len} stroke={color} strokeWidth={w} strokeLinecap="round" transform={`rotate(${deg} 50 50)`} {...extra} />
  );
  return (
    <div className={`ios-squircle relative shrink-0 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.28)] ${className}`} style={{ ...style, background: '#1c1c1e' }} data-builtin-icon="clock">
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
        {Array.from({ length: 60 }, (_, i) => {
          const big = i % 5 === 0;
          return <line key={i} x1="50" y1={big ? 9 : 9} x2="50" y2={big ? 15 : 12} stroke={big ? '#fff' : 'rgba(255,255,255,0.45)'} strokeWidth={big ? 2.2 : 1} transform={`rotate(${i * 6} 50 50)`} />;
        })}
        {[
          ['12', 50, 32],
          ['3', 72, 54],
          ['6', 50, 76],
          ['9', 28, 54],
        ].map(([n, x, y]) => (
          <text key={n} x={x} y={y} textAnchor="middle" fontSize="11" fontWeight="500" fill="#fff" fontFamily="system-ui, -apple-system, sans-serif">
            {n}
          </text>
        ))}
        {hand(hr * 30, 22, 4.2, '#fff')}
        {hand(min * 6, 34, 3, '#fff')}
        <g className="clock-icon-sec" style={{ transformOrigin: '50px 50px', animationDelay: `-${sec}s` }}>
          <line x1="50" y1="60" x2="50" y2="11" stroke={ORANGE} strokeWidth="1.4" strokeLinecap="round" />
        </g>
        <circle cx="50" cy="50" r="2.6" fill={ORANGE} />
        <circle cx="50" cy="50" r="1.1" fill="#1c1c1e" />
      </svg>
    </div>
  );
}
