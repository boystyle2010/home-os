// The built-in Weather app (iOS Weather style): a sky that follows the weather,
// a big header that collapses while scrolling, hourly conditions (temperature /
// rain / wind), the 10-day forecast, air quality, wind compass, moon phase and
// detail tiles. Data: useWeather (→ /api/weather) and /api/weather/air.
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, CloudSun, List, Droplets, Eye, Gauge, Moon, Navigation, Sun, Sunrise, Thermometer, Umbrella, Wind } from 'lucide-react';
import { canUseGps, locateNow, placeStore, useWeather } from '../weather';
import WeatherPlaces from './WeatherPlaces';
import { PrecipCard } from './PrecipMap';
import { WxFx, WxIcon, sky, summary, wxLabel } from './WeatherWidget';

const T = {
  vi: {
    myLocation: 'Vị trí của tôi', hourly: 'Theo giờ', temp: 'Nhiệt độ', rain: 'Mưa', wind: 'Gió', now: 'Bây giờ', tenDay: 'Dự báo 10 ngày', today: 'Hôm nay',
    aqi: 'Chất lượng không khí', aqiLevels: ['Tốt', 'Trung bình', 'Kém với nhóm nhạy cảm', 'Kém', 'Rất kém', 'Nguy hại'],
    aqiText: (v, l) => `Chỉ số AQI (Mỹ) là ${v} — ${l.toLowerCase()}.`, gusts: 'Gió giật', direction: 'Hướng',
    moon: ['Trăng mới', 'Trăng lưỡi liềm đầu tháng', 'Bán nguyệt đầu tháng', 'Trăng khuyết đầu tháng', 'Trăng tròn', 'Trăng khuyết cuối tháng', 'Bán nguyệt cuối tháng', 'Trăng lưỡi liềm cuối tháng'],
    illumination: 'Độ sáng', nextFull: 'Trăng tròn kế tiếp', days: 'ngày', lunarDay: 'Ngày âm',
    sunrise: 'Bình minh', sunset: 'Hoàng hôn', uv: 'Chỉ số UV', uvLevels: ['Thấp', 'Trung bình', 'Cao', 'Rất cao', 'Cực cao'], uvRest: 'Mức cao nhất hôm nay',
    feels: 'Cảm giác như', feelsWind: 'Gió làm trời có cảm giác lạnh hơn.', feelsHumid: 'Độ ẩm làm trời có cảm giác nóng hơn.', feelsSame: 'Gần với nhiệt độ thật.',
    precip: 'Lượng mưa', today24: 'hôm nay', next24: (v) => `Dự kiến ${v} trong 24 giờ tới.`,
    visibility: 'Tầm nhìn', visClear: 'Tầm nhìn rất tốt.', visHaze: 'Có sương / mù nhẹ.', visPoor: 'Tầm nhìn kém.',
    humidity: 'Độ ẩm', dew: (v) => `Điểm sương hiện là ${v}°.`, pressure: 'Áp suất', back: 'Trang chủ', refresh: 'Làm mới', locate: 'Vị trí của tôi (định vị lại)', places: 'Địa điểm', loading: 'Đang tải thời tiết…',
    dirs: ['B', 'BĐB', 'ĐB', 'ĐĐB', 'Đ', 'ĐĐN', 'ĐN', 'NĐN', 'N', 'NTN', 'TN', 'TTN', 'T', 'TTB', 'TB', 'BTB'],
  },
  en: {
    myLocation: 'My Location', hourly: 'Hourly', temp: 'Temperature', rain: 'Rain', wind: 'Wind', now: 'Now', tenDay: '10-Day Forecast', today: 'Today',
    aqi: 'Air Quality', aqiLevels: ['Good', 'Moderate', 'Unhealthy for Sensitive Groups', 'Unhealthy', 'Very Unhealthy', 'Hazardous'],
    aqiText: (v, l) => `The US air quality index is ${v} — ${l.toLowerCase()}.`, gusts: 'Gusts', direction: 'Direction',
    moon: ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'],
    illumination: 'Illumination', nextFull: 'Next Full Moon', days: 'days', lunarDay: 'Lunar day',
    sunrise: 'Sunrise', sunset: 'Sunset', uv: 'UV Index', uvLevels: ['Low', 'Moderate', 'High', 'Very High', 'Extreme'], uvRest: "Today's highest level",
    feels: 'Feels Like', feelsWind: 'Wind is making it feel cooler.', feelsHumid: 'Humidity is making it feel warmer.', feelsSame: 'Similar to the actual temperature.',
    precip: 'Precipitation', today24: 'today', next24: (v) => `${v} expected in the next 24h.`,
    visibility: 'Visibility', visClear: 'Perfectly clear view.', visHaze: 'Light haze or fog.', visPoor: 'Poor visibility.',
    humidity: 'Humidity', dew: (v) => `The dew point is ${v}° right now.`, pressure: 'Pressure', back: 'Home', refresh: 'Refresh', locate: 'My Location (locate again)', places: 'Places', loading: 'Loading weather…',
    dirs: ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'],
  },
};

