import { useEffect, useState } from 'react';

function formatDate(now, format, lang) {
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  if (format === 'dmy') {
    return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  }
  if (format === 'mdy') {
    return `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}/${now.getFullYear()}`;
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
}

export default function ClockWidget({ settings, isLight, surfaceClass }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (settings.clockStyle === 'compact') return null;

  const rawHours = now.getHours();
  const displayHours = settings.use24h ? rawHours : rawHours % 12 || 12;
  const hh = String(displayHours).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = settings.use24h ? '' : rawHours >= 12 ? 'PM' : 'AM';
  const dateText = formatDate(now, settings.dateFormat, settings.lang);

  // 1. Analog Glass
  if (settings.clockStyle === 'analog') {
    const secDeg = now.getSeconds() * 6;
    const minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
    const hourDeg = (rawHours % 12) * 30 + now.getMinutes() * 0.5;
    return (
      <div className={`liquid-glass p-4 flex items-center gap-4 ${surfaceClass}`}>
        <svg viewBox="0 0 100 100" className="w-16 h-16 shrink-0">
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.22"
            strokeWidth="3"
          />
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="24"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            transform={`rotate(${hourDeg} 50 50)`}
          />
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="16"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            transform={`rotate(${minDeg} 50 50)`}
          />
          {settings.showSeconds && (
            <line
              x1="50"
              y1="54"
              x2="50"
              y2="12"
              stroke={settings.accent}
              strokeWidth="1.5"
              strokeLinecap="round"
              transform={`rotate(${secDeg} 50 50)`}
            />
          )}
          <circle cx="50" cy="50" r="3" fill={settings.accent} />
        </svg>
        <div>
          <div className="text-2xl font-semibold tracking-tight tabular-nums">
            {hh}:{mm}
            {ampm && <span className="text-xs ml-1 opacity-70">{ampm}</span>}
          </div>
          <div className="text-xs opacity-65 capitalize mt-0.5">{dateText}</div>
        </div>
      </div>
    );
  }

  // 2. Flip Clock
  if (settings.clockStyle === 'flip') {
    const flipCard = isLight
      ? 'bg-slate-900/8 border border-slate-900/10'
      : 'bg-black/40 border border-white/12';
    return (
      <div className={`liquid-glass p-4 flex items-center justify-between gap-3 ${surfaceClass}`}>
        <div className="flex items-center gap-1.5 font-mono text-2xl font-bold tabular-nums">
          <span className={`px-2.5 py-1.5 rounded-xl ${flipCard}`}>{hh}</span>
          <span className="opacity-45">:</span>
          <span className={`px-2.5 py-1.5 rounded-xl ${flipCard}`}>{mm}</span>
          {settings.showSeconds && (
            <>
              <span className="opacity-45">:</span>
              <span className={`px-2 py-1.5 rounded-xl text-base ${flipCard}`}>{ss}</span>
            </>
          )}
        </div>
        <div className="text-right">
          {ampm && <div className="text-xs font-semibold opacity-70">{ampm}</div>}
          <div className="text-xs opacity-65 capitalize">{dateText}</div>
        </div>
      </div>
    );
  }

  // 3. Bold Glass
  if (settings.clockStyle === 'bold') {
    return (
      <div className={`liquid-glass p-4 flex flex-col justify-center ${surfaceClass}`}>
        <div className="text-4xl font-extrabold tracking-tight tabular-nums leading-none">
          {hh}:{mm}
          {settings.showSeconds && (
            <span className="text-xl opacity-55 ml-1">:{ss}</span>
          )}
          {ampm && <span className="text-sm font-semibold ml-1.5 opacity-65">{ampm}</span>}
        </div>
        <div className="text-xs opacity-65 capitalize mt-1.5">{dateText}</div>
      </div>
    );
  }

  // 4. Minimal iOS (Mặc định)
  return (
    <div className={`liquid-glass p-4 flex items-center justify-between ${surfaceClass}`}>
      <div>
        <div className="text-3xl font-light tracking-tight tabular-nums leading-none">
          {hh}:{mm}
          {settings.showSeconds && (
            <span className="text-lg opacity-55 ml-1">:{ss}</span>
          )}
          {ampm && <span className="text-xs font-medium ml-1.5 opacity-65">{ampm}</span>}
        </div>
        <div className="text-xs opacity-65 capitalize mt-1">{dateText}</div>
      </div>
    </div>
  );
}
