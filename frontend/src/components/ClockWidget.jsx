import { useEffect, useState } from 'react';
import { Cloud, CloudRain, CloudSun, Sun } from 'lucide-react';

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

function weatherBadge(code, lang) {
  if (code === 0) return { Icon: Sun, label: lang === 'vi' ? 'Trời quang' : 'Clear', color: 'text-amber-400' };
  if (code <= 3) return { Icon: CloudSun, label: lang === 'vi' ? 'Ít mây' : 'Partly Cloudy', color: 'text-sky-300' };
  if (code >= 51) return { Icon: CloudRain, label: lang === 'vi' ? 'Có mưa' : 'Rain', color: 'text-blue-400' };
  return { Icon: Cloud, label: lang === 'vi' ? 'Nhiều mây' : 'Cloudy', color: 'text-slate-300' };
}

export default function ClockWidget({ settings, isLight, surfaceStyle }) {
  const [now, setNow] = useState(() => new Date());
  const [weather, setWeather] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const fetchWeather = (lat, lon) => {
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&temperature_unit=celsius`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.current) {
            setWeather({
              temp: Math.round(d.current.temperature_2m),
              code: d.current.weather_code,
            });
          }
        })
        .catch(() => {});
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => fetchWeather(pos.coords.latitude, pos.coords.longitude),
        () => fetchWeather(35.0844, -106.6504),
        { timeout: 3000 }
      );
    } else {
      fetchWeather(35.0844, -106.6504);
    }
  }, []);

  if (settings.clockStyle === 'compact') return null;

  const rawHours = now.getHours();
  const displayHours = settings.use24h ? rawHours : rawHours % 12 || 12;
  const hh = String(displayHours).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = settings.use24h ? '' : rawHours >= 12 ? 'PM' : 'AM';
  const dateText = formatDate(now, settings.dateFormat, settings.lang);
  const glassClass = isLight ? 'liquid-glass-light border' : 'liquid-glass border';

  const WeatherPill = () => {
    if (!weather) return null;
    const { Icon, label, color } = weatherBadge(weather.code, settings.lang);
    return (
      <div
        className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 ${
          isLight ? 'bg-slate-900/6' : 'bg-white/10'
        }`}
      >
        <Icon size={14} className={color} />
        <span className="tabular-nums">{weather.temp}°C</span>
        <span className="opacity-65 font-normal hidden sm:inline">• {label}</span>
      </div>
    );
  };

  if (settings.clockStyle === 'analog') {
    const secDeg = now.getSeconds() * 6;
    const minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
    const hourDeg = (rawHours % 12) * 30 + now.getMinutes() * 0.5;
    return (
      <div className={`${glassClass} p-4 flex items-center justify-between gap-3`} style={surfaceStyle}>
        <div className="flex items-center gap-3.5">
          <svg viewBox="0 0 100 100" className="w-14 h-14 shrink-0">
            <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="3" />
            <line x1="50" y1="50" x2="50" y2="24" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${hourDeg} 50 50)`} />
            <line x1="50" y1="50" x2="50" y2="16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${minDeg} 50 50)`} />
            {settings.showSeconds && (
              <line x1="50" y1="54" x2="50" y2="12" stroke={settings.accent} strokeWidth="1.5" strokeLinecap="round" transform={`rotate(${secDeg} 50 50)`} />
            )}
            <circle cx="50" cy="50" r="3" fill={settings.accent} />
          </svg>
          <div>
            <div className="text-2xl font-bold tracking-tight tabular-nums">
              {hh}:{mm}{ampm && <span className="text-xs ml-1 opacity-70">{ampm}</span>}
            </div>
            <div className="text-xs opacity-65 capitalize mt-0.5">{dateText}</div>
          </div>
        </div>
        <WeatherPill />
      </div>
    );
  }

  return (
    <div className={`${glassClass} p-4 flex flex-col justify-between gap-2.5`} style={surfaceStyle}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium opacity-70 capitalize truncate">{dateText}</span>
        <WeatherPill />
      </div>

      {settings.clockStyle === 'flip' ? (
        <div className="flex items-center gap-1.5 font-mono text-3xl font-bold tabular-nums">
          <span className={`px-3 py-1 rounded-xl ${isLight ? 'bg-slate-900/8' : 'bg-black/40 border border-white/10'}`}>{hh}</span>
          <span className="opacity-45">:</span>
          <span className={`px-3 py-1 rounded-xl ${isLight ? 'bg-slate-900/8' : 'bg-black/40 border border-white/10'}`}>{mm}</span>
          {settings.showSeconds && (
            <>
              <span className="opacity-45">:</span>
              <span className={`px-2.5 py-1 rounded-xl text-xl ${isLight ? 'bg-slate-900/8' : 'bg-black/40 border border-white/10'}`}>{ss}</span>
            </>
          )}
          {ampm && <span className="text-xs font-sans font-semibold ml-1 opacity-65">{ampm}</span>}
        </div>
      ) : (
        <div
          className={`${
            settings.clockStyle === 'bold' ? 'text-4xl font-extrabold' : 'text-4xl font-light'
          } tracking-tight tabular-nums leading-none`}
        >
          {hh}:{mm}
          {settings.showSeconds && <span className="text-xl opacity-55 ml-1">:{ss}</span>}
          {ampm && <span className="text-sm font-medium ml-1.5 opacity-65">{ampm}</span>}
        </div>
      )}
    </div>
  );
}