// Moon phase from the mean synodic month (good to a few hours).
function moonPhase(date = new Date()) {
  const syn = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  const age = (((date.getTime() / 86400000 - ref) % syn) + syn) % syn;
  const p = age / syn; // 0 new → 0.5 full
  const illum = Math.round(((1 - Math.cos(2 * Math.PI * p)) / 2) * 100);
  const idx = p < 0.03 || p > 0.97 ? 0 : p < 0.22 ? 1 : p < 0.28 ? 2 : p < 0.47 ? 3 : p < 0.53 ? 4 : p < 0.72 ? 5 : p < 0.78 ? 6 : 7;
  const toFull = Math.round((((0.5 - p + 1) % 1) * syn));
  return { p, illum, idx, toFull };
}

function MoonDisc({ p, size = 120 }) {
  // Lit part: a half disc plus an ellipse whose width follows the phase.
  const r = size / 2;
  const k = Math.cos(2 * Math.PI * p); // 1 new … -1 full
  const waxing = p < 0.5;
  const rx = Math.abs(k) * r;
  const sweepLit = waxing ? 1 : 0;
  const d = `M ${r} 0 A ${r} ${r} 0 0 ${sweepLit} ${r} ${size} A ${rx} ${r} 0 0 ${k > 0 ? 1 - sweepLit : sweepLit} ${r} 0 Z`;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <defs>
        <radialGradient id="moonShade" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#f1f5f9" />
          <stop offset="1" stopColor="#94a3b8" />
        </radialGradient>
      </defs>
      <circle cx={r} cy={r} r={r} fill="rgba(15,23,42,0.55)" />
      <path d={d} fill="url(#moonShade)" />
      {[
        [0.35, 0.3, 0.09],
        [0.6, 0.55, 0.12],
        [0.42, 0.7, 0.07],
        [0.7, 0.3, 0.06],
      ].map(([x, y, rr], i) => (
        <circle key={i} cx={x * size} cy={y * size} r={rr * size} fill="rgba(100,116,139,0.22)" />
      ))}
    </svg>
  );
}

function Compass({ deg, speed, unit, dirs }) {
  const S = 150;
  const c = S / 2;
  return (
    <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} aria-hidden className="shrink-0">
      {Array.from({ length: 72 }).map((_, i) => {
        const a = (i * 5 * Math.PI) / 180;
        const r1 = c - 6;
        const r2 = i % 18 === 0 ? c - 16 : c - 11;
        return <line key={i} x1={c + r1 * Math.sin(a)} y1={c - r1 * Math.cos(a)} x2={c + r2 * Math.sin(a)} y2={c - r2 * Math.cos(a)} stroke="rgba(255,255,255,0.35)" strokeWidth={i % 18 === 0 ? 2 : 1} />;
      })}
      {[dirs[0], dirs[4], dirs[8], dirs[12]].map((l, i) => {
        const a = (i * 90 * Math.PI) / 180;
        return (
          <text key={l} x={c + (c - 26) * Math.sin(a)} y={c - (c - 26) * Math.cos(a) + 5} textAnchor="middle" fontSize="13" fontWeight="600" fill="rgba(255,255,255,0.75)">
            {l}
          </text>
        );
      })}
      <g transform={`rotate(${deg ?? 0} ${c} ${c})`}>
        {/* the wind blows FROM deg: the tail sits there, the arrow points downwind */}
        <line x1={c} y1={14} x2={c} y2={c - 26} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <circle cx={c} cy={14} r="5" fill="#fff" />
        <line x1={c} y1={c + 26} x2={c} y2={S - 18} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <path d={`M ${c - 7} ${S - 26} L ${c} ${S - 12} L ${c + 7} ${S - 26}`} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <text x={c} y={c} textAnchor="middle" fontSize="22" fontWeight="600" fill="#fff">
        {speed ?? '—'}
      </text>
      <text x={c} y={c + 17} textAnchor="middle" fontSize="12" fill="rgba(255,255,255,0.8)">
        {unit}
      </text>
    </svg>
  );
}

function Card({ icon: Icon, title, children, className = '', right }) {
  return (
    <section className={`wx-app-card rounded-[24px] p-4 ${className}`}>
      {title && (
        <div className="flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-white/60 mb-2">
          {Icon && <Icon size={14} />}
          <span className="flex-1 truncate">{title}</span>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

function Tile({ icon, title, value, sub, children, note }) {
  return (
    <Card icon={icon} title={title} className="min-h-[170px] flex flex-col">
      {value != null && <div className="text-[34px] leading-none font-medium tabular-nums">{value}</div>}
      {sub && <div className="mt-1 text-[16px] font-semibold leading-tight">{sub}</div>}
      <div className="flex-1 min-h-2">{children}</div>
      {note && <p className="text-[13.5px] leading-snug text-white/85">{note}</p>}
    </Card>
  );
}

let sheetOpenCount = 0;

function WeatherAppInner({ settings, onClose, onFix, onLocate, onPlaces, store, place, dots, openAnim = true }) {
  const lang = settings.lang === 'en' ? 'en' : 'vi';
  const L = T[lang];
  const weather = useWeather(settings, onFix, true, store);
  const [air, setAir] = useState(null);
  const [tab, setTab] = useState('temp');
  const [scrolled, setScrolled] = useState(0);
  const scroller = useRef(null);
  const unit = settings.weatherUnit === 'f' ? 'f' : 'c';

  useEffect(() => {
    // Several pages can be mounted while swiping: only the last one closing clears it.
    sheetOpenCount += 1;
    document.documentElement.classList.add('sheet-open');
    return () => {
      sheetOpenCount = Math.max(0, sheetOpenCount - 1);
      if (!sheetOpenCount) document.documentElement.classList.remove('sheet-open');
    };
  }, []);
  useEffect(() => {
    if (weather?.lat == null) return;
    fetch(`/api/weather/air?lat=${weather.lat}&lon=${weather.lon}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.current && setAir(d.current))
      .catch(() => {});
  }, [weather?.lat, weather?.lon]);

  const bg = weather ? sky(weather.code, weather.isDay) : 'linear-gradient(170deg,#1e293b,#334155)';
  const label = weather ? wxLabel(weather.code, lang) : '';
  const H = lang === 'vi' ? 'C' : 'H';
  const Lo = lang === 'vi' ? 'T' : 'L';
  const fmtDay = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', { weekday: 'short' });
  const days = weather?.days || [];
  const minT = Math.min(...days.map((d) => d.lo));
  const maxT = Math.max(...days.map((d) => d.hi));
  const span = Math.max(1, maxT - minT);
  const hours = (weather?.hours || []).slice(0, 25);
  const moon = moonPhase();
  const uvIdx = (v) => (v == null ? 0 : v < 3 ? 0 : v < 6 ? 1 : v < 8 ? 2 : v < 11 ? 3 : 4);
  const aqiIdx = (v) => (v <= 50 ? 0 : v <= 100 ? 1 : v <= 150 ? 2 : v <= 200 ? 3 : v <= 300 ? 4 : 5);
  const dirName = (deg) => (deg == null ? '' : L.dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]);
  const fmtLen = (amount) => {
    if (amount == null || Number.isNaN(Number(amount))) return '—';
    const n = Number(amount);
    if (unit !== 'f') return `${Math.round(n * 10) / 10} mm`;
    // Already inches from the forecast. Never drop the whole number: 0 used to
    // become a bare ″ because the leading zero was stripped.
    const inches = Math.round(n * 100) / 100;
    return `${inches.toFixed(2).replace(/\.?0+$/, '')} in`;
  };
  const vis = weather?.visibility;
  const visText = vis == null ? '—' : unit === 'f' ? `${Math.round(vis / 1609)} mi` : `${Math.round(vis / 1000)} km`;
  const today = days[0];
  // Sun position for the sunrise tile (0 = sunrise, 1 = sunset).
  const sunT = (() => {
    if (!today?.sunrise || !today?.sunset) return null;
    const m = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
    const now = new Date();
    return (now.getHours() * 60 + now.getMinutes() - m(today.sunrise)) / Math.max(1, m(today.sunset) - m(today.sunrise));
  })();
  const compact = scrolled > 170;

  return (
    <div className={`fixed inset-0 z-40 text-white ${openAnim ? 'animate-app-open' : ''}`} role="dialog" aria-label={lang === 'vi' ? 'Thời tiết' : 'Weather'} data-weather-app>
      <div className="absolute inset-0" style={{ background: bg }} aria-hidden />
      {weather && (
        <div className="absolute inset-0 wx-app-fx" aria-hidden>
          <WxFx code={weather.code} day={weather.isDay} />
        </div>
      )}

      {/* Compact header while scrolled */}
      <div
        className={`absolute top-0 inset-x-0 z-20 text-center transition-opacity duration-200 pointer-events-none ios-top-blur ${compact ? 'opacity-100' : 'opacity-0'}`}
        style={{ paddingTop: 'calc(var(--bar-top) + 2px)', paddingBottom: 18, '--tint': 'rgba(0,0,0,0.18)' }}
      >
        <div className="text-[22px] font-semibold leading-tight">{weather?.place || L.myLocation}</div>
        <div className="text-[15px] text-white/80">
          {weather ? `${weather.temp}° | ${label}` : ''}
        </div>
      </div>

      <div ref={scroller} className="relative z-10 h-full overflow-y-auto overscroll-contain" onScroll={(e) => setScrolled(e.currentTarget.scrollTop)}>
        <div className="max-w-xl mx-auto px-safe [--gutter:16px] pb-32" style={{ paddingTop: 'calc(var(--bar-top) + 36px)' }}>
          {!weather ? (
            <p className="text-center pt-40 text-white/80">{L.loading}</p>
          ) : (
            <>
              {/* Hero */}
              <header className="text-center mb-8" style={{ opacity: Math.max(0, 1 - scrolled / 160) }}>
                {weather.gps && (
                  <div className="flex items-center justify-center gap-1 text-[13px] font-semibold uppercase tracking-wide">
                    <Navigation size={12} className="fill-current" />
                    {L.myLocation}
                  </div>
                )}
                <h1 className="text-[34px] font-normal leading-tight">{place?.name || weather.place || L.myLocation}</h1>
                <div className="text-[96px] font-extralight leading-[0.95] tabular-nums pl-6">{weather.temp}°</div>
                <div className="text-[20px] font-medium mt-1">{label}</div>
                {weather.hi != null && (
                  <div className="text-[20px] font-medium tabular-nums">
                    {H}:{weather.hi}° {Lo}:{weather.lo}°
                  </div>
                )}
              </header>

              <div className="space-y-3">
                {/* Hourly with tabs */}
                <Card
                  title={summary(weather, lang)}
                  right={
                    <div className="flex items-center gap-0.5 rounded-full wx-glass-inset p-0.5 normal-case tracking-normal" role="tablist">
                      {[
                        ['temp', CloudSun],
                        ['rain', Droplets],
                        ['wind', Wind],
                      ].map(([id, Icon]) => (
                        <button key={id} role="tab" aria-selected={tab === id} aria-label={L[id]} onClick={() => setTab(id)} className={`w-9 h-7 rounded-full flex items-center justify-center ${tab === id ? 'wx-glass text-white' : 'text-white/60'}`}>
                          <Icon size={15} />
                        </button>
                      ))}
                    </div>
                  }
                >
                  <div className="-mx-4 px-4 overflow-x-auto no-scrollbar border-t border-white/15 pt-3">
                    <div className="flex gap-4 w-max">
                      {hours.map((h, i) => (
                        <div key={h.t + i} className={`${i === 0 ? 'min-w-14' : 'w-11'} flex flex-col items-center gap-1.5 shrink-0`}>
                          <span className="text-[14px] font-semibold whitespace-nowrap">{i === 0 ? L.now : settings.use24h === false ? `${Number(h.t.slice(0, 2)) % 12 || 12}${Number(h.t.slice(0, 2)) >= 12 ? 'PM' : 'AM'}` : h.t.slice(0, 2)}</span>
                          <span className="h-7 flex items-center">
                            <WxIcon code={h.code} day={h.day} size={26} />
                          </span>
                          {tab === 'temp' && (
                            <>
                              <span className="text-[11.5px] font-semibold text-sky-300 h-3.5">{h.rain >= 10 ? `${h.rain}%` : ''}</span>
                              <span className="text-[17px] font-medium tabular-nums">{h.temp}°</span>
                            </>
                          )}
                          {tab === 'rain' && (
                            <>
                              <span className="w-1.5 h-12 rounded-full bg-white/10 relative overflow-hidden">
                                <span className="absolute bottom-0 inset-x-0 bg-sky-400 rounded-full" style={{ height: `${h.rain || 0}%` }} />
                              </span>
                              <span className="text-[15px] font-medium tabular-nums">{h.rain ?? 0}%</span>
                            </>
                          )}
                          {tab === 'wind' && (
                            <>
                              <span className="w-1.5 h-12 rounded-full bg-white/10 relative overflow-hidden">
                                <span className="absolute bottom-0 inset-x-0 bg-teal-300 rounded-full" style={{ height: `${Math.min(100, ((h.wind || 0) / 60) * 100)}%` }} />
                              </span>
                              <span className="text-[15px] font-medium tabular-nums">{h.wind ?? '—'}</span>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </Card>

                {/* 10 days */}
                <Card icon={CalendarIconSmall} title={L.tenDay}>
                  <ul>
                    {days.map((d, i) => {
                      const [y, m, dd] = d.date.split('-').map(Number);
                      const name = i === 0 ? L.today : fmtDay.format(new Date(y, m - 1, dd));
                      return (
                        <li key={d.date} className={`grid grid-cols-[5.2rem_2.4rem_2.4rem_1fr_2.4rem] items-center gap-2 py-2.5 text-[17px] font-medium tabular-nums ${i ? 'border-t border-white/15' : ''}`}>
                          <span className="truncate">{name.charAt(0).toUpperCase() + name.slice(1)}</span>
                          <span className="flex flex-col items-center leading-none">
                            <WxIcon code={d.code} size={24} />
                            {d.rain >= 30 && <span className="text-[11px] font-semibold text-sky-300 mt-0.5">{d.rain}%</span>}
                          </span>
                          <span className="text-right text-white/60">{d.lo}°</span>
                          <span className="h-[5px] rounded-full bg-black/25 relative">
                            <span
                              className="absolute inset-y-0 rounded-full"
                              style={{ left: `${((d.lo - minT) / span) * 100}%`, right: `${((maxT - d.hi) / span) * 100}%`, background: 'linear-gradient(90deg,#5eead4,#a3e635,#facc15,#fb923c)' }}
                            />
                            {i === 0 && (
                              <span className="absolute top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-full bg-white ring-2 ring-black/30" style={{ left: `calc(${((weather.temp - minT) / span) * 100}% - 4px)` }} />
                            )}
                          </span>
                          <span className="text-right">{d.hi}°</span>
                        </li>
                      );
                    })}
                  </ul>
                </Card>

                {/* Precipitation map (rain radar) */}
                {weather.lat != null && <PrecipCard lat={weather.lat} lon={weather.lon} lang={lang} Card={Card} />}

                {/* Air quality */}
                {air?.us_aqi != null && (
                  <Card icon={Gauge} title={L.aqi}>
                    <div className="text-[34px] font-medium leading-none tabular-nums">{Math.round(air.us_aqi)}</div>
                    <div className="text-[18px] font-semibold mt-1">{L.aqiLevels[aqiIdx(air.us_aqi)]}</div>
                    <div className="relative mt-3 h-[5px] rounded-full" style={{ background: 'linear-gradient(90deg,#22c55e,#facc15,#f97316,#ef4444,#a855f7,#7f1d1d)' }}>
                      <span className="absolute top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-full bg-white ring-2 ring-black/30" style={{ left: `calc(${Math.min(100, (air.us_aqi / 300) * 100)}% - 4px)` }} />
                    </div>
                    <p className="mt-3 text-[14.5px] leading-snug text-white/90">
                      {L.aqiText(Math.round(air.us_aqi), L.aqiLevels[aqiIdx(air.us_aqi)])} PM2.5 {Math.round(air.pm2_5 ?? 0)} · PM10 {Math.round(air.pm10 ?? 0)} µg/m³
                    </p>
                  </Card>
                )}

                {/* Wind */}
                <Card icon={Wind} title={L.wind}>
                  <div className="flex items-center gap-3">
                    <dl className="flex-1 min-w-0 text-[16px]">
                      {[
                        [L.wind, `${weather.wind ?? '—'} ${weather.windUnit || ''}`],
                        [L.gusts, `${weather.gust ?? '—'} ${weather.windUnit || ''}`],
                        [L.direction, weather.windDir != null ? `${weather.windDir}° ${dirName(weather.windDir)}` : '—'],
                      ].map(([k, v], i) => (
                        <div key={k} className={`flex justify-between gap-2 py-2.5 ${i ? 'border-t border-white/15' : ''}`}>
                          <dt>{k}</dt>
                          <dd className="text-white/70 tabular-nums">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <Compass deg={weather.windDir} speed={weather.wind} unit={weather.windUnit} dirs={L.dirs} />
                  </div>
                </Card>

                {/* Moon */}
                <Card icon={Moon} title={L.moon[moon.idx]}>
                  <div className="flex items-center gap-3">
                    <dl className="flex-1 min-w-0 text-[16px]">
                      {[
                        [L.illumination, `${moon.illum}%`],
                        [L.nextFull, moon.toFull === 0 ? L.today : `${moon.toFull} ${L.days}`],
                      ].map(([k, v], i) => (
                        <div key={k} className={`flex justify-between gap-2 py-2.5 ${i ? 'border-t border-white/15' : ''}`}>
                          <dt>{k}</dt>
                          <dd className="text-white/70 tabular-nums">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <MoonDisc p={moon.p} />
                  </div>
                </Card>

                {/* Tiles */}
                <div className="grid grid-cols-2 gap-3">
                  <Tile icon={Sunrise} title={L.sunrise} value={today?.sunrise || '—'} note={today?.sunset ? `${L.sunset}: ${today.sunset}` : null}>
                    <svg viewBox="0 0 160 70" className="w-full mt-2" aria-hidden>
                      <line x1="0" y1="45" x2="160" y2="45" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                      <path d="M0 62 C 40 62, 50 8, 80 8 S 120 62, 160 62" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2.5" />
                      {sunT != null && sunT >= -0.1 && sunT <= 1.1 && (
                        <circle cx={Math.max(0, Math.min(1, sunT)) * 160} cy={62 - Math.sin(Math.PI * Math.max(0, Math.min(1, sunT))) * 54} r="6" fill="#fff" />
                      )}
                    </svg>
                  </Tile>
                  <Tile icon={Sun} title={L.uv} value={weather.uv ?? '—'} sub={L.uvLevels[uvIdx(weather.uv)]} note={L.uvRest}>
                    <div className="relative mt-3 h-[5px] rounded-full" style={{ background: 'linear-gradient(90deg,#22c55e,#facc15,#f97316,#ef4444,#a855f7)' }}>
                      <span className="absolute top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-full bg-white ring-2 ring-black/30" style={{ left: `calc(${Math.min(100, ((weather.uv || 0) / 11) * 100)}% - 4px)` }} />
                    </div>
                  </Tile>
                  <Tile
                    icon={Thermometer}
                    title={L.feels}
                    value={weather.feels != null ? `${weather.feels}°` : '—'}
                    note={weather.feels == null ? null : weather.feels < weather.temp - 1 ? L.feelsWind : weather.feels > weather.temp + 1 ? L.feelsHumid : L.feelsSame}
                  />
                  <Tile
                    icon={Umbrella}
                    title={L.precip}
                    value={fmtLen(weather.precipToday)}
                    sub={L.today24}
                    note={weather.precipNext24 != null ? L.next24(fmtLen(weather.precipNext24)) : null}
                  />
                  <Tile icon={Eye} title={L.visibility} value={visText} note={vis == null ? null : vis >= 10000 ? L.visClear : vis >= 4000 ? L.visHaze : L.visPoor} />
                  <Tile icon={Droplets} title={L.humidity} value={weather.humidity != null ? `${weather.humidity}%` : '—'} note={weather.dewPoint != null ? L.dew(weather.dewPoint) : null} />
                  <Tile
                    icon={Gauge}
                    title={L.pressure}
                    value={weather.pressure == null ? '—' : (
                      <span className="inline-flex items-baseline gap-1.5">
                        {weather.pressure}
                        <span className="text-[18px] font-semibold">hPa</span>
                      </span>
                    )}
                  >
                    <div className="relative mt-3 h-[5px] rounded-full bg-white/15">
                      <span className="absolute top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-full bg-white" style={{ left: `calc(${Math.max(0, Math.min(100, (((weather.pressure || 1013) - 960) / 90) * 100))}% - 4px)` }} />
                    </div>
                  </Tile>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Floating glass buttons, like the iOS Weather bottom bar: back · locate · places. */}
      {dots && dots.count > 1 && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-[7px] px-3 h-7 rounded-full wx-glass pointer-events-none transition-opacity duration-300 ${dots.show ? 'opacity-100' : 'opacity-0'}`}
          style={{ bottom: 'calc(var(--safe-bottom) + 76px)' }}
          data-weather-dots
          aria-label={`${dots.index + 1} / ${dots.count}`}
        >
          {Array.from({ length: dots.count }, (_, i) =>
            i === 0 ? (
              <Navigation key={i} size={9} className={`fill-current ${i === dots.index ? 'text-white' : 'text-white/45'}`} />
            ) : (
              <span key={i} className={`w-[7px] h-[7px] rounded-full ${i === dots.index ? 'bg-white' : 'bg-white/45'}`} />
            )
          )}
        </div>
      )}
      <div data-bottom-bar className="absolute bottom-0 inset-x-0 z-20 flex items-center justify-between px-safe [--gutter:18px] pointer-events-none" style={{ paddingBottom: 'calc(var(--safe-bottom) + 14px)' }}>
        <button onClick={onClose} aria-label={L.back} className="wx-glass pointer-events-auto w-12 h-12 rounded-full flex items-center justify-center">
          <ChevronLeft size={24} />
        </button>
        <button
          onClick={onLocate}
          aria-label={L.locate}
          data-weather-locate
          className="wx-glass pointer-events-auto absolute left-1/2 -translate-x-1/2 w-14 h-12 rounded-full flex items-center justify-center"
          style={{ bottom: 'calc(var(--safe-bottom) + 14px)' }}
        >
          <Navigation size={20} className={place ? '' : 'fill-current'} />
        </button>
        <button onClick={onPlaces} aria-label={L.places} data-weather-list className="wx-glass pointer-events-auto w-12 h-12 rounded-full flex items-center justify-center">
          <List size={21} />
        </button>
      </div>
    </div>
  );
}

// Refresh = drop the device copy and mount again (the hook then fetches anew).
// `place` = a saved place being viewed (null = My Location, what the widgets show).
const samePlace = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

// True when the touch starts inside something that scrolls sideways (the hourly strip):
// that keeps its own swipe.
function inHScroll(el, root) {
  for (let n = el; n && n !== root; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

export default function WeatherApp({ settings, onSettings, ...props }) {
  const [k, setK] = useState(0);
  const [place, setPlace] = useState(null);
  const [list, setList] = useState(false);
  // Pages like the iOS Weather app: My Location first, then the saved places;
  // swipe left / right to move between them (page dots in the bottom bar).
  const places = Array.isArray(settings.weatherPlaces) ? settings.weatherPlaces : [];
  const pages = [null, ...places];
  const index = place ? Math.max(0, places.findIndex((p) => samePlace(p, place)) + 1) : 0;
  const [dx, setDx] = useState(0);
  const [animate, setAnimate] = useState(false);
  const touch = useRef(null);
  const root = useRef(null);
  const [swiped, setSwiped] = useState(false);
  // While a swipe runs, the pages left and right of the current one are mounted
  // next to it (like iOS), so the next place slides in instead of the home screen.
  const [peek, setPeek] = useState(false);
  // Page dots show only while swiping and fade out shortly after.
  const [dotsOn, setDotsOn] = useState(false);
  const timers = useRef({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  const settle = () => {
    clearTimeout(timers.current.peek);
    clearTimeout(timers.current.dots);
    timers.current.peek = setTimeout(() => setPeek(false), 400);
    timers.current.dots = setTimeout(() => setDotsOn(false), 1100);
  };
  const slideTo = (to, dir) => {
    const w = window.innerWidth;
    clearTimeout(timers.current.peek);
    setSwiped(true);
    setPeek(true);
    setDotsOn(true);
    requestAnimationFrame(() => {
      setAnimate(true);
      setDx(-dir * w);
      timers.current.slide = setTimeout(() => {
        // The neighbour now fills the screen: make it the current page in place.
        setAnimate(false);
        setPlace(pages[to]);
        setDx(0);
        settle();
      }, 230);
    });
  };
  const onTouchStart = (e) => {
    if (e.touches.length !== 1 || pages.length < 2 || inHScroll(e.target, root.current)) {
      touch.current = null;
      return;
    }
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: null, dx: 0 };
  };
  const onTouchMove = (e) => {
    const t = touch.current;
    if (!t || t.mode === 'scroll') return;
    const mx = e.touches[0].clientX - t.x;
    const my = e.touches[0].clientY - t.y;
    if (!t.mode) {
      if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.3) t.mode = 'swipe';
      else if (Math.abs(my) > 10) t.mode = 'scroll';
      else return;
      if (t.mode === 'scroll') return;
      clearTimeout(timers.current.peek);
      clearTimeout(timers.current.dots);
      setPeek(true);
      setDotsOn(true);
    }
    // Rubber band at the first / last page.
    const edge = (mx > 0 && index === 0) || (mx < 0 && index === pages.length - 1);
    t.dx = edge ? mx / 3 : mx;
    setAnimate(false);
    setDx(t.dx);
  };
  const onTouchEnd = () => {
    const t = touch.current;
    touch.current = null;
    if (!t || t.mode !== 'swipe') return;
    const dir = t.dx < 0 ? 1 : -1;
    const to = index + dir;
    if (Math.abs(t.dx) > Math.min(90, window.innerWidth * 0.22) && to >= 0 && to < pages.length) slideTo(to, dir);
    else {
      setAnimate(true);
      setDx(0);
      settle();
    }
  };
  const shown = peek ? [index - 1, index, index + 1].filter((i) => i >= 0 && i < pages.length) : [index];
  const storeOf = (pl) => (pl ? placeStore(pl) : 'homeos_weather2');
  return (
    <>
      <div
        ref={root}
        className="fixed inset-0 z-40"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: animate ? 'transform 0.22s ease-out' : 'none' }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        data-weather-pager={index}
      >
        {shown.map((i) => {
          const pl = pages[i];
          const st = storeOf(pl);
          const current = i === index;
          return (
            // Keyed by place: when a neighbour becomes the current page it stays mounted.
            <div
              key={st}
              className="absolute inset-0"
              style={current ? undefined : { transform: `translateX(${(i - index) * 100}%)` }}
              aria-hidden={current ? undefined : true}
              inert={current ? undefined : true}
              data-weather-page={i}
            >
              <WeatherAppInner
                key={`${k}:${st}`}
                {...props}
                onFix={pl ? undefined : props.onFix}
                settings={pl ? { ...settings, weatherEnabled: true, weatherCity: pl } : settings}
                store={st}
                place={pl}
                dots={{ count: pages.length, index: i, show: dotsOn }}
                openAnim={!swiped && !peek}
                onPlaces={() => setList(true)}
                onLocate={async () => {
                  // On a saved place: back to My Location. On My Location: locate again (GPS) and reload.
                  if (pl) {
                    if (index === 1) slideTo(0, -1);
                    else setPlace(null);
                    return;
                  }
                  if (!settings.weatherCity && canUseGps()) {
                    const fix = await locateNow(settings.lang === 'en' ? 'en' : 'vi').catch(() => null);
                    if (fix) props.onFix?.(fix);
                  }
                  try {
                    localStorage.removeItem(st);
                  } catch {
                    // storage unavailable
                  }
                  setK((n) => n + 1);
                }}
              />
            </div>
          );
        })}
      </div>
      {list && (
        <WeatherPlaces
          settings={settings}
          onSettings={onSettings}
          current={place}
          onPick={(p) => {
            setPlace(p);
            setList(false);
          }}
          onClose={() => setList(false)}
        />
      )}
    </>
  );
}

function CalendarIconSmall(props) {
  return (
    <svg width={props.size || 14} height={props.size || 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}
